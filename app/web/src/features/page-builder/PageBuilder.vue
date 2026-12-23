<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The page editor of an application: pages, block library and structure on the left, the page itself in the middle, settings
     on the right. The parent owns the workspace and its undo history: every action here is one complete workspace emitted. It
     fills its parent, which must have a height. In a narrow place the three parts take turns. A new `focus` object means "go
     there again", so the parent passes a new one only when it wants that. -->
<script setup lang="ts">
import { computed, nextTick, onMounted, provide, ref, watch } from 'vue'
import type { CanvasGraph } from '../../../../server/canvas/types.ts'
import { flowOf, reachOf, repair, resolveApp, type AppFinding } from '../../../../server/studio/app.ts'
import { blockTypes, devices, type Block, type BlockType, type Device, type Page, type Workspace } from '../../../../server/studio/workspace.ts'
import type { WorkspaceView } from '../../../../server/workspaces/types.ts'
import { t, T } from '../../core/terms.ts'
import { input } from '../../ui/classes.ts'
import { plain } from '../../ui/table.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import FieldKindIcon from '../canvas/components/FieldKindIcon.vue'
import { sampleData } from '../workspace/data.ts'
import { deviceOf } from '../workspace/layout.ts'
import PageView from '../workspace/PageView.vue'
import BlockHandle from './BlockHandle.vue'
import BlockTree from './BlockTree.vue'
import { catalog, deviceName, groups, kindName, nameOf, refusalText } from './catalog.ts'
import { useDrag, type Held, type Surface } from './drag.ts'
import Inspector from './Inspector.vue'
import LayoutExport from './LayoutExport.vue'
import LayoutImport from './LayoutImport.vue'
import { addPage, duplicateBlock, findBlock, flat, insertBlock, isGenerated, moveBlock, nudge, pagesOf, pathTo, placeOf, removeBlock, removePage, resetPage, updateBlock, updatePage, type Edit, type Place, type Way } from './ops.ts'

const props = defineProps<{
  graph: CanvasGraph
  workspace: Workspace
  roles: { ma: string; ten: string }[]
  registers: { id: string; name: string }[]
  // fields: what the start form of that workflow asks for. Without them the settings read the form when a button needs it.
  workflows: { key: string; name: string; fields?: { id: string; name: string }[] }[]
  readonly?: boolean
  focus?: { page: string; block?: string }
}>()
const emit = defineEmits<{ 'update:workspace': [workspace: Workspace]; repair: [] }>()
// The Canvas around this keeps its old look; a page is drawn as the employee will see it.
provide('legacyTheme', false)

const flow = computed(() => flowOf(props.graph))
const reach = computed(() => reachOf(props.graph))
const app = computed(() => resolveApp(flow.value, props.workspace, reach.value))
const pages = computed(() => pagesOf(flow.value, props.workspace))
const pageId = ref('home')
const page = computed<Page>(() => pages.value.find((p) => p.id === pageId.value) ?? pages.value[0])
const shown = computed(() => app.value.pages.find((p) => p.id === page.value.id)!)
const orphan = computed(() => page.value.kind === 'step' && !flow.value.steps.some((s) => s.id === page.value.step))
const customized = (id: string) => props.workspace.pages.some((p) => p.id === id)
const selected = ref<string | null>(null)
const block = computed(() => (selected.value ? findBlock(page.value.blocks, selected.value) ?? null : null))
const order = computed(() => flat(page.value.blocks))
// The one block Tab reaches; arrows go on from there.
const stop = computed(() => block.value?.id ?? order.value[0]?.id ?? null)
const editable = computed(() => !props.readonly && !orphan.value)

const tab = ref<'pages' | 'library' | 'tree'>('pages')
const TABS = { pages: 'Trang', library: 'Thêm khối', tree: 'Cấu trúc' }
const pane = ref<'tools' | 'page' | 'settings'>('page')
const PANES = { tools: 'Trang và khối', page: 'Xem trang', settings: 'Cài đặt' }
const device = ref<Device>(typeof innerWidth === 'number' && deviceOf(innerWidth) === 'phone' ? 'phone' : 'desktop')
const FRAME: Record<Device, Record<string, string>> = { desktop: { minWidth: '560px' }, tablet: { minWidth: '560px', maxWidth: '820px' }, phone: { maxWidth: '390px' } }

const view = computed<WorkspaceView>(() => ({ key: app.value.key, name: app.value.name, subject: app.value.subject, create: app.value.create,
  // The invented cases (sampleData) have one that waits at every step.
  palette: props.workspace.palette, waiting: app.value.steps.length, canStart: true, manage: true, definition: '', open: props.workspace.open, steps: app.value.steps, pages: app.value.pages }))
const data = computed(() => {
  const sample = sampleData(view.value)
  const names = new Map(props.registers.map((r) => [r.id, r.name]))
  return { ...sample, register: async (id: string) => { const sheet = await sample.register(id); return { ...sheet, name: names.get(id) ?? sheet.name } } }
})

const findings = computed(() => app.value.findings.filter((f) => f.page === page.value.id))
const faulty = computed(() => new Set(findings.value.flatMap((f) => f.block ?? [])))
const keyOf = (f: AppFinding) => [f.page, f.block, f.code, f.field].join('/')
// The repair only drops what is gone from the workflow; a finding it cannot solve gets no such button.
const solved = computed(() => {
  const left = new Set(resolveApp(flow.value, repair(flow.value, props.workspace), reach.value).findings.map(keyOf))
  return new Set(app.value.findings.map(keyOf).filter((k) => !left.has(k)))
})
const repairable = computed(() => findings.value.some((f) => solved.value.has(keyOf(f))))

const problem = ref('')
const said = ref('')
async function announce(text: string) {
  said.value = ''
  await nextTick()
  said.value = text
}
function commit(edit: Edit, text = ''): edit is Edit & { ok: true } {
  if (props.readonly) return false
  problem.value = edit.ok ? '' : refusalText(edit.reason)
  if (!edit.ok) return false
  if (edit.workspace !== props.workspace) {
    emit('update:workspace', edit.workspace)
    if (text) announce(text)
  }
  return true
}

const root = ref<HTMLElement | null>(null)
const sheet = ref<HTMLElement | null>(null)
const scroller = ref<HTMLElement | null>(null)
const tree = ref<HTMLElement | null>(null)
let revealing = false
// Opens the tabs a block sits behind, then brings it into view.
async function reveal(id: string) {
  const way = pathTo(page.value.blocks, id)
  revealing = true
  for (const [i, b] of way.entries()) if (b.type === 'tabs' && way[i + 1]) {
    const at = b.children!.findIndex((c) => c.id === way[i + 1].id)
    sheet.value?.querySelector?.(`[data-block="${b.id}"]`)?.querySelectorAll<HTMLElement>('[role="tab"]')[at]?.click()
    await nextTick()
  }
  revealing = false
  sheet.value?.querySelector?.(`[data-block="${id}"]`)?.scrollIntoView?.({ block: 'nearest' })
}
// Keyboard work stays where it is: in the structure list or on the page.
async function focusBlock(id: string, inTree = !!tree.value?.contains?.(document.activeElement)) {
  await nextTick()
  await reveal(id)
  const place = inTree ? tree.value : sheet.value
  place?.querySelector?.<HTMLElement>(`[data-handle="${id}"]`)?.focus({ preventScroll: true })
}
function select(id: string | null) {
  selected.value = id
  problem.value = ''
}
function openPage(id: string) {
  pageId.value = id
  select(null)
  aim.value = null
}
const label = (b: Block) => {
  const at = placeOf(page.value.blocks, b.id)!
  const beside = at.parent === null ? page.value.blocks : findBlock(page.value.blocks, at.parent)!.children!
  return `${nameOf(b)}, vị trí ${at.index + 1} trên ${beside.length}${at.parent === null ? '' : ` trong ${nameOf(findBlock(page.value.blocks, at.parent)!)}`}`
}

// Where the library adds: the place a + button asked for, or else after the selected block.
const aim = ref<{ place: Place; words: string } | null>(null)
const next = computed<{ place: Place; words: string }>(() => {
  if (aim.value) return aim.value
  const b = block.value
  if (b?.children && !b.children.length) return { place: { parent: b.id, index: 0 }, words: `trong ${nameOf(b)}` }
  const at = b && placeOf(page.value.blocks, b.id)
  return at ? { place: { ...at, index: at.index + 1 }, words: `sau ${nameOf(b)}` } : { place: { parent: null, index: page.value.blocks.length }, words: 'ở cuối trang' }
})
const search = ref('')
const library = computed(() => {
  const words = catalog()
  const wanted = plain(search.value.trim())
  return groups.map((name) => ({ name, items: blockTypes.filter((type) => words[type].group === name && words[type].on.includes(page.value.kind) &&
    plain(words[type].name + ' ' + words[type].hint).includes(wanted)).map((type) => ({ type, ...words[type] })) })).filter((g) => g.items.length)
})
const taken = (type: BlockType) => type === 'form' && order.value.some((b) => b.type === 'form')
async function openLibrary(where: 'before' | 'after' | 'inside' | 'end', id?: string) {
  const b = id ? findBlock(page.value.blocks, id) : undefined
  const at = b && placeOf(page.value.blocks, b.id)
  aim.value = !b || !at ? { place: { parent: null, index: page.value.blocks.length }, words: 'ở cuối trang' }
    : where === 'inside' ? { place: { parent: b.id, index: b.children?.length ?? 0 }, words: `trong ${nameOf(b)}` }
      : { place: { ...at, index: at.index + (where === 'after' ? 1 : 0) }, words: `${where === 'after' ? 'sau' : 'trước'} ${nameOf(b)}` }
  tab.value = 'library'
  pane.value = 'tools'
  await nextTick()
  document.getElementById('pb-search')?.focus()
}
async function add(type: BlockType, place = next.value.place) {
  const edit = insertBlock(flow.value, props.workspace, page.value.id, type, place)
  if (!commit(edit, `Đã thêm ${catalog()[type].name}.`)) return
  aim.value = null
  selected.value = edit.id
  pane.value = 'page'
  await focusBlock(edit.id, false)
}
async function put(id: string, place: Place) {
  const edit = moveBlock(flow.value, props.workspace, page.value.id, id, place)
  if (!commit(edit)) return
  selected.value = id
  aim.value = null
  await focusBlock(id)
  const moved = findBlock(page.value.blocks, id)
  if (moved) announce(`Đã chuyển: ${label(moved)}.`)
}
function go(way: Way) {
  const place = block.value && nudge(page.value.blocks, block.value.id, way)
  if (place) put(block.value!.id, place)
}
const can = (way: Way) => !!block.value && !!nudge(page.value.blocks, block.value.id, way)
async function copy() {
  if (!block.value) return
  const edit = duplicateBlock(flow.value, props.workspace, page.value.id, block.value.id)
  if (!commit(edit, `Đã nhân bản ${nameOf(block.value)}.`)) return
  selected.value = edit.id
  await focusBlock(edit.id)
}
async function remove() {
  const gone = block.value
  if (!gone) return
  const inside = new Set(flat([gone]).map((b) => b.id))
  const at = order.value.findIndex((b) => b.id === gone.id)
  const near = order.value.slice(at).find((b) => !inside.has(b.id)) ?? order.value[at - 1]
  if (!commit(removeBlock(flow.value, props.workspace, page.value.id, gone.id), `Đã xóa ${nameOf(gone)}. Hoàn tác được.`)) return
  selected.value = near?.id ?? null
  if (near) await focusBlock(near.id)
}
async function openSettings() {
  pane.value = 'settings'
  await nextTick()
  root.value?.querySelector?.<HTMLElement>('[data-settings] fieldset :is(input, textarea, button):not(:disabled)')?.focus()
}

async function newPage() {
  const edit = addPage(flow.value, props.workspace, 'Trang mới')
  if (!commit(edit, 'Đã thêm một trang.')) return
  openPage(edit.id)
  await openSettings()
}
const sharing = ref<'import' | 'export' | null>(null)
function addShared(workspace: Workspace, id: string) {
  sharing.value = null
  if (!commit({ ok: true, workspace, id }, 'Đã thêm từ mẫu trang. Hoàn tác được.')) return
  openPage(id)
  pane.value = 'page'
}
function dropPage() {
  if (commit(removePage(flow.value, props.workspace, page.value.id), `Đã xóa trang ${page.value.title}. Hoàn tác được.`)) openPage('home')
}
function follow() {
  const { kind, step } = page.value
  if (!commit(resetPage(flow.value, props.workspace, page.value.id), 'Trang đã trở lại bản tự sinh. Hoàn tác được.')) return
  select(null)
  // A stored page may carry an id of its own.
  nextTick(() => { pageId.value = pages.value.find((p) => p.kind === kind && p.step === step)?.id ?? 'home' })
}

const KEYS: Record<string, Way> = { ArrowUp: 'up', ArrowDown: 'down', ArrowRight: 'in', ArrowLeft: 'out' }
function onKey(e: KeyboardEvent) {
  const id = (e.target as HTMLElement).dataset?.handle
  if (!id) return
  const command = e.ctrlKey || e.metaKey
  const at = order.value.findIndex((b) => b.id === id)
  const run = (work: () => void) => { e.preventDefault(); e.stopPropagation(); selected.value = id; work() }
  if (e.altKey && KEYS[e.key]) { if (editable.value) run(() => go(KEYS[e.key])) }
  else if (e.altKey || (command && e.key.toLowerCase() !== 'd')) return
  else if (command) { if (editable.value) run(copy) }
  else if (e.key === 'Delete' || e.key === 'Backspace') { if (editable.value) run(remove) }
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') run(() => {
    const to = order.value[at + (e.key === 'ArrowDown' ? 1 : -1)]
    if (to) { select(to.id); focusBlock(to.id) }
  })
  else if (e.key === 'Enter' && selected.value === id) run(openSettings)
  else if (e.key === 'Escape' && selected.value) { e.preventDefault(); e.stopPropagation(); select(null) }
}

const hovered = ref<string | null>(null)
const under = (e: Event) => (e.target as Element | null)?.closest?.('[data-block]')?.getAttribute('data-block') ?? null
const { drag, press } = useDrag({
  surfaces: () => [{ root: sheet.value, view: scroller.value, attr: 'data-block' }, { root: tree.value, view: tree.value, attr: 'data-row' }]
    .filter((s): s is Surface => !!s.root && s.root.getClientRects().length > 0),
  blocks: () => page.value.blocks,
  refuse(held, place) {
    const edit = held.kind === 'new' ? insertBlock(flow.value, props.workspace, page.value.id, held.type, place) : moveBlock(flow.value, props.workspace, page.value.id, held.id, place)
    return edit.ok ? null : edit.reason
  },
  drop: (held, place) => { if (held.kind === 'new') add(held.type, place); else put(held.id, place) },
})
function grab(e: PointerEvent, held: Held, grip = false) {
  // Leaving a text box saves it before the block under the pointer takes over.
  if (document.activeElement !== e.target) (document.activeElement as HTMLElement | null)?.blur?.()
  if (editable.value) press(e, held, grip)
}
function grabOnPage(e: PointerEvent) {
  const id = under(e)
  if (id && !(e.target as Element).closest('[data-handle]')) grab(e, { kind: 'move', id })
}
const heldName = computed(() => {
  const held = drag.value?.held
  if (!held) return ''
  if (held.kind === 'new') return catalog()[held.type].name
  const b = findBlock(page.value.blocks, held.id)
  return b ? nameOf(b) : ''
})
// Two containers can end on the same line, so the drag names the one it would enter.
const into = computed(() => {
  const parent = drag.value?.at?.parent
  const b = parent && findBlock(page.value.blocks, parent)
  return b ? `, trong ${nameOf(b)}` : ''
})
const px = (n: number) => `${n}px`
const line = computed(() => {
  const l = drag.value?.line
  return l && { left: px(l.x - (l.w ? 0 : 2)), top: px(l.y - (l.w ? 2 : 0)), width: px(l.w || 4), height: px(l.h || 4) }
})
function pick(e: Event) {
  if (!revealing) select(under(e))
}

// Undo in the parent can take the open page or the selected block away.
watch(pages, (list) => { if (!list.some((p) => p.id === pageId.value)) pageId.value = list[0].id })
watch(order, (list) => { if (selected.value && !list.some((b) => b.id === selected.value)) selected.value = null })
async function openFocus() {
  const f = props.focus
  if (!f || !pages.value.some((p) => p.id === f.page)) return
  openPage(f.page)
  pane.value = 'page'
  if (f.block && findBlock(page.value.blocks, f.block)) { selected.value = f.block; await focusBlock(f.block, false) }
}
onMounted(openFocus)
watch(() => props.focus, openFocus)

const SEGMENT = 'min-h-8 cursor-pointer rounded-button px-2.5 text-small font-semibold'
const segment = (on: boolean) => [SEGMENT, on ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal']
const ACTION = 'inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1 rounded-button px-2 text-small font-medium text-charcoal hover:bg-paper disabled:cursor-not-allowed disabled:opacity-40'
</script>

<template>
  <div ref="root" data-theme-current class="@container flex h-full min-h-0 min-w-0 flex-col bg-paper-soft" @keydown="onKey">
    <p class="sr-only" role="status" aria-live="polite">{{ said }}</p>
    <div role="group" aria-label="Phần đang mở" class="m-2 flex shrink-0 gap-1 rounded-input bg-paper p-1 @5xl:hidden">
      <button v-for="(name, key) in PANES" :id="`pb-pane-${key}`" :key="key" type="button" class="flex-1" :class="segment(pane === key)" :aria-pressed="pane === key" @click="pane = key">{{ name }}</button>
    </div>
    <UiAlert v-if="problem" id="pb-problem" tone="error" class="m-2 shrink-0">{{ problem }}</UiAlert>
    <div class="flex min-h-0 flex-1">
      <section aria-label="Trang và khối" class="min-h-0 w-full min-w-0 flex-col border-ash bg-canvas @5xl:flex @5xl:w-64 @5xl:shrink-0 @5xl:border-r" :class="pane === 'tools' ? 'flex' : 'hidden'">
        <div role="group" aria-label="Công cụ" class="m-2 flex shrink-0 gap-1 rounded-input bg-paper p-1">
          <button v-for="(name, key) in TABS" :id="`pb-tab-${key}`" :key="key" type="button" class="flex-1 whitespace-nowrap" :class="segment(tab === key)" :aria-pressed="tab === key" @click="tab = key">{{ name }}</button>
        </div>

        <div v-if="tab === 'pages'" class="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-2 pb-3">
          <ul aria-label="Các trang" class="flex flex-col gap-0.5">
            <li v-for="p in pages" :key="p.id">
              <button :id="`pb-page-${p.id}`" type="button" :aria-current="p.id === page.id ? 'page' : undefined" class="flex w-full cursor-pointer flex-col gap-1 rounded-button px-2.5 py-2 text-left"
                :class="p.id === page.id ? 'bg-blue-tint' : 'hover:bg-row-hover'" @click="openPage(p.id); pane = 'page'">
                <span class="w-full text-small font-semibold wrap-anywhere" :class="p.id === page.id ? 'text-blue-deep' : 'text-charcoal'">{{ p.title }}</span>
                <span class="flex flex-wrap items-center gap-1.5 text-micro text-steel">
                  <span>{{ kindName(p.kind) }}</span>
                  <UiBadge v-if="p.kind !== 'custom'" :tone="customized(p.id) ? 'current' : 'neutral'">{{ customized(p.id) ? 'Đã chỉnh' : 'Tự sinh' }}</UiBadge>
                  <UiBadge v-if="app.findings.some((f) => f.page === p.id)" tone="bad">Cần sửa</UiBadge>
                </span>
              </button>
            </li>
          </ul>
          <p v-if="!flow.steps.length" class="px-2.5 text-micro text-fog">{{ T('quyTrinh') }} chưa có bước nào do người xử lý. Thêm một bước trên khung vẽ, trang của bước đó sẽ tự xuất hiện ở đây.</p>
          <div v-if="!readonly" class="mx-2.5 flex flex-wrap gap-2">
            <UiButton id="pb-add-page" size="sm" @click="newPage">Thêm trang</UiButton>
            <UiButton id="pb-use-layout" size="sm" @click="sharing = 'import'">Dùng mẫu trang</UiButton>
          </div>
        </div>

        <div v-else-if="tab === 'library'" class="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-3 pt-1 pb-3">
          <template v-if="editable">
            <input id="pb-search" :value="search" type="search" @input="search = ($event.target as HTMLInputElement).value" aria-label="Tìm khối" placeholder="Tìm khối" :class="input" class="shrink-0" />
            <p class="text-micro text-steel">Khối mới sẽ nằm {{ next.words }}. Bấm để thêm<span class="hidden @5xl:inline">, hoặc kéo vào trang</span>.</p>
            <div v-for="g in library" :key="g.name" role="group" :aria-label="g.name" class="flex flex-col gap-1">
              <p class="text-small font-semibold text-charcoal">{{ g.name }}</p>
              <button v-for="b in g.items" :id="`pb-add-${b.type}`" :key="b.type" type="button" :disabled="taken(b.type)"
                class="flex w-full cursor-pointer items-center gap-2 rounded-button border border-ash bg-canvas px-2.5 py-1.5 text-left enabled:hover:border-blue enabled:hover:bg-blue-tint disabled:cursor-not-allowed disabled:bg-paper"
                @click="add(b.type)" @pointerdown="grab($event, { kind: 'new', type: b.type })">
                <span class="min-w-0 flex-1"><span class="block text-small font-medium text-charcoal">{{ b.name }}</span><span class="block text-micro text-fog">{{ taken(b.type) ? 'Trang này đã có biểu mẫu' : b.hint }}</span></span>
                <FieldKindIcon v-if="!taken(b.type)" name="grip" class="hidden text-fog @5xl:block" />
              </button>
            </div>
            <p v-if="!library.length" class="text-small text-fog">Không có khối nào khớp “{{ search }}”.</p>
          </template>
          <p v-else class="text-small text-fog">{{ readonly ? 'Các trang đang ở chế độ chỉ xem.' : 'Trang này không còn dùng được nên không thêm được khối.' }}</p>
        </div>

        <div v-else ref="tree" class="select-none min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          <BlockTree v-if="page.blocks.length && !orphan" :blocks="page.blocks" :selected="selected" :stop="stop" :faulty="faulty" :readonly="!editable"
            @pick="select($event); reveal($event)" @grab="(e, id) => grab(e, { kind: 'move', id }, !!(e.target as Element).closest('[data-grip]'))" />
          <p v-else class="px-2 text-small text-fog">Trang chưa có khối nào.</p>
        </div>
      </section>

      <section aria-label="Xem trang" class="min-h-0 w-full min-w-0 flex-1 flex-col @5xl:flex" :class="pane === 'page' ? 'flex' : 'hidden'">
        <div class="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-ash bg-canvas px-3 py-2">
          <div class="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <h2 class="min-w-0 truncate text-title font-semibold">{{ page.title }}</h2>
            <span class="text-small text-steel">Dữ liệu mẫu</span>
          </div>
          <div role="group" aria-label="Xem trên thiết bị" class="flex gap-1 rounded-input bg-paper p-1">
            <button v-for="d in devices" :id="`pb-device-${d}`" :key="d" type="button" :class="segment(device === d)" :aria-pressed="device === d" @click="device = d">{{ deviceName[d] }}</button>
          </div>
        </div>
        <div v-if="readonly || findings.length" class="flex shrink-0 flex-col gap-2 px-3 pt-2">
          <UiAlert v-if="readonly">Các trang đang ở chế độ chỉ xem.</UiAlert>
          <UiAlert v-if="findings.length" id="pb-findings" tone="wait">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <ul class="flex min-w-0 flex-col gap-1">
                <li v-for="(f, i) in findings" :key="i">
                  <button v-if="f.block" type="button" class="cursor-pointer text-left underline underline-offset-2" @click="select(f.block); focusBlock(f.block, false)">{{ f.message }}</button>
                  <template v-else>{{ f.message }}</template>
                </li>
              </ul>
              <UiButton v-if="repairable && !readonly" id="pb-repair" size="sm" :title="`Bỏ những phần không còn trong ${t('quyTrinh')}, giữ nguyên phần còn lại`" @click="emit('repair')">Sửa giúp</UiButton>
            </div>
          </UiAlert>
        </div>
        <div ref="scroller" class="min-h-0 flex-1 scroll-pt-12 scroll-pb-10 overflow-auto p-3 @5xl:p-4" @click="pick" @pointerdown="grabOnPage" @pointerover="hovered = under($event)" @pointerleave="hovered = null">
          <div v-if="orphan" class="mx-auto flex max-w-verify flex-col items-start gap-3 py-8">
            <p class="text-body">Bước của trang này không còn trong {{ t('quyTrinh') }}, nên người dùng không mở được trang.</p>
            <UiButton v-if="!readonly" id="pb-drop-orphan" @click.stop="dropPage">Xóa trang này</UiButton>
          </div>
          <div v-else ref="sheet" class="mx-auto rounded-md border border-ash bg-canvas px-4 pt-8 pb-5 select-none" :style="FRAME[device]">
            <PageView :page="shown" :app="view" :data="data" :device="device" designing>
              <template #block="{ block: b }">
                <BlockHandle :id="b.id" :name="catalog()[b.type].name" :label="label(findBlock(page.blocks, b.id)!)" :selected="b.id === selected" :hovered="b.id === hovered && !drag" :stop="b.id === stop"
                  :faulty="faulty.has(b.id)" :empty="!!b.children && !b.children.length" :readonly="!editable" @grab="grab($event, { kind: 'move', id: b.id }, true)" @add="openLibrary($event, b.id)" />
              </template>
            </PageView>
            <p v-if="!page.blocks.length" class="py-6 text-center text-body text-fog">Trang chưa có khối nào. {{ readonly ? '' : 'Bấm Thêm khối, hoặc kéo một khối từ danh sách vào đây.' }}</p>
            <UiButton v-if="!readonly" id="pb-add-end" size="sm" class="mx-auto mt-6 flex!" @click.stop="openLibrary('end')">Thêm khối</UiButton>
          </div>
        </div>
        <div v-if="block && editable" role="toolbar" :aria-label="`Thao tác với ${nameOf(block)}`" class="flex shrink-0 flex-wrap items-center gap-1 border-t border-ash bg-canvas px-3 py-1.5">
          <button id="pb-up" type="button" :class="ACTION" title="Alt + mũi tên lên" :disabled="!can('up')" @click="go('up')"><FieldKindIcon name="up" />Lên</button>
          <button id="pb-down" type="button" :class="ACTION" title="Alt + mũi tên xuống" :disabled="!can('down')" @click="go('down')"><FieldKindIcon name="down" />Xuống</button>
          <button id="pb-in" type="button" :class="ACTION" title="Alt + mũi tên phải: đưa vào khối chứa bên cạnh" :disabled="!can('in')" @click="go('in')">Vào trong</button>
          <button id="pb-out" type="button" :class="ACTION" title="Alt + mũi tên trái: đưa ra khỏi khối chứa" :disabled="!can('out')" @click="go('out')">Ra ngoài</button>
          <button id="pb-copy" type="button" :class="ACTION" title="Ctrl + D" @click="copy">Nhân bản</button>
          <button id="pb-settings" type="button" class="@5xl:hidden" :class="ACTION" @click="openSettings">Cài đặt</button>
          <button id="pb-remove" type="button" class="ml-auto text-red!" :class="ACTION" title="Delete" @click="remove"><FieldKindIcon name="trash" />Xóa</button>
        </div>
      </section>

      <section aria-label="Cài đặt" data-settings class="min-h-0 w-full min-w-0 flex-col border-ash bg-canvas @5xl:flex @5xl:w-80 @5xl:shrink-0 @5xl:border-l" :class="pane === 'settings' ? 'flex' : 'hidden'">
        <div class="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b border-ash px-4">
          <h2 class="min-w-0 truncate text-title font-semibold">{{ block ? catalog()[block.type].name : 'Cài đặt trang' }}</h2>
          <UiButton v-if="block" id="pb-to-page" variant="link" class="text-small" @click="select(null)">Cài đặt trang</UiButton>
        </div>
        <div class="min-h-0 flex-1 overflow-y-auto">
          <Inspector :flow="flow" :graph="graph" :page="page" :block="block" :pages="pages" :roles="roles" :registers="registers" :workflows="workflows" :readonly="!editable"
            :findings="block ? findings.filter((f) => f.block === block!.id) : []" :customized="customized(page.id)" :removable="!isGenerated(flow, workspace, page.id)"
            @block="commit(updateBlock(flow, workspace, page.id, block!.id, $event))" @page="commit(updatePage(flow, workspace, page.id, $event))" @remove="dropPage" @reset="follow" @share="sharing = 'export'" />
        </div>
      </section>
    </div>

    <LayoutImport v-if="sharing === 'import'" :flow="flow" :workspace="workspace" :page="orphan ? null : page" @add="addShared" @close="sharing = null" />
    <LayoutExport v-if="sharing === 'export'" :page="page" :pages="pages" @close="sharing = null" />
    <Teleport to="body">
      <div v-if="drag" data-theme-current class="pointer-events-none">
        <span v-if="line" data-drop-line class="fixed z-60 rounded-pill" :class="drag.refusal ? 'bg-red' : 'bg-blue'" :style="line"></span>
        <span class="fixed z-60 max-w-80 rounded-button border bg-canvas px-2.5 py-1.5 text-small font-semibold shadow-overlay" :class="drag.refusal ? 'border-red text-red-deep' : 'border-blue text-blue-deep'"
          :style="{ left: px(drag.x + 14), top: px(drag.y + 14) }">{{ drag.refusal ? refusalText(drag.refusal) : heldName + into }}</span>
      </div>
    </Teleport>
  </div>
</template>
