<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The canvas designer screen: one graph in model/graph-state.ts, edited by the board, the inspector and the process dialog
     through ops. Drafts, the server check, deploy and the 409 paths are handled here; the check's prepared graph comes from
     POST …/canvas/check, since web code does not import from app/server at run time. -->
<script setup lang="ts">
import { computed, defineAsyncComponent, inject, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch, type PropType, type Ref } from 'vue'
import type { CanvasAssistantNote, CanvasCheckResponse, CanvasFromSpecResponse, CanvasOpenResponse, CanvasProcessResponse, CanvasReadinessResponse, CanvasTemplateItem, CanvasTemplatesResponse, CanvasTryBatchResponse, CanvasTryResponse, NhapDetailResponse } from '../../../../server/canvas/types.ts'
import type { ThayDoiImpactResponse } from '../../../../server/ekg/types.ts'
import type { AdminProcessesResponse, AdminProcessRow } from '../../../../server/workflow/types.ts'
import type { Field, Summary } from '../../../../server/registers/model.ts'
import { api } from '../../core/api.ts'
import { NAVIGATE, REFRESH, RELOAD, ROUTE, RUN } from '../../core/run.ts'
import { config, t, T } from '../../core/terms.ts'
import { dateTime } from '../../core/format.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiPanel from '../../ui/UiPanel.vue'
import FlowDiagram from '../../ui/FlowDiagram.vue'
import UiIconButton from '../../ui/UiIconButton.vue'
import UiIcon from '../../ui/UiIcon.vue'
import { defaultManager } from './model/managers.ts'
import { CHECK_AFTER_MS, debounce } from '../../core/debounce.ts'
import { createPreview } from './model/preview-state.ts'
import { watchTyping } from './model/typing.ts'
import { conflictFrom, conflictKind, createAutosave, canvasDraft, draftKey, dropDraft as dropStored, newDraftBase, restoreOffer, type DeployConflict, type DraftRecord, type RestoreOffer } from './model/session.ts'
import { sameDraft } from './model/graph-equal.ts'
import DeployDialog from './components/DeployDialog.vue'
import InUseDialog from './components/InUseDialog.vue'
import { dryRun, wordOfRun } from './model/dry-run.ts'
import { stepSentences } from './model/step-view.ts'
import StudioPanel from './StudioPanel.vue'
import { createGraphState } from './model/graph-state.ts'
import { livePlugins, titleOf } from './model/blocks.ts'
import { laidOut, starterGraph, tidy } from './model/step-ops.ts'
import { applyOps, moveOps } from './model/ops.ts'
import { autoLayout } from './model/layout.ts'
import { historyShortcut } from './model/board-events.ts'
import { foldSteps, groupNodeId, groupsOf, renameGroupOps, toggleGroupOps, ungroupOps, type FoldedStep } from './model/groups.ts'
import { loadLayout, withLayout } from './model/group-actions.ts'
import { sizeOps } from './model/summary.ts'
import JsonEditor from './components/JsonEditor.vue'
import CanvasBoard from './components/CanvasBoard.vue'
import Palette from './components/Palette.vue'
import StepsView from './components/StepsView.vue'
import UiMenu from '../../ui/UiMenu.vue'
import Inspector from './components/Inspector.vue'
import GroupPanel from './components/GroupPanel.vue'
import ProcessInfoDialog from './components/ProcessInfoDialog.vue'
import StatusBar from './components/StatusBar.vue'
import FindingList from './components/FindingList.vue'
import RunLog from './components/RunLog.vue'
import RunResultCard from './components/RunResultCard.vue'
import StartCard from './components/StartCard.vue'
import AppTemplateDialog from './components/AppTemplateDialog.vue'
import AppDesigner from './components/AppDesigner.vue'
import ViewSwitch, { type EditorView } from './components/AppViewSwitch.vue'
import AppExportDialog from './components/AppExportDialog.vue'
import AppHistory from './components/AppHistory.vue'
import AppPublishDialog from './components/AppPublishDialog.vue'
import { hasInstallDialog, loadInstallDialog } from './model/app-builder.ts'
import { appClient, asApp, type AppFinding, type AppSummary } from './model/app-release.ts'
import { useAppSession } from './model/app-session.ts'
import { tabSlots } from './model/draft-slots.ts'
import { roleNamer } from './model/managers.ts'
import { isLinkProblem } from './model/record-link.ts'
import { studioKey } from '../../../../server/studio/workspace.ts'
import { isStudioKey } from '../../../../server/workflow/system.ts'
import { intakeItem } from '../workflow/admin-apps.ts'
import IntakeStop from '../workflow/IntakeStop.vue'
import { appFindings, type AppCanvasFinding, type PageRef } from './model/app-workspace.ts'
import { applicationTemplates as apps } from '../../../../server/studio/templates.ts'
import CanvasAssistant from './components/CanvasAssistant.vue'
import AssistantNotes from './components/AssistantNotes.vue'
import TryPanel from './components/TryPanel.vue'
import DataPanel from './components/DataPanel.vue'
import ImportDialog from './components/ImportDialog.vue'
import { clearGoiY, readGoiY, saveGoiY } from './model/assistant.ts'
import { convertOldDraft } from './model/old-draft.ts'
import { NOTE_SIZE, PREFIX, nextId, partId, usedIds } from './model/contract.ts'
import { revealOrder } from './model/flow-view.ts'
import { ackKey } from './model/fixes.ts'
import { findingKey, resolveFindingTarget } from './model/finding-guide.ts'
import { cleanText } from './model/text.ts'
import { routeOf, DESCRIBE_KEY, DRAW_CHANNEL } from '../../core/router.ts'
import { pathUpTo } from './model/try-state.ts'
import { readPicked } from './model/zip-read.ts'
import type { BoardOverlay, CanvasCatalog, CanvasCatalogRole, CanvasDiagram, CanvasFinding, CanvasGraph, CanvasNode, CanvasProcessMeta, GraphOp, PathView, PathViewStep, StartNode, StorageLike, SuggestResponse } from './model/types.ts'
import type { CanvasBoardExpose, HandoffPayload, ImportAnswer, RunLine, RunState, TryCoverageEvent, TryPlayEvent } from './components/types.ts'
import type { FocusTarget } from './forms/form-props.ts'

type LiveCatalog = CanvasCatalog & { roles: CanvasCatalogRole[] }
type CanvasOffer = RestoreOffer & { key: string; draft: DraftRecord & { graph: CanvasGraph } }
type CanvasGoiY = { notes: CanvasAssistantNote[]; aiCriteria: string[]; aiNgoai?: boolean }
type ActiveTryRun = Omit<TryPlayEvent, 'view'> & { view: Omit<PathView, 'steps'> & { steps: FoldedStep<PathViewStep>[] }; total: number }
type ApiErrorLike = { message?: string; status?: number; body?: { findings?: CanvasFinding[] } }

const props = defineProps({ processKey: String, appId: String, describe: String, draft: String, serverDraft: String, focusField: String, userRoles: { type: Array as PropType<string[]>, required: true }, username: { type: String, required: true }, busy: String })
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const refresh = inject(REFRESH)!

// Read once: a window widened later must not turn a phone's read-only page into a board that skipped the draft offer.
const wide = typeof matchMedia === 'function' ? matchMedia('(min-width: 760px)').matches : true

const catalog = shallowRef<LiveCatalog | null>(null)
watch(catalog, (c) => { livePlugins.value = c?.plugins ?? [] }) // the palette and drops read the installed plugins
const store = createGraphState({ graph: starterGraph({ managers: [] }) })
const state = shallowRef(store.get())
// Undo and redo from the keyboard work wherever focus is on this page, not only inside the board.
function onHistoryKey(e: KeyboardEvent) {
  const r = editable.value && historyShortcut(e)
  if (!r) return
  e.preventDefault()
  store[r]()
}
onMounted(() => document.addEventListener('keydown', onHistoryKey))
onBeforeUnmount(() => document.removeEventListener('keydown', onHistoryKey))
const held = ref(false)
const baseVersion = ref<number | null>(null)
const bundled = ref(false)
const originalName = ref('')
const running = ref(0)
const loadError = ref('')
const keyStatus = ref('new')
const replaces = shallowRef<CanvasCheckResponse['replaces']>(null)
const renamed = shallowRef<{ from: string; to: string } | null>(null)
const answeredOnce = ref(false)
const checkFailed = ref(false)
const offers = shallowRef<CanvasOffer[]>([]) // drafts left in this browser, and the one chosen
const offer = shallowRef<CanvasOffer | null>(null)
// A draft an AI assistant built on the server (?ban-nhap=): while it is fetched or the person is asked, the browser-draft offer stays hidden.
const serverWait = ref(wide && !props.processKey && !!props.serverDraft)
const serverAsk = shallowRef<NhapDetailResponse | null>(null)
const serverError = ref('')
const conflict = shallowRef<DeployConflict | null>(null)
const openNewerError = ref('')
const overwrites = ref<number | null>(null)
const confirming = ref(false)
const deployError = ref('')
// What the draft changes for a process already deployed (POST /api/thay-doi/:key/nhap), shown in the deploy confirm. A failure
// is said there and does not block the deploy.
const impact = shallowRef<ThayDoiImpactResponse | null>(null)
const impactError = ref('')
const listOpen = ref(false)
const listNotice = ref('')
const infoOpen = ref(false)
const infoTarget = shallowRef<FocusTarget | null>(null)
const savedAt = ref('') // the time of the last write to this browser, '' while one is on its way
const saveFailed = ref(false)
const board = ref<CanvasBoardExpose>(null!)
// P5: the start card, the assistant, the modes (try, data, path: at most one), the reveal, fixes, notes and import.
const started = ref(false)
const startError = ref('')
const side = ref<'assistant' | 'try' | null>(null) // the right-hand card: 'assistant' or 'try'
const assistantText = ref('')
const assistantRun = ref(0)
const assistantError = ref('')
// While the AI draws, its card leaves the corner for the middle of the board (dimmed behind it), glowing; it fades out once the
// draft is placed. A failed or stopped run stays in the middle with its buttons until closed.
const assistantPhase = ref('idle') // from CanvasAssistant: 'idle' | 'working' | 'result'
const handingOff = ref(false)
const fading = ref(false)
const FADE_MS = 500
const goiY = shallowRef<CanvasGoiY | null>(null)
const dataOpen = ref(false)
const dataVariable = ref<string | null>(null)
const tryRun = shallowRef<ActiveTryRun | null>(null) // the run on the board: { name, answer, view, ok } from the try panel
const runState = ref<RunState | null>(null) // the player's { index, phase, paused, stepMode, done, speed }, from the board
const coverage = shallowRef<TryCoverageEvent | null>(null) // { uncovered: edge ids, note } after "Chạy hết"
const wantStep = ref(false) // "Từng bước" stays on from one run to the next
const pathMark = shallowRef<{ path: string[]; selection: string | null } | null>(null) // { path, selection }: cleared when the selection moves from where it was set, or on an edit
const revealShown = shallowRef<Set<string> | null>(null)
const revealCount = ref(0)
const acknowledged = ref(new Set<string>()) // this session only: never saved, reset on every open
const fixStale = ref(false)
const importOpen = ref(false)
const importEntry = ref('')
const importAnswer = shallowRef<ImportAnswer | null>(null)
// The graph the last check answer was adopted as: a fix is ops against that graph only (Decision 2).
let answered: CanvasGraph | null = null
// focusNode already centres the block it selects; a reveal pan then would cut its zoom short.
let focusing = false
// A pointer click may be the first half of a double-click: its reveal pan waits so the second click still lands on the block.
let clickPanTimer: ReturnType<typeof setTimeout> | null = null
let byPointer = false
const pickBlock = (id: string | null) => { byPointer = true; store.select(id); byPointer = false }

// Positions count here: a draft whose only change is a moved block still holds work. The check loop compares whole wires.
const DRAFT = { payloadKey: 'graph', same: sameDraft as (a: unknown, b: unknown) => boolean }
// Every draft has a slot per tab. A new one moves to the application's slots when it is first saved (attached below).
const appSlot = (id: string) => draftKey(props.username, `ung-dung+${id}`, 'canvas')
// Merely reading localStorage throws where the browser blocks it. Every use below is guarded, so a blocked one acts as a full one.
const storage = (() => { try { return localStorage } catch { return null } })() as StorageLike
const slotsFor = (base: string) => tabSlots(storage, base, (() => { try { return sessionStorage } catch { return null } })(), props.username)
const homeSlot = () => (props.processKey ? draftKey(props.username, props.processKey, 'canvas') : newDraftBase(props.username))
let slots = slotsFor(props.appId ? appSlot(props.appId) : homeSlot())
const makeAutosave = () => createAutosave({ storage, key: slots.own, onFail: () => { saveFailed.value = true }, onSaved: () => {
  if (goiY.value) saveGoiY(storage!, slots.own, goiY.value)
  slots.wrote()
  saveFailed.value = false
  savedAt.value = clock(Date.now())
} })
let autosave = makeAutosave()
// The pack's AI suggestion this page was opened to draw, read once. A leftover draft must not hide it.
const describedKey = `${DESCRIBE_KEY}${props.describe}`
const describedRaw = (() => {
  if (!wide || props.processKey || !props.describe) return ''
  try { return storage?.getItem(describedKey) ?? '' } catch { return '' }
})()
// What the pack page's small canvas already drew (the assistant's answer): drawn the same again, with no new AI call.
const handed: HandoffPayload | null = (() => {
  try { const v = JSON.parse(describedRaw); return v && typeof v === 'object' && v.spec && typeof v.spec === 'object' ? v : null } catch { return null }
})()
const described = handed ? '' : cleanText(describedRaw).trim()
const forgetGoiY = () => { clearGoiY(storage!, slots.at()); goiY.value = null }
const dropDraft = () => { dropStored(storage!, slots.own); slots.release(); goiY.value = null }
// Deployed, or given up for the version on the server.
const finishDraft = () => { autosave.clear(); dropDraft() }
let mounted = true
onBeforeUnmount(() => { mounted = false; stopReveal() })

const graph = computed(() => state.value.graph)
const viewOnly = computed(() => state.value.viewOnly)
const editable = computed(() => held.value && wide && viewOnly.value === null)
const creating = computed(() => baseVersion.value === null)
// The application's findings are worked out from the graph on the board, so they are never older than it.
const pageFindings = computed((): AppCanvasFinding[] => (studio.value ? [] : appFindings(graph.value)))
// The server sends the page findings too (codes app-*); the ones computed here follow the draft at once and can be repaired.
// An application has a key of its own, so a process of the same name does not stand in its way.
const flowFindings = computed(() => state.value.findings.filter((f) => !f.code.startsWith('app-') && !(isApp.value && (f.code === 'key-taken' || f.code === 'system-key'))))
// An empty name stops a process through its key, which comes from the name; an application's does not.
const unnamed = computed((): CanvasFinding[] => (isApp.value && !graph.value.process.name.trim() ? [{ severity: 'error', code: 'process-name', message: 'Hãy đặt tên ứng dụng.' }] : []))
const findings = computed((): CanvasFinding[] => [...unnamed.value, ...flowFindings.value, ...pageFindings.value])
const flowErrors = computed(() => [...unnamed.value, ...flowFindings.value].filter((f) => f.severity === 'error'))
const errors = computed(() => findings.value.filter((f) => f.severity === 'error'))
const warnings = computed(() => [...new Set(findings.value.filter((f) => f.severity === 'warning').map((f) => f.message))])
const inspector = ref<{ openSetup: (target?: FocusTarget | null) => void } | null>(null)
// A double-click or Enter on a block, or a finding: the step is opened at what it asks, in the view that is on the screen.
async function openSetup(id: string, target?: FocusTarget) {
  clearTimeout(clickPanTimer!)
  if (view.value === 'app') view.value = 'steps'
  store.select(id)
  await nextTick()
  // The card already asks it; the fields a dialog shows still say what is wrong with them.
  if (view.value === 'steps') return void steps.value?.openSetup(target && !['field', 'lookup', 'rule'].includes(target.kind ?? '') ? { ...target, title: undefined, detail: undefined } : target)
  inspector.value?.openSetup(target)
  board.value?.revealNode?.(id)
}
// Single-item behaviour (inspector, reveal, path marks) applies only when exactly one thing is selected.
const single = computed(() => (state.value.selection.length === 1 ? state.value.selection[0] : null))
const selected = computed(() => graph.value.nodes.find((n) => n.id === single.value) ?? null)
// A selected collapsed group (`group:<id>`) has its own panel, in the inspector's place.
const selectedGroup = computed(() => groupsOf(graph.value).find((g) => g.collapsed && groupNodeId(g.id) === single.value) ?? null)
const panelOpen = computed(() => !!(selected.value || selectedGroup.value))
// Group edits lay the graph out again in the same undo step; "open the group and pick a member" ends with the member selected.
const groupEdit = (ops: GraphOp[]) => dispatch(withLayout(graph.value, ops))
// The members are board nodes, which take no focus, so after the panel goes the board does.
async function openGroup() {
  groupEdit(toggleGroupOps(graph.value, selectedGroup.value!.id))
  await nextTick()
  board.value?.focus?.()
}
async function pickMember(id: string) {
  const gid = selectedGroup.value?.id
  if (gid) groupEdit(toggleGroupOps(graph.value, gid))
  store.select(id)
  await nextTick()
  board.value?.focus?.()
}
function closeGroup() {
  store.select(null)
  board.value?.focus?.()
}
// Enter goes into the panel, Esc comes back to the drawing with the block still selected; an open list or dialog takes its Esc first.
const backToBoard = (e: KeyboardEvent) => { if (!e.defaultPrevented) { e.preventDefault(); board.value?.focus?.() } }
const conflictIs = computed(() => (conflict.value ? conflictKind(conflict.value, baseVersion.value) : ''))
const processName = computed(() => graph.value.process.name || `${T('quyTrinh')} chưa đặt tên`)
const isNew = computed(() => baseVersion.value === null && !props.processKey)
// An application: a graph with pages of its own that is no process deployed under a plain key. It is saved and published through the
// release store (model/app-session.ts); everything else deploys as before.
const app = useAppSession({ client: appClient(api), graph, store, run,
  keep() { saveDraft(); autosave.flush() },
  attached(row) {
    autosave.clear()
    slots.release()
    if (slots.base !== appSlot(row.id)) {
      clearGoiY(storage!, slots.own)
      slots = slotsFor(appSlot(row.id))
    }
    autosave = makeAutosave()
    savedAt.value = ''
    history.replaceState(null, '', routeOf('canvas', {}, { 'ung-dung': row.id }))
    if (app.dirty.value) saveDraft()
  },
  async released(message, first) {
    await refresh()
    readInUse()
    if (first === null) toast({ title: graph.value.process.name, message })
    else inUse.value = { key: studioKey(app.row.value!.id), later: !first }
  },
})
const isApp = computed(() => {
  if (app.row.value) return true
  const { workspace, keySource, key } = graph.value.process
  return isNew.value && !studio.value && !!workspace && !(keySource === 'imported' && !key.startsWith('pfapp-') && replaces.value)
})
// What runs under this draft, as the list of processes says it: only with it can the editor stop taking cases, or take them again.
const listed = shallowRef<AdminProcessRow[]>([])
const intake = ref<InstanceType<typeof IntakeStop> | null>(null)
const release = computed(() => {
  const key = app.row.value ? app.row.value.active !== null && studioKey(app.row.value.id) : baseVersion.value !== null && props.processKey && !isStudioKey(props.processKey) && props.processKey
  return (key && listed.value.find((p) => p.key === key)) || null
})
const readInUse = () => { if (wide) api<AdminProcessesResponse>('/admin/processes').then((list) => { listed.value = list }, () => {}) }
const intakeOf = () => ({ key: release.value!.key, name: release.value!.name ?? processName.value, running: release.value!.running })
// The process just put into use, while its panel is open.
const inUse = shallowRef<{ key: string; later: boolean } | null>(null)
// An ordinary process as the server gave it: equal to the board, there is nothing to put into use.
const served = shallowRef<CanvasGraph | null>(null)
const unchanged = computed(() => (isApp.value ? !!app.row.value && app.unchanged.value : !!served.value && overwrites.value === null && sameDraft(graph.value, served.value)))
const studio = ref(false)
// "Các bước", "Sơ đồ" or "Giao diện": three views of the one draft. The board stays mounted, so its zoom and place are kept.
const view = ref<EditorView>('steps')
const steps = ref<{ openSetup: (target?: FocusTarget | null) => Promise<void> } | null>(null)
const json = ref<{ begin: () => void } | null>(null)
const pageFocus = shallowRef<PageRef | null>(null)
const linked = inject(ROUTE, null)
function openView(next: EditorView, at: PageRef | null = null) {
  if (next === 'app') { store.select(null); listOpen.value = false; pageFocus.value = at }
  // The dry-run stands beside the steps as it stands beside the drawing; there it also plays.
  if (next !== 'flow') setMode(next === 'steps' && side.value === 'try' ? 'try' : null)
  if (view.value === 'flow') board.value?.run?.stop()
  view.value = next
  if (next === 'flow' && tryRun.value) void playRun()
}
// The assistant plays on the drawing; the dry-run is read where the person is, and what is left to do is asked on the steps.
watch(side, (now) => {
  if (now === 'assistant') view.value = 'flow'
  else if (now === 'try' && view.value === 'app') view.value = 'steps'
}, { flush: 'sync' })
watch(listOpen, (now) => { if (now && view.value === 'app') view.value = 'steps' })
const showStart = computed(() => isNew.value && !started.value)
// The start screen takes the button that was pressed with it: the keyboard goes on from the name of what was made.
watch(showStart, async (on) => {
  await nextTick()
  if (!on && globalThis.document?.activeElement === document.body) document.getElementById?.('c-name')?.focus()
})
const visibleFindings = computed(() => findings.value.filter((f) => !acknowledged.value.has(ackKey(f))))
// Everybody in the groups of a step is gone or was never there.
const nobody = computed(() => { const f = visibleFindings.value.find((x) => x.code === 'org-role-no-holder' && x.node && graph.value.nodes.find((n) => n.id === x.node)?.kind !== 'end'); return f ? { step: nameOfBlock(f.node!), finding: f } : null })
const blockNotes = computed(() => {
  const out: Record<string, number> = {}
  for (const n of goiY.value?.notes ?? []) if (n.node != null) out[n.node] = (out[n.node] ?? 0) + 1
  return out
})
const looseNotes = computed(() => (goiY.value?.notes ?? []).filter((n) => n.node == null))
const blockTotal = computed(() => graph.value.nodes.length)
// The board takes one overlay; the reveal wins while it runs.
const overlay = computed((): BoardOverlay | null => {
  if (revealShown.value) return { mode: 'reveal', shown: revealShown.value }
  if (side.value === 'try' && tryRun.value) {
    const { index = 0, phase = 'pulse', done = false } = runState.value ?? {}
    const up = pathUpTo(tryRun.value.view, done ? null : index)
    // The way out of the block the dot is on is taken only once the dot is on it.
    const out = tryRun.value.view.steps[index]?.edge
    if (!done && phase !== 'travel' && out) { up.edges = new Set(up.edges); up.edges.delete(out) }
    return { mode: 'try', ...up, current: done ? null : tryRun.value.view.steps[index]?.node ?? null }
  }
  if (side.value === 'try' && coverage.value) return { mode: 'coverage', uncovered: coverage.value.uncovered }
  if (dataOpen.value && dataVariable.value) return { mode: 'data', variable: dataVariable.value }
  if (pathMark.value) return { mode: 'path', path: pathMark.value.path }
  return null
})
const draftStatus = computed(() => [release.value?.stopped && 'Đã ngừng nhận', saveStatus.value].filter(Boolean).join(' · '))
const saveStatus = computed(() => (saveFailed.value ? 'Chưa lưu được bản nháp' : app.row.value ? (app.dirty.value ? 'Chưa lưu' : unchanged.value ? 'Chưa có thay đổi' : app.savedAt.value ? `Đã lưu lúc ${clock(app.savedAt.value)}` : 'Đã lưu') : unchanged.value ? 'Chưa có thay đổi' : savedAt.value ? `Đã lưu trên máy này lúc ${savedAt.value}` : ''))
const clock = (at: number | string) => new Date(at).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })
// The start screen offers these itself.
const menu = computed(() => showStart.value ? [] : [
  ...(isApp.value && app.row.value ? [{ id: 'history', label: 'Phiên bản', disabled: !!props.busy }] : []),
  ...(!studio.value ? [{ id: 'import', label: 'Nhập và xuất' }] : []),
  ...(release.value ? [{ ...intakeItem(release.value.stopped), disabled: !!props.busy }] : []),
  ...(config.value.ai && isNew.value && !studio.value && !isApp.value ? [{ id: 'ai', label: `AI vẽ ${t('quyTrinh')}` }] : []),
])
const MENU: Record<string, () => unknown> = { history: () => app.openHistory(), import: () => openImport(), ai: () => openAssistant(),
  stop: () => intake.value!.stop(intakeOf()), resume: () => intake.value!.resume(intakeOf()) }
const pickMenu = (id: string) => { MENU[id]?.() }
const conflictBox = ref<HTMLElement | null>(null)
const checkFailedBox = ref<HTMLElement | null>(null)
async function reveal(box: Ref<HTMLElement | null>) {
  await nextTick()
  box.value?.scrollIntoView({ block: 'start' })
  box.value?.focus({ preventScroll: true })
}
watch(conflict, (found) => { if (found) reveal(conflictBox) }, { flush: 'post' })

// Only an edit (an op, undo or redo) writes a draft and asks the server; opening, a check's answer and a restore do neither.
store.onChange((snap, { committed }) => {
  const after = snap.selection.length === 1 ? snap.selection[0] : null
  const moved = snap.selection.join() !== state.value.selection.join()
  state.value = snap
  if (pathMark.value && (committed || after !== pathMark.value.selection)) pathMark.value = null
  // Spec §4: the board pans so a block just selected stays in view beside the inspector (a no-op for an edge or a note).
  if (moved) clearTimeout(clickPanTimer!)
  if (moved && after && !focusing) {
    if (byPointer) clickPanTimer = setTimeout(() => board.value?.revealNode?.(after), 300)
    else board.value?.revealNode?.(after)
  }
  if (!committed) return
  listNotice.value = ''
  started.value = true // an edit under the start card shows the board it changed
  // The dry-run answered about the graph before this edit; the reveal showed a graph an undo may have taken back.
  clearRun()
  stopReveal()
  saveDraft()
  check.schedule()
})
// Card sizes follow the summary, so the same undo step carries the size changes of the blocks it touched, and a drawing that was laid out
// is laid out for the new sizes.
const withSizes = (ops: GraphOp[]): GraphOp[] => { try {
  const next = applyOps(graph.value, ops), sizes = catalog.value ? sizeOps(next, catalog.value) : []
  return !sizes.length ? ops : laidOut(next, [...next.nodes, ...next.notes]) ? withLayout(graph.value, [...ops, ...sizes]) : [...ops, ...sizes]
} catch (err) { console.warn('canvas: card sizes not synced', (err as Error).message); return ops } }
const dispatch = (ops: GraphOp[] | null | undefined) => { if (ops?.length) store.dispatch(withSizes(ops)) }

const readProcess = (key: string) => api<CanvasProcessResponse>(`/admin/canvas/process/${encodeURIComponent(key)}`)
const viewOnlyReasonOf = (answer: CanvasProcessResponse) => answer.graph.viewOnly!.reasons.join(' ')
function holdProcess(answer: CanvasProcessResponse) {
  baseVersion.value = answer.version
  bundled.value = answer.bundled === true
  running.value = answer.running
  originalName.value = answer.graph.process.name
  store.replace({ graph: answer.graph, viewOnly: answer.graph.viewOnly, diagram: answer.diagram })
  // A package with no diagram positions is laid out once; that is no edit, so it is neither an undo step nor a draft.
  layoutOnce(answer.graph)
  served.value = graph.value
}
// Groups too: a collapsed one sits at its first member's stored place, which leaves a gap in a bundled process's row.
function layoutOnce(g: CanvasGraph) {
  const laid = loadLayout(g)
  if (laid) store.adopt(laid)
}
async function load() {
  catalog.value = await api<LiveCatalog>('/admin/builder/catalog')
  readOrg()
  if (props.appId) {
    const next = await app.load(props.appId)
    started.value = true
    store.replace({ graph: next, viewOnly: next.viewOnly })
    layoutOnce(next)
    app.saved.value = graph.value
    readInUse()
    return
  }
  if (!props.processKey) {
    const manager = defaultManager(props.userRoles, catalog.value.roles)
    store.replace({ graph: starterGraph({ managers: manager ? [manager] : [] }) })
    return
  }
  holdProcess(await readProcess(props.processKey))
  readInUse()
}
// Only on opening. A draft that is not a canvas graph is dropped, not offered.
function offerDraft() {
  if (viewOnly.value !== null) return
  if (props.draft === 'moi') return history.replaceState(null, '', routeOf('canvas')) // asked on the management page; a reload asks again
  offerFrom(props.processKey || props.appId ? { graph: graph.value, version: app.row.value?.revision ?? baseVersion.value! } : null)
}
function offerFrom(server: { graph: CanvasGraph; version: number } | null) {
  offers.value = slots.found().flatMap((key) => {
    const found = restoreOffer(canvasDraft(storage!, key), server, DRAFT)
    if (found) return [{ ...found, key } as CanvasOffer]
    dropStored(storage!, key) // it holds nothing the server does not
    return []
  })
  // A page that hands a draft over leaves it under the bare key.
  const handedOver = props.draft === 'tiep' ? offers.value.find((o) => o.key === slots.base) : undefined
  if (offers.value.length) choose(handedOver ?? offers.value[0])
}
function choose(next: CanvasOffer) {
  offer.value = next
  slots.take(next.key)
}
const offerName = (o: CanvasOffer) => o.draft.graph.process.name || `${T('quyTrinh')} chưa đặt tên`
const offerTime = (o: CanvasOffer) => (o.draft.at ? dateTime(o.draft.at as number) : '')
// The retired form's draft becomes a canvas draft before the offer. Only an editable board on a computer: nothing is read or dropped elsewhere.
const convertError = ref('')
async function convertOld() {
  if (!wide || viewOnly.value !== null) return
  const done = await convertOldDraft({ storage, username: props.username, key: props.processKey, canvasKey: slots.base, ask: (body) => api<CanvasFromSpecResponse>('/admin/canvas/from-spec', { method: 'POST', body }) })
  convertError.value = (done as { failed?: string })?.failed ? `Chưa mở được bản nháp cũ: ${(done as { failed?: string }).failed}` : ''
}
const reloadCatalog = () => api<LiveCatalog>('/admin/builder/catalog').then((c) => { catalog.value = c; readOrg() }, () => {})
// Who lacks a unit or a head, and which groups nobody is in, is said where people are chosen; without it that is only left out.
const readOrg = () => { api<CanvasReadinessResponse>('/admin/canvas-readiness').then((org) => {
  const empty = new Set(org.rolesWithoutHolder.map((r) => r.ma))
  if (catalog.value) catalog.value = { ...catalog.value, org, roles: catalog.value.roles.map((r) => (empty.has(r.ma) ? { ...r, nobody: true } : r)) }
}, () => {}) }
// One load at a time: a second answer arriving after the person began drawing would overwrite what was drawn.
let loading: Promise<void> | null = null
const open = () => {
  loading ??= run('Đang mở…', async () => {
    loadError.value = ''
    try {
      await load()
    } catch (e) {
      loadError.value = (e as ApiErrorLike)?.message || 'Lỗi không rõ'
      // The process is gone, and the draft may be all that is left of it. Any other failure may pass, so the draft just waits.
      if ((e as ApiErrorLike)?.status === 404 && catalog.value && wide) {
        await convertOld()
        offerFrom(null)
      }
      return
    }
    // Held only once the offer is decided, so the board never shows the server graph for a moment before the offer.
    // A phone only shows the diagram, so a draft is neither offered nor dropped there.
    if (wide) {
      await convertOld()
      offerDraft()
    }
    // Read before the board is held, so nothing can be edited in the meantime and then replaced by the hand-over.
    let fetched: NhapDetailResponse | null = null
    if (serverWait.value) {
      try { fetched = await api<NhapDetailResponse>(`/admin/canvas/nhap/${encodeURIComponent(props.serverDraft!)}`) } catch (e) { serverError.value = (e as ApiErrorLike)?.message || 'Lỗi không rõ'; serverWait.value = false }
    }
    if (!mounted) return
    held.value = true
    // The management page links to either side of a process or an application.
    if ((props.processKey || props.appId) && viewOnly.value === null && linked?.value.query.xem === 'giao-dien') openView('app')
    if (viewOnly.value === null && linked?.value.query.xem === 'so-do') openView('flow')
    // The management page already asked: "Vẽ tiếp bản nháp" arrives as ?nhap=tiep, so the offer is not shown twice.
    if (fetched) { if (offer.value) serverAsk.value = fetched; else answerServer(fetched) }
    else if (props.draft === 'tiep' && offer.value) restore()
    else if (!offer.value) { preview(); startDescribed(); openFocusedField() }
  }).finally(() => { loading = null })
  return loading
}

// The race is in model/preview-state.ts: an answer applies only to the graph it was asked about, else the current one is asked.
const typing = watchTyping(document)
onBeforeUnmount(typing.stop)
let drawnFromPack = false
const preview = createPreview<{ graph: CanvasGraph; baseVersion: number | null }, CanvasCheckResponse>({
  wireOf: () => (editable.value ? { graph: app.row.value ? asApp(graph.value, app.row.value.id) : isApp.value && graph.value.process.keySource === 'name' ? asApp(graph.value) : graph.value, baseVersion: baseVersion.value } : null),
  ask: (wire) => api<CanvasCheckResponse>('/admin/canvas/check', { method: 'POST', body: wire }).finally(typing.done),
  onAnswer(answer) {
    checkFailed.value = false
    answeredOnce.value = true
    keyStatus.value = answer.keyStatus
    replaces.value = answer.replaces
    renamed.value = answer.renamed
    const clean = !app.dirty.value, same = served.value && sameDraft(graph.value, served.value)
    store.adopt(answer.graph)
    answered = store.get().graph
    if (same) served.value = answered
    if (clean) app.saved.value = answered // the server filled in ids; the person changed nothing
    fixStale.value = false
    store.setAnswer(answer)
    // The pack card an AI drawing came from is told what is left to do.
    if (drawnFromPack) tellPack('drawn', graph.value.process, [...new Set(errors.value.map((f) => f.message))])
  },
  onFail() { checkFailed.value = true },
  alive: () => mounted,
})
// What is stored carries what the confirm screen must still say: the version this draft was told it replaces.
const saveDraft = () => {
  if (studio.value) return
  // Not saved again until this write lands.
  savedAt.value = ''
  autosave.schedule({ at: Date.now(), user: props.username, graph: graph.value, baseVersion: app.row.value?.revision ?? baseVersion.value, ...(!app.row.value && { first: app.first.value }), ...(overwrites.value !== null && { overwrites: overwrites.value }) })
}
const check = debounce(() => preview(), CHECK_AFTER_MS)
const leave = () => autosave.flush()
addEventListener('pagehide', leave)
// Another tab can take over or discard what this one keeps. While this one is open its unsaved edits are still being worked on.
const keepSlot = (e: StorageEvent) => {
  if (e.key !== slots.at() || e.newValue !== null || offer.value || !app.dirty.value) return
  saveDraft()
  autosave.flush()
}
addEventListener('storage', keepSlot)
onBeforeUnmount(() => {
  removeEventListener('storage', keepSlot)
  removeEventListener('pagehide', leave)
  check.cancel()
  leave()
})
// A phone cannot draw: creating there has nothing to show.
if (wide || props.processKey || props.appId) open()
// "Làm mới" must not throw away what is drawn: with a graph open only the catalog is read again.
watch(inject(RELOAD)!, () => (held.value ? reloadCatalog() : open()))
// The graph was replaced wholesale: what the server said belongs to the old one.
function startOver() {
  check.cancel()
  preview.forget()
  answeredOnce.value = false
  checkFailed.value = false
  keyStatus.value = 'new'
  replaces.value = null
  renamed.value = null
  listOpen.value = false
  savedAt.value = ''
  saveFailed.value = false
  answered = null
  fixStale.value = false
  acknowledged.value = new Set()
  stopReveal()
  setMode(null)
  side.value = null
  preview()
}
function restore() {
  started.value = true
  goiY.value = readGoiY(storage!, slots.at()) as CanvasGoiY | null
  store.replace({ graph: offer.value!.draft.graph })
  held.value = true
  // An application goes on from the revision its edits were made on, so a newer one is noticed when saving.
  if (app.row.value) app.rebase(offer.value!.draft.baseVersion ?? app.row.value.revision)
  else {
    baseVersion.value = offer.value!.draft.baseVersion
    app.begin(offer.value!.draft.first)
  }
  overwrites.value = offer.value!.overwrites
  offer.value = null
  loadError.value = ''
  startOver()
  startDescribed()
  openFocusedField()
}
// Opened from a lesson proposal (?nhap=tiep&muc=<id>): select the start block and open its form builder right on the changed field.
let focusFieldDone = false
async function openFocusedField() {
  if (!props.focusField || focusFieldDone || !editable.value) return
  focusFieldDone = true
  if (props.processKey) history.replaceState(null, '', routeOf('canvasOpen', { key: props.processKey }))
  const start = graph.value.nodes.find((n): n is StartNode => n.kind === 'start')
  const field = start?.props.fields.find((f) => f.id === props.focusField)
  if (!start || !field) return
  store.select(start.id)
  await nextTick()
  if (!mounted) return
  inspector.value?.openSetup({
    kind: 'field',
    nodeId: start.id,
    fieldId: field.id,
    focusPart: field.hint ? 'hint' : 'required',
    title: 'Đề xuất từ AI đã áp dụng vào bản nháp',
    detail: 'Kiểm tra lại mục này rồi bấm Đưa vào sử dụng để áp dụng.',
  })
}
// Once answered, a reload must not hand the draft over again: the address loses ban-nhap (a replace, not a new entry).
function answerServer(draft: NhapDetailResponse | null) {
  serverAsk.value = null
  serverWait.value = false
  history.replaceState(null, '', routeOf('canvas'))
  if (!draft) return restore()
  started.value = true
  preview()
  handoff({ spec: draft.spec, notes: draft.notes, aiCriteria: draft.aiCriteria, ghi: draft.ghi, aiNgoai: true })
}
const replaceWithServer = () => { const draft = serverAsk.value; dropDraft(); offer.value = null; answerServer(draft) }
function discard() {
  dropDraft()
  later()
}
// The drafts stay for another time.
function later() {
  slots.leave()
  offer.value = null
  preview()
  startDescribed()
}
// A link from the pack's AI suggestions: the description runs once, so a reload does not draw it again.
let describedDone = false
// Opened from the pack's suggestions: back and a deploy lead there, to draw the next one.
const back = described || handed ? { to: 'setup', name: 'Thiết lập từ tệp', label: 'Về Thiết lập từ tệp' } : { to: 'admin', name: `Quản lý ${t('quyTrinh')}`, label: `Về danh sách ${t('quyTrinh')}` }
// Only what this page drew from that description is told back; the pack screen may be closed, so a failure is nothing.
function tellPack(state: string, process: CanvasProcessMeta, todo?: string[]) {
  if (!describedDone) return
  try {
    const c = new BroadcastChannel(DRAW_CHANNEL)
    c.postMessage({ id: props.describe, state, name: process.name, key: process.key, ...(todo && { todo }) })
    c.close()
  } catch { /* an old browser: the card just keeps its state */ }
}
function startDescribed() {
  if ((!described && !handed) || describedDone) return
  describedDone = true
  try { storage?.removeItem(describedKey) } catch { /* it is only read once per page anyway */ }
  history.replaceState(null, '', routeOf('canvas'))
  if (!handed) return config.value.ai ? openAssistant(described) : undefined
  started.value = true
  handoff(handed)
}

// The modes that colour the board: opening one closes the others.
function setMode(mode: 'try' | 'data' | 'path' | null) {
  if (mode !== 'try' && side.value === 'try') side.value = null
  if (mode !== 'try') clearRun()
  if (mode !== 'data') { dataOpen.value = false; dataVariable.value = null }
  if (mode !== 'path') pathMark.value = null
}
function toggleTry() {
  if (side.value === 'try') { setMode(null); return }
  setMode('try')
  listOpen.value = false
  side.value = 'try'
  store.select(null) // the inspector covers the right-hand card
}
const askTry = (body: unknown) => api<CanvasTryResponse>('/admin/canvas/try', { method: 'POST', body })
const testPlugin = (body: unknown) => api('/admin/canvas/test-plugin', { method: 'POST', body })
const tryAll = () => dryRun(graph.value, baseVersion.value, catalog.value!, askBatch)
// The board of an ordinary process still stands on the version before, so it is left; an application goes on being edited.
function closeInUse() {
  inUse.value = null
  if (!isApp.value) navigate(back.to)
}
const askBatch = (body: unknown) => api<CanvasTryBatchResponse>('/admin/canvas/try-batch', { method: 'POST', body })
function clearRun() {
  board.value?.run?.stop()
  tryRun.value = null
  runState.value = null
  coverage.value = null
}
async function onPlay(info: TryPlayEvent | null) {
  clearRun()
  if (!info) return
  // The dot and the log see a collapsed group as one block: its consecutive steps are folded into one.
  const shown = { ...info.view, steps: foldSteps(graph.value, info.view.steps) }
  tryRun.value = { ...info, view: shown, total: info.view.steps.length }
  if (view.value === 'flow') await playRun()
}
async function playRun() {
  await nextTick()
  board.value?.startRun?.(tryRun.value!.view.steps, { step: wantStep.value })
}
// A way no case took: shown where it can be changed.
function showWay(id: string) {
  if (view.value === 'flow') return board.value.run.focusEdge(id)
  const edge = graph.value.edges.find((e) => e.id === id)
  if (edge) void openSetup(edge.source, { port: edge.port })
}
const onCoverage = (c: TryCoverageEvent | null) => { board.value?.run?.stop(); tryRun.value = null; runState.value = null; coverage.value = c; if (c && view.value === 'flow') board.value?.fit?.() }
const nameOfBlock = (id: string | undefined) => { const n = graph.value.nodes.find((x) => x.id === id); return n ? (n.name?.trim() ? n.name : titleOf(n.kind)) : '' }
const said = computed(() => stepSentences(graph.value, catalog.value))
const lineOf = (s: PathViewStep): RunLine => {
  const { name, text, result } = wordOfRun(graph.value, said.value, { node: s.node, port: s.port, why: s.why })
  return { name, why: text, portLabel: result, port: s.port! }
}
// A folded group is one line, "Kiểm tra lại", with its member steps indented under it.
const runLines = computed((): RunLine[] => (tryRun.value?.view.steps ?? []).slice(0, (runState.value?.index ?? 0) + 1).map((s) => {
  if (!s.members) return lineOf(s)
  return { name: s.name, why: '', portLabel: '', port: s.port!, children: s.members.map(lineOf) }
}))
const cardText = computed(() => {
  const a = tryRun.value?.answer
  if (!a) return ''
  if (a.trace?.paused) return 'Đã chạy riêng bước ' + nameOfBlock(a.path.at(-1)?.node)
  return a.outcome === 'stopped' ? `Dừng ở ${nameOfBlock(a.stoppedAt?.node)}: ${a.stoppedAt?.message ?? ''}` : `Kết thúc: ${nameOfBlock(tryRun.value!.view.steps.at(-1)?.node)}`
})
function setStepMode(on: boolean) { wantStep.value = on; board.value?.run?.setStep(on) }
function toggleData() {
  if (dataOpen.value && !listOpen.value) { setMode(null); return }
  listOpen.value = false
  setMode('data')
  dataOpen.value = true
}
function openData(name: string) {
  setMode('data')
  dataOpen.value = true
  dataVariable.value = name
}
function selectPath(path: string[]) {
  setMode('path')
  pathMark.value = { path, selection: single.value }
}

// Decision 2: a fix is ops against the graph its check answered. Anything drawn since makes it stale.
function applyFix(ops: GraphOp[]): boolean {
  if (!store.dispatch(withSizes(tidy(graph.value, ops)))) return false
  const steps = ops.flatMap((o) => (o.op === 'addNode' && o.node.kind !== 'end' ? [`“${o.node.name}”`] : []))
  if (steps.length) toast({ title: `Đã thêm ${steps.length} bước`, message: `${steps.join(', ')}. Bấm Hoàn tác để bỏ.` })
  return true
}
async function fix(ops: GraphOp[] | null | undefined): Promise<void> {
  fixStale.value = false
  if (!ops?.length) return
  // The repair of the pages comes from the graph on the board itself, so it cannot be stale.
  if (pageFindings.value.some((f) => f.fix?.ops === ops)) return dispatch(ops)
  // Pressed while the last edit is still being checked: the same repair is taken from the new answer.
  const asked = findings.value.find((f) => f.fix?.ops === ops)
  if (graph.value !== answered && asked) {
    check.cancel()
    await preview()
    const again = findings.value.find((f) => f.fix && findingKey(f) === findingKey(asked))
    if (!checkFailed.value && graph.value === answered) return again ? void applyFix(again.fix!.ops) : undefined
  }
  if (graph.value !== answered || !applyFix(ops)) {
    fixStale.value = true
    listOpen.value = true
  }
}
const ack = (key: string) => { acknowledged.value.add(key) }
// A lone remark about a step on the list goes straight to the question on its card, where the buttons that answer it stand.
function openTodo() {
  const [only, ...more] = visibleFindings.value
  const ask = !listOpen.value && view.value === 'steps' && only?.node && !more.length ? document.getElementById?.(`step-${only.node}`)?.querySelector<HTMLElement>('[data-ask]') : null
  if (!ask) return void (listOpen.value = !listOpen.value)
  ask.scrollIntoView({ block: 'center' })
  ask.focus({ preventScroll: true })
}
const closeList = () => { listOpen.value = false; fixStale.value = false; listNotice.value = '' }

// Decision 6: a note above everything drawn, where it covers nothing, linked by setProps (the server fills linkId).
function addNote() {
  const top = Math.min(...[...graph.value.nodes, ...graph.value.notes].map((n) => n.position.y))
  const c = { x: board.value?.viewCentre?.().x ?? 0, y: top - NOTE_SIZE.h / 2 - 64 }
  const note = { id: nextId(usedIds(graph.value), PREFIX.note), text: '', position: { x: Math.round(c.x - NOTE_SIZE.w / 2), y: Math.round(c.y - NOTE_SIZE.h / 2) },
    size: { ...NOTE_SIZE }, attachedTo: null, linkId: null }
  dispatch([{ op: 'setProcess', path: 'notes', value: [...graph.value.notes, note] }])
  board.value?.showPoint?.(c)
}
const noteText = ({ id, text }: { id: string; text: string }) => dispatch([{ op: 'setProps', id, path: 'text', value: cleanText(text) }])
// A linked note needs its link's id now: the shape check refuses an attached note without one (the server's fillIds names it the same way).
function noteLink({ id, target }: { id: string; target: string | null }) {
  const note = graph.value.notes.find((n) => n.id === id)
  if (!note) return
  const linkId = target === null ? null : (note.linkId ?? partId(id, 'Link', usedIds(graph.value)))
  dispatch([{ op: 'setProps', id, path: 'attachedTo', value: target }, { op: 'setProps', id, path: 'linkId', value: linkId }])
}

// The assistant (Decisions 7–9). Content is anything beyond what a new process starts with (starterGraph): a chosen approver, another step, a lookup, a table, a name or a description.
const untouched = (n: CanvasNode) => n.kind === 'start' || n.kind === 'end' || (n.id === 'approval1' && n.kind === 'approval' && !n.props.groups && !n.props.groupFrom)
function graphHasContent(g: CanvasGraph) {
  return g.nodes.some((n) => !untouched(n)) || g.lookups.length > 0 || g.tables.length > 0 || !!g.process.name?.trim() || !!g.process.description?.trim()
}
const hasContent = computed(() => graphHasContent(graph.value))
const sendSuggest = (body: unknown) => api<SuggestResponse>('/admin/builder/suggest', { method: 'POST', body })
const aiCentred = computed(() => side.value === 'assistant' && isNew.value && (assistantPhase.value !== 'idle' || handingOff.value || fading.value))
function openAssistant(text = '') {
  started.value = true
  assistantError.value = ''
  if (side.value === 'assistant' && !text) { side.value = null; return }
  if (side.value === 'try') setMode(null)
  assistantText.value = text
  assistantRun.value++
  side.value = 'assistant'
  store.select(null)
}
async function handoff({ spec, notes, aiCriteria, ghi, aiNgoai }: HandoffPayload) {
  assistantError.value = ''
  handingOff.value = true
  let answer: CanvasFromSpecResponse
  try {
    answer = await api<CanvasFromSpecResponse>('/admin/canvas/from-spec', { method: 'POST', body: { spec, notes, aiCriteria, ghi } })
  } catch (e) {
    assistantError.value = (e as ApiErrorLike)?.message || 'Lỗi không rõ'
    return
  } finally {
    handingOff.value = false
  }
  if (!mounted) return
  // The assistant never sets managers or who may send (server/builder/proposal-repair.ts): the board's stay, so a new board
  // keeps everyone. An 'auto' layout is part of the same undo entry.
  let next = { ...answer.graph, process: { ...answer.graph.process, managers: graph.value.process.managers, starters: graph.value.process.starters } }
  if (next.layout === 'auto') next = applyOps(next, moveOps(autoLayout(next)))
  // The swap is a committed edit: it writes the draft and schedules the check.
  if (!store.swap(next)) return
  goiY.value = { notes: answer.notes ?? [], aiCriteria: answer.aiCriteria ?? [], ...(aiNgoai && { aiNgoai: true }) }
  saveGoiY(storage!, slots.at(), goiY.value)
  // The card fades while the blocks come in (closed at once with reduced motion); a run opened meanwhile is not closed by this one.
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) side.value = null
  else {
    const run = assistantRun.value
    fading.value = true
    setTimeout(() => {
      fading.value = false
      if (mounted && assistantRun.value === run && side.value === 'assistant') side.value = null
    }, FADE_MS)
  }
  runReveal(next)
  drawnFromPack = describedDone
  tellPack('drawn', next.process)
}
function readNotes() {
  const { aiNgoai: _, ...rest } = goiY.value!
  goiY.value = { ...rest, notes: goiY.value!.notes.filter((n) => n.node != null) }
  saveGoiY(storage!, slots.at(), goiY.value)
}
// Decision 8: display only, one block every 150 ms breadth-first from Start, notes at the end; reduced motion shows all at once.
const REVEAL_MS = 150
let revealTimer: ReturnType<typeof setInterval> | null = null
function stopReveal() {
  clearInterval(revealTimer!)
  revealTimer = null
  revealShown.value = null
}
// A whole new graph is framed once it is all on the board.
// It keeps the readable zoom and the start of the flow in view; the fit button still shows the whole graph.
const fitBoard = () => nextTick(() => board.value?.start?.())
// The drawing is there; it is read and finished as a list of steps.
function endReveal() {
  stopReveal()
  fitBoard()
  openView('steps')
}
function runReveal(g: CanvasGraph) {
  stopReveal()
  const order = revealOrder(g)
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches || order.length < 2) return endReveal()
  const show = (k: number) => { revealCount.value = k; revealShown.value = new Set(order.slice(0, k)) }
  show(1)
  revealTimer = setInterval(() => (revealCount.value >= order.length ? endReveal() : show(revealCount.value + 1)), REVEAL_MS)
}

// Decision 11: an import opens a new canvas state; the draft is written only by the next edit.
const askPost = (path: string, body: unknown) => api(path, { method: 'POST', body })
function openImport(entry = '', answer: ImportAnswer | null = null) {
  importEntry.value = entry
  importAnswer.value = answer
  importOpen.value = true
}
const closeImport = () => { importOpen.value = false; importAnswer.value = null }
function onImportOpen({ graph: next, diagram }: ImportAnswer) {
  const entry = importEntry.value
  closeImport()
  if (entry) store.swap(next)
  else openGraph(next, diagram)
}
function openGraph(next: CanvasGraph, diagram: CanvasDiagram | null) {
  // Another graph is another draft; what this one had unsaved stays in its own slot.
  autosave.flush()
  goiY.value = null
  if (app.row.value) {
    app.hold(null, null)
    history.replaceState(null, '', routeOf('canvas'))
  }
  slots = slotsFor(homeSlot())
  autosave = makeAutosave()
  app.begin()
  started.value = true
  view.value = 'steps'
  baseVersion.value = null
  bundled.value = false
  overwrites.value = null
  running.value = 0
  originalName.value = ''
  conflict.value = null
  store.replace({ graph: next, viewOnly: next.viewOnly, diagram })
  layoutOnce(next)
  startOver()
  fitBoard()
}
// What the start offers beside its own templates: the bundled ones, and the way to an application of the earlier Studio when the person
// has one. A failed read only leaves them out.
const hasOld = ref(false)
const readOld = () => { api<AppSummary[]>('/admin/studio').then((list) => { hasOld.value = list.some((a) => a.kind !== 'app') }, () => {}) }
const templates = ref<CanvasTemplateItem[]>([])
watch(showStart, (start) => {
  if (start && wide && !templates.value.length) api<CanvasTemplatesResponse>('/admin/canvas/templates').then((list) => { templates.value = list }, () => {})
  if (start && wide) readOld()
}, { immediate: true })
const startTemplate = (id: string) => run('Đang mở mẫu…', async () => {
  startError.value = ''
  try {
    const { graph: next, diagram } = await api<CanvasOpenResponse>(`/admin/canvas/templates/${encodeURIComponent(id)}`)
    openGraph(next, diagram ?? null)
  } catch (e) {
    startError.value = (e as ApiErrorLike)?.message || 'Lỗi không rõ'
  }
})
// An application template: the groups are asked first, then the graph opens as any new one. It holds choices already, so it is a draft at once.
const appTemplate = shallowRef<(typeof apps)[number] | null>(null)
const startApp = (id: string) => { startError.value = ''; appTemplate.value = apps.find((m) => m.id === id) ?? null }
function createApp(next: CanvasGraph, layOut = false) {
  appTemplate.value = null
  // Card sizes settle now: synced at a later page edit, they would make it look like a change of the workflow.
  const sized = applyOps(next, sizeOps(next, catalog.value!))
  // Nobody arranged a template that just took a step in; from here on it stays laid out (step-ops.ts tidy).
  openGraph(layOut ? applyOps(sized, moveOps(autoLayout(sized))) : sized, null)
  saveDraft()
}
// What an installation can be mapped to; a list that cannot be read is empty there, and the dialog says what is missing.
const InstallDialog = defineAsyncComponent(loadInstallDialog)
const install = shallowRef<{ registers: Summary[]; workflows: { key: string; name: string }[] } | null>(null)
const createRegister = (body: { name: string; fields: Field[] }) => api<Summary>('/registers', { method: 'POST', body })
// Read again after the dialog made a register, or may have made one.
const openRegisters = async () => (await api<Summary[]>('/registers')).filter((b) => !b.retired)
const rereadRegisters = () => { openRegisters().then((registers) => { if (install.value) install.value = { ...install.value, registers } }, () => {}) }
const openInstall = () => run('Đang mở…', async () => {
  const [registers, workflows] = await Promise.all([openRegisters().catch(() => []), api<AdminProcessesResponse>('/admin/processes').catch(() => [])])
  install.value = { registers, workflows: workflows.map((p) => ({ key: p.key, name: p.name ?? p.key })) }
})
const exporting = ref(false)
const groupName = (code: string) => roleNamer(catalog.value?.roles)(code)
// Each line of the report leads to the page, the step or the setting it speaks of.
function openAppFinding(f: AppFinding) {
  app.report.value = null
  if (f.page) return openView('app', { page: f.page, ...(f.block && { block: f.block }), ...(isLinkProblem(f) && { link: true }) })
  if (f.code === 'slug' || f.code === 'version') { exporting.value = true; return }
  if (!f.node && !f.edge) {
    const section = f.code === 'group-starters' ? 'starters' : f.code === 'group-managers' ? 'managers' : null
    if (section) { infoTarget.value = { kind: 'process', section, _seq: ++infoSeq }; infoOpen.value = true; return }
  }
  openView('steps')
  void pick({ severity: 'error', code: f.code, message: f.message, node: f.node, edge: f.edge, field: f.field })
}
const startFiles = (files: FileList | File[]) => run('Đang nạp…', async () => {
  startError.value = ''
  let out: CanvasOpenResponse
  try {
    out = await api<CanvasOpenResponse>('/admin/canvas/import', { method: 'POST', body: { files: await readPicked(Array.from(files)) } })
  } catch (e) {
    startError.value = (e as ApiErrorLike)?.message || 'Lỗi không rõ'
    return
  }
  const answer: ImportAnswer = { graph: out.graph, diagram: out.diagram ?? null }
  if ((out.graph.imports?.unresolved ?? []).some((u) => u.mappedTo === null)) openImport('', answer)
  else openGraph(answer.graph, answer.diagram)
})

// Deploy is blocked while any error remains; the check runs on what is on the board now.
async function askDeploy() {
  await preview()
  if (checkFailed.value) {
    reveal(checkFailedBox)
    return
  }
  if (errors.value.length) {
    listOpen.value = true
    return
  }
  deployError.value = ''
  impact.value = null
  impactError.value = ''
  if (baseVersion.value !== null) {
    const key = props.processKey ?? graph.value.process.key
    try {
      impact.value = await api<ThayDoiImpactResponse>(`/thay-doi/${encodeURIComponent(key)}/nhap`, { method: 'POST', body: { graph: graph.value, baseVersion: baseVersion.value } })
    } catch (e) {
      impactError.value = (e as ApiErrorLike)?.message || 'Lỗi không rõ'
    }
  }
  confirming.value = true
}
function closeDeploy() {
  confirming.value = false
  deployError.value = ''
}
let infoSeq = 0
async function pick(finding: CanvasFinding) {
  listNotice.value = ''
  if ('at' in finding) return openView('app', finding.at as PageRef)
  if (isLinkProblem(finding)) return openView('app', { page: 'create', link: true })
  const target = resolveFindingTarget(finding, graph.value, catalog.value)
  if (target.kind === 'missing' || target.kind === 'info') {
    listNotice.value = target.message
    listOpen.value = true
    return
  }
  listOpen.value = false
  if (target.kind === 'process') {
    infoTarget.value = { ...target, _seq: ++infoSeq }
    infoOpen.value = true
    return
  }
  if (target.kind === 'import') {
    openImport(target.entryId)
    return
  }
  const step = graph.value.nodes.find((n) => n.id === target.nodeId)
  if (view.value !== 'flow') {
    const edge = target.kind === 'edge' ? graph.value.edges.find((e) => e.id === target.edgeId) : undefined
    if (edge) return openSetup(edge.source, { port: edge.port })
    if (step && (step.kind !== 'end' || target.kind === 'approval')) return openSetup(step.id, target.kind === 'node' && !target.port ? undefined : target)
    // What is wrong with the lines to an end shows in the drawing.
    openView('flow')
    await nextTick()
  }
  if (target.kind === 'edge') {
    board.value?.run?.focusEdge?.(target.edgeId)
    store.select(target.edgeId)
    return
  }
  if (target.nodeId && board.value) {
    focusing = true
    try { await board.value.focusNode(target.nodeId) } finally { focusing = false }
    if (finding.path) selectPath(finding.path)
    if ((target as { edgeId?: string }).edgeId) board.value.run?.focusEdge?.((target as { edgeId?: string }).edgeId!)
    if (['lookup', 'approval', 'rule', 'branch', 'field', 'revise', 'screening', 'issue', 'write', 'plugin', 'name', 'timer', 'node'].includes(target.kind) && !(step?.kind === 'start' && target.kind === 'node')) {
      await nextTick()
      inspector.value?.openSetup(target.kind === 'node' && !target.port ? undefined : target)
    }
  }
}
async function recheckList() {
  listNotice.value = ''
  check.cancel()
  preview.forget()
  await preview()
}
const deploy = () => run('Đang đưa vào sử dụng…', async () => {
  deployError.value = ''
  let answer: { key: string }
  try {
    answer = await api<{ key: string }>('/admin/canvas/deploy', { method: 'POST', body: { graph: graph.value, baseVersion: baseVersion.value } })
  } catch (e) {
    const found = conflictFrom(e as Parameters<typeof conflictFrom>[0])
    if (found) {
      conflict.value = found
      openNewerError.value = ''
      confirming.value = false
      return
    }
    // Refused for what the board holds: the findings show as a check's would, and the list opens on them.
    if ((e as ApiErrorLike).body?.findings?.length) {
      store.setAnswer({ findings: (e as ApiErrorLike).body!.findings!, dataMap: state.value.dataMap })
      closeDeploy()
      listOpen.value = true
      return
    }
    deployError.value = (e as Error).message
    return
  }
  finishDraft()
  confirming.value = false
  drawnFromPack = false
  tellPack('deployed', graph.value.process)
  await refresh()
  inUse.value = { key: answer.key, later: baseVersion.value !== null }
})
// §9.3: "Giữ bản của tôi" takes the newer version as the base and asks again, naming what it overwrites. With no version the process
// is gone: the base becomes null, so this is a new process again. A failed read of the newer figures only leaves the older ones.
const keepMine = () => run('Đang mở…', async () => {
  const { version } = conflict.value!
  baseVersion.value = version
  overwrites.value = version
  conflict.value = null
  saveDraft()
  if (version === null) {
    running.value = 0
    originalName.value = ''
  } else {
    try {
      const answer = await readProcess(props.processKey ?? graph.value.process.key)
      running.value = answer.running
      originalName.value = answer.graph.process.name
    } catch { /* see above */ }
  }
  await askDeploy()
})
// "Mở bản mới" discards the draft, but only once the newer version was read and the board can show it: until then the draft is all
// there is. A process being created moves to the address of the one that now exists.
const openNewer = () => run('Đang mở…', async () => {
  const existing = props.processKey ?? graph.value.process.key
  openNewerError.value = ''
  let answer: CanvasProcessResponse
  try {
    answer = await readProcess(existing)
  } catch (e) {
    openNewerError.value = (e as ApiErrorLike)?.message || 'Lỗi không rõ'
    return
  }
  if (answer.graph.viewOnly !== null) {
    openNewerError.value = viewOnlyReasonOf(answer)
    return
  }
  if (props.processKey) {
    await reloadCatalog()
    holdProcess(answer)
  }
  finishDraft()
  conflict.value = null
  if (!props.processKey) return navigate('canvasOpen', { key: existing })
  autosave = makeAutosave()
  overwrites.value = null
  startOver()
})
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col" :class="editable && catalog ? '' : 'gap-4 p-4 sm:p-6'" :data-canvas-screen="editable && catalog ? '' : undefined">
    <div v-if="!(editable && catalog)">
      <UiButton id="c-back" variant="quiet" icon="arrow-left" :aria-label="back.label" @click="navigate(back.to)">{{ back.name }}</UiButton>
    </div>

    <h2 v-if="held && !editable" class="font-display text-page font-extrabold tracking-page text-balance text-charcoal wrap-anywhere">{{ processName }}</h2>
    <UiAlert v-if="convertError" tone="error">{{ convertError }}</UiAlert>
    <UiAlert v-if="serverError" tone="error">{{ serverError }}</UiAlert>
    <UiAlert v-if="bundled" tone="info">{{ `Đây là ${t('quyTrinh')} có sẵn của hệ thống. Nếu bản cài đặt được cập nhật mà gói có sẵn này đổi, phiên bản có sẵn mới sẽ thay bản bạn sửa.` }}</UiAlert>
    <UiEmpty v-if="!wide && !processKey && !appId" icon="workflow" :title="`Tạo và sửa ${t('quyTrinh')} trên máy tính.`" :text="`Trên điện thoại bạn xem được các ${t('quyTrinh')} đã có.`">
      <template #action><UiButton @click="navigate('admin')">Xem các {{ t('quyTrinh') }}</UiButton></template>
    </UiEmpty>

    <template v-else-if="held && (viewOnly !== null || !wide)">
      <UiAlert v-if="viewOnly">
        <ul class="flex flex-col gap-1">
          <li v-for="(r, i) in viewOnly.reasons" :key="i">{{ r }}</li>
        </ul>
      </UiAlert>
      <p v-else>{{ `Trên điện thoại chỉ xem được các bước và các trang. Tạo và sửa ${t('quyTrinh')} trên máy tính.` }}</p>
      <ViewSwitch :view="viewOnly && view === 'steps' ? 'flow' : view" :views="viewOnly ? ['flow', 'app'] : ['steps', 'app']" @change="openView($event)" />
      <UiPanel v-if="view !== 'app' && viewOnly" title="Sơ đồ các bước">
        <FlowDiagram v-if="state.diagram" :graph="state.diagram" direction="right" toggle />
      </UiPanel>
      <StepsView v-else-if="view !== 'app'" readonly :graph="graph" :catalog="catalog ?? undefined" />
      <AppDesigner v-else readonly class="rounded-card border border-ash bg-canvas" :graph="graph" :roles="catalog?.roles ?? []" />
    </template>

    <template v-else-if="editable && catalog">
      <!-- One row on top; under it the view that is chosen, and what is left to do at the bottom. -->
      <div class="flex min-h-0 flex-1 flex-col">
      <div class="flex shrink-0 flex-wrap items-center gap-x-1 gap-y-2 border-b border-ash bg-canvas px-3 py-2 lg:gap-x-2">
        <UiIconButton id="c-back" icon="arrow-left" :label="back.label" size="sm" @click="navigate(back.to)" />
        <div class="flex min-w-40 flex-1 flex-col items-start pr-2 dock:min-w-52">
          <button id="c-name" type="button" :title="processName" class="flex max-w-full min-w-0 cursor-pointer items-center gap-1 rounded-button text-body font-semibold text-charcoal transition-colors hover:text-blue focus-visible:text-blue focus-visible:outline-2 focus-visible:outline-blue" @click="(infoTarget = null, infoOpen = true)"><span class="min-w-0 truncate">{{ processName }}</span><UiIcon name="pencil" class="size-3.5 shrink-0 text-fog" /></button>
          <span v-if="draftStatus" class="max-w-full truncate text-small" :class="saveFailed ? 'text-red-deep' : 'text-fog'">{{ draftStatus }}</span>
        </div>
        <ViewSwitch v-if="!showStart && !studio" class="shrink-0" :view="view" @change="openView($event)" />
        <div v-if="!showStart" class="flex shrink-0 items-center">
          <UiIconButton id="c-undo" size="sm" icon="undo-2" label="Hoàn tác" title="Hoàn tác (Ctrl+Z)" :disabled="!state.canUndo" @click="store.undo()" />
          <UiIconButton id="c-redo" size="sm" icon="redo-2" label="Làm lại" title="Làm lại (Ctrl+Shift+Z)" :disabled="!state.canRedo" @click="store.redo()" />
        </div>
        <UiButton v-if="!showStart" id="c-try" icon="play" aria-label="Chạy thử" :aria-pressed="side === 'try'" @click="toggleTry">Chạy thử</UiButton>
        <StudioPanel v-if="((showStart && hasOld) || studio) && !offer" :graph="graph" :roles="catalog.roles" :user-roles="userRoles"
          @edit-field="(id, fieldId) => openSetup(id, { kind: 'field', nodeId: id, fieldId })"
          @load="(g) => { studio = true; openGraph(g, null); view = 'flow' }" @update="(g) => store.swap(g)" />
        <template v-if="isApp">
          <UiButton id="c-app-save" :disabled="!!busy || !!offer || !app.dirty.value" @click="app.save">Lưu<span class="max-dock:sr-only"> bản nháp</span></UiButton>
          <UiButton id="c-app-publish" variant="primary" :disabled="!!busy || !!offer || unchanged" @click="app.review">Đưa vào sử dụng</UiButton>
        </template>
        <UiButton v-if="!studio && !isApp && !showStart" id="c-deploy" variant="primary" :disabled="!!busy || !!offer || errors.length > 0 || checkFailed || !!conflict || viewOnly !== null || unchanged" @click="askDeploy">Đưa vào sử dụng</UiButton>
        <UiMenu v-if="menu.length" id="c-more" label="Thao tác khác" :items="menu" @pick="pickMenu" />
        <JsonEditor ref="json" :graph="graph" :base-version="baseVersion" @apply="store.swap($event)" />
      </div>
      <UiAlert v-if="isApp && app.error.value" tone="error">{{ app.error.value }}</UiAlert>
      <UiAlert v-if="app.history.value?.pending && !app.historyOpen.value" tone="wait"><div class="flex flex-wrap items-center gap-3">Lần đưa vào sử dụng gần nhất chưa hoàn tất. <UiButton size="sm" @click="app.openHistory">Xem và xử lý</UiButton></div></UiAlert>
      <div v-if="saveFailed || conflict || checkFailed" class="flex shrink-0 flex-col gap-2 border-b border-ash bg-canvas px-3 py-2">
        <UiAlert v-if="saveFailed">Trình duyệt không lưu được bản nháp. Đừng đóng trang trước khi đưa vào sử dụng.</UiAlert>
        <div v-if="conflict" id="c-conflict" ref="conflictBox" tabindex="-1" class="flex scroll-mt-24 flex-col gap-2">
          <UiAlert tone="error">
            <template v-if="conflictIs === 'gone'">{{ conflict.message }}.</template>
            <template v-else-if="conflictIs === 'ahead'">Máy chủ không có phiên bản {{ baseVersion }} mà bản này dựa trên; mới nhất là phiên bản {{ conflict.version }}.</template>
            <template v-else-if="conflictIs === 'taken'">{{ `${T('quyTrinh')} trùng tên này đã có trên máy chủ, phiên bản ${conflict.version}.` }}</template>
            <template v-else>Đã có phiên bản {{ conflict.version }} mới hơn.</template>
            Bản của bạn vẫn còn đây.
          </UiAlert>
          <UiAlert v-if="openNewerError" tone="error">Chưa mở được bản mới: {{ openNewerError }}</UiAlert>
          <div class="flex flex-wrap gap-2">
            <UiButton v-if="conflict.version !== null" :disabled="!!busy" @click="openNewer">Mở bản mới</UiButton>
            <UiButton :disabled="!!busy" @click="keepMine">Giữ bản của tôi</UiButton>
          </div>
        </div>
        <div v-if="checkFailed" id="c-check-failed" ref="checkFailedBox" tabindex="-1" class="scroll-mt-24">
          <UiAlert>Chưa kiểm tra được với máy chủ. Bản nháp vẫn còn, hệ thống sẽ kiểm tra lại khi bạn sửa.</UiAlert>
        </div>
      </div>
      <AppDesigner v-if="view === 'app'" :graph="graph" :roles="catalog.roles" :focus="pageFocus" :todo="flowErrors.length" @ops="dispatch" @todo="(openView('steps'), listOpen = true)" />
      <div v-show="view !== 'app'" class="relative flex min-h-0 flex-1 flex-col">
      <div class="flex min-h-0 flex-1">
      <div v-if="view === 'steps' && !showStart" class="min-h-0 min-w-0 flex-1 overflow-auto bg-paper-soft p-4 lg:p-6">
        <AssistantNotes v-if="looseNotes.length || goiY?.aiNgoai" class="mb-6" :notes="looseNotes" :ai-ngoai="!!goiY?.aiNgoai" @read="readNotes" />
        <StepsView ref="steps" :alone="side === 'try' || listOpen" :graph="graph" :catalog="catalog" :findings="visibleFindings" :data-map="state.dataMap ?? {}" :user-roles="userRoles" :ai-criteria="goiY?.aiCriteria ?? []" :opened="selected?.id ?? null"
          @ops="dispatch" @select="store.select($event)" @pick="pick" @fix="fix" @ack="ack" @drawing="(id) => { openView('flow'); board.focusNode(id) }" />
      </div>
      <div v-show="view === 'flow' || showStart" class="flex min-h-0 min-w-0 flex-1">
        <Palette :away="side === 'try' || showStart" @pick="board.pick($event)" @drag="board.drag($event)" />
        <div class="flex min-h-0 min-w-0 flex-1 flex-col">
        <div class="@container relative min-h-80 min-w-0 flex-1 overflow-hidden">
        <CanvasBoard ref="board" :inert="showStart || undefined" display-options :graph="graph" :findings="visibleFindings" :data-map="state.dataMap ?? {}" :selection="state.selection" :editing="!!selected"
          :overlay="overlay" :assistant-notes="blockNotes" :catalog="catalog" :try-open="side === 'try'" @run-state="runState = $event"
          @ops="dispatch" @select="pickBlock($event)" @toggle="store.toggle($event)" @select-many="store.selectMany($event)" @open-setup="openSetup" @undo="store.undo()" @redo="store.redo()"
          @unresolved="openImport($event)" @note-text="noteText" @note-link="noteLink">
          <template #card>
            <RunResultCard v-if="tryRun && runState?.done" :text="cardText" :steps="tryRun.total" :ok="tryRun.ok" @path="board.run.viewPath()" @all="board.fit()" />
          </template>
        </CanvasBoard>
        <!-- §8.1: a new, empty canvas starts here. The pill and the buttons stay above it. -->
        <div v-if="showStart" class="absolute inset-0 z-10 overflow-auto bg-paper p-4">
          <div class="flex flex-col gap-4">
            <UiAlert v-if="startError" tone="error">{{ startError }}</UiAlert>
            <StartCard :can-install="hasInstallDialog()" @install="openInstall" @describe="openAssistant" @blank="started = true" @files="startFiles" :templates="templates" @template="startTemplate" @app="startApp" />
          </div>
        </div>
        <!-- The right-hand card (the assistant or the dry-run) and the assistant's notes that belong to no block. -->
        <!-- v-show, not v-if: under the inspector the cards keep their state (a dry-run answer, a running assistant). -->
        <div v-if="(side && side !== 'try') || looseNotes.length || goiY?.aiNgoai" v-show="!panelOpen" :class="aiCentred
          ? ['absolute inset-0 z-30 flex items-center justify-center overflow-auto bg-paper/70 p-4 transition-opacity duration-500', fading && 'pointer-events-none opacity-0']
          : 'pointer-events-none absolute top-3 right-3 bottom-48 z-10 flex w-80 flex-col gap-3 overflow-auto'">
          <AssistantNotes v-if="(looseNotes.length || goiY?.aiNgoai) && !aiCentred" class="pointer-events-auto" :notes="looseNotes" :ai-ngoai="!!goiY?.aiNgoai" @read="readNotes" />
          <div v-if="side === 'assistant' && isNew" class="pointer-events-auto flex flex-col gap-2" :class="aiCentred && 'w-full max-w-md'">
            <UiAlert v-if="assistantError" tone="error">{{ assistantError }}</UiAlert>
            <CanvasAssistant :key="assistantRun" :send="sendSuggest" :has-content="hasContent" :start="assistantText" :handing="handingOff || fading"
              @handoff="handoff" @close="side = null" @phase="assistantPhase = $event" />
          </div>
        </div>
        </div>
        <RunLog v-if="side === 'try'" :name="tryRun?.name ?? ''" :note="coverage?.note ?? ''" :lines="runLines" :current="runState?.index ?? 0" :has-run="!!tryRun" :paused="runState?.paused ?? false"
          :step-mode="wantStep" :done="runState?.done ?? false" :speed="runState?.speed ?? 1"
          @pause="board.run.pause()" @resume="board.run.resume()" @step-mode="setStepMode" @next="board.run.next()" @speed="board.run.setSpeed($event)"
          @restart="board.run.restart()" @pick="board.run.focusNode(tryRun!.view.steps[$event].node)" />
        </div>
        <aside v-if="selectedGroup" aria-label="Nhóm khối" class="w-inspector shrink-0 overflow-auto border-l border-ash bg-canvas p-4">
          <GroupPanel :key="selectedGroup.id" :group="selectedGroup" :graph="graph" @open="openGroup" @ungroup="groupEdit(ungroupOps(graph, selectedGroup.id))"
            @rename="dispatch(renameGroupOps(graph, selectedGroup.id, $event))" @pick="pickMember" @close="closeGroup" />
        </aside>
        <!-- What data goes where, beside the drawing it colours. -->
        <aside v-if="dataOpen && !listOpen" class="flex w-80 shrink-0 flex-col border-l border-ash bg-canvas">
          <DataPanel :data-map="state.dataMap ?? {}" :graph="graph" :catalog="catalog" :variable="dataVariable" @pick="dataVariable = $event" @close="setMode(null)" />
        </aside>
        <!-- Docked on the right, only while a block, edge or note is selected. -->
        <aside v-if="selected && view === 'flow'" v-show="!listOpen" aria-label="Chi tiết khối" class="w-inspector shrink-0 overflow-auto border-l border-ash bg-canvas p-4" @keydown.esc="backToBoard">
          <Inspector ref="inspector" :key="selected.id" :graph="graph" :node="selected" :catalog="catalog" :findings="state.findings" :data-map="state.dataMap ?? {}"
            :user-roles="userRoles" :assistant-notes="goiY?.notes ?? []" :acknowledged="acknowledged" :ai-criteria="goiY?.aiCriteria ?? []"
            @ops="dispatch(tidy(graph, $event))" @close="store.select(null)" @fix="fix" @ack="ack" @pick-variable="openData" />
        </aside>
      </div>
      <!-- What is left to do stands beside the steps it speaks of, never over them, and in the place of what else docks there. -->
      <aside v-if="listOpen && !showStart" class="flex w-inspector shrink-0 flex-col border-l border-ash bg-canvas dock:w-trial">
        <FindingList :findings="findings" :acknowledged="acknowledged" :user-roles="userRoles" :catalog="catalog" :graph="graph" :stale="fixStale" :notice="listNotice"
          @pick="pick" @close="closeList" @fix="fix" @ack="ack" @select-path="selectPath" @recheck="recheckList" />
      </aside>
      <!-- The dry-run docks as a column beside the steps or the board; v-show keeps its run under the inspector of the board. -->
      <aside v-if="side === 'try'" v-show="!listOpen && (view !== 'flow' || !panelOpen)" aria-label="Chạy thử" class="flex w-inspector shrink-0 dock:w-trial flex-col border-l border-ash bg-canvas">
        <TryPanel :graph="graph" :base-version="baseVersion" :catalog="catalog" :error-count="flowErrors.length" :ask="askTry" :test-plugin="testPlugin" :ask-batch="askBatch" @play="onPlay" @coverage="onCoverage" @focus-edge="showWay($event)" />
        <div class="shrink-0 border-t border-ash px-4 py-2"><UiButton id="c-try-close" variant="quiet" @click="setMode(null)">Đóng chạy thử</UiButton></div>
      </aside>
      </div>
      <div class="pointer-events-none absolute inset-3 z-20 flex flex-col items-center justify-end gap-2">
        <p v-if="revealShown" class="ai-vien pointer-events-auto flex items-center gap-3 rounded-pill bg-canvas px-4 py-1.5 text-small" aria-live="polite">
          Đang vẽ {{ Math.min(revealCount, blockTotal) }} / {{ blockTotal }} khối
          <UiButton id="c-reveal-stop" size="sm" @click="endReveal">Dừng</UiButton>
        </p>
      </div>
      </div>
      <StatusBar v-if="!showStart && view !== 'app'" class="shrink-0" :findings="visibleFindings" :answered="answeredOnce" :failed="checkFailed" :data-on="dataOpen && !listOpen" :drawing="view === 'flow'" :unchanged="unchanged" :nobody="nobody" @pick="pick" @open="openTodo" @data="toggleData" @note="addNote" />
      </div>
      <ImportDialog v-if="importOpen" :key="importEntry" open :graph="graph" :catalog="catalog" :ask="askPost" :entry-id="importEntry" :answer="importAnswer" @pack="(closeImport(), exporting = true)" :can-edit-source="!offer && !busy" @source="(closeImport(), json?.begin())"
        @open="onImportOpen" @close="closeImport" />
      <ProcessInfoDialog :open="infoOpen" :graph="graph" :catalog="catalog" :server-name="originalName" :focus-target="infoTarget" @ops="dispatch" @close="(infoOpen = false, infoTarget = null)" />
      <AppTemplateDialog v-if="appTemplate" :key="appTemplate.id" :template="appTemplate" :catalog="catalog" :user-roles="userRoles" @create="createApp($event, true)" @close="appTemplate = null" @roles="navigate('roles')" />
      <InstallDialog v-if="install" :roles="catalog.roles" :registers="install.registers" :workflows="install.workflows" :plugins="catalog.plugins ?? []" :sources="catalog.sources ?? []" :create-register="createRegister" @registers="rereadRegisters" @earlier="hasOld = true" @install="(install = null, createApp(asApp($event)))" @close="install = null" />
      <AppExportDialog v-if="exporting" :graph="graph" :slug="app.pack.value.slug" :version="app.pack.value.version" :plugins="catalog.plugins ?? []" :roles="catalog.roles" @meta="app.setPack" @close="exporting = false" />
      <AppPublishDialog v-if="app.report.value" :report="app.report.value" :graph="graph" :catalog="catalog" :try-all="tryAll" :error="app.dialogError.value" :busy="!!busy" @scope="app.setScope" @confirm="app.publish" @focus="openAppFinding" @close="app.report.value = null" />
      <AppHistory v-if="app.historyOpen.value && app.history.value" :history="app.history.value" :compare="app.compare" :group-name="groupName" :error="app.dialogError.value" :busy="!!busy" @change="app.change" @close="app.historyOpen.value = false" />
      <!-- Closing decides nothing: the edits stay here and the next save asks again. -->
      <UiDialog v-if="app.stale.value" open title="Bản nháp trên máy chủ đã đổi" description="Bản nháp đã được lưu ở nơi khác. Phần bạn sửa vẫn còn ở đây."
        confirm-label="Lưu bản của tôi" extra-label="Dùng bản trên máy chủ" :busy="!!busy" @close="app.stale.value = null" @confirm="app.keepMine" @extra="app.takeServer">
        <ul v-if="app.stale.value.changes.length" class="list-disc pl-5 text-body"><li v-for="c in app.stale.value.changes" :key="c">{{ c }}</li></ul>
        <p v-else class="text-body">Hai bản có cùng nội dung.</p>
        <p class="text-small text-slate">Dùng bản trên máy chủ rồi vẫn có thể bấm Hoàn tác để lấy lại bản của bạn.</p>
      </UiDialog>
      <InUseDialog v-if="inUse" :graph="graph" :catalog="catalog" :process-key="inUse.key" :later="inUse.later" :user-roles="userRoles" @close="closeInUse" @send="navigate('start', { key: inUse.key })" />
      <IntakeStop ref="intake" :busy="busy" :call-api="api" @changed="readInUse" />
      <DeployDialog v-if="confirming" :graph="graph" :catalog="catalog" :try-all="tryAll" :first="baseVersion === null" :running="replaces?.running ?? 0" :stopped="replaces?.stopped" :renamed="!!renamed" :overwrites="overwrites" :warnings="warnings" :impact="impact" :impact-error="impactError" :error="deployError" :busy="!!busy" @close="closeDeploy" @confirm="deploy" />
    </template>

    <UiPanel v-else>
      <template v-if="loadError">
        <UiAlert tone="error">{{ `Không mở được ${appId ? 'ứng dụng' : t('quyTrinh')}: ${loadError}` }}</UiAlert>
        <UiButton class="mt-4" :disabled="!!busy" @click="open">Thử lại</UiButton>
      </template>
      <p v-else>{{ busy ? 'Đang mở…' : `Không mở được ${t('quyTrinh')}.` }}</p>
    </UiPanel>
    <!-- Over whatever the page shows: closing is "keep drawing", so nothing is dropped by accident. -->
    <UiDialog v-if="serverAsk" open title="Bản nháp từ trợ lý AI" description="Bảng đang có bản nháp chưa lưu. Thay bằng bản nháp từ trợ lý AI?"
      confirm-label="Thay" extra-label="Giữ bản đang có" @close="answerServer(null)" @confirm="replaceWithServer" @extra="answerServer(null)" />
    <UiDialog v-if="offer && !serverWait" open :title="app.row.value ? 'Có thay đổi chưa lưu' : 'Có bản nháp chưa đưa vào sử dụng'" :description="offers.length > 1 ? 'Trình duyệt này giữ các bản dưới đây. Chọn bản để mở. Bỏ bản nào thì không lấy lại được bản đó.'
        : app.row.value ? 'Lần trước bạn sửa ứng dụng này nhưng chưa lưu lên máy chủ. Bỏ thay đổi thì không lấy lại được.' : `Bản nháp “${offerName(offer)}” vẽ dở, chưa đưa vào sử dụng. Bỏ bản nháp thì không lấy lại được.`"
      :confirm-label="app.row.value ? 'Sửa tiếp' : 'Vẽ tiếp bản nháp'" :extra-label="app.row.value ? 'Bỏ thay đổi, dùng bản đã lưu' : 'Bỏ nháp, tạo mới'" @close="restore" @confirm="restore" @extra="discard">
      <fieldset v-if="offers.length > 1" class="m-0 grid min-w-0 gap-2 border-0 p-0">
        <legend class="sr-only">Bản nháp</legend>
        <label v-for="(o, i) in offers" :key="o.key" class="flex cursor-pointer items-start gap-2.5 rounded-card border border-field p-3 has-checked:border-blue has-checked:bg-blue-tint">
          <input :id="`offer-${i}`" type="radio" name="offer" class="mt-1 shrink-0" :checked="o.key === offer.key" @change="choose(o)" />
          <span class="min-w-0"><span class="block text-body font-medium wrap-anywhere">{{ offerName(o) }}</span><span v-if="offerTime(o)" class="text-small text-slate">Lưu lúc {{ offerTime(o) }}</span></span>
        </label>
      </fieldset>
      <p v-else-if="offerTime(offer)" class="text-small text-slate">Lưu lúc {{ offerTime(offer) }}</p>
      <UiButton v-if="!loadError" id="offer-later" variant="quiet" class="self-start" @click="later">{{ app.row.value || processKey ? 'Để lại, mở bản trên máy chủ' : 'Để lại, tạo mới' }}</UiButton>
      <UiAlert v-if="loadError" tone="error">{{ `Không mở được ${t('quyTrinh')} trên máy chủ: ${loadError}` }}</UiAlert>
      <UiAlert v-if="offer.moved && offer.from === null">{{ `Khi lưu bản nháp, ${t('quyTrinh')} này chưa có trên máy chủ; giờ đã có phiên bản ${offer.to}. Khôi phục thì khi đưa vào sử dụng hệ thống sẽ hỏi lại.` }}</UiAlert>
      <UiAlert v-else-if="offer.moved && app.row.value">Bản trên máy chủ đã được lưu lại từ nơi khác (bản {{ offer.from }} thành bản {{ offer.to }}). Khi lưu, bạn chọn giữ bản nào.</UiAlert>
      <UiAlert v-else-if="offer.moved">Phiên bản trên máy chủ đã đổi từ {{ offer.from }} sang {{ offer.to }}. Khôi phục thì khi đưa vào sử dụng hệ thống sẽ hỏi lại.</UiAlert>
      <UiAlert v-if="offer.overwrites !== null">Bản nháp này sẽ thay thế phiên bản {{ offer.overwrites }} mà người khác đã đưa vào sử dụng.</UiAlert>
    </UiDialog>
  </div>
</template>
