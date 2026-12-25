<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, nextTick, provide, watch, watchEffect, onMounted, onBeforeUnmount, defineAsyncComponent, type AsyncComponentLoader, type Component } from 'vue'
import { kc, api } from './core/api.ts'
import type { ApiError } from './core/api-error.ts'
import { isDestination } from '../../server/studio/presentation.ts'
import { dateTime, money, personName } from './core/format.ts'
import { RUN, REFRESH, RELOAD, SEEN, NAVIGATE, ROUTE, createRun } from './core/run.ts'
import { newRows, otherRows, sharedList, untilSettled, whileSeen, type SharedList } from './core/shared-list.ts'
import { knownRoute, parseRoute, routeOf, type ParsedRoute, type RouteName, type RouteParamValues, type RouteQuery, type RouteQueryValues } from './core/router.ts'
import { accountLinks, pages, navGroups, canCreate, canReview, dailyBar, shown, pageOf, itemOf, processTitle, routeOfItem, roleLabel, tabsOf, searchItems, type HubTabs, type RoleCatalogItem } from './layout/nav.ts'
import { createPlaces } from './layout/places.ts'
import type { QuickDataInput, QuickDocumentInput } from './ui/quick-search.ts'
import { config, t, T } from './core/terms.ts'
import AppShell from './layout/AppShell.vue'
import PageTabs from './layout/PageTabs.vue'
import ListProblem from './layout/ListProblem.vue'
import QuickSearch from './layout/QuickSearch.vue'
import UiButton from './ui/UiButton.vue'
import UiIconButton from './ui/UiIconButton.vue'
import UiDialog from './ui/UiDialog.vue'
import Home from './features/home/Home.vue'
import Overview from './features/insights/Overview.vue'
import Catalog from './features/requests/Catalog.vue'
import NewRequest from './features/requests/NewRequest.vue'
import { APPLICATIONS, applicationsOf, nounOf } from './features/requests/applications.ts'
import MyRequests from './features/requests/MyRequests.vue'
import RequestTrack from './features/requests/RequestTrack.vue'
import Enrollment from './features/requests/Enrollment.vue'
import Tasks from './features/requests/Tasks.vue'
import HangCho from './features/hang-cho/HangCho.vue'
import { coHang, tongCho } from './features/hang-cho/hang-cho.ts'
import type { HangCho as HangChoData } from '../../server/dich-vu/types.ts'
import type { OtResponse } from './features/ot/thiet-bi.ts'
import TaskPage from './features/requests/TaskPage.vue'
import { caseTitleOf, type TaskDetailView } from './features/requests/task-view.ts'
import DoneNote from './features/requests/DoneNote.vue'
import { passDone } from './features/requests/done.ts'
import { newest, settling, type Handled } from './features/requests/handled.ts'
import { fromWorkbench, inboxRows, processName, readFilter, senderName, waitingCount, type WorkItem } from './features/requests/inbox.ts'
import { keepsUp } from './features/requests/state.ts'
import { closedStep } from './features/requests/step-answers.ts'
import { askAssistant } from './features/tro-ly/ask.ts'
import { sapXep } from './features/tro-ly/lam-giup.ts'
import { forgetForms, keepForms } from './features/requests/keep-forms.ts'
import { unfinished } from './features/requests/start.ts'
import { openTalks } from './features/tro-ly/hoi-thoai.ts'
import Documents from './features/documents/Documents.vue'
import Admin from './features/workflow/Admin.vue'
import Account from './features/account/Account.vue'
import AppWorkspace from './features/workspace/AppWorkspace.vue'
import PageLoading from './layout/PageLoading.vue'

// Fetch specialist tools on first use. A failed chunk must leave a recovery action in the shell.
const loadPage = <T extends Component>(loader: AsyncComponentLoader<T>) => defineAsyncComponent({
  loader, loadingComponent: PageLoading, errorComponent: PageLoading,
})
const People = loadPage(() => import('./features/org/People.vue'))
const Roles = loadPage(() => import('./features/org/Roles.vue'))
const SystemStatus = loadPage(() => import('./features/system/SystemStatus.vue'))
const Plugins = loadPage(() => import('./features/system/Plugins.vue'))
const Settings = loadPage(() => import('./features/org/Settings.vue'))
const DuLieuPhong = loadPage(() => import('./features/ekg/DuLieuPhong.vue'))
const NapTep = loadPage(() => import('./features/ekg/NapTep.vue'))
const XemDuLieu = loadPage(() => import('./features/ekg/XemDuLieu.vue'))
const CauHinhDuLieu = loadPage(() => import('./features/ekg/CauHinhDuLieu.vue'))
const PackInstall = loadPage(() => import('./features/org/PackInstall.vue'))
const BaiHoc = loadPage(() => import('./features/bai-hoc/BaiHoc.vue'))
const HopDen = loadPage(() => import('./features/ekg/HopDen.vue'))
const TraCuu = loadPage(() => import('./features/ban-sao/TraCuu.vue'))
const MucToChuc = loadPage(() => import('./features/ban-sao/MucToChuc.vue'))
const XemTep = loadPage(() => import('./features/ban-sao/XemTep.vue'))
const ThietBi = loadPage(() => import('./features/ot/ThietBi.vue'))
const QuyChe = loadPage(() => import('./features/quy-che/QuyChe.vue'))
const KetNoiAI = loadPage(() => import('./features/integrations/KetNoiAI.vue'))
const XacNhan = loadPage(() => import('./features/mcp/XacNhan.vue'))
const TrinhDien = loadPage(() => import('./features/ban-sao/TrinhDien.vue'))
const Kiosk = loadPage(() => import('./features/dich-vu/Kiosk.vue'))
const Operations = loadPage(() => import('./features/insights/Operations.vue'))
const CustomerHistory = loadPage(() => import('./features/requests/CustomerHistory.vue'))
const Registers = loadPage(() => import('./features/registers/Registers.vue'))
const RegisterPage = loadPage(() => import('./features/registers/RegisterPage.vue'))
const RegisterNew = loadPage(() => import('./features/registers/RegisterNew.vue'))
const RegisterImport = loadPage(() => import('./features/registers/RegisterImport.vue'))
// Vue Flow and dagre load only when the canvas opens.
const Canvas = loadPage(() => import('./features/canvas/Canvas.vue'))
import TroLy from './features/tro-ly/TroLy.vue'

import type { DocumentPermissionResponse } from '../../server/documents/types.ts'
import type { HoiDapQuyenResponse, LienThongCuaToiResponse, LienThongQuyenResponse } from '../../server/ekg/types.ts'
import type { AppsResponse } from '../../server/integrations/types.ts'
import type { ToldCase, WorkspaceSummary } from '../../server/workspaces/types.ts'
import type { Notice } from '../../server/registers/automation.ts'
import type { Summary } from '../../server/registers/model.ts'
import type { ProcessCatalogItem, RequestsResponse } from '../../server/requests/types.ts'
import type { FormFieldView } from './features/requests/Fields.vue'

type AppProcess = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
type LienThongQuyen = Partial<Pick<LienThongQuyenResponse, 'banDo' | 'taoSo'>> & Pick<LienThongQuyenResponse, 'xem' | 'quanTri'>
type HoiDapQuyen = Pick<HoiDapQuyenResponse, 'xem'>
type IssuingQuyen = DocumentPermissionResponse

type TokenClaims = NonNullable<typeof kc.tokenParsed> & { family_name?: string; given_name?: string; name?: string; preferred_username: string }
const me = kc.tokenParsed! as TokenClaims
const roles = me.realm_access?.roles ?? []
keepForms((() => { try { return sessionStorage } catch { return null } })(), me.sub)
openTalks((() => { try { return localStorage } catch { return null } })(), me.preferred_username)
// Signing out empties the forms of this browser, so a half-filled one is asked about first.
const leaving = ref(false)
const logout = () => (unfinished().length ? leaving.value = true : signOut())
function signOut() {
  forgetForms()
  kc.logout()
}
const error = ref('')
const busy = ref('')
const reloads = ref(0)

// The shared lists, each with its own state (core/shared-list.ts). A brief error keeps the last answer, so it does not throw the person off
// a page (the map, the counter) that the answer opened.
const processes = sharedList(() => api<AppProcess[]>('/processes'), [])
// The newest requests; "Xem cũ hơn" asks for a longer list, so reading it again keeps what is on screen.
const REQUESTS = 50, REQUESTS_MAX = 500
const asked = ref(REQUESTS)
const requests = sharedList(() => api<RequestsResponse>(asked.value > REQUESTS ? `/requests?limit=${asked.value}` : '/requests'), [])
const olderRequests = () => { asked.value += REQUESTS; return run('Đang tải…', () => requests.load()) }
const tasks = sharedList(() => api<WorkItem[]>('/tasks'), [])
let keepOlder = false
const handled: SharedList<Handled> = sharedList(() => { const keep = keepOlder; return api<Handled>('/handled').then((first) => (keep ? newest(handled.value, first) : first)) }, { rows: [], total: 0, next: null })
const peekHandled = () => { keepOlder = true; handled.peek(); keepOlder = false }
const insightProcesses = sharedList(() => api<Record<string, unknown>[]>('/insights/processes'), [])
const lienThong = sharedList(() => api<LienThongQuyen>('/lien-thong/quyen'), { xem: false, quanTri: false, taoSo: false })
// Not allowed to see any is the same as having none.
const apps = sharedList(() => api<WorkspaceSummary[]>('/workspaces').then((list) => Array.isArray(list) ? list : [], (e: ApiError) => { if ([403, 404].includes(e?.status)) return []; throw e }), [])
// The places outside the workspace (apps.json): the account, the outside assistant, Chat.
const portal = sharedList(() => api<AppsResponse>('/apps').then((r) => r?.apps ?? []), [])
const hangCho = sharedList(() => api<HangChoData>('/hang-cho'), { nhom: [], dangGoi: null, cho: [] })
const hoiDap = sharedList(() => api<HoiDapQuyen>('/hoi-dap/quyen'), { xem: false })
// Whether the user gets the Văn bản page: Ban Giám đốc or a group that issued papers.
const issuing = sharedList(() => api<IssuingQuyen>('/documents/quyen'), { capPhat: false })
const leads = roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')
// Whether any device sends readings: only then is there a page about them.
const devices = sharedList(() => api<OtResponse>('/thiet-bi').then((r) => r.coSoLieu), false)
// The register rows that are due and wait for a group of this person.
const dues = sharedList(() => api<Notice[]>('/registers/notices'), [])
// Results a group of this person is told of, until they are read.
const told = sharedList(() => api<ToldCase[]>('/told'), [])
const lists = [processes, requests, tasks, handled, insightProcesses, lienThong, hoiDap, issuing, hangCho, apps, portal, dues, told, ...leads ? [devices] : []]
const roleCatalog = ref<RoleCatalogItem[] | null>(null)
const searchOpen = ref(false)
const searchDocs = ref<QuickDocumentInput[] | null>(null)
const searchDocsError = ref(false)
const searchData = ref<QuickDataInput[] | null>(null) // the registers this person opens and the files of their unit, by name
const canSeeDocs = computed(() => roles.includes('ban-giam-doc') || issuing.value.capPhat)

const run = createRun({ busy, error })
provide(RUN, run)
provide(RELOAD, reloads)

const refresh = () => run('Đang tải…', () => Promise.all(lists.map((list) => list.load())))
provide(REFRESH, refresh)
provide(SEEN, keepsUp(() => requests.value, refresh))
const applications = computed(() => applicationsOf(processes.value, tasks.value, apps.value))
provide(APPLICATIONS, applications)
// The next page of what this person handled, after the ones on screen. "Làm mới" starts again from the first.
async function olderHandled(size = '') {
  const { rows, next } = handled.value
  const found = await api<Handled>(`/handled?offset=${next}${size}`)
  const known = new Set(rows.map((r) => r.processInstanceId))
  const all = [...rows, ...found.rows.filter((r) => !known.has(r.processInstanceId))]
  handled.value = { rows: all, total: found.next === null ? all.length : found.total, next: found.next }
}
const moreHandled = () => run('Đang tải…', () => olderHandled())
// All of them, for a search or a filter in that list; quietly, so the person can go on typing.
const handledRest = ref<'' | 'reading' | 'failed'>('')
async function allHandled() {
  if (handledRest.value === 'reading') return
  handledRest.value = 'reading'
  try {
    while (handled.value.next !== null && route.value.name === 'tasks') await olderHandled('&limit=100')
    handledRest.value = ''
  } catch { handledRest.value = 'failed' }
}

async function loadSearchDocs() {
  searchDocsError.value = false
  try {
    searchDocs.value = await api<QuickDocumentInput[]>('/documents')
  } catch {
    searchDocs.value = []
    searchDocsError.value = true
  }
}

// A list that cannot be read adds nothing, and is asked for again the next time.
async function loadSearchData() {
  const [books, files] = await Promise.all([
    api<Summary[]>('/registers').then((all) => all.filter((b) => !b.retired).map((b): QuickDataInput => ({ name: b.name, sub: 'Sổ dữ liệu', to: { name: 'register', params: { id: b.id }, query: {} } })), () => null),
    lienThong.value.xem ? api<LienThongCuaToiResponse>('/lien-thong/cua-toi').then((r) => r.nguon.map((n): QuickDataInput => ({ name: n.ten, sub: `Dữ liệu của ${n.phongBan}`, to: n.xemDuoc ? { name: 'xemDuLieu', params: { slug: n.slug }, query: {} } : { name: 'lienThong', params: {}, query: {} } })), () => null) : [],
  ])
  searchData.value = books && files && [...files, ...books]
}

function openSearch() {
  searchOpen.value = true
  if (searchData.value === null) loadSearchData()
  if (searchDocs.value === null) loadSearchDocs()
}

function onSearchKey(event: KeyboardEvent) {
  if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
    event.preventDefault()
    openSearch()
  }
}

// Every role label (the unit under the logo, the catalog, process administration) and the choices of the user form. A failure keeps
// what is known; at the start that is nothing, and the role codes stand in their place.
const loadRoles = () => api<RoleCatalogItem[]>('/roles').then((list) => { roleCatalog.value = list }, () => { roleCatalog.value ??= [] })

// "Làm mới" also reloads the data a screen loads by itself (documents, insights, process list).
async function reloadAll() {
  searchDocs.value = null
  searchData.value = null
  searchDocsError.value = false
  await Promise.all([refresh(), loadRoles()])
  if (searchOpen.value) { loadSearchDocs(); loadSearchData() }
  reloads.value++
}

// The page lives in location.hash, so a reload keeps it and Back returns to the previous page. An address that names no
// page shows Trang chính under its own address (#/), which says so; replace() leaves no history entry to come Back to.
const notice = ref('')
const goHome = (why: string) => { notice.value = why; location.replace(routeOf('home')) }
const toKnown = () => { if (!knownRoute(location.hash)) goHome('Không tìm thấy trang này. Đây là trang chính của bạn.') }
toKnown()
const route = ref(parseRoute(location.hash))
const shell = ref<InstanceType<typeof AppShell> | null>(null)
const places = createPlaces()
const APP_ROUTES = ['app', 'appPage', 'appCase']
const REGISTER_ROUTES = ['register', 'registerRow']
let here = location.hash
const onHash = () => {
  toKnown()
  const next = parseRoute(location.hash), before = route.value, from = here
  here = location.hash
  // An application keeps the reader's place among its own pages (AppWorkspace.vue).
  // A row opens beside its register, which stays where it is.
  const moved = !samePage(next, before) && !(APP_ROUTES.includes(next.name) && APP_ROUTES.includes(before.name) && next.params.key === before.params.key)
    && !(REGISTER_ROUTES.includes(next.name) && REGISTER_ROUTES.includes(before.name) && next.params.id === before.params.id)
  if (!samePage(next, before)) passDone()
  if (moved) {
    places.leave(from)
    tasks.showNews()
  }
  route.value = next
  if (moved) nextTick(() => places.arrive(here, () => shell.value?.focusHeading(), next.name === 'start'))
  else places.stay()
}
provide(ROUTE, route)
// Applications of the earlier Studio this person may start. Their screen exists only when there is one, or to explain a link
// that no longer opens.
const studioCount = ref(0)
const studioKnown = ref(false)
const reception = computed(() => studioCount.value > 0 || !!route.value.query.ghiDanh)
// Asked again on the way to a page that shows them: one may have been published since.
watch([reloads, () => ['tasks', 'catalog'].includes(route.value.name)], async (_, __, cleanup) => {
  let current = true
  cleanup(() => { current = false })
  const forms = await api<unknown[]>('/studio').catch(() => [])
  if (current && Array.isArray(forms)) studioCount.value = forms.length
  studioKnown.value = true
}, { immediate: true })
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
watch(route, (now, before) => {
  if (samePage(now, before)) return
  error.value = ''
  if (before.name === 'home') notice.value = ''
})

// The inbox filters a task was opened from, so "Quay lại" and a decision return to the same list.
const inboxQuery = ref(route.value.name === 'tasks' ? route.value.query : {})
// The filter and the page of one's own requests, for the way back from one of them.
const mineQuery = ref<RouteQuery>({})
// The filters of "Theo dõi tiến độ", for the way back from a case opened there.
const watchedQuery = ref<RouteQuery>({})
// Keep free text out of the URL and discard it when leaving the inbox journey.
const inboxSearch = ref('')
watch(route, (r) => {
  if (r.name === 'mine') mineQuery.value = r.query
  if (r.name === 'operations') watchedQuery.value = r.query
  if (r.name === 'tasks') inboxQuery.value = r.query
  else if (r.name !== 'task' && r.query.ve !== 'tasks') inboxSearch.value = ''
})
const toInbox = () => {
  const { tu } = route.value.query
  // Why a step closed is told on the inbox.
  if (route.value.name === 'task' && !closedStep.value) {
    if (tu === 'home') return navigate(tu)
    if (tu === 'operations') return navigate(tu, {}, watchedQuery.value)
  }
  navigate('tasks', {}, inboxQuery.value)
}

function onCompleted(destination?: unknown) {
  if (!isDestination(destination)) return toInbox()
  const list = destination !== 'catalog'
  location.replace(routeOf(list ? 'tasks' : destination, {}, destination === 'workbench' ? { 'quy-trinh': task.value?.processKey } : list ? inboxQuery.value : {}))
  onHash()
}

function toRequest(id: string) {
  location.replace(routeOf('track', { id }, { tu: route.value.query.tu ?? 'tasks' }))
  onHash()
}

// The step at #/viec/:id (TaskPage.vue reads it), its row in the inbox, and the cases around it in the order of the list it came from.
const task = ref<TaskDetailView | null>(null)
const taskId = computed(() => (route.value.name === 'task' ? route.value.params.id! : ''))
const taskRow = computed(() => tasks.value.find((row) => row.id === taskId.value))
const openTask = computed(() => (taskId.value && task.value?.id === taskId.value ? task.value : null))
const taskTitle = computed(() => (openTask.value ? caseTitleOf(openTask.value, taskRow.value as { title: string } | undefined) : taskRow.value ? taskRow.value.title || taskRow.value.name : ''))
const taskDesc = computed(() => {
  const row = openTask.value ?? taskRow.value
  if (!row) return ''
  return [...new Set([row.ownRequest ? 'Bạn gửi' : row.initiator && row.mode !== 'supplement' ? `${senderName(row)} gửi` : '', row.process ? processName(row) : '', row.name, taskRow.value?.createTime ? `đến ${dateTime(taskRow.value.createTime)}` : ''])].filter((x) => x && x !== taskTitle.value).join(' · ')
})
const queue = computed(() => {
  const mine = inboxRows(tasks.value, readFilter(inboxQuery.value), inboxSearch.value, sapXep.value?.ids)
  return !taskId.value || mine.some((row) => row.id === taskId.value) ? mine : inboxRows(tasks.value, {}, '', sapXep.value?.ids)
})
const place = computed(() => queue.value.findIndex((row) => row.id === taskId.value))
const hrefOf = (row: WorkItem | undefined) => {
  const { tu } = route.value.query
  return row && routeOf('task', { id: row.id }, { tu: tu === 'home' ? tu : undefined })
}
// Once this one is done, the next is the one that waits longest: the first of the list, also when it was passed over before.
const nextTask = computed(() => queue.value.find((row) => row.id !== taskId.value))

// A page left open learns of new work by itself. Rows a person may be reading are not moved: the button above them does that.
const quietly = () => {
  if (busy.value) return
  tasks.peek((shown, next) => ['home', 'tasks'].includes(route.value.name) && otherRows(shown, next))
  requests.peek()
  peekHandled()
  apps.peek()
  dues.peek()
  told.peek()
}
// Right after sending, the system still works on the request: the list follows until a person has it.
watch(() => route.value.name === 'mine', (open, _, cleanup) => { if (open) cleanup(untilSettled(() => { requests.peek() }, () => requests.value.some((r) => r.running))) }, { immediate: true })
// The same after a decision, wherever the person went: what they just did is told on every page they may land on, and in the quick search.
watch(() => settling(handled.value.rows), (moving, _, cleanup) => { if (moving) cleanup(untilSettled(peekHandled, () => true)) })
// A new application is in the menu: its form must be there too.
watch(() => apps.value.map((a) => a.key).sort().join(), () => { if (processes.loaded) processes.peek() })
const newWork = computed(() => (tasks.news && ['home', 'tasks'].includes(route.value.name) ? newRows(tasks.value, tasks.news) : null))
function showNews() {
  tasks.showNews()
  shell.value?.focusHeading()
}

const reviewer = computed(() => canReview(roles, roleCatalog.value))
const uploads = ref(false) // the person may put files of a unit in (DuLieuPhong.vue asks)
const createsRegisters = computed(() => roles.includes('quan-tri-quy-trinh') || !!lienThong.value.taoSo) // the head of a unit too
// Who opens a new kind of request for this person, as the assistant says it (hoiAi of server/ekg/duong-tat.ts); the administrator does it.
const contact = computed(() => roles.includes('quan-tri-quy-trinh') || !lienThong.loaded && !lienThong.failed ? undefined : lienThong.value.taoSo ? `Quản trị ${t('quyTrinh')}` : `trưởng ${t('donVi')} của bạn`)
const hasRegisters = ref(roles.includes('quan-tri-quy-trinh'))
const registersKnown = ref(hasRegisters.value)
const navCtx = computed(() => ({ roles, studioCount: studioCount.value, apps: apps.value, registers: hasRegisters.value || createsRegisters.value, reviewer: reviewer.value, mcp: portal.value.some((a) => a.id === 'mcp'), taskCount: waitingCount(tasks.news ?? tasks.value, dues.value), hasInsights: insightProcesses.value.length > 0, processes: processes.value, processesFailed: !!processes.failed, lienThong: lienThong.value.xem, hangCho: coHang(hangCho.value) ? tongCho(hangCho.value) : undefined, capPhat: issuing.value.capPhat, thietBi: devices.value }))
// Pages the user may not open lead to Trang chính, which says so;
// replace() leaves no history entry to come Back to. The same rules as the sidebar (nav.ts shown).
const allowed = computed(() => {
  if (route.value.name === 'admin') return roles.includes('quan-tri-quy-trinh')
  if (['users', 'units', 'roles', 'system', 'plugins', 'cauHinhDuLieu'].includes(route.value.name)) return roles.includes('quan-tri-he-thong')
  if (['settings', 'setup'].includes(route.value.name)) return shown(route.value.name, navCtx.value)
  if (['canvas', 'canvasOpen'].includes(route.value.name)) return roles.includes('quan-tri-quy-trinh')
  if (route.value.name === 'operations') return roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh') || !insightProcesses.loaded || insightProcesses.value.length > 0
  if (route.value.name === 'insights') return roles.includes('quan-tri-quy-trinh') || !insightProcesses.loaded || insightProcesses.value.length > 0
  if (['lienThong', 'napTep', 'xemDuLieu'].includes(route.value.name)) return !lienThong.loaded || lienThong.value.xem
  // shortcut: an internal called step shows the page only while a task waits; list declared groups for internal processes too when one needs an always-on counter.
  if (route.value.name === 'hangCho') return !hangCho.loaded || coHang(hangCho.value)
  if (['banSao', 'mucToChuc', 'xemTep', 'trinhDien', 'quyChe'].includes(route.value.name)) return roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')
  // The device page reads with the service token behind the twin's guard (server/ot/routes.ts).
  if (route.value.name === 'thietBi') return leads
  // A record is open to any signed-in user; the server answers 404 unless they decided it, lead, or administer its process.
  if (route.value.name === 'hopDen') return roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')
  if (route.value.name === 'overview') return shown('overview', navCtx.value)
  if (route.value.name === 'docs') return !issuing.loaded || canSeeDocs.value
  if (route.value.name === 'ketNoiAI') return !portal.loaded || navCtx.value.mcp
  return true
})
watch(allowed, (ok) => { if (!ok) goHome('Tài khoản của bạn không mở được trang đó. Đây là trang chính của bạn.') }, { immediate: true })
// Pages folded into others keep their old addresses: Bài học is the "Lý do hay bị trả lại" tab, Theo ngày the past day of Tra cứu tổ
// chức (the day kept), Việc theo quy trình the task list narrowed to that process, Hỏi đáp the box on Tổng quan, Tác động thay đổi the deploy confirm and the process list's dialog.
const MOVED: Partial<Record<RouteName, (q: RouteQuery) => string>> = { thayDoi: () => routeOf('admin'), baiHoc: () => routeOf('insights'), theoNgay: (q) => routeOf('banSao', {}, q.ngay ? { ngay: q.ngay } : {}), hoiDap: () => routeOf('overview'),
  workbench: (q) => { const to = fromWorkbench(q); return routeOf(to.name, to.params, to.query) } }
watch(() => route.value.name, (name) => { if (MOVED[name]) location.replace(MOVED[name]!(route.value.query ?? {})) }, { immediate: true })
// A card or an answer names one thing by the query of the page it used to be on: an item of the organization, a file that needs a new version.
watch(route, ({ name, query: { nut, muc, nguon } }) => {
  if (name === 'banSao' && nut) location.replace(routeOf('mucToChuc', { key: nut }))
  if (name === 'lienThong' && muc === 'cua-toi' && nguon) location.replace(routeOf('napTep', {}, { nguon }))
}, { immediate: true })

// The words of an open application come from the application itself.
const inApp = computed(() => APP_ROUTES.includes(route.value.name))
const appTitle = ref({ app: '', page: '' })
const nextCase = ref<string>() // after a finished step
const appName = computed(() => inApp.value ? apps.value.find((a) => a.key === route.value.params.key)?.name || appTitle.value.app : '')
watch(() => route.value.params.key, () => { appTitle.value = { app: '', page: '' } })
const page = computed(() => pages()[pageOf(route.value)])
// A request is headed by its own name: from the list at once, then as its page read it.
const tracked = ref<{ id: string; title: string; about: string; processKey?: string | null } | null>(null)
const request = computed(() => {
  const { name, params: { id } } = route.value
  if (name !== 'track') return undefined
  if (tracked.value?.id === id) return tracked.value
  const row = requests.value.find((r) => r.process_instance_id === id)
  return { title: row?.title || row?.process || page.value.title, about: '' }
})
// A request of an application has its page there, for its sender as for everybody else; replace() keeps Back working.
watch([route, applications, requests, tracked], () => {
  const { name, params: { id }, query: { tu, mot } } = route.value
  if (name !== 'track') return
  const key = requests.value.find((r) => r.process_instance_id === id)?.process_key ?? (tracked.value?.id === id ? tracked.value!.processKey : undefined)
  if (!key || !applications.value.get(key)?.open) return
  location.replace(routeOf('appCase', { key, id }, { ve: mot ? 'tasks' : tu ?? 'mine' }))
  onHash()
}, { immediate: true })
const simplePages = new Set<RouteName>(['tasks', 'start', 'mine', 'track', 'docs', 'hangCho', 'operations', 'account'])
const pageDesc = computed(() => route.value.name === 'task' ? taskDesc.value : request.value ? request.value.about : simplePages.has(route.value.name) || route.value.name === 'hopDenChiTiet' ? '' : page.value.desc)
const started = computed(() => (route.value.name === 'start' ? processes.value.find((p) => p.key === route.value.params.key) : undefined))
const extra = computed(() => appName.value ? [appName.value, appTitle.value.page].filter(Boolean).join(' / ') : (request.value ? request.value.title : route.value.name === 'task' ? taskTitle.value : started.value && processTitle(started.value)))
// On a hub page the heading is the hub's, the description stays the tab page's own.
const hubTabs = computed(() => tabsOf(route.value.name, navCtx.value))
const heading = computed(() => {
  if (route.value.name === 'home') return `Chào ${user.name}`
  if (appName.value) return appName.value
  if (started.value) return processTitle(started.value)
  if (route.value.name === 'hopDenChiTiet') return 'Quyết định đã ghi'
  if (request.value) return request.value.title
  if (taskTitle.value) return taskTitle.value
  return hubTabs.value?.title ?? page.value.title
})
const title = computed(() => (route.value.name === 'home' && page.value.title) || (appName.value && [appTitle.value.page, appName.value].filter(Boolean).join(' · ')) || (extra.value ?? heading.value))
watchEffect(() => { document.title = `${title.value} · ${config.value.orgName || 'PlacetFlow'}` })

const groups = computed(() => navGroups(navCtx.value))
const links = computed(() => accountLinks(portal.value))
// The way back of a page below the first level: where it was opened from, by its name.
const back = computed(() => {
  const { name, params: { key }, query: { tu, mot, ve } } = route.value
  const to = (id: 'home' | 'mine' | 'tasks' | 'catalog' | 'hopDen' | 'operations' | 'banSao' | 'settings', query: RouteQuery = {}) => ({ label: pages()[id].title, href: routeOf(id, {}, query) })
  if (name === 'task') return tu === 'home' ? to('home') : tu === 'operations' ? to('operations', watchedQuery.value) : to('tasks', inboxQuery.value)
  if ((name === 'start' && mot === key) || (name === 'track' && mot)) return { label: T('hopViec'), href: routeOf('tasks', {}, { 'quy-trinh': mot }) }
  if (name === 'start') return to(tu === 'home' ? 'home' : 'catalog')
  if (name === 'track') return tu === 'tasks' ? to('tasks', inboxQuery.value) : tu === 'home' ? to('home') : tu === 'operations' ? to('operations', watchedQuery.value) : to('mine', mineQuery.value)
  if (name === 'hopDenChiTiet') return to('hopDen')
  if (name === 'xemTep') return to('banSao')
  if (name === 'setup') return to('settings')
  // ?ve=: the page outside its application that a case was opened from.
  if (name === 'appCase') return ve === 'home' ? to('home') : ve === 'mine' ? to('mine', mineQuery.value) : ve === 'tasks' ? to('tasks', inboxQuery.value) : ve === 'operations' ? to('operations', watchedQuery.value) : undefined
  return undefined
})
// shortcut: chỉ tìm trên dữ liệu BFF đã trả cho chính người đang xem (các trang trên thanh bên, quy trình được gửi,
// đề nghị của mình, việc của mình, văn bản đã cấp); không mở rộng sang hồ sơ của người khác.
// The assistant, on every page of the shell but the canvas, which needs the whole screen. Its button is in the top bar.
const hasAssistant = computed(() => hoiDap.value.xem && !['canvas', 'canvasOpen', 'trinhDien', 'laySo'].includes(route.value.name))
const assistantOpen = ref(false)
const assistantUnread = ref(false)
const searchPages = computed(() => [...searchItems(navCtx.value), ...links.value.filter((l) => l.external).map((l) => ({ id: `link:${l.id}`, title: l.label, sub: 'Mở thẻ mới' })), { id: 'logout', title: 'Đăng xuất' }])
function openFound(to: { name: string; params: Record<string, string>; query: Record<string, string> }) {
  const link = links.value.find((l) => to.name === `link:${l.id}`)
  if (link) window.open(link.href, '_blank', 'noopener')
  else if (to.name === 'logout') logout()
  else if (to.name === 'verify') window.open(`/v/${to.params.id}`, '_blank', 'noopener')
  else if (to.name.startsWith('app:')) openItem(to.name)
  else navigate(to.name, to.params, to.query)
}
const current = computed(() => itemOf(route.value))
const user = { name: personName(me), username: me.preferred_username }
// Everything that decides which entries the menu has. Shown before that, they would jump under the pointer; a list that never answers
// does not keep the menu away for ever.
const menuLists = [processes, insightProcesses, lienThong, issuing, hangCho, apps, ...leads ? [devices] : []]
const menuReady = ref(false)
watch(() => registersKnown.value && studioKnown.value && roleCatalog.value !== null && menuLists.every((l) => l.loaded || l.failed), (known) => { if (known) menuReady.value = true }, { immediate: true })
let menuLate: ReturnType<typeof setTimeout> | undefined
const unit = computed(() => roleLabel(roles, roleCatalog.value))
// A click on the item already lit does nothing: "Việc cần làm" with a task open keeps the task and what was typed into it.
// From one's own request the item leads to the list (a supplement half written is kept). An application's own item leads back to its first page, and the canvas to the list it was opened from (its draft is kept).
function openItem(id: string) {
  if (id === current.value && !['track', 'appPage', 'appCase', 'canvas', 'canvasOpen'].includes(route.value.name)) return
  const { name, params } = routeOfItem(id, navCtx.value)
  navigate(name, params)
}

let stopWatching = () => {}
onMounted(() => {
  addEventListener('hashchange', onHash)
  addEventListener('keydown', onSearchKey)
  refresh()
  stopWatching = whileSeen(quietly)
  if (!hasRegisters.value) api<unknown[]>('/registers').then(list => { hasRegisters.value = list.length > 0 }, () => {}).then(() => { registersKnown.value = true })
  menuLate = setTimeout(() => { menuReady.value = true }, 8000)
  loadRoles()
})
onBeforeUnmount(() => {
  stopWatching()
  clearTimeout(menuLate)
  removeEventListener('hashchange', onHash)
  removeEventListener('keydown', onSearchKey)
})
</script>

<template>
  <TrinhDien v-if="route.name === 'trinhDien' && allowed" />
  <Kiosk v-else-if="route.name === 'laySo'" :key="route.params.ma" :ma="route.params.ma" />
  <AppShell v-else ref="shell" :bleed="['canvas', 'canvasOpen'].includes(route.name)" :own-header="inApp || route.name.startsWith('register') || ['napTep', 'xemDuLieu', 'mucToChuc', 'users', 'units', 'roles', 'system', 'plugins'].includes(route.name)" :groups="groups" :current="current" :title="title" :heading="heading" :desc="pageDesc" :back="back"
    :busy="busy" :user="user" :unit="unit" :can-create="canCreate(navCtx)" :links="links" :daily="menuReady ? dailyBar(navCtx) : []" :ready="menuReady" :assistant="hasAssistant ? assistantOpen : undefined" :unread="assistantUnread" :error="error"
    @navigate="openItem" @search="openSearch" @refresh="reloadAll" @assistant="assistantOpen = !assistantOpen" @logout="logout">
    <template v-if="['home', 'mine'].includes(route.name) && canCreate(navCtx)" #page-actions><UiButton id="create" variant="primary" icon="plus" :href="routeOf('catalog')">Tạo {{ t('deNghi') }}</UiButton></template>
    <template v-else-if="route.name === 'lienThong' && uploads" #page-actions><UiButton id="tai-tep" variant="primary" icon="upload" :href="routeOf('napTep')">Tải tệp lên</UiButton></template>
    <template v-else-if="route.name === 'task' && (openTask?.amount || place >= 0 && queue.length > 1)" #page-actions>
      <b v-if="openTask?.amount" id="so-tien" class="mr-3 font-display text-page font-bold tabular-nums">{{ money(openTask.amount) }}</b>
      <nav v-if="place >= 0 && queue.length > 1" id="chuyen-viec" aria-label="Chuyển việc" class="flex items-center justify-end gap-1">
        <span class="text-small text-steel tabular-nums">Việc {{ place + 1 }}/{{ queue.length }}</span>
        <UiIconButton icon="chevron-left" label="Việc trước" :disabled="!place" :href="hrefOf(queue[place - 1]) ?? ''" />
        <UiIconButton icon="chevron-right" label="Việc sau" :disabled="place === queue.length - 1" :href="hrefOf(queue[place + 1]) ?? ''" />
      </nav>
    </template>
    <!-- Over the page, not in it: it comes while somebody reads. -->
    <div role="status" class="sticky top-below-topbar z-20 flex h-0 justify-end" :class="route.name === 'tasks' && '-mt-11 mb-11'"><UiButton v-if="newWork !== null" id="viec-moi" size="sm" icon="refresh-cw" class="shadow-overlay" @click="showNews">{{ newWork ? `${newWork} việc mới` : 'Danh sách vừa thay đổi' }}</UiButton></div>
    <DoneNote v-if="route.name !== 'task'" :next="inApp ? nextCase : hrefOf(nextTask)" :handled="handled.value.rows" />
    <Home v-if="route.name === 'home'" :context="navCtx" :tasks="tasks" :requests="requests" :processes="processes" :apps="apps" :dues="dues" :told="told" :notice="notice" :busy="busy" />
    <PageTabs v-if="(hubTabs?.tabs.length as number) > 1" :tabs="(hubTabs as HubTabs).tabs" :current="route.name" />
    <Overview v-if="route.name === 'overview'" :leader="roles.includes('ban-giam-doc')" :apps="apps.value" :tasks="tasks" :dues="dues" :busy="busy" :hoi-dap="hoiDap.value.xem" />
    <Enrollment v-if="reception && route.name === 'catalog'" :key="route.name" @available="studioCount = $event" />
    <Catalog v-if="route.name === 'catalog'" :contact="contact" :studio-count="studioCount" :processes="processes.value" :loaded="processes.loaded" :failed="processes.failed" :busy="busy" />
    <!-- Kept alive so a half-filled form survives a visit to another page. -->
    <KeepAlive>
      <NewRequest v-if="route.name === 'start'" :process-key="route.params.key" :from-workflow="route.query.mot === route.params.key" :origin="route.query.tu" :processes="processes.value" :loaded="processes.loaded" :failed="processes.failed" :busy="busy" />
    </KeepAlive>
    <MyRequests v-if="route.name === 'mine' && !route.query.dangKy" :requests="requests.value" :processes="processes.value" :more="requests.value.length >= asked && asked < REQUESTS_MAX" :loaded="requests.loaded" :failed="requests.failed" :busy="busy" @more="olderRequests" />
    <CustomerHistory v-if="route.name === 'mine'" />
    <RequestTrack :processes="processes.value" :process-key="requests.value.find((r) => r.process_instance_id === route.params.id)?.process_key" :workflow="route.query.mot" :origin="route.query.tu" v-if="route.name === 'track'" :key="route.params.id" @title="tracked = $event" :id="route.params.id" :busy="busy" :leader="roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')" />
    <HangCho v-if="route.name === 'hangCho' && allowed" :roles="roleCatalog" :busy="busy" @line="hangCho.value = $event" />
    <AppWorkspace v-if="inApp" :processes="processes.value" :apps="apps.value" :loaded="processes.loaded" :processes-failed="processes.failed" :busy="busy" :error="error" :origin="back" @title="appTitle = $event" @next="nextCase = $event" />
    <Tasks v-if="route.name === 'tasks'" v-model:query="inboxSearch" :dues="dues" :tasks="tasks.value" :handled="handled.value.rows" :handled-total="handled.value.total" :handled-more="handled.value.next !== null" :handled-failed="handled.failed" :loaded="tasks.loaded" :failed="tasks.failed" :busy="busy" :handled-rest="handledRest" @more-handled="moreHandled" @all-handled="allHandled" />
    <Enrollment v-if="reception && route.name === 'tasks' && !route.query.xem" :key="route.name" @available="studioCount = $event" />
    <TaskPage v-if="route.name === 'task'" :id="taskId" v-model:task="task" :title="taskRow?.title" :next="hrefOf(nextTask)" :busy="busy" @back="toInbox" @done="onCompleted" @request="toRequest" />
    <Documents v-if="route.name === 'docs'" :all="roles.includes('ban-giam-doc')" :busy="busy" />
    <Operations v-if="route.name === 'operations' && allowed" :apps="apps.value" :busy="busy" :leader="roles.includes('ban-giam-doc') || roles.includes('quan-tri-quy-trinh')" />
    <ListProblem v-if="['lienThong', 'napTep', 'xemDuLieu'].includes(route.name) && !lienThong.loaded && lienThong.failed" what="trang này" :failed="lienThong.failed" :busy="busy" />
    <DuLieuPhong v-if="route.name === 'lienThong' && lienThong.loaded && allowed" :quan-tri="lienThong.value.quanTri" :ban-do="lienThong.value.banDo !== false" :tao-so="createsRegisters" @uploads="uploads = $event" />
    <NapTep v-if="route.name === 'napTep' && lienThong.loaded && allowed" :key="route.query.nguon" :nguon="route.query.nguon" :tao-so="createsRegisters" />
    <XemDuLieu v-if="route.name === 'xemDuLieu' && lienThong.loaded && allowed" :key="route.params.slug" :slug="route.params.slug" :phan-mem="route.query.tu === 'phan-mem'" />
    <CauHinhDuLieu v-if="route.name === 'cauHinhDuLieu' && allowed" :busy="busy" />
    <Account v-if="route.name === 'account'" />
    <HopDen v-if="['hopDen', 'hopDenChiTiet'].includes(route.name) && allowed" :seq="route.params.seq" :username="user.username" :busy="busy" />
    <ListProblem v-if="route.name === 'ketNoiAI' && !portal.loaded && portal.failed" what="trang này" :failed="portal.failed" :busy="busy" />
    <KetNoiAI v-if="route.name === 'ketNoiAI' && portal.loaded && allowed" :admin="roles.includes('quan-tri-he-thong')" />
    <XacNhan v-if="route.name === 'xacNhan'" :id="route.params.id" :busy="busy" />
    <TraCuu v-if="route.name === 'banSao' && allowed && !route.query.nut" />
    <MucToChuc v-if="route.name === 'mucToChuc' && allowed" :key="route.params.key" :id="route.params.key" />
    <XemTep v-if="route.name === 'xemTep' && allowed" :busy="busy" />
    <ThietBi v-if="route.name === 'thietBi' && allowed" />
    <QuyChe v-if="route.name === 'quyChe' && allowed" :user-roles="roles" :busy="busy" />
    <BaiHoc v-if="route.name === 'insights' && allowed" :busy="busy" :username="user.username" />
    <Registers v-if="route.name === 'registers'" :admin="roles.includes('quan-tri-quy-trinh')" :create="createsRegisters" :dues="dues.value" />
    <RegisterNew v-if="route.name === 'registerNew' && (createsRegisters || lienThong.loaded || lienThong.failed)" :admin="createsRegisters" :roles="roleCatalog ?? []" />
    <RegisterPage v-if="REGISTER_ROUTES.includes(route.name)" :key="route.params.id" :id="route.params.id" :row="route.params.row" :roles="roleCatalog ?? []" :own="roles" :dues="dues.value" />
    <RegisterImport v-if="route.name === 'registerImport'" :key="route.params.id" :id="route.params.id" />
    <Admin v-if="route.name === 'admin' && allowed" :username="user.username" :busy="busy" />
    <Canvas v-if="['canvas', 'canvasOpen'].includes(route.name) && allowed" :key="route.params.key ?? route.query['ung-dung'] ?? 'moi'" :process-key="route.params.key" :app-id="route.query['ung-dung']" :describe="route.query['mo-ta']" :draft="route.query.nhap" :server-draft="route.query['ban-nhap']" :focus-field="route.query.muc" :user-roles="roles" :username="user.username" :busy="busy" />
    <People v-if="['users', 'units'].includes(route.name) && allowed" :roles="roleCatalog" :setup="shown('setup', navCtx)" :busy="busy" @changed="loadRoles" />
    <Roles v-if="route.name === 'roles' && allowed" :busy="busy" @changed="loadRoles" />
    <SystemStatus v-if="route.name === 'system' && allowed" :user-roles="roles" :mcp="navCtx.mcp" :busy="busy" />
    <Plugins v-if="route.name === 'plugins' && allowed" :busy="busy" />
    <Settings v-if="route.name === 'settings' && allowed" :busy="busy" :setup="shown('setup', navCtx)" />
    <PackInstall v-if="route.name === 'setup' && allowed" :busy="busy" @installed="loadRoles" />
  </AppShell>
  <TroLy v-if="hasAssistant" v-model:open="assistantOpen" v-model:unread="assistantUnread" :busy="busy" />
  <QuickSearch :open="searchOpen" :apps="apps.value" :pages="searchPages" :data="searchData" :assistant="hasAssistant" :processes="processes.value" :requests="requests.value" :tasks="tasks.value"
    :handled="handled.value.rows" :documents="searchDocs" :docs-page="canSeeDocs" :documents-error="searchDocsError"
    @close="searchOpen = false" @navigate="openFound" @ask="(q: string) => askAssistant(q, { gui: true })" />
  <UiDialog :open="leaving" title="Bạn còn phần đang điền dở" description="Đăng xuất sẽ xóa những gì bạn đã điền mà chưa gửi trên máy này." confirm-label="Đăng xuất" cancel-label="Ở lại" @close="leaving = false" @confirm="signOut" />
</template>
