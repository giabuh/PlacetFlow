<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- An application generated from a workflow (GET /api/workspaces/:key): its pages as tabs, its cases on the surface the
     administrator chose. Everything that can be seen here was already filtered by the server. -->
<script setup lang="ts">
import { computed, inject, nextTick, ref, shallowRef, watch, type PropType } from 'vue'
import type { RecordResult } from '../../../../server/registers/cases.ts'
import type { ProcessCatalogItem } from '../../../../server/requests/types.ts'
import type { RecordDetail, RecordPage, RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import type { ResolvedPage } from '../../../../server/studio/app.ts'
import { api } from '../../core/api.ts'
import type { ApiError } from '../../core/api-error.ts'
import { NAVIGATE, RELOAD, ROUTE } from '../../core/run.ts'
import { routeOf } from '../../core/router.ts'
import { startFrom } from '../requests/start.ts'
import { useModal } from '../../ui/modal.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import type { FormFieldView } from '../requests/Fields.vue'
import CaseView from './CaseView.vue'
import CreatePage from './CreatePage.vue'
import Gone from './Gone.vue'
import PageView from './PageView.vue'
import { fieldsOf, type BlockAct } from './data.ts'
import { liveData, recordsPath, workspacePath, type CallApi } from './live.ts'
import { findBlock, findPage } from './shape.ts'
import { AUTO, OUTCOME, inline } from './view.ts'
import { adminRows, canvasOf, type StudioRow } from '../workflow/admin-apps.ts'

type Process = Omit<ProcessCatalogItem, 'name' | 'fields'> & { name?: string; fields: FormFieldView[] }
const props = defineProps({
  processes: { type: Array as PropType<Process[]>, required: true },
  apps: { type: Array as PropType<{ key: string; canStart?: boolean }[]>, default: () => [] },
  loaded: Boolean,
  processesFailed: { type: String, default: '' }, // why the processes, and with them the create form, did not load
  busy: { type: String, default: '' },
  error: { type: String, default: '' },
  callApi: { type: Function as PropType<CallApi>, default: api },
})
const emit = defineEmits<{ title: [title: { app: string; page: string }] }>()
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
// ?buoc=: the home page narrowed to one step or outcome, or to every open case (dang-mo). A figure on another screen opens it.
// cho-toi, with steps after it when the block has its own: the cases that wait for the viewer.
const OPEN = 'dang-mo', WAITING = 'cho-toi'
const buoc = computed(() => pageId.value === undefined ? route.value.query.buoc : undefined)
// Open cases on a step only an older version has are known from the counts alone.
const older = ref<string[]>([])
watch(() => buoc.value === OPEN && app.value, async (now) => {
  older.value = []
  if (!now) return
  const { counts } = await props.callApi<RecordPage>(recordsPath(now.key, { limit: 1 })).catch(() => ({ counts: {} }))
  if (app.value === now) older.value = Object.keys(counts).filter((id) => id !== AUTO && !Object.hasOwn(OUTCOME, id) && !now.steps.some((s) => s.id === id))
}, { immediate: true })
const narrowed = computed((): { title: string; stages?: string[]; scope?: 'waiting' } | undefined => {
  const id = buoc.value, steps = app.value?.steps ?? []
  if (!id) return undefined
  const [first, ...stages] = id.split(',')
  if (first === WAITING) return { title: 'Cần bạn xử lý', scope: 'waiting', stages: stages.length ? stages : undefined }
  if (id === OPEN) return { title: 'Đang xử lý', stages: [...steps.map((s) => s.id), AUTO, ...older.value] }
  const title = steps.find((s) => s.id === id)?.name ?? (id === AUTO ? 'Đang xử lý tự động' : Object.hasOwn(OUTCOME, id) ? OUTCOME[id as keyof typeof OUTCOME] : undefined)
  return title === undefined ? undefined : { title, stages: [id] }
})
const page = computed((): ResolvedPage | undefined => {
  const found = app.value && findPage(app.value, pageId.value)
  if (!found || found.kind === 'record') return undefined
  if (narrowed.value) return { ...found, title: narrowed.value.title, blocks: [{ id: 'records', type: 'records', view: 'list', scope: narrowed.value.scope, stages: narrowed.value.stages, fields: findBlock(found.blocks, 'records')?.fields }] }
  // A step's own page needs a case. Opened by itself it lists the cases standing on that step.
  return found.kind === 'step' ? { ...found, blocks: [{ id: 'records', type: 'records', view: 'list', stages: [found.step!] }] } : found
})
const tabs = computed(() => app.value?.pages.filter((p) => p.nav && p.kind !== 'record' && p.kind !== 'step') ?? [])
const offersCreate = computed(() => !!app.value?.canStart && page.value?.kind !== 'create'
  && !(page.value && findBlock(page.value.blocks, 'button')?.action?.kind === 'create'))

// A step that needs a passkey leaves for the sign-in page and comes back to this address: it gets the whole page.
const passkey = ref(false)
watch(caseId, () => { passkey.value = false })
const surface = computed((): 'page' | 'panel' | 'dialog' => route.value.name === 'appCase' || passkey.value || !app.value || !page.value ? 'page' : app.value.open)
const caseTitle = ref('')
watch([app, page, caseId, caseTitle], () => {
  if (app.value) emit('title', { app: app.value.name, page: caseId.value ? caseTitle.value : page.value && (narrowed.value || page.value.id !== home.value?.id) ? page.value.title : '' })
}, { immediate: true })

const params = computed(() => ({ key: key.value, page: page.value?.id }))
const goPage = (id?: string) => id && id !== home.value?.id ? navigate('appPage', { key: key.value, page: id }) : navigate('app', { key: key.value })
function openCase(id: string, working: boolean) {
  const lam = working ? 1 : undefined, stays = narrowed.value && buoc.value
  if (!app.value) return
  if (route.value.name === 'appCase' || app.value.open === 'page') navigate('appCase', { key: key.value, id }, { tu: page.value?.id === home.value?.id ? undefined : page.value?.id, buoc: stays, lam })
  else navigate(route.value.name, params.value, { buoc: stays, hoSo: id, lam })
}
const root = ref<HTMLElement | null>(null)
const focused = () => globalThis.document?.activeElement
// Back to the list, on the row the case was opened from.
async function closeCase() {
  const id = caseId.value
  leave()
  await nextTick()
  // A page that was not on screen reads its cases again, so the row can come a moment later. Whoever moved on is left alone.
  for (let i = 0; i < 20; i++) {
    const rows = root.value?.querySelectorAll?.<HTMLElement>('[data-case]') ?? []
    const row = [...rows].find((el) => el.dataset.case === id)
    if (row) return row.focus()
    await new Promise((done) => setTimeout(done, 100))
    if (focused() !== root.value) return
  }
}
function leave() {
  if (narrowed.value) navigate('app', { key: key.value }, { buoc: buoc.value })
  else goPage(page.value?.id)
}
// A button that went away with its page leaves the keyboard at the top of the window: it goes on from the new page.
watch([page, caseId], async () => {
  await nextTick()
  if (focused() === globalThis.document?.body) root.value?.focus?.({ preventScroll: true })
})
// Left without finishing, also when someone else had finished the step first.
function left() {
  closeCase()
  load()
}
async function finished() {
  leave()
  await nextTick()
  root.value?.scrollIntoView?.({ block: 'start' })
  await load()
}
// The open step turned out to be closed: the case says so once it is read again. If even the application cannot be read, that is said at the top.
async function lost() {
  await load()
  if (failed.value) root.value?.scrollIntoView?.({ block: 'start' })
}
// Columns where the register kept its own value instead of the one just sent: named until the sender has read them.
const kept = ref<RecordResult['differences']>([])
watch(key, () => { kept.value = [] })
function created(differences: RecordResult['differences']) {
  kept.value = differences
  goPage()
  load()
}
// The list the server gave of what this person may start. Asked while drawing, so a refresh of it reads no block again.
const mayStart = (workflow: string) => props.processes.some((p) => p.key === workflow)
function act(a: BlockAct, record?: RecordDetail) {
  if (a.kind === 'record' || a.kind === 'task') return openCase(a.id, a.kind === 'task')
  if (a.kind === 'waiting') return navigate('app', { key: key.value }, { buoc: [WAITING, ...a.stages ?? []].join(',') })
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
useModal(dialog, { box, close: () => { if (!props.busy) closeCase() } })
</script>

<template>
  <!-- The floating assistant stands in the corner (on a phone, in the top bar): the last button must be able to scroll clear of it. -->
  <div ref="root" tabindex="-1" class="min-w-0 scroll-mt-below-topbar focus:outline-none sm:pb-16">
    <Gone v-if="failed?.gone" title="Không mở được ứng dụng này" text="Ứng dụng không còn hoạt động, hoặc bạn không có quyền dùng." back="Về cổng ứng dụng" @back="navigate('home')" />
    <Gone v-else-if="failed && !app" title="Chưa tải được ứng dụng" :text="failed.message" back="Về cổng ứng dụng" retry :busy="loading" @retry="load" @back="navigate('home')" />
    <p v-else-if="!app" role="status" class="rounded-card border border-ash bg-canvas p-4.5 text-body text-fog">Đang mở ứng dụng…</p>
    <template v-else>
      <UiAlert v-if="failed" tone="error" class="mb-4">
        <p>Chưa cập nhật được số liệu mới: {{ failed.message }}</p>
        <UiButton size="sm" class="mt-2" :disabled="loading" @click="load">Thử lại</UiButton>
      </UiAlert>
      <UiAlert v-if="kept.length" tone="wait" class="mb-4">
        <p class="wrap-anywhere">Đã gửi. Sổ dữ liệu đã có mã này với nội dung khác nên giữ nội dung cũ ở: {{ kept.map((d) => d.name).join(', ') }}.</p>
        <UiButton size="sm" class="mt-2" @click="kept = []">Đã hiểu</UiButton>
      </UiAlert>
      <div v-if="!(caseId && surface === 'page') && (tabs.length > 1 || offersCreate || editor || page?.id !== home?.id)" class="mb-4 flex flex-wrap items-center gap-2">
        <nav v-if="tabs.length > 1 || page?.id !== home?.id" aria-label="Các trang của ứng dụng" class="flex min-w-0 flex-wrap gap-2">
          <a v-for="p in tabs.length ? tabs : home ? [home] : []" :key="p.id" :href="p.id === home?.id ? routeOf('app', { key }) : routeOf('appPage', { key, page: p.id })" :aria-current="p.id === page?.id && !narrowed ? 'page' : undefined"
            class="inline-flex min-h-10 items-center rounded-button border px-4 text-body font-semibold wrap-anywhere"
            :class="p.id === page?.id && !narrowed ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'">{{ p.kind === 'home' && p.title === app.name ? 'Trang chính' : p.title }}</a>
        </nav>
        <div v-if="offersCreate || editor" class="ml-auto flex flex-wrap items-center gap-x-4 gap-y-2">
          <a v-if="editor" :href="editor" class="inline-flex min-h-10 items-center text-body font-semibold text-blue hover:underline">Sửa ứng dụng</a>
          <UiButton v-if="offersCreate" variant="primary" :disabled="!!busy" @click="act({ kind: 'create' })">{{ app.create }}</UiButton>
        </div>
      </div>

      <CaseView v-if="caseId && surface === 'page'" :app="app" :id="caseId" :work="work" surface="page" :version="version" :busy="busy" :back="page && page.id !== home?.id ? `Về ${page.title}` : 'Về danh sách'" :call-api="callApi" :may-start="mayStart"
        @close="closeCase" @work="openCase(caseId, true)" @left="left" @lost="lost" @done="finished" @act="act" @title="caseTitle = $event" @passkey="passkey = $event" />
      <Gone v-else-if="!page" :title="pageId ? 'Trang này không còn' : 'Chưa có trang nào cho bạn'" :text="pageId ? 'Trang đã được đổi hoặc gỡ khỏi ứng dụng, hoặc bạn không có quyền xem.' : 'Ứng dụng chưa có trang nào dành cho nhóm của bạn.'"
        :back="home && pageId ? 'Về trang chính của ứng dụng' : 'Về cổng ứng dụng'" @back="home && pageId ? goPage() : navigate('home')" />
      <div v-else class="flex min-w-0 items-start gap-5">
        <div class="min-w-0 flex-1" :class="caseId && surface === 'panel' && 'max-lg:hidden'">
          <h2 v-if="page.id !== home?.id" :class="tabs.length > 1 && tabs.includes(page) ? 'sr-only' : 'mb-3 font-display text-heading font-bold wrap-anywhere'">{{ page.title }}</h2>
          <div v-if="narrowed" class="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 class="min-w-0 font-display text-heading font-bold wrap-anywhere">{{ narrowed.title }}</h2>
            <UiButton @click="goPage()">Xem tất cả {{ inline(app.subject) }}</UiButton>
          </div>
          <PageView :key="page.id + (narrowed ? ' ' + buoc : '')" :page="page" :app="app" :data="data" :device="caseId && surface === 'panel' ? 'phone' : undefined" :typed="typed">
            <template v-if="page.kind === 'create'" #form="{ block }">
              <CreatePage :app="app" :block="block" :processes="processes" :loaded="loaded" :failed="processesFailed" :busy="busy" :call-api="callApi" @typed="typed = $event" @created="created" @cancel="goPage()" />
            </template>
          </PageView>
        </div>
        <Teleport to="body" :disabled="!dialog">
          <div v-if="caseId" ref="box" :class="dialog ? 'fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-3' : 'min-w-0 flex-1'" @click.self="dialog && !busy && closeCase()">
            <div :role="dialog ? 'dialog' : undefined" :aria-modal="dialog || undefined" :aria-labelledby="dialog ? 'case-heading' : undefined"
              :class="dialog ? 'max-h-dialog w-full max-w-portal overflow-auto rounded-lg bg-paper-soft p-4 shadow-overlay' : 'min-w-0'">
              <CaseView :app="app" :id="caseId" :work="work" :surface="surface" :version="version" :busy="busy" :error="error" back="Về danh sách" :call-api="callApi" :may-start="mayStart"
                @close="closeCase" @work="openCase(caseId, true)" @left="left" @lost="lost" @done="finished" @act="act" @title="caseTitle = $event" @passkey="passkey = $event" />
            </div>
          </div>
        </Teleport>
      </div>
    </template>
  </div>
</template>
