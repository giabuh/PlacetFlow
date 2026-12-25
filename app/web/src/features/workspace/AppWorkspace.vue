<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- An application generated from a workflow (GET /api/workspaces/:key): its name and its one main button, its pages as tabs, its cases on the
     surface the administrator chose. Everything that can be seen here was already filtered by the server. -->
<script setup lang="ts">
import { computed, inject, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, watch, type PropType } from 'vue'
import type { RecordResult } from '../../../../server/registers/cases.ts'
import type { RecordDetail, RecordPage, RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { ResolvedPage } from '../../../../server/studio/app.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { NAVIGATE, RELOAD, ROUTE } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { T, t } from '../../core/terms.ts'
import { passDone } from '../requests/done.ts'
import type { Startable } from '../requests/RequestState.vue'
import { startFrom } from '../requests/start.ts'
import { justSent } from '../requests/state.ts'
import { useModal } from '../../ui/modal.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiPageHeader from '../../ui/UiPageHeader.vue'
import UiTabs from '../../ui/UiTabs.vue'
import CaseView from './CaseView.vue'
import CreatePage from './CreatePage.vue'
import Gone from './Gone.vue'
import PageView from './PageView.vue'
import { LIST_AT, type ListAt } from './context.ts'
import { fieldsOf, type BlockAct } from './data.ts'
import { liveData, recordsPath, workspacePath, type CallApi } from './live.ts'
import { pages } from '../../layout/nav.ts'
import { findBlock, findPage, takesPlace } from './shape.ts'
import { inline } from './view.ts'
import { adminRows, canvasOf, type StudioRow } from '../workflow/admin-apps.ts'

const props = defineProps({
  processes: { type: Array as PropType<Startable[]>, required: true },
  apps: { type: Array as PropType<{ key: string; name?: string; canStart?: boolean }[]>, default: () => [] },
  origin: Object as PropType<{ label: string; href: string }>, // the page outside this application that an open case was reached from
  loaded: Boolean,
  processesFailed: { type: String, default: '' }, // why the processes, and with them the create form, did not load
  busy: { type: String, default: '' },
  error: { type: String, default: '' },
  callApi: { type: Function as PropType<CallApi>, default: api },
})
// next: the case that waits longest, once a step is finished; undefined when none does.
const emit = defineEmits<{ title: [title: { app: string; page: string }]; next: [href: string | undefined] }>()
const route = inject(ROUTE)!
const navigate = inject(NAVIGATE)!
const reloads = inject(RELOAD)!

const key = computed(() => route.value.params.key ?? '')
const app = shallowRef<WorkspaceView | null>(null)
const failed = ref<{ gone: boolean; message: string } | null>(null)
const loading = ref(false)
// Raised whenever cases may have changed: blocks and the open case read again.
const version = ref(0)
let turn = 0
async function load() {
  const mine = ++turn
  loading.value = true
  try {
    const found = await props.callApi<WorkspaceView>(workspacePath(key.value))
    if (mine !== turn) return
    app.value = found
    failed.value = null
    version.value++
  } catch (e) {
    if (mine !== turn) return
    const gone = [403, 404].includes((e as ApiError)?.status)
    failed.value = { gone, message: (e as Error)?.message || 'Lỗi không rõ' }
    // Access that was taken away also takes away what is on screen.
    if (gone) app.value = null
  } finally {
    if (mine === turn) loading.value = false
  }
}
watch(key, () => { app.value = null; failed.value = null; load() }, { immediate: true })
watch(reloads, load)

// Where a manager changes this application. One released from the canvas is known there by its own id.
const editor = ref('')
watch(() => app.value?.manage && app.value.key, async (now) => {
  editor.value = ''
  if (!now) return
  const own = now.startsWith('pfapp-') ? await props.callApi<StudioRow[]>('/admin/studio').catch(() => []) : []
  const row = adminRows([], own).find((r) => r.key === now)
  if (app.value?.key === now) editor.value = row ? routeOf(...canvasOf(row, 'app')) : routeOf('canvasOpen', { key: now }, { xem: 'giao-dien' })
}, { immediate: true })

const caseId = computed(() => (route.value.name === 'appCase' ? route.value.params.id : route.value.query.hoSo) || '')
const work = computed(() => route.value.query.lam === '1')
const pageId = computed(() => route.value.name === 'appCase' ? route.value.query.tu : route.value.params.page)
const home = computed(() => app.value ? findPage(app.value, undefined) : undefined)
// Where the reader stands in the list of the page. The search is not in the address: it may be a person's name.
const search = ref('')
watch(key, () => { search.value = '' })
const kept = computed(() => ({ buoc: route.value.query.buoc, trang: route.value.query.trang }))
provide(LIST_AT, { at: computed((): ListAt => ({ ...kept.value, tim: search.value || undefined })), put(at) {
  if ('tim' in at) search.value = at.tim ?? ''
  const next = { ...kept.value, ...('buoc' in at && { buoc: at.buoc }), ...('trang' in at && { trang: at.trang }) }
  if (next.buoc !== kept.value.buoc || next.trang !== kept.value.trang) navigate(route.value.name, route.value.params, { ...route.value.query, ...next })
} })
// A figure elsewhere opens the list of the home page (?buoc=). A home page arranged without a list of every case gives way to one.
const listOnly = computed(() => pageId.value === undefined && !!kept.value.buoc && !!home.value && !(listOf(home.value) && takesPlace(listOf(home.value)!)))
const listOf = (p: ResolvedPage) => findBlock(p.blocks, 'records')
const page = computed((): ResolvedPage | undefined => {
  const found = app.value && findPage(app.value, pageId.value)
  if (!found || found.kind === 'record') return undefined
  if (listOnly.value) return { ...found, blocks: [{ id: 'records', type: 'records', view: 'list', fields: listOf(found)?.fields }] }
  // A step's own page needs a case. Opened by itself it lists the cases standing on that step.
  return found.kind === 'step' ? { ...found, blocks: [{ id: 'records', type: 'records', view: 'list', stages: [found.step!] }] } : found
})
const tabs = computed(() => app.value?.pages.filter((p) => p.nav && p.kind !== 'record' && p.kind !== 'step') ?? [])
const offersCreate = computed(() => !!app.value?.canStart && page.value?.kind !== 'create'
  && !(page.value && findBlock(page.value.blocks, 'button')?.action?.kind === 'create'))

// A step that needs a passkey leaves for the sign-in page and comes back to this address: it gets the whole page.
const passkey = ref(false)
watch(caseId, () => { passkey.value = false })
// Beside the list there is room for a case on a wide screen only.
const wide = typeof matchMedia === 'function' ? matchMedia('(min-width: 1100px)') : null
const roomy = ref(wide?.matches ?? true)
const resize = () => { roomy.value = wide!.matches }
const surface = computed((): 'page' | 'panel' | 'dialog' => route.value.name === 'appCase' || passkey.value || !app.value || !page.value || (app.value.open === 'panel' && !roomy.value) ? 'page' : app.value.open)
const caseTitle = ref('')
watch([app, page, caseId, caseTitle], () => {
  if (app.value) emit('title', { app: app.value.name, page: caseId.value ? caseTitle.value : page.value && page.value.id !== home.value?.id ? page.value.title : '' })
}, { immediate: true })

const goPage = (id?: string, query: ListAt = {}) => id && id !== home.value?.id ? navigate('appPage', { key: key.value, page: id }, query) : navigate('app', { key: key.value }, query)
const hrefOf = (id: string) => routeOf('appCase', { key: key.value, id }, { lam: 1 })
function openCase(id: string, working: boolean) {
  const lam = working ? 1 : undefined
  if (!app.value) return
  passDone()
  done = ''
  if (route.value.name === 'appCase' || app.value.open === 'page') navigate('appCase', { key: key.value, id }, { tu: page.value?.id === home.value?.id ? undefined : page.value?.id, ...kept.value, lam })
  else navigate(route.value.name, { key: key.value, page: page.value?.id }, { ...kept.value, hoSo: id, lam })
}
// The way back of an open case: to the place it was opened from, by its name. Whoever is only told of its result has no page here.
const back = computed(() => props.origin ?? (app.value && !home.value ? { label: pages().home.title, href: routeOf('home') } : !page.value || page.value.id === home.value?.id
  ? { label: app.value?.name ?? '', href: routeOf('app', { key: key.value }, kept.value) } : { label: page.value.title, href: routeOf('appPage', { key: key.value, page: page.value.id }, kept.value) }))
const root = ref<HTMLElement | null>(null)
const focused = () => globalThis.document?.activeElement
const leave = () => goPage(page.value?.id, kept.value)
// Back on the list the keyboard goes on from the row the case was opened from, by whatever way the reader came back.
let done = '' // finished: it is not looked for
watch(caseId, async (now, id) => {
  if (now || !id || done === id) return
  await nextTick()
  // A page that was not on screen reads its cases again, so the row can come a moment later. Whoever moved on is left alone.
  for (let i = 0; i < 20; i++) {
    const rows = root.value?.querySelectorAll?.<HTMLElement>('[data-case]') ?? []
    const row = [...rows].find((el) => el.dataset.case === id)
    if (row) return row.focus()
    await new Promise((wait) => setTimeout(wait, 100))
    if (focused() !== root.value) return
  }
})
// A button that went away with its page leaves the keyboard at the top of the window: it goes on from the new page.
watch([page, caseId], async () => {
  await nextTick()
  if (focused() === globalThis.document?.body) root.value?.focus?.({ preventScroll: true })
})
// The create form opened from further down, such as "Sửa và gửi lại" under a refused case, starts at its top.
watch(() => page.value?.kind === 'create' && !caseId.value, async (open) => {
  if (!open) return
  await nextTick()
  root.value?.scrollIntoView?.({ block: 'start' })
})
// Left without finishing, also when someone else had finished the step first.
function left() {
  leave()
  load()
}
async function finished() {
  const { value: of } = key
  done = caseId.value
  emit('next', undefined)
  leave()
  await nextTick()
  root.value?.scrollIntoView?.({ block: 'start' })
  await load()
  const { rows } = await props.callApi<RecordPage>(recordsPath(key.value, { scope: 'waiting', limit: 1 })).catch(() => ({ rows: [] }))
  if (of === key.value) emit('next', rows[0] && hrefOf(rows[0].id))
}
// The open step turned out to be closed: the case says so once it is read again. If even the application cannot be read, that is said at the top.
async function lost() {
  await load()
  if (failed.value) root.value?.scrollIntoView?.({ block: 'start' })
}
// Columns where the register kept its own value instead of the one just sent: named until the sender has read them.
const differs = ref<RecordResult['differences']>([])
watch(key, () => { differs.value = [] })
// The new case opens, so its sender sees who has it. An answer without its id leads to the list.
function created(differences: RecordResult['differences'], id?: string) {
  differs.value = differences
  if (id) {
    justSent.value = id
    navigate('appCase', { key: key.value, id })
  } else goPage()
  load()
}
// The list the server gave of what this person may start. Asked while drawing, so a refresh of it reads no block again.
const mayStart = (workflow: string) => props.processes.some((p) => p.key === workflow)
function act(a: BlockAct, record?: RecordDetail) {
  if (a.kind === 'record' || a.kind === 'task') return openCase(a.id, a.kind === 'task')
  if (a.kind === 'list') return navigate('app', { key: key.value }, { buoc: a.at })
  if (a.kind === 'page') return goPage(a.page)
  if (a.kind === 'create') return navigate('appPage', { key: key.value, page: findPage(app.value!, 'create')?.id ?? 'create' })
  const target = props.processes.find((p) => p.key === a.workflow)
  if (!target) return
  if (record) startFrom(target, record.row, a.map, Object.fromEntries(fieldsOf(app.value!).map((f) => [f.id, f.type])), route.value)
  // The other workflow opens as an application when the viewer has it, else on its plain form.
  if (props.apps.some((x) => x.key === a.workflow && x.canStart !== false)) return navigate('appPage', { key: a.workflow, page: 'create' })
  navigate('start', { key: a.workflow })
}
const data = computed(() => { void version.value; return liveData(key.value, props.callApi, act, mayStart) })
// What the create form holds right now, for the conditions of the page around it.
const typed = shallowRef<Record<string, RecordValue> | undefined>()
watch(() => page.value?.kind === 'create' && key.value, (now) => { if (!now) typed.value = undefined })

const dialog = computed(() => !!caseId.value && surface.value === 'dialog')
const box = ref<HTMLElement | null>(null)
useModal(dialog, { box, close: () => { if (!props.busy) leave() } })
// Esc closes the case beside the list too, but never takes away what somebody is typing.
function escape(event: KeyboardEvent) {
  if (event.key !== 'Escape' || event.defaultPrevented || !caseId.value || surface.value !== 'panel' || props.busy) return
  if ((event.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable], [role="dialog"]') || document.querySelector('[role="dialog"]')) return
  leave()
}
onMounted(() => { document.addEventListener('keydown', escape); wide?.addEventListener('change', resize) })
onBeforeUnmount(() => { document.removeEventListener('keydown', escape); wide?.removeEventListener('change', resize) })

// A page that is no tab has the way back to the first one, and its own name.
const inTabs = computed(() => !page.value || page.value.id === home.value?.id || tabs.value.some((p) => p.id === page.value!.id))
const heading = computed(() => app.value && !inTabs.value ? page.value!.title : app.value?.name ?? props.apps.find((a) => a.key === key.value)?.name ?? 'Ứng dụng')
const homeLink = computed(() => app.value && home.value && !inTabs.value ? { label: app.value.name, href: routeOf('app', { key: key.value }) } : undefined)
</script>

<template>
  <div ref="root" tabindex="-1" class="min-w-0 scroll-mt-below-topbar focus:outline-none">
    <UiPageHeader v-if="!(app && caseId && surface === 'page')" class="mb-5" :title="heading" :back="homeLink">
      <template v-if="offersCreate || editor" #actions>
        <UiButton v-if="editor" icon="pencil" :href="editor">Sửa ứng dụng</UiButton>
        <UiButton v-if="offersCreate" variant="primary" icon="plus" wrap :disabled="!!busy" @click="act({ kind: 'create' })">{{ app!.create }}</UiButton>
      </template>
    </UiPageHeader>
    <Gone v-if="failed?.gone" title="Không mở được ứng dụng này" :text="`Ứng dụng đang tạm ngừng nhận ${t('hoSo')} mới, không còn hoạt động, hoặc bạn không có quyền dùng.`" back="Về trang chính" @back="navigate('home')" />
    <Gone v-else-if="failed && !app" title="Chưa tải được ứng dụng" :text="failed.message" back="Về trang chính" retry :busy="loading" @retry="load" @back="navigate('home')" />
    <p v-else-if="!app" role="status" class="rounded-card border border-ash bg-canvas p-4.5 text-body text-fog">Đang mở ứng dụng…</p>
    <template v-else>
      <UiAlert v-if="failed" tone="error" class="mb-4">
        <p>Chưa cập nhật được số liệu mới: {{ failed.message }}</p>
        <UiButton size="sm" class="mt-2" :disabled="loading" @click="load">Thử lại</UiButton>
      </UiAlert>
      <UiAlert v-if="app.stopped && !(caseId && surface === 'page')" id="app-stopped" tone="wait" class="mb-4">
        <p><b class="font-semibold">Đang tạm ngừng nhận {{ t('hoSo') }} mới.</b> {{ T('hoSo') }} đã gửi vẫn được xử lý bình thường.</p>
        <template v-if="app.manage" #action><UiButton size="sm" :href="routeOf('admin')">Mở Quản lý {{ t('quyTrinh') }}</UiButton></template>
      </UiAlert>
      <UiAlert v-if="differs.length" tone="wait" class="mb-4">
        <p class="wrap-anywhere">Đã gửi. Sổ dữ liệu đã có mã này với nội dung khác nên giữ nội dung cũ ở: {{ differs.map((d) => d.name).join(', ') }}.</p>
        <UiButton size="sm" class="mt-2" @click="differs = []">Đã hiểu</UiButton>
      </UiAlert>
      <CaseView v-if="caseId && surface === 'page'" :app="app" :id="caseId" :work="work" surface="page" :version="version" :busy="busy" :back="back" :processes="processes" :call-api="callApi" :may-start="mayStart"
        @close="leave" @left="left" @changed="lost" @done="finished" @act="act" @title="caseTitle = $event" @passkey="passkey = $event" />
      <Gone v-else-if="!page" :title="pageId ? 'Trang này không còn' : 'Chưa có trang nào cho bạn'" :text="pageId ? 'Trang đã được đổi hoặc gỡ khỏi ứng dụng, hoặc bạn không có quyền xem.' : 'Ứng dụng chưa có trang nào dành cho nhóm của bạn.'"
        :back="home && pageId ? 'Về trang đầu của ứng dụng' : 'Về trang chính'" @back="home && pageId ? goPage() : navigate('home')" />
      <template v-else>
        <UiTabs v-if="tabs.length > 1 && inTabs" id="app-pages" label="Các trang của ứng dụng" class="mb-4" :model-value="page.id"
          :items="tabs.map((p) => ({ id: p.id, label: p.kind === 'home' && p.title === app!.name ? 'Trang đầu' : p.title, href: p.id === home?.id ? routeOf('app', { key }) : routeOf('appPage', { key, page: p.id }) }))" />
        <h2 v-if="inTabs && page.id !== home?.id" class="sr-only">{{ page.title }}</h2>
        <UiButton v-if="listOnly" variant="quiet" icon="arrow-left" class="mb-3" @click="goPage()">Trang đầu của {{ app.name }}</UiButton>
        <div class="flex min-w-0 items-start gap-5">
          <div class="min-w-0 flex-1">
            <PageView :key="page.id" :page="page" :app="app" :data="data" :device="caseId && surface === 'panel' ? 'phone' : undefined" :typed="typed">
              <template v-if="page.kind === 'create'" #form="{ block }">
                <CreatePage :app="app" :block="block" :processes="processes" :loaded="loaded" :failed="processesFailed" :busy="busy" :call-api="callApi" @typed="typed = $event" @created="created" @cancel="goPage()" />
              </template>
            </PageView>
          </div>
          <Teleport to="body" :disabled="!dialog">
            <div v-if="caseId" ref="box" :class="dialog ? 'fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-3' : 'min-w-0 flex-1'" @click.self="dialog && !busy && leave()">
              <div :role="dialog ? 'dialog' : undefined" :aria-modal="dialog || undefined" :aria-labelledby="dialog ? 'case-heading' : undefined"
                :class="dialog ? 'max-h-dialog w-full max-w-portal overflow-auto rounded-lg bg-paper-soft p-4 shadow-overlay' : 'min-w-0'">
                <CaseView :app="app" :id="caseId" :work="work" :surface="surface" :version="version" :busy="busy" :error="error" :back="back" :processes="processes" :call-api="callApi" :may-start="mayStart"
                  @close="leave" @left="left" @changed="lost" @done="finished" @act="act" @title="caseTitle = $event" @passkey="passkey = $event" />
              </div>
            </div>
          </Teleport>
        </div>
      </template>
    </template>
  </div>
</template>
