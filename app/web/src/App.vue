<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, provide, watch, watchEffect, onMounted, onBeforeUnmount, defineAsyncComponent } from 'vue'
import { kc, api } from './core/api.ts'
import { personName } from './core/format.ts'
import { RUN, REFRESH, RELOAD, NAVIGATE, ROUTE, createRun } from './core/run.ts'
import { knownRoute, parseRoute, routeOf, type ParsedRoute, type RouteName, type RouteParamValues, type RouteQuery, type RouteQueryValues } from './core/router.ts'
import { pages, navGroups, crumbOf, canReview, shown, pageOf, itemOf, processTitle, routeOfItem, roleLabel, tabsOf, searchItems, type HubTabs, type RoleCatalogItem } from './layout/nav.ts'
import type { QuickDocumentInput } from './ui/quick-search.ts'
import { config, t, T } from './core/terms.ts'
import AppShell from './layout/AppShell.vue'
import PageTabs from './layout/PageTabs.vue'
import QuickSearch from './layout/QuickSearch.vue'
import UiButton from './ui/UiButton.vue'
import UiPanel from './ui/UiPanel.vue'
import UiAlert from './ui/UiAlert.vue'
import Overview from './features/insights/Overview.vue'
import Catalog from './features/requests/Catalog.vue'
import NewRequest from './features/requests/NewRequest.vue'
import MyRequests from './features/requests/MyRequests.vue'
import RequestTrack from './features/requests/RequestTrack.vue'
import Tasks from './features/requests/Tasks.vue'
import HangCho from './features/hang-cho/HangCho.vue'
import TruyenThong from './features/truyen-thong/TruyenThong.vue'
import ThongBaoKenhKhach from './features/truyen-thong/ThongBaoKenhKhach.vue'
import { coHang, tongCho } from './features/hang-cho/hang-cho.ts'
import type { HangCho as HangChoData } from '../../server/dich-vu/types.ts'
import TaskDetail from './features/requests/TaskDetail.vue'
import Documents from './features/documents/Documents.vue'
import Operations from './features/insights/Operations.vue'
import Admin from './features/workflow/Admin.vue'
import Users from './features/org/Users.vue'
import Units from './features/org/Units.vue'
import Roles from './features/org/Roles.vue'
import SystemStatus from './features/system/SystemStatus.vue'
import PluginAdmin from './features/system/PluginAdmin.vue'
import Settings from './features/org/Settings.vue'
import BanDo from './features/ekg/BanDo.vue'
import BaiHoc from './features/bai-hoc/BaiHoc.vue'
import Passkey from './features/account/Passkey.vue'
import HopDen from './features/ekg/HopDen.vue'
import BanSao from './features/ban-sao/BanSao.vue'
import XemTep from './features/ban-sao/XemTep.vue'
import ThietBi from './features/ot/ThietBi.vue'
import QuyChe from './features/quy-che/QuyChe.vue'
// Vue Flow and dagre load only when the canvas opens.
const Canvas = defineAsyncComponent(() => import('./features/canvas/Canvas.vue'))
import Apps from './features/integrations/Apps.vue'
import KetNoiAI from './features/integrations/KetNoiAI.vue'
import XacNhan from './features/mcp/XacNhan.vue'
import TrinhDien from './features/ban-sao/TrinhDien.vue'
import Kiosk from './features/dich-vu/Kiosk.vue'
import TroLyNoi from './features/tro-ly/TroLyNoi.vue'

import type { DeviceKind } from '../../server/canvas/types.ts'
import type { DocumentPermissionResponse } from '../../server/documents/types.ts'
import type { HoiDapQuyenResponse, LienThongQuyenResponse, TaskImpactResponse } from '../../server/ekg/types.ts'
import type { AppsResponse } from '../../server/integrations/types.ts'
import type { HandledRequestItem, ProcessCatalogItem, RequestsResponse, TaskDetailResponse, TaskSummary } from '../../server/requests/types.ts'
import type { FormFieldView } from './features/requests/Fields.vue'

type AppProcess = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
type AppTaskRow = Omit<TaskSummary, 'title' | 'initiator' | 'aiVerdict'> & { title?: string; initiator?: string | null; aiVerdict?: string | null }
type AppHandledRow = Omit<HandledRequestItem, 'title' | 'issueError'> & { title?: string; issueError?: string | null }
type AppTaskDetail = Omit<TaskDetailResponse, 'form' | 'ai' | 'process' | 'initiator' | 'staffData'> & {
  form: FormFieldView[]
  ai: { verdict: string; review: string; aiNgoai?: boolean } | null
  process?: string
  initiator?: string
  title?: string
  impact?: TaskImpactResponse | null
  staffData?: Array<{ step: string | null; fields: Array<{ id: string; name: string | null; value: unknown; device?: DeviceKind }> }>
}
type LienThongQuyen = Partial<Pick<LienThongQuyenResponse, 'banDo'>> & Pick<LienThongQuyenResponse, 'xem' | 'quanTri'>
type HoiDapQuyen = Pick<HoiDapQuyenResponse, 'xem'>
type IssuingQuyen = DocumentPermissionResponse

type TokenClaims = NonNullable<typeof kc.tokenParsed> & { family_name?: string; given_name?: string; name?: string; preferred_username: string }
const me = kc.tokenParsed! as TokenClaims
const roles = me.realm_access?.roles ?? []
const error = ref('')
const busy = ref('')
const reloads = ref(0)

const processes = ref<AppProcess[]>([])
const requests = ref<RequestsResponse>([])
const tasks = ref<AppTaskRow[]>([])
const handled = ref<AppHandledRow[]>([])
const insightProcesses = ref<Record<string, unknown>[]>([])
const lienThong = ref<LienThongQuyen>({ xem: false, quanTri: false })
const hangCho = ref<HangChoData>({ nhom: [], dangGoi: null, cho: [] })
const hoiDap = ref<HoiDapQuyen>({ xem: false })
const truyenThongReady = ref(false)
const batKenhKhach = ref(false)
const quyTrinhKhach = ref('')
const roleCatalog = ref<RoleCatalogItem[] | null>(null)
const searchOpen = ref(false)
const searchDocs = ref<QuickDocumentInput[] | null>(null)
const searchDocsError = ref(false)
// The shared lists arrived once: until then an empty list means "not loaded yet", not "nothing there".
const loaded = ref(false)
// Whether the user gets the Văn bản page (and documents in quick search): Ban Giám đốc or a group that issued papers.
const issuing = ref<IssuingQuyen>({ capPhat: false })
const canSeeDocs = computed(() => roles.includes('ban-giam-doc') || issuing.value.capPhat)

const run = createRun({ busy, error })
provide(RUN, run)
provide(RELOAD, reloads)

const refresh = () => run('Đang tải…', async () => {
  let ttState = { ready: truyenThongReady.value, on: batKenhKhach.value, quyTrinhKhach: quyTrinhKhach.value }
  ;[processes.value, requests.value, tasks.value, handled.value, insightProcesses.value, lienThong.value, hoiDap.value, issuing.value, hangCho.value, ttState] = await Promise.all([
    api<AppProcess[]>('/processes'), api<RequestsResponse>('/requests'), api<AppTaskRow[]>('/tasks'), api<AppHandledRow[]>('/handled'), api<Record<string, unknown>[]>('/insights/processes'),
    // The map's sidebar item: a failed call keeps the last answer, so a brief error does not throw the user off the map; the
    // first load starts from { xem: false, quanTri: false }, so a BFF without the route (the dev mock server) shows no item.
    api<LienThongQuyen>('/lien-thong/quyen').catch(() => lienThong.value),
    // Same for the Q&A item.
    api<HoiDapQuyen>('/hoi-dap/quyen').catch(() => hoiDap.value),
    api<IssuingQuyen>('/documents/quyen').catch(() => issuing.value),
    // The counter item: same rule as the map's, a failed call keeps the last answer.
    api<HangChoData>('/hang-cho').catch(() => hangCho.value),
    api<{ cauHinh?: { bat_kenh_khach?: boolean; quy_trinh_khach?: string } }>('/truyen-thong/cau-hinh')
      .then((res) => ({
        ready: true,
        on: res?.cauHinh?.bat_kenh_khach !== false,
        quyTrinhKhach: String(res?.cauHinh?.quy_trinh_khach ?? '').trim(),
      }), () => ttState)])
  truyenThongReady.value = ttState.ready
  batKenhKhach.value = ttState.on
  quyTrinhKhach.value = ttState.quyTrinhKhach
  loaded.value = true
})
provide(REFRESH, refresh)

function onKenhKhachChanged(enabled: boolean, processKey?: string) {
  truyenThongReady.value = true
  batKenhKhach.value = enabled
  if (typeof processKey === 'string') {
    quyTrinhKhach.value = processKey.trim()
  } else if (enabled) {
    api<{ cauHinh?: { bat_kenh_khach?: boolean; quy_trinh_khach?: string } }>('/truyen-thong/cau-hinh')
      .then((res) => {
        batKenhKhach.value = res?.cauHinh?.bat_kenh_khach !== false
        quyTrinhKhach.value = String(res?.cauHinh?.quy_trinh_khach ?? '').trim()
      }, () => {})
  }
}

async function loadSearchDocs() {
  searchDocsError.value = false
  if (!canSeeDocs.value) return
  try {
    searchDocs.value = await api<QuickDocumentInput[]>('/documents')
  } catch {
    searchDocs.value = []
    searchDocsError.value = true
  }
}

function openSearch() {
  searchOpen.value = true
  if (searchDocs.value === null) loadSearchDocs()
}

function onSearchKey(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    openSearch()
  }
}

// "Làm mới" also reloads the data a screen loads by itself (documents, insights, process list).
async function reloadAll() {
  searchDocs.value = null
  searchDocsError.value = false
  await refresh()
  if (searchOpen.value) loadSearchDocs()
  reloads.value++
}

// The page lives in location.hash, so a reload keeps it and Back returns to the previous page. An address that names no
// page shows the app portal under its own address (#/); replace() leaves no history entry to come Back to.
const toKnown = () => { if (!knownRoute(location.hash)) location.replace(routeOf('home')) }
toKnown()
const route = ref(parseRoute(location.hash))
const connectionAllowed = ref(false)
watch(() => route.value.name, async (name, _, onCleanup) => {
  connectionAllowed.value = false
  if (name !== 'ketNoiAI') return
  let active = true
  onCleanup(() => { active = false })
  const result = await api<AppsResponse>('/apps').catch(() => null)
  if (!active) return
  connectionAllowed.value = !!result?.apps?.some(a => a.id === 'mcp')
  if (!connectionAllowed.value) location.replace(routeOf('home'))
}, { immediate: true })
const onHash = () => {
  toKnown()
  route.value = parseRoute(location.hash)
}
provide(ROUTE, route)
// The route changes at once (not on the later hashchange), so a screen that navigates at the end of a run is gone
// before the busy lock lifts.
function navigate(name: string, params: RouteParamValues = {}, query: RouteQueryValues = {}) {
  location.hash = routeOf(name, params, query)
  onHash()
}
provide(NAVIGATE, navigate)

// The shared error belongs to the page it happened on: opening another page (another name or id) clears it, so an alert
// never follows the user. A new query on the same page (the inbox filters) or the hashchange that repeats a navigate()
// keeps it.
const samePage = (a: ParsedRoute, b: ParsedRoute) => a.name === b.name && JSON.stringify(a.params) === JSON.stringify(b.params)
watch(route, (now, before) => { if (!samePage(now, before)) error.value = '' })

// The inbox filters a task was opened from, so "Quay lại" and a decision return to the same list.
const inboxQuery = ref(route.value.name === 'tasks' ? route.value.query : {})
watch(route, (r) => { if (r.name === 'tasks') inboxQuery.value = r.query })
const toInbox = () => navigate('tasks', {}, inboxQuery.value)

// The open task follows the route's id: loaded inside a run so the busy lock holds, and an answer for an id the route
// has already left is dropped. A failure is kept with the task, not in the shared error, so a later run ("Làm mới")
// does not clear it and leave the way back to the inbox without its reason.
const taskId = computed(() => (route.value.name === 'task' ? route.value.params.id : null))
const task = ref<AppTaskDetail | null>(null)
const taskError = ref('')
watch(taskId, (id) => {
  task.value = null
  taskError.value = ''
  if (!id) return
  run('Đang mở…', async () => {
    try {
      const found = await api<AppTaskDetail>(`/tasks/${encodeURIComponent(id)}`)
      if (taskId.value === id) task.value = found
    } catch (e) {
      if (taskId.value === id) taskError.value = (e as Error)?.message || 'Lỗi không rõ'
    }
  })
}, { immediate: true })

const openTask = (id: string | null | undefined) => { if (id) navigate('task', { id }) }

const reviewer = computed(() => canReview(roles, roleCatalog.value))
const navCtx = computed(() => ({ roles, reviewer: reviewer.value, taskCount: tasks.value.length, hasInsights: insightProcesses.value.length > 0, processes: processes.value, lienThong: lienThong.value.xem, hangCho: coHang(hangCho.value) ? tongCho(hangCho.value) : undefined, capPhat: issuing.value.capPhat, truyenThong: truyenThongReady.value, batKenhKhach: batKenhKhach.value }))
// Pages the user may not open go to the app portal (an overview the user may not see goes to their own requests);
// replace() leaves no history entry to come Back to. The same rules as the sidebar (nav.ts shown).
const allowed = computed(() => {
  if (route.value.name === 'admin') return roles.includes('quan-tri-quy-trinh')
  if (['users', 'units', 'roles', 'system', 'plugins'].includes(route.value.name)) return roles.includes('quan-tri-he-thong')
  if (route.value.name === 'settings') return roles.includes('ban-giam-doc')
  if (['canvas', 'canvasOpen'].includes(route.value.name)) return roles.includes('quan-tri-quy-trinh')
  if (route.value.name === 'operations') return roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh') || !loaded.value || insightProcesses.value.length > 0
  if (route.value.name === 'insights') return roles.includes('quan-tri-quy-trinh') || !loaded.value || insightProcesses.value.length > 0
  if (route.value.name === 'lienThong') return !loaded.value || lienThong.value.xem
  // shortcut: an internal called step shows the page only while a task waits; list declared groups for internal processes too when one needs an always-on counter.
  if (route.value.name === 'hangCho') return !loaded.value || coHang(hangCho.value)
  if (route.value.name === 'truyenThong') return !loaded.value || (truyenThongReady.value && batKenhKhach.value)
  if (['banSao', 'xemTep', 'trinhDien', 'quyChe'].includes(route.value.name)) return roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')
  // The device page reads with the service token behind the twin's guard (server/ot/routes.ts).
  if (route.value.name === 'thietBi') return roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')
  // A record is open to any signed-in user; the server answers 404 unless they decided it, lead, or administer its process.
  if (route.value.name === 'hopDen') return roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')
  if (route.value.name === 'overview') return shown('overview', navCtx.value)
  if (route.value.name === 'docs') return !loaded.value || canSeeDocs.value
  return true
})
watch(allowed, (ok) => { if (!ok) location.replace(routeOf(route.value.name === 'overview' ? 'mine' : 'home')) }, { immediate: true })
// Pages folded into others keep their old addresses: Bài học is the Vướng mắc tab, Theo ngày the past-day block of Toàn
// cảnh (the day kept), Hỏi đáp the box on Tổng quan, Tác động thay đổi the deploy confirm and the process list's dialog.
const MOVED: Partial<Record<RouteName, (q: RouteQuery) => string>> = { thayDoi: () => routeOf('admin'), baiHoc: () => routeOf('insights'), theoNgay: (q) => routeOf('banSao', {}, q.ngay ? { ngay: q.ngay } : {}), hoiDap: () => routeOf('overview') }
watch(() => route.value.name, (name) => { if (MOVED[name]) location.replace(MOVED[name]!(route.value.query ?? {})) }, { immediate: true })

const page = computed(() => pages(reviewer.value)[pageOf(route.value)])
const isSupplementTask = computed(() => route.value.name === 'task' && task.value?.mode === 'supplement')
const pageDesc = computed(() => isSupplementTask.value ? `${T('nguoiDuyet')} cần bạn bổ sung thông tin cho ${t('hoSo')} này.` : page.value.desc)
const started = computed(() => (route.value.name === 'start' ? processes.value.find((p) => p.key === route.value.params.key) : undefined))
const extra = computed(() => (route.value.name === 'task' ? task.value?.name : started.value && processTitle(started.value)))
// On a hub page the heading is the hub's, the description stays the tab page's own.
const hubTabs = computed(() => tabsOf(route.value.name, navCtx.value))
const heading = computed(() => hubTabs.value?.title ?? page.value.title)
const title = computed(() => extra.value ?? heading.value)
watchEffect(() => { document.title = `${title.value} · ${config.value.orgName || 'PlacetFlow'}` })

const groups = computed(() => navGroups(navCtx.value))
// shortcut: chỉ tìm trên dữ liệu BFF đã trả cho chính người đang xem (các trang trên thanh bên, quy trình được gửi,
// đề nghị của mình, việc của mình, văn bản đã cấp); không mở rộng sang hồ sơ của người khác.
const searchPages = computed(() => searchItems(navCtx.value))
const current = computed(() => itemOf(route.value))
// The top bar's "Tạo đề nghị" opens the catalog: on the catalog it would do nothing, on a form it would lead away from it.
const canStart = computed(() => processes.value.length > 0 && !['catalog', 'start'].includes(route.value.name))
const user = { name: personName(me), username: me.preferred_username }
const unit = computed(() => roleLabel(roles, roleCatalog.value))

// A click on the item already lit does nothing: "Hộp việc" with a task open keeps the task and what was typed into it.
function openItem(id: string) {
  if (id === current.value) return
  const { name, params } = routeOfItem(id, navCtx.value)
  navigate(name, params)
}

onMounted(() => {
  addEventListener('hashchange', onHash)
  addEventListener('keydown', onSearchKey)
  refresh()
  // Loaded once for every role label (the unit under the logo, the catalog, process administration); a failure leaves
  // the role codes in their place.
  api<RoleCatalogItem[]>('/roles').then((list) => { roleCatalog.value = list }, () => { roleCatalog.value = [] })
})
onBeforeUnmount(() => {
  removeEventListener('hashchange', onHash)
  removeEventListener('keydown', onSearchKey)
})
</script>

<template>
  <TrinhDien v-if="route.name === 'trinhDien' && allowed" />
  <Kiosk v-else-if="route.name === 'laySo'" :key="route.params.ma" :ma="route.params.ma" />
  <Apps v-else-if="route.name === 'home'" :user="user" :nav-context="navCtx" :task-count="tasks.length" :busy="busy" @logout="kc.logout()" />
  <AppShell v-else :bleed="['canvas', 'canvasOpen'].includes(route.name)" :no-header="route.name === 'overview' || route.name === 'truyenThong'" :groups="groups" :current="current" :title="title" :heading="heading" :desc="pageDesc"
    :crumb="crumbOf(route, extra, reviewer)" :busy="busy" :user="user" :unit="unit" :can-start="canStart" :error="error"
    @navigate="openItem" @search="openSearch" @refresh="reloadAll" @create="navigate('catalog')" @logout="kc.logout()">
    <template #topbar-actions>
      <ThongBaoKenhKhach v-if="truyenThongReady && batKenhKhach" />
    </template>
    <PageTabs v-if="(hubTabs?.tabs.length as number) > 1" :tabs="(hubTabs as HubTabs).tabs" :current="route.name" />
    <Overview v-if="route.name === 'overview'" :busy="busy" :hoi-dap="hoiDap.xem" />
    <TroLyNoi v-if="hoiDap.xem && !['canvas', 'canvasOpen'].includes(route.name)" :busy="busy" />
    <Catalog v-if="route.name === 'catalog'" :processes="processes" :loaded="loaded" :roles="roleCatalog" :busy="busy" />
    <!-- Kept alive so a half-filled form survives a visit to another page. -->
    <KeepAlive>
      <NewRequest v-if="route.name === 'start'" :process-key="route.params.key" :processes="processes" :loaded="loaded" :busy="busy" />
    </KeepAlive>
    <MyRequests v-if="route.name === 'mine'" :requests="requests" :busy="busy" />
    <RequestTrack v-if="route.name === 'track'" :id="route.params.id" :busy="busy" :leader="roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')" />
    <HangCho v-if="route.name === 'hangCho' && allowed" :roles="roleCatalog" :busy="busy" />
    <TruyenThong v-if="route.name === 'truyenThong' && allowed" :busy="busy" :roles="roles" />
    <Tasks v-if="route.name === 'tasks'" :tasks="tasks" :handled="handled" :busy="busy" @open-task="openTask" />
    <TaskDetail v-if="route.name === 'task' && task" :task="task" :current-user="user.username" :kenh-khach-quy-trinh="batKenhKhach ? quyTrinhKhach : ''" :busy="busy" @back="toInbox" @done="toInbox" />
    <UiPanel v-if="route.name === 'task' && taskError">
      <UiAlert tone="error">Không mở được {{ t('hoSo') }} này: {{ taskError }}</UiAlert>
      <UiButton variant="primary" class="mt-4" @click="toInbox">Về {{ t('hopViec') }}</UiButton>
    </UiPanel>
    <Documents v-if="route.name === 'docs'" :busy="busy" />
    <Operations v-if="route.name === 'operations' && allowed" :busy="busy" :leader="roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')" />
    <BanDo v-if="route.name === 'lienThong' && loaded && allowed" :quan-tri="lienThong.quanTri" :ban-do="lienThong.banDo !== false" :busy="busy" />
    <Passkey v-if="route.name === 'passkey'" />
    <HopDen v-if="['hopDen', 'hopDenChiTiet'].includes(route.name) && allowed" :seq="route.params.seq" :username="user.username" :busy="busy" />
    <KetNoiAI v-if="route.name === 'ketNoiAI' && connectionAllowed" />
    <XacNhan v-if="route.name === 'xacNhan'" :id="route.params.id" :busy="busy" />
    <BanSao v-if="route.name === 'banSao' && allowed" :busy="busy" />
    <XemTep v-if="route.name === 'xemTep' && allowed" :busy="busy" />
    <ThietBi v-if="route.name === 'thietBi' && allowed" :busy="busy" />
    <QuyChe v-if="route.name === 'quyChe' && allowed" :user-roles="roles" :busy="busy" />
    <BaiHoc v-if="route.name === 'insights' && allowed" :busy="busy" :username="user.username" />
    <Admin v-if="route.name === 'admin' && allowed" :username="user.username" :roles="roleCatalog" :busy="busy" />
    <Canvas v-if="['canvas', 'canvasOpen'].includes(route.name) && allowed" :key="route.params.key ?? 'moi'" :process-key="route.params.key" :describe="route.query['mo-ta']" :draft="route.query.nhap" :server-draft="route.query['ban-nhap']" :focus-field="route.query.muc" :user-roles="roles" :username="user.username" :busy="busy" />
    <Users v-if="route.name === 'users' && allowed" :roles="roleCatalog" :busy="busy" />
    <Units v-if="route.name === 'units' && allowed" :roles="roleCatalog" :busy="busy" />
    <Roles v-if="route.name === 'roles' && allowed" :busy="busy" />
    <SystemStatus v-if="route.name === 'system' && allowed" :user-roles="roles" :busy="busy" />
    <PluginAdmin v-if="route.name === 'plugins' && allowed" :busy="busy" />
    <Settings v-if="route.name === 'settings' && allowed" :busy="busy" :roles="roles" :role-catalog="roleCatalog" @kenh-khach-changed="onKenhKhachChanged" />
  </AppShell>
  <QuickSearch :open="searchOpen" :pages="searchPages" :processes="processes" :requests="requests" :tasks="tasks"
    :handled="handled" :documents="canSeeDocs ? searchDocs : []" :documents-error="searchDocsError"
    @close="searchOpen = false" @navigate="(to) => navigate(to.name, to.params, to.query)" />
</template>
