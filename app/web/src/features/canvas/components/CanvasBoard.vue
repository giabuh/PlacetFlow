<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The canvas surface: Vue Flow in controlled mode. Every change leaves as graph ops; the parent owns the graph. -->
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, provide, ref, shallowRef, watch, type PropType } from 'vue'
import { VueFlow, useVueFlow, type Connection, type Edge, type EdgeChange, type Node, type NodeChange, type NodeDragEvent, type NodeMouseEvent, type ViewportTransform } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { Controls, ControlButton } from '@vue-flow/controls'
import { MiniMap } from '@vue-flow/minimap'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/controls/dist/style.css'
import '@vue-flow/minimap/dist/style.css'
import BlockNode from './BlockNode.vue'
import NoteNode from './NoteNode.vue'
import GroupNode from './GroupNode.vue'
import GroupFrame from './GroupFrame.vue'
import FlowEdge from './FlowEdge.vue'
import UiDialog from '../../../ui/UiDialog.vue'
import InsertPicker from './InsertPicker.vue'
import BlockHoverCard from './BlockHoverCard.vue'
import SelectionToolbar from './SelectionToolbar.vue'
import { detailMode, showDetail, type DetailMode } from '../model/summary.ts'
import { blockFacts } from '../model/block-facts.ts'
import { clipboardKey, withoutRemovals, dropOps, isBlockKind, isPan, isStepKey, opsFromConnect, opsFromEdgeChanges, opsFromKey, opsFromLayout, opsFromNodeChanges, revealShift, startViewport, viewCentre, type EdgeChangeLike, type NodeChangeLike } from '../model/board-events.ts'
import { END_TOKEN, KIND_FAMILY, KIND_SVG, PLUGIN_TOKEN, PORT_LABEL, TELL_TOKEN, firstEnd, titleOf } from '../model/blocks.ts'
import { TILE } from '../model/tile-tones.ts'
import { chooseContinuation, continuation, insertionTarget, MULTI_WIRED, insertOnEdgeOps, insertOnPortOps, spliceChainOps, type FreePort } from '../model/insert.ts'
import { addStepOps, joinExistingOps, placeFor, removeStepsOps, tidy } from '../model/step-ops.ts'
import { dropTarget, placeHits, shiftOf, snap } from '../model/drop-hint.ts'
import { NODE_SIZE } from '../model/contract.ts'
import { bodySize, LABEL_H } from '../model/geometry.ts'
import { cardPlace } from '../model/hover-place.ts'
import { toFlowEdges, toFlowNodes, type FlowViewEdge } from '../model/flow-view.ts'
import { autoLayout, splitEnds } from '../model/layout.ts'
import { applyOps, cannotRemove } from '../model/ops.ts'
import { baseOf, boxOf, copiesOf, copyId, deleteTarget, isCopy } from '../model/copies.ts'
import { START_NOTICE, copyOf, duplicateOps, getClipboard, pasteNote, pasteOps, setClipboard, type PasteResult } from '../model/clipboard.ts'
import { canGroup, chainOf, expandGroups, frameNodeId, groupNodeId, groupOps, groupsOf, isGroupNode, memberGroups, originalsOf, toggleGroupOps, viewGraph } from '../model/groups.ts'
import { withLayout } from '../model/group-actions.ts'
import { createRunDriver } from '../model/run-driver.ts'
import { toast } from '../../../ui/toast.ts'
import UiIcon from '../../../ui/UiIcon.vue'
import type { BoardOverlay, Box, CanvasBox, CanvasCatalog, CanvasDataMap, CanvasFinding, CanvasGraph, CanvasGroup, CanvasNode, CanvasPoint, EdgeRoute, GraphOp, PathViewStep, Rect, Viewport } from '../model/types.ts'
import type { BlockFacts, BoardDragPayload, BoardFlowHighlight, CanvasBoardCtx, HoverAt, RunState } from './types.ts'

type PickerTarget = { edge?: string; port?: FreePort }
type PickerState = { target: PickerTarget; trigger: HTMLElement | null; at: CanvasPoint }
type GhostState = { kind: string; x: number; y: number; scale: number; back: boolean }
type HintState = {
  vp: Viewport
  place: Rect | null
  places: Rect[] | null
  bad: boolean
  at?: CanvasPoint | null
  port?: CanvasPoint | null
  label: { text: string; at: CanvasPoint; bad: boolean } | null
}
type DragSession = {
  kind?: string
  card?: HTMLElement | null
  node?: string
  chain?: string[]
  boards?: string[]
  key: string | null | undefined
  ops: GraphOp[] | null
  place: Rect | null
  places: Rect[] | null
  refuse: string | null
  label: string | null
  bad: boolean
  over: boolean
  zoom: number
  routes: Record<string, EdgeRoute>
}
type EdgeGeoEntry = {
  length: number
  at: (t: number) => CanvasPoint
  box: Box
}
type EdgeGeoCacheEntry =
  | { g: EdgeGeoEntry; el: SVGPathElement }
  | { g: null; at: number; el?: undefined }

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  findings: { type: Array as PropType<CanvasFinding[]>, default: () => [] },
  dataMap: { type: Object as PropType<CanvasDataMap>, default: () => ({}) },
  selection: { type: Array as PropType<string[]>, default: () => [] }, // the store's list of selected ids
  editing: Boolean,
  displayOptions: Boolean,
  overlay: { type: Object as PropType<BoardOverlay | null>, default: null },
  assistantNotes: { type: Object as PropType<Record<string, number>>, default: () => ({}) },
  catalog: { type: Object as PropType<CanvasCatalog | null>, default: null },
  tryOpen: { type: Boolean, default: false }, // the try panel is open: the minimap steps aside
  rightInset: { type: Function as PropType<() => number>, default: () => 0 }, // px the open try panel covers on the right: the camera works on what is left
})
const emit = defineEmits(['ops', 'select', 'toggle', 'select-many', 'undo', 'redo', 'unresolved', 'note-text', 'note-link', 'open-setup', 'run-state'])
const { screenToFlowCoordinate, applyNodeChanges, applyEdgeChanges, zoomIn, zoomOut, getNodes, getSelectedNodes, getViewport, setViewport, dimensions, findNode, updateNode } = useVueFlow()
const root = ref<HTMLElement | null>(null)
// Single-item behaviour (hover card, flow highlight, Delete on a copy) applies when exactly one thing is selected.
const only = computed(() => (props.selection.length === 1 ? props.selection[0] : null))
const linking = ref<string | null>(null) // read by the provide below, so declared before it

// Vue Flow measures the node's height itself, so a branch with many ports grows past the default size.
const nodes = shallowRef<Node[]>([])
const edges = shallowRef<Edge[]>([])
const dragging = ref(false)
const geoCache = new Map<string, EdgeGeoCacheEntry>() // rendered edge paths by id, dropped whenever the edges are rebuilt
let stale = false
let settled: string | null = null // the block just dropped, which settles in once
let dropEdge: string | null = null // the edge a drag aims at, drawn blue
const edgeClass = (e: { id: string; data?: { error?: boolean; role?: string; tried?: string | null } }) => (e.id === dropEdge ? 'blk-drop-edge ' : '') + (e.data!.error ? 'edge-error' : e.data!.role === 'dim' || e.data!.tried === 'dim' ? 'opacity-40' : '')
function rebuild() {
  stale = false
  geoCache.clear()
  nodes.value = toFlowNodes(props.graph, { findings: props.findings, dataMap: props.dataMap, selection: props.selection, overlay: props.overlay, assistantNotes: props.assistantNotes, catalog: props.catalog })
    .map((n) => ({ ...n, height: n.type === 'groupFrame' ? n.height : undefined, ...(n.id === settled && { data: { ...n.data, settle: true } }) })) as Node[]
  edges.value = toFlowEdges(props.graph, { findings: props.findings, overlay: props.overlay, catalog: props.catalog }).map((e: FlowViewEdge) => ({ ...e, selected: props.selection.includes(e.id), class: edgeClass(e) })) as Edge[]
}
// A graph replaced mid-drag (a check answer) would make the dragged block jump, so it waits for the drop.
watch(() => [props.graph, props.findings, props.dataMap, props.selection, props.overlay, props.assistantNotes, props.catalog], () => (dragging.value ? (stale = true) : rebuild()), { immediate: true })

// The graph as drawn: collapsed groups folded into one node each. Hover, flow and the run's boxes read it.
const groups = computed(() => groupsOf(props.graph))
const folded = computed(() => viewGraph(props.graph, groups.value))
const collapsedOf = computed(() => memberGroups(props.graph, groups.value.filter((g) => g.collapsed))) // member id -> its collapsed group
const boardOf = (id: string) => (collapsedOf.value[id] ? groupNodeId(collapsedOf.value[id]) : id) // the board node that draws a block
const lastOf = (id: string) => (isGroupNode(id) ? groups.value.find((g) => groupNodeId(g.id) === id)?.nodes.at(-1) ?? id : id)

// The flow highlight (spec 2026-11-11 §7.2): the hovered block's flow, else the selected block's; none while dragging or under
// an overlay. Blocks, copies, notes and edges read it through the provide below and only change a class, so no route is rebuilt.
// A group (its node `group:<id>`, or its frame's header) stands for its members; an auto group instead lights the blocks it repeats.
// The hovered flow waits for the pointer to rest (HOVER_FLOW_MS) on the same block; a click's selection shows at once.
const HOVER_FLOW_MS = 600
const hovered = ref<string | null>(null)
let hoverFlowTimer: ReturnType<typeof setTimeout> | null = null
function hoverFlow(id: string | null | undefined) {
  clearTimeout(hoverFlowTimer!)
  hovered.value = null
  if (id) hoverFlowTimer = setTimeout(() => { hovered.value = id }, HOVER_FLOW_MS)
}
onBeforeUnmount(() => clearTimeout(hoverFlowTimer!))
const focusId = computed(() => (dragging.value || props.overlay ? null : hovered.value ?? only.value))
const focusGroup = computed(() => {
  const id = focusId.value
  const gid = isGroupNode(id as unknown) ? id!.slice(groupNodeId('').length) : id?.startsWith(frameNodeId('')) ? id.slice(frameNodeId('').length) : null
  return gid === null ? null : groups.value.find((g) => g.id === gid) ?? null
})
// The blocks the focused auto group repeats, as board ids (one that sits in another collapsed group is that group's node).
const originals = computed(() => new Set(focusGroup.value?.auto ? originalsOf(props.graph, focusGroup.value).map(boardOf) : []))
const flow = computed((): BoardFlowHighlight | null => {
  const id = focusId.value
  const g = focusGroup.value
  const graph = folded.value
  if (!id || (!g && !graph.nodes.some((n) => n.id === id))) return null
  const ids = g ? (g.collapsed ? [groupNodeId(g.id)] : g.nodes) : [id]
  const ends = splitEnds(graph)
  const nodes = new Set(ids) // board ids: the block, the blocks at the other ends, and the copies of the edges into an end
  const edges = new Set<string>()
  const out = new Set<string>()
  if (g?.auto) return { nodes: new Set([...nodes, ...originals.value]), edges, out }
  for (const e of graph.edges) {
    if (!ids.includes(e.source) && !ids.includes(e.target)) continue
    edges.add(e.id)
    if (ids.includes(e.source)) out.add(e.id)
    nodes.add(e.source).add(ends.has(e.target) ? copyId(e.target, e.id) : e.target)
  }
  for (const x of ids) if (ends.has(x)) nodes.delete(x) // a split end is drawn as its copies
  for (const x of props.selection) nodes.add(boardOf(x)) // what is selected never fades behind another block's flow
  return { nodes, edges, out }
})

// A group edit slides the blocks to their new places for 300 ms (spec §1.3); never while dragging, never under reduced motion.
const sliding = ref(false)
let slidingTimer: ReturnType<typeof setTimeout> | null = null
watch(() => JSON.stringify([props.graph.groups, props.graph.ungrouped]), () => {
  if (still() || dragging.value) return
  sliding.value = true
  clearTimeout(slidingTimer!)
  slidingTimer = setTimeout(() => { sliding.value = false }, 350)
})
onBeforeUnmount(() => clearTimeout(slidingTimer!))
// Opens or closes a group: the toggle and the layout that follows are one undo step.
const toggleGroup = (gid: string) => {
  hoverFlow(null) // the node under the pointer is gone, and no leave event says so
  send(withLayout(props.graph, toggleGroupOps(props.graph, gid)))
}
// A block inside a collapsed group must be seen to be focused: its group opens first (spec §1.4). Null when nothing to open.
function openFor(id: string) {
  const gid = collapsedOf.value[id]
  if (!gid) return null
  toggleGroup(gid)
  return nextTick()
}

const vp = ref<Viewport>({ x: 0, y: 0, zoom: 1 })
const displayKey = 'placetflow.canvas.detail'
const display = ref<DetailMode>('auto')
try { display.value = detailMode(localStorage.getItem(displayKey)) } catch { /* storage disabled */ }
watch(display, (value) => {
  try { localStorage.setItem(displayKey, value) } catch { /* keep this session's choice */ }
})

provide<CanvasBoardCtx>('canvas-board', {
  detailed: computed(() => showDetail(display.value, vp.value.zoom)),
  flow,
  originals,
  toggleGroup,
  hoverFrame: (id, on) => hoverFlow(on ? id : null),
  connected: computed(() => new Set(props.graph.edges.map((e) => `${e.source}:${e.port}`))),
  insertEdge: (id, el) => openPicker({ edge: id }, el as HTMLElement | null),
  insertPort: (source, port, el) => openPicker({ port: { source: lastOf(source!), port } }, el as HTMLElement | null),
  unresolved: (id) => emit('unresolved', id),
  noteText: (id, text) => emit('note-text', { id, text }),
  noteLink: (id, target) => emit('note-link', { id, target }),
  noteRemove: (id) => send(opsFromNodeChanges(props.graph, [{ type: 'remove', id }] as { type: 'remove'; id: string }[])),
  linkNote: (id) => { linking.value = id! },
  linking,
})
// An outcome copy selects its end; the copy clicked last is kept so Delete removes only its edge (spec §2.4).
let lastCopy: string | null = null
watch(only, (s) => { if (baseOf(lastCopy) !== s) lastCopy = null })
// Link mode: the next block clicked is the note's target; Escape or a click on the board cancels.
function onNodeClick({ node, event }: NodeMouseEvent) {
  const id = baseOf(node.id)!
  lastCopy = null
  if (linking.value && node.type === 'block') {
    emit('note-link', { id: linking.value, target: id })
    linking.value = null
  } else if ((node.type === 'block' || node.type === 'group') && (event?.shiftKey || event?.ctrlKey || event?.metaKey)) {
    emit('toggle', id) // Shift or Ctrl click adds the block to the selection or takes it out
  } else {
    lastCopy = isCopy(node.id) ? node.id : null
    emit('select', id)
  }
}

// A double-click selects the block and asks the screen to open its setup dialog (a copy answers for its end).
const onNodeDouble = ({ node }: NodeMouseEvent) => { if (node.type === 'group') toggleGroup(node.data.group); else if (node.type === 'block') emit('open-setup', baseOf(node.id)) }

const send = (ops: GraphOp[] | null | undefined) => { if (ops?.length) emit('ops', ops) }
// Dimension and in-flight drag changes only keep Vue Flow's own copy honest.
const onNodesChange = (changes: NodeChange[]) => {
  // The documented controlled-flow pattern: the store's own nodes follow the drag, the graph only changes through ops.
  applyNodeChanges(withoutRemovals(changes as NodeChangeLike[]) as NodeChange[])
  const drags = changes.filter((c) => c.type === 'position')
  if (drags.some((c) => c.dragging)) { dragging.value = true; hideCard() }
  else if (drags.length) {
    dragging.value = false
    // An unconnected block let go over an edge is inserted there instead of moved (spec §4.7).
    if ((session?.node || session?.chain) && session.ops) return drop(session.ops, session.node ?? session.chain![0])
    if (session?.node || session?.chain) finish(false)
  }
  send(opsFromNodeChanges(props.graph, changes as NodeChangeLike[], getNodes.value))
  if (!dragging.value && stale) nextTick(rebuild)
}
const onEdgesChange = (changes: EdgeChange[]) => {
  applyEdgeChanges(withoutRemovals(changes as EdgeChangeLike[]) as EdgeChange[])
  send(opsFromEdgeChanges(props.graph, changes as EdgeChangeLike[]))
}
// The hover card (spec §2.3): 300 ms after the pointer rests on a block, never while dragging.value, panning or zooming, nor on the
// selected block. A copy shows its end's card. Hide is immediate.
const hover = shallowRef<{ id: string; facts: BlockFacts; at: HoverAt } | null>(null) // { facts, at }
const cardRef = ref<{ $el?: HTMLElement } | null>(null)
let hoverTimer: ReturnType<typeof setTimeout> | null = null
let moving = false
// The view slid under a pointer that did not move: the block that came under it was not asked for.
let parked: CanvasPoint | null = null
const slide = () => { parked = pointer }
const hideCard = () => { clearTimeout(hoverTimer!); hover.value = null }
function showCard(node: { id: string }, el: Element | null | undefined) {
  const base = props.graph.nodes.find((n) => n.id === baseOf(node.id))
  const box = root.value?.getBoundingClientRect?.()
  const r = el?.getBoundingClientRect?.()
  if (!base || !box || !r || !props.catalog || dragging.value || moving || base.id === only.value) return
  // Shown hidden first so its own size can be measured, then placed.
  hover.value = { id: base.id, facts: blockFacts(base, props.graph, { catalog: props.catalog, dataMap: props.dataMap, findings: props.findings }) as BlockFacts, at: { left: 0, top: 0, arrow: 0, up: true, hidden: true } }
  nextTick(() => {
    const e = cardRef.value?.$el
    if (hover.value && e) hover.value = { ...hover.value, at: cardPlace({ box, rect: r, size: { w: e.offsetWidth ?? 0, h: e.offsetHeight ?? 0 }, zoom: getViewport().zoom, nameH: LABEL_H }) }
  })
}
function onEnter({ event, node }: NodeMouseEvent) {
  hideCard()
  if (parked && event && 'clientX' in event && event.clientX === parked.x && event.clientY === parked.y) return
  parked = null
  hoverFlow(node.type === 'block' ? baseOf(node.id) : node.type === 'group' ? node.id : null)
  if (node.type !== 'block') return
  const el = (event?.target as Element | null)?.closest?.('.vue-flow__node') ?? event?.target as Element | null
  hoverTimer = setTimeout(() => showCard(node, el), 300)
}
const onLeave = () => { hideCard(); hoverFlow(null) }
const moveTo = (on: boolean) => { moving = on; if (on) hideCard() }
watch(only, hideCard)
// Undo or a delete can remove the block under a shown card; no leave event follows.
// @ts-expect-error canvas-ux-fixes.test.ts asserts verbatim hover.value.id
watch(() => props.graph.nodes, (nodes) => { if (hover.value && !nodes.some((n) => n.id === hover.value.id)) hideCard() })
onBeforeUnmount(hideCard)

let connecting: FreePort | null = null
function startConnection({ nodeId, handleId, handleType }: { nodeId?: string; handleId: string | null; handleType?: string }) {
  connecting = nodeId && handleId && handleType === 'source' ? { source: lastOf(nodeId), port: handleId } : null
}
function onConnect(c: Connection) {
  connecting = null
  joinTo(c.source, c.sourceHandle ?? '', c.target)
}
const START_IN = 'Không bước nào dẫn về bước đầu tiên. Muốn cho sửa lại, hãy nối tới bước “Trả lại để sửa”.'
function joinTo(source: string, port: string, target: string | null) {
  const why = refusal(source, target)
  if (why) { toast({ title: why, tone: 'bad' }); return }
  send(tidy(props.graph, opsFromConnect(props.graph, { source, sourceHandle: port, target }) ?? []))
}
// Why a line cannot end on a block, '' when it can.
function refusal(source: string, target: string | null): string {
  const node = props.graph.nodes.find((n) => n.id === baseOf(target))
  return node?.kind === 'start' ? START_IN : source === target ? 'Một bước không nối tới chính nó.' : ''
}
// The whole block takes the line: it lights up while the line is over it, red where the line cannot end.
let aimed: Element | null = null
function aimLine(el: Element | null) {
  if (aimed !== el) aimed?.classList.remove('blk-link-ok', 'blk-link-no')
  aimed = el
  if (el && connecting) el.classList.add(refusal(connecting.source, el.getAttribute('data-id')) ? 'blk-link-no' : 'blk-link-ok')
}
const blockAt = (x: number, y: number) => document.elementFromPoint?.(x, y)?.closest?.('.vue-flow__node-block, .vue-flow__node-group') ?? null
function endConnection(event?: MouseEvent | TouchEvent) {
  const source = connecting
  aimLine(null)
  connecting = null
  if (!source || !event || props.tryOpen) return
  const at = 'changedTouches' in event ? event.changedTouches[0] : event
  if (!at) return
  const el = document.elementFromPoint(at.clientX, at.clientY)
  const block = root.value?.contains(el) ? blockAt(at.clientX, at.clientY) : null
  if (block) return joinTo(source.source, source.port, block.getAttribute('data-id'))
  if (!el || !root.value?.contains(el) || !el.closest('.vue-flow__pane') || el.closest('.vue-flow__node, .vue-flow__edge')) return
  const target = insertionTarget(props.graph, source.source, source.port)
  if (target) openPicker(target, null, { x: at.clientX, y: at.clientY })
}

const typing = (el: EventTarget | null) => (el as Element | null)?.closest?.('input, textarea, select, [contenteditable="true"]')
// What Delete removes: the clicked copy's edge for one selected block, every selected block otherwise.
const removeTargets = (): string[] => (only.value && !isGroupNode(only.value) ? [deleteTarget(props.graph, only.value, lastCopy)!] : expandGroups(props.graph, props.selection))
function removeSelected() {
  const why = cannotRemove(props.graph, removeTargets())
  if (why) { toast({ title: why, tone: 'bad' }); return }
  send(removal())
}
// Steps taken out leave their neighbours joined; an edge, a note or one drawn copy of an end just goes.
function removal(): GraphOp[] | null {
  const ids = removeTargets()
  return ids.every((id) => props.graph.nodes.some((n) => n.id === id)) ? tidy(props.graph, removeStepsOps(props.graph, ids)) : opsFromKey(props.graph, props.selection, { key: 'Delete' }, lastCopy) as GraphOp[] | null
}

// Copy and paste (spec 2026-11-11 §3). The selected blocks, never an edge or a note.
// A selected collapsed group (group:<id>) becomes its members here (and in board-events.ts for keys, moves and wires); everything below works on block ids.
const blockIds = () => expandGroups(props.graph, props.selection).filter((id) => props.graph.nodes.some((n) => n.id === id))
function copySelection() {
  const ids = blockIds()
  const payload = copyOf(props.graph, ids)
  if (!payload) { if (ids.length) toast({ title: START_NOTICE, tone: 'bad' }); return false }
  setClipboard(payload)
  toast({ title: `Đã sao chép ${payload.nodes.length} khối` })
  return true
}
// Where a paste goes: under the pointer when it is over the board, else the middle of the view.
let pointer: CanvasPoint | null = null
const pointerOut = () => { pointer = null }
function pasteAt() {
  const box = root.value?.getBoundingClientRect?.()
  const over = pointer && box && pointer.x >= box.left && pointer.x <= box.right && pointer.y >= box.top && pointer.y <= box.bottom
  return over ? screenToFlowCoordinate(pointer!) : viewCentre(getViewport(), dimensions.value)
}
// The paste is checked against the graph first, so the toast never claims what a refused edit (view-only, a bad payload) did not do.
function placed(make: () => PasteResult | null | false | undefined, word: string) {
  try {
    const r = make()
    if (!r) return false
    if (r.error) { toast({ title: r.error, tone: 'bad' }); return true }
    if (props.graph.viewOnly) return false
    applyOps(props.graph, r.ops!)
    send(r.ops)
    emit('select-many', r.ids)
    toast({ title: `Đã ${word} ${r.ids!.length} khối`, message: pasteNote(r) })
    return true
  } catch (err) {
    console.warn('canvas: paste refused', (err as Error).message)
    toast({ title: 'Không dán được', tone: 'bad' })
    return true
  }
}
const pasteClipboard = () => placed(() => { const payload = getClipboard(); return payload && pasteOps(props.graph, payload, pasteAt()) }, 'dán')
const duplicateSelection = () => placed(() => duplicateOps(props.graph, blockIds()), 'nhân đôi')
const GROUP_NONE = { ok: false, reason: '' }
const groupState = computed(() => (blockIds().length > 1 ? canGroup(props.graph, blockIds()) : GROUP_NONE))
function groupSelection() {
  const named = (props.graph.groups ?? []).filter((g) => !g.auto).length + 1
  const ops = groupOps(props.graph, blockIds(), `Nhóm ${named}`)
  if (!ops.length) return
  send(withLayout(props.graph, ops))
  emit('select', groupNodeId((ops[0] as { value: CanvasGroup[] }).value.at(-1)!.id)) // the new group is collapsed: select it, its panel opens
}
// The toolbar floats above the selected blocks, in screen pixels from the view and the blocks' flow boxes.
const bar = computed(() => {
  const ids = blockIds()
  // Two or more selected items; one group is one item, and its panel has the actions.
  if (props.selection.length < 2 || ids.length < 2 || dragging.value || props.overlay) return null
  const boxes = [...new Map((props.selection.map((id) => boxOf(folded.value, boardOf(id))).filter(Boolean) as CanvasBox[]).map((b) => [b.id, b])).values()]
  if (!boxes.length) return null
  const left = (Math.min(...boxes.map((b) => b.x)) + Math.max(...boxes.map((b) => b.x + b.w))) / 2
  const top = Math.min(...boxes.map((b) => b.y))
  return { count: ids.length, left: Math.round(Math.max(120, Math.min(dimensions.value.width - 120, left * vp.value.zoom + vp.value.x))), top: Math.max(8, Math.round(top * vp.value.zoom + vp.value.y) - 68) }
})

function onKey(e: KeyboardEvent) {
  if (typing(e.target) || picker.value || pending.value) return
  if (e.key === '/' && !props.tryOpen && !e.ctrlKey && !e.metaKey && !e.altKey) {
    e.preventDefault()
    const source = only.value ?? props.graph.nodes.find((n) => n.kind === 'start')?.id
    const target = source && insertionTarget(props.graph, lastOf(source))
    if (target) openPicker(target, null)
    else toast({ title: 'Chọn một đường nối hoặc dấu cộng của trường hợp muốn chèn.' })
    return
  }
  if (stepKeys && isStepKey(e, root.value)) { e.preventDefault(); return driver.next() }
  const clip = clipboardKey(e)
  if (clip) {
    if (clip === 'copy' ? copySelection() : clip === 'paste' ? pasteClipboard() : duplicateSelection()) e.preventDefault()
    return
  }
  if ((e.key === 'Delete' || e.key === 'Backspace') && props.selection.length) {
    const why = cannotRemove(props.graph, removeTargets())
    e.preventDefault()
    if (why) toast({ title: why, tone: 'bad' })
    else send(removal())
    return
  }
  // From the board itself, never from a button that has the focus.
  if (e.key === 'Enter' && e.target === root.value) {
    const id = only.value ?? props.graph.nodes.find((n) => n.kind === 'start')?.id
    if (!id) return
    e.preventDefault()
    if (isGroupNode(id)) toggleGroup(id.slice(groupNodeId('').length))
    else if (props.graph.nodes.some((n) => n.id === id)) emit('open-setup', id)
    return
  }
  const r = opsFromKey(props.graph, props.selection, e, lastCopy)
  if (e.key === 'Escape') { linking.value = null; if (props.selection.length) emit('select', null) }
  if (r === null) return
  e.preventDefault()
  if (r === 'undo' || r === 'redo') emit(r)
  else send(r)
}

// A palette click puts the step after the selected one, else before the end, already joined.
function pick(kind: string) {
  const result = firstEnd(props.graph)
  if (kind === TELL_TOKEN) return void (result && emit('open-setup', result))
  const way = placeFor(props.graph, only.value && !isGroupNode(only.value) ? lastOf(only.value) : null)
  if (way) insertAt(way, kind)
  else {
    const c = viewCentre(getViewport(), dimensions.value)
    place(dropOps(props.graph, kind, c, { target: null }))
  }
}
// The new step is open at its first question. An end asks nothing.
function place(ops: GraphOp[]) {
  const node = (ops.find((o) => o.op === 'addNode') as { node: CanvasNode } | undefined)?.node
  send(ops)
  if (node && node.kind !== 'end') emit('open-setup', node.id)
}
function insertAt(way: FreePort, kind: string) {
  try {
    const edge = props.graph.edges.find((e) => e.source === way.source && e.port === way.port)
    // Which result of an extension goes on is not known here, so it is asked.
    if (kind.startsWith(PLUGIN_TOKEN) && preview(edge ? insertOnEdgeOps(props.graph, edge.id, kind).ops : insertOnPortOps(props.graph, way, kind).ops)) return
    place(tidy(props.graph, addStepOps(props.graph, way, kind).ops))
  } catch (err) { toast({ title: (err as Error).message, tone: 'bad' }) }
}

// The + picker: opens under the button; a pick inserts on the edge or after the port. Focus returns to the + (or the board).
const picker = ref<PickerState | null>(null) // { target: { edge } | { port }, trigger, at }
function openPicker(target: PickerTarget, trigger: HTMLElement | null, point?: CanvasPoint) {
  if (picker.value?.trigger === trigger) return closePicker()
  const box = root.value!.getBoundingClientRect()
  const r = trigger?.getBoundingClientRect() ?? {
    left: point?.x ?? box.left + box.width / 2 - 144, bottom: point?.y ?? box.top + 36,
  }
  picker.value = { target, trigger, at: {
    x: Math.round(Math.max(8, Math.min(r.left - box.left, box.width - 296))),
    y: Math.round(Math.max(8, Math.min(r.bottom - box.top + 6, box.height - 328))),
  } }
}
function closePicker() {
  const t = picker.value?.trigger
  picker.value = null
  nextTick(() => (t?.isConnected ? t : root.value)?.focus())
}
const pickerTitle = computed(() => {
  const target = picker.value?.target
  const edge = props.graph.edges.find((e) => e.id === target?.edge)
  return edge ? `Chèn giữa ${nameOf(edge.source)} và ${nameOf(edge.target)}` : target?.port ? `Thêm sau ${nameOf(target.port.source)}` : ''
})
const pending = shallowRef<{ graph: CanvasGraph; ops: GraphOp[]; plan: NonNullable<ReturnType<typeof continuation>> } | null>(null)
const chosen = ref('')
function preview(ops: GraphOp[]) {
  const plan = continuation(props.graph, ops)
  if (!plan) return false
  chosen.value = ''
  pending.value = { graph: props.graph, ops, plan }
  return true
}
function confirmInsert() {
  const request = pending.value
  if (!request || !chosen.value) return
  pending.value = null
  // A validation response may replace the graph with an equivalent object while the dialog is open.
  if (request.graph !== props.graph && JSON.stringify(request.graph) !== JSON.stringify(props.graph)) return toast({ title: 'Sơ đồ vừa thay đổi. Hãy chọn lại vị trí chèn.' })
  place(chooseContinuation(props.graph, request.ops, chosen.value))
}
function insertPicked(kind: string) {
  const { edge, port } = picker.value!.target
  closePicker()
  const result = firstEnd(props.graph)
  if (kind === TELL_TOKEN) return void (result && emit('open-setup', result))
  const way = edge ? props.graph.edges.find((e) => e.id === edge) : port
  if (way) insertAt({ source: way.source, port: way.port }, kind)
}

// Drag and drop (spec §4): from the palette ({ kind }, pointer events on the window) or an unconnected block on the board
// ({ node }, Vue Flow's own drag). Hit tests use the routes and positions from the drag's start; the preview shows the
// drop's own ops: the blocks they push aside slide there, and the drop emits those ops as one undo step.
let session: DragSession | null = null
const ghost = shallowRef<GhostState | null>(null) // { kind, x, y, scale, back } in screen px
const hint = shallowRef<HintState | null>(null) // { vp, place, places, bad, at, port, label } in flow coordinates; label { text, at, bad }
const chainDrag = ref(false) // a group or several blocks are being dragged: the real nodes turn see-through
const still = () => !globalThis.requestAnimationFrame || !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const NONE = { dx: 0, dy: 0 }

// The look-ahead moves the Vue Flow store's nodes with updateNode and emits no change, so the graph never sees it; the
// edges re-route from the live positions as they do while a block is dragged. 180ms ease-out, one jump with reduced motion.
let home: Record<string, CanvasPoint> = {} // board id -> position in the graph
let shown: Record<string, { dx: number; dy: number }> = {} // board id -> offset applied now
let tween = 0
function shiftTo(to: Record<string, { dx: number; dy: number }>) {
  globalThis.cancelAnimationFrame?.(tween)
  const from = shown
  const ids = new Set([...Object.keys(from), ...Object.keys(to)])
  const t0 = performance.now()
  const frame = (now: number) => {
    const k = still() ? 1 : Math.min(1, (now - t0) / 180)
    const e = 1 - (1 - k) ** 3
    const next: Record<string, { dx: number; dy: number }> = {}
    for (const id of ids) {
      const a = from[id] ?? NONE
      const b = to[id] ?? NONE
      const d = { dx: a.dx + (b.dx - a.dx) * e, dy: a.dy + (b.dy - a.dy) * e }
      if (home[id]) updateNode(id, { position: { x: home[id].x + d.dx, y: home[id].y + d.dy } })
      if (d.dx || d.dy) next[id] = d
    }
    shown = next
    if (k < 1) tween = requestAnimationFrame(frame)
  }
  frame(t0)
}

function begin(s: Pick<DragSession, 'kind' | 'card' | 'node' | 'chain' | 'boards'>) {
  hideCard()
  dragging.value = true
  home = Object.fromEntries(nodes.value.map((n) => [n.id, n.position]))
  chainDrag.value = !!s.chain
  session = { ...s, key: undefined, ops: null, place: null, places: null, refuse: null, label: null, bad: false, over: false, zoom: getViewport().zoom,
    routes: Object.fromEntries(edges.value.filter((e) => e.data?.route).map((e) => [e.id, e.data.route])) }
}
function markEdge(id: string | null) {
  if (id === dropEdge) return
  dropEdge = id
  edges.value = edges.value.map((e) => ({ ...e, class: edgeClass(e) }))
}

// Aims the drag at a flow point (null: off the board). A new target computes the drop's ops once, and from them the landing
// spot and the shift; a palette block with no target lands on the 16px grid, red where it would cover a block.
// A dragged chain (a group, or blocks picked together) aims at edges only; its landing is one outline per drawn block.
function placesOf(after: CanvasGraph, order: string[]) {
  const out: Rect[] = []
  for (const id of order) {
    const grp = collapsedOf.value[id] && groups.value.find((x) => x.id === collapsedOf.value[id])
    if (grp && grp.nodes[0] !== id) continue // a collapsed group is drawn as one block, at its first member
    const n = after.nodes.find((x) => x.id === id)!
    const m = grp ? after.nodes.find((x) => x.id === grp.nodes.at(-1))! : n
    out.push({ x: n.position.x, y: n.position.y, w: m.size.w, h: bodySize(m).h })
  }
  return out
}
const nameOf = (id: string) => { const n = props.graph.nodes.find((x) => x.id === id); return n ? n.name || titleOf(n.kind) : id }
function chainOpsOn(g: CanvasGraph, s: DragSession, edge: string) {
  const r = spliceChainOps(g, s.chain!, edge)
  s.refuse = r.ok || r.reason !== MULTI_WIRED ? null : r.reason // only the wiring refusal is worth saying: the rest is just a move
  if (!r.ok) return null
  // A collapsed group takes one block's room, so the layout runs again (as for every group edit); open blocks keep their places.
  const ops = s.chain!.some((id) => collapsedOf.value[id]) ? withLayout(g, r.ops) : r.ops
  const e = g.edges.find((x) => x.id === edge)!
  s.label = `Chèn vào giữa ${nameOf(e.source)} → ${nameOf(e.target)}`
  return ops
}

// What a palette block dropped on a line or beside a free way does: the same as adding the step there.
function kindOps(g: CanvasGraph, kind: string, p: CanvasPoint, t: { edge?: string | null; port?: FreePort | null }): GraphOp[] {
  const way = t.edge ? g.edges.find((e) => e.id === t.edge) : t.port
  return !way || kind.startsWith(PLUGIN_TOKEN) || kind.startsWith(END_TOKEN) ? dropOps(g, kind, p, { target: t }) : addStepOps(g, { source: way.source, port: way.port }, kind).ops
}
function aimAt(p: CanvasPoint | null) {
  const s = session!
  const g = props.graph
  let t = p ? dropTarget(g, p, { routes: s.routes, zoom: s.zoom }) : null
  if ((s.node || s.chain) && !t?.edge) t = null
  const key = t ? t.edge ?? `${t.port!.source}:${t.port!.port}` : null
  if (key !== s.key) {
    s.key = key
    s.ops = null
    s.refuse = null
    try { if (t) s.ops = s.chain ? chainOpsOn(g, s, t.edge!) : s.node ? joinExistingOps(g, s.node, t.edge!) : kindOps(g, s.kind!, p!, t) } catch { /* not insertable: no target */ }
    if (!s.ops?.some((o) => o.op === 'addEdge')) s.ops = null // a kind with no output is only placed, so it aims at nothing
    const id = s.chain ?? s.node ?? (s.ops?.find((o) => o.op === 'addNode') as { node: CanvasNode } | undefined)?.node.id
    const after = s.ops && applyOps(g, s.ops)
    const landed = after && !s.chain && after.nodes.find((n) => n.id === id)
    s.place = landed ? { ...landed.position, w: landed.size.w, h: bodySize(landed).h } : null
    s.places = after && s.chain ? placesOf(after, s.chain) : null
    shiftTo(s.ops ? shiftOf(g, s.ops, id) : {})
    markEdge(s.ops && t!.edge ? t!.edge : null)
  }
  const edgeAt = t?.edge ? t.at : null
  if (!s.ops) t = null
  if (!t) s.place = p && s.kind ? { ...snap({ x: p.x - NODE_SIZE.w / 2, y: p.y - NODE_SIZE.h / 2 }), w: NODE_SIZE.w, h: NODE_SIZE.h } : null
  s.bad = !t && !!s.place && placeHits(g, s.place)
  const label = s.chain && edgeAt && (s.ops ? { text: s.label!, at: edgeAt, bad: false } : s.refuse ? { text: s.refuse, at: edgeAt, bad: true } : null)
  hint.value = s.place || t || label ? { vp: getViewport(), place: s.place, places: s.places, bad: s.bad, at: t?.edge ? t.at : null, port: t?.port ? t.at : null, label: label || null } : null
}

function onMove(e: PointerEvent) {
  const s = session!
  const r = root.value!.getBoundingClientRect()
  const under = document.elementFromPoint?.(e.clientX, e.clientY)
  s.over = e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom && (!under || (root.value!.contains(under) && !under.closest?.('.vue-flow__minimap, .vue-flow__controls')))
  ghost.value = { ...ghost.value!, x: e.clientX + 6, y: e.clientY + 6, scale: s.over ? getViewport().zoom : 1 }
  aimAt(s.over ? screenToFlowCoordinate({ x: e.clientX, y: e.clientY }) : null)
}
function onUp(e: PointerEvent) {
  onMove(e)
  const s = session!
  if (!s.over || (!s.ops && s.bad)) return cancel()
  ghost.value = null
  drop(s.ops ?? dropOps(props.graph, s.kind!, { x: s.place!.x + NODE_SIZE.w / 2, y: s.place!.y + NODE_SIZE.h / 2 }, { target: null }))
}
// Capture phase: the drag's Esc runs before (and hides the key from) the finding list's document listener.
const onEsc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation?.(); cancel() } }
// A drag of blocks on the board is Vue Flow's own; Esc during it gives up the insert and lets go of the aim (the blocks stay where dropped).
const escListen = (on: boolean) => globalThis.window?.[on ? 'addEventListener' : 'removeEventListener']('keydown', onEsc as EventListener, true)
const listen = (on: boolean) => {
  for (const [type, fn] of [['pointermove', onMove], ['pointerup', onUp], ['pointercancel', cancel], ['keydown', onEsc]] as [string, EventListener][]) window[on ? 'addEventListener' : 'removeEventListener'](type, fn, type === 'keydown')
}

function finish(dropped: boolean) {
  const s = session
  if (!s) return
  session = null
  dragging.value = false
  if (s.kind) listen(false)
  else escListen(false)
  chainDrag.value = false
  s.card?.classList?.remove('blk-drag-from')
  hint.value = null
  markEdge(null)
  if (dropped) globalThis.cancelAnimationFrame?.(tween)
  else shiftTo({})
  if (stale) nextTick(rebuild)
}
// The drop: the preview's own ops, one emit. The rebuild that follows puts every block where the preview had it; if the
// graph did not change (the screen refused the ops), the shifted blocks slide back.
function drop(ops: GraphOp[], id = (ops.find((o) => o.op === 'addNode') as { node: CanvasNode } | undefined)?.node.id) {
  const fresh = !!session?.kind
  if (session?.kind?.startsWith(PLUGIN_TOKEN) && preview(ops)) { finish(false); return }
  const before = props.graph
  finish(true)
  if (!still()) { settled = id!; setTimeout(() => { settled = null }, 300) }
  if (fresh) place(ops)
  else send(ops)
  nextTick(() => { if (props.graph === before) shiftTo({}); else shown = {} })
}
// Esc, a release off the board or on a covered spot: the shifted blocks go back and the ghost flies home to its card.
function cancel() {
  const s = session
  finish(false)
  const r = s?.card?.getBoundingClientRect?.()
  if (!ghost.value) return
  ghost.value = r ? { ...ghost.value, back: true, x: r.left + 8, y: r.top + 6, scale: 1 } : null
  setTimeout(() => { ghost.value = null }, still() ? 0 : 210)
}

// A palette card hands over its drag once the pointer moved past 4px (BlockList); the card keeps the pointer capture.
function dragBlock({ kind, event, card }: BoardDragPayload) {
  if (session || !isBlockKind(kind)) return
  begin({ kind, card })
  card?.classList?.add('blk-drag-from')
  ghost.value = { kind: kind.startsWith('plugin:') ? 'plugin' : kind, x: 0, y: 0, scale: 1, back: false }
  listen(true)
  onMove(event)
}

// An unconnected step on the board aims at edges while Vue Flow drags it, from its body's centre. So does a collapsed group or a
// set of blocks that make one chain: from the middle of what is dragged.
function onNodeDragStart({ node, nodes: all }: NodeDragEvent) {
  hideCard()
  if (!props.selection.includes(baseOf(node.id)!)) emit('select', baseOf(node.id))
  if (session) return
  const dragged = all?.length ? all : [node]
  const picked = expandGroups(props.graph, dragged.map((x) => baseOf(x.id)!))
  const order = picked.length > 1 ? chainOf(props.graph, picked, { open: true }).order : null
  if (order) { begin({ chain: order, boards: dragged.map((x) => x.id) }); escListen(true); return }
  const n = props.graph.nodes.find((x) => x.id === node.id)
  if (!n || dragged.length > 1 || n.kind === 'start' || n.kind === 'end' || props.graph.edges.some((e) => e.source === n.id || e.target === n.id)) return
  begin({ node: n.id })
  escListen(true)
}
function onNodeDrag({ node, nodes: all }: NodeDragEvent) {
  if (session?.chain) {
    // the middle of the dragged blocks, from their live places (a collapsed group is one block of its last member's size)
    const boxes = (all?.length ? all : [node]).map((d) => { const b = bodySize(folded.value.nodes.find((x) => x.id === d.id) ?? { kind: 'lookup', props: {} } as CanvasNode); return { x0: d.position.x, y0: d.position.y, x1: d.position.x + b.w, y1: d.position.y + b.h } })
    return aimAt({ x: (Math.min(...boxes.map((b) => b.x0)) + Math.max(...boxes.map((b) => b.x1))) / 2, y: (Math.min(...boxes.map((b) => b.y0)) + Math.max(...boxes.map((b) => b.y1))) / 2 })
  }
  if (session?.node !== node.id) return
  const b = bodySize(props.graph.nodes.find((x) => x.id === node.id)!)
  aimAt({ x: node.position.x + b.w / 2, y: node.position.y + b.h / 2 })
}
onBeforeUnmount(() => finish(false))

const layout = () => send(opsFromLayout(props.graph, autoLayout(props.graph)))

// The opening view keeps the readable clamp; the fit button (whole = true) shows the whole graph at any zoom the board allows.
function fit(whole = false, animate = false) {
  const v = startViewport(props.graph, visible(), whole === true ? { minZoom: 0.2 } : {})
  if (v) animate ? driver.glideTo(v) : setViewport(v)
}
// A small process is seen whole; on a narrow screen the map would cover the drawing it stands for.
const mapped = computed(() => props.graph.nodes.length >= 12 && dimensions.value.width > 0 && (globalThis.innerWidth ?? 0) >= 1280)
let fitted = false
watch(() => dimensions.value.width, (w) => {
  // Not while another view or the start screen stands in front: the size it has then is not the one it opens with.
  if (w <= 0 || fitted || !onScreen()) return
  fitted = true
  fit()
  const box = only.value && boxOf(folded.value, boardOf(only.value))
  const shift = box && revealShift({ node: box, viewport: getViewport(), size: dimensions.value, inspector: 0 })
  if (shift) { const v = getViewport(); setViewport({ ...v, x: v.x + shift.dx, y: v.y + shift.dy }) }
}, { immediate: true })
const onScreen = () => (root.value?.offsetWidth ?? 1) > 0 && !root.value?.closest?.('[inert]')

// The animated run (spec 2026-11-11 §4): the dot rides the rendered path of the current edge, the camera follows it. The driver holds
// the player and the camera; everything it needs from the DOM and Vue Flow comes from here. A dot and a viewport per frame stay in
// refs of their own, so nothing in the overlay (and so no route) is rebuilt.
const dot = shallowRef<CanvasPoint | null>(null)
const cardBox = ref<HTMLElement | null>(null)
let stepKeys = false
// The part of the board the person can see: the try panel floats over its right side.
function visible() {
  const d = dimensions.value
  return { width: Math.max(1, d.width - (props.tryOpen ? props.rightInset() : 0)), height: d.height }
}
// A path that is not drawn (yet) is looked for again after a moment, and one that left the page is looked for again at once: the dot
// must never fall back to the block's centre for the rest of a step because of one frame.
function edgeGeo(id: string): EdgeGeoEntry | null {
  const hit = geoCache.get(id)
  if (hit?.g && hit.el.isConnected !== false) return hit.g
  if (hit && !hit.g && performance.now() - hit.at < 200) return null
  const el = [...(root.value?.querySelectorAll?.('.vue-flow__edge-path') ?? [])].find((p) => p.id === id) as SVGPathElement | undefined
  if (!el?.getTotalLength) { geoCache.set(id, { g: null, at: performance.now() }); return null }
  const length = el.getTotalLength()
  const b = el.getBBox()
  const g: EdgeGeoEntry = { length, at: (t: number) => el.getPointAtLength(t * length), box: { x0: b.x, y0: b.y, x1: b.x + b.width, y1: b.y + b.height } }
  geoCache.set(id, { g, el })
  return g
}
// The block's body in flow coordinates; a split end is drawn as copies, so the copy of the edge that was taken answers for it.
function bodyBox(id: string | undefined, via?: string | null): Box | null {
  const c = via ? copiesOf(folded.value).find((x) => x.edgeId === via && x.endId === id) : null
  if (c) return { x0: c.x, y0: c.y, x1: c.x + c.w, y1: c.y + c.h }
  const n = folded.value.nodes.find((x) => x.id === boardOf(id!)) // a block in a collapsed group is the group's node
  if (!n) return null
  const b = bodySize(n)
  return { x0: n.position.x, y0: n.position.y, x1: n.position.x + b.w, y1: n.position.y + b.h }
}
const driver = createRunDriver({
  getView: () => getViewport(),
  setView: (v: Viewport) => { vp.value = v; setViewport(v) },
  canvas: visible,
  fitZoom: () => startViewport(props.graph, visible(), { minZoom: 0.2 })?.zoom ?? 0.2,
  edge: edgeGeo,
  box: bodyBox,
  rowBox() {
    const b = bodyBox(props.graph.nodes.find((n) => n.kind === 'start')?.id)
    return b ? { y: (b.y0 + b.y1) / 2, top: b.y0, bottom: b.y1 + LABEL_H } : { y: 0, top: 0, bottom: 0 }
  },
  topInset: () => (cardBox.value?.offsetHeight ? cardBox.value.offsetHeight + 24 : 0),
  reduced: () => !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  onDot: (p: CanvasPoint | null) => { dot.value = p },
  onState: (s: RunState) => { stepKeys = s.stepMode && !s.done; emit('run-state', s) },
})
// The camera lets go only for a real pan or zoom, so a click on the result card or a block keeps the follow.
let down: CanvasPoint | null = null
const onPanDown = (e: PointerEvent) => {
  down = { x: e.clientX, y: e.clientY }
  if ((e.target as Element | null)?.closest?.('.vue-flow__controls')) driver.userMoved()
}
const endPan = () => { down = null }
const onPanMove = (e: PointerEvent) => {
  pointer = { x: e.clientX, y: e.clientY }
  if (connecting) aimLine(blockAt(e.clientX, e.clientY))
  if (isPan(down, e)) { down = null; driver.userMoved() }
}
// Shift + drag on the pane is Vue Flow's own selection rectangle (selection-key-code defaults to Shift): it selects through
// `nodes-change` (applied to its store above), and when the pointer is up the blocks it ended with become the selection.
const onSelectionEnd = () => emit('select-many', [...new Set(getSelectedNodes.value.filter((n) => n.type === 'block' || n.type === 'group').map((n) => baseOf(n.id)))])
const onViewport = (v: ViewportTransform) => { vp.value = v; if (picker.value) closePicker() }
onBeforeUnmount(() => driver.stop())

defineExpose({
  startRun: (steps: PathViewStep[], opts?: { step?: boolean }) => driver.start(steps, opts),
  run: {
    pause: () => driver.pause(), resume: () => driver.resume(), next: () => driver.next(), setStep: (on: boolean) => driver.setStep(on),
    setSpeed: (n: number) => driver.setSpeed(n), restart: () => driver.restart(), stop: () => driver.stop(), focusNode: (id: string) => driver.focusNode(id),
    viewPath: () => driver.viewPath(),
    focusEdge: (id: string) => { const g = edgeGeo(id); if (g) driver.focusPoint(g.at(0.5)) },
  },
  // The docked palette (placed by the screen) picks and drags through these.
  pick,
  drag: dragBlock,
  focusNode(id: string) {
    const go = async () => {
      const b = boxOf(folded.value, boardOf(id))
      if (!b) return
      lastCopy = null
      slide()
      emit('select', id)
      // The details panel opens beside the board: the centre is of what it leaves, which Vue Flow measures only a frame later.
      await nextTick()
      const el = root.value
      if (el) setViewport({ x: el.clientWidth / 2 - b.x - b.w / 2, y: el.clientHeight / 2 - b.y - b.h / 2, zoom: 1 }, { duration: 200 })
    }
    return openFor(id)?.then(go) ?? go()
  },
  viewCentre: () => viewCentre(getViewport(), dimensions.value),
  // Pans, never zooms, and only when the block is not fully in view (the screen calls it on a selection).
  revealNode(id: string) {
    const go = () => {
      const b = boxOf(folded.value, boardOf(id))
      if (!b || !dimensions.value.width) return
      const h = findNode(b.id)?.dimensions?.height || b.h
      const v = getViewport()
      // The panel beside the board is on the page already, so what the board has left is measured, not guessed.
      const size = { width: root.value?.clientWidth || dimensions.value.width, height: root.value?.clientHeight || dimensions.value.height }
      const shift = revealShift({ node: { ...b, h }, viewport: v, size, inspector: 0 })
      if (!shift) return
      slide()
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      setViewport({ x: v.x + shift.dx, y: v.y + shift.dy, zoom: v.zoom }, { duration: still ? 0 : 200 })
    }
    return openFor(id)?.then(go) ?? nextTick(go) // the panel, or a new group's node, is there after the next render
  },
  showPoint: (at: CanvasPoint) => driver.focusPoint(at),
  focus: () => root.value?.focus?.(),
  fit: () => fit(true, true),
  // The opening view again: the start of the graph at a readable zoom.
  start: () => { if (onScreen()) fit(); else fitted = false },
})
</script>

<template>
  <div ref="root" class="relative h-full min-h-80 w-full" tabindex="0" aria-label="Sơ đồ" @keydown="onKey" @pointerdown.capture="onPanDown" @pointermove.capture="onPanMove" @pointerup.capture="endPan" @pointercancel.capture="endPan" @pointerleave="pointerOut" @wheel.capture="driver.userMoved()">
    <VueFlow :nodes="nodes" :edges="edges" :class="{ 'blk-focus': flow, 'blk-moving': sliding, 'blk-chain-drag': chainDrag }" :apply-default="false" :delete-key-code="null" :disable-keyboard-a11y="true"
      :min-zoom="0.2" :max-zoom="2" :zoom-on-double-click="false" @nodes-change="onNodesChange" @edges-change="onEdgesChange" @connect="onConnect" @connect-start="startConnection" @connect-end="endConnection"
      @viewport-change="onViewport" @node-click="onNodeClick" @selection-end="onSelectionEnd" @node-double-click="onNodeDouble" @node-drag-start="onNodeDragStart" @node-drag="onNodeDrag" @node-drag-stop="finish(false)" @node-mouse-enter="onEnter" @node-mouse-leave="onLeave"
      @move-start="moveTo(true)" @move-end="moveTo(false)" @edge-click="({ edge }) => graph.edges.some((x) => x.id === edge.id) && emit('select', edge.id)"
      @pane-click="emit('select', null); linking = null">
      <template #node-block="p"><BlockNode v-bind="p" /></template>
      <template #node-note="p"><NoteNode v-bind="p" /></template>
      <template #node-group="p"><GroupNode v-bind="p" /></template>
      <template #node-groupFrame="p"><GroupFrame v-bind="p" /></template>
      <template #edge-flow="p"><FlowEdge v-bind="p" /></template>
      <Background variant="dots" />
      <MiniMap v-if="!tryOpen && mapped" position="bottom-right" pannable zoomable node-color="var(--color-smoke)" node-stroke-color="var(--color-steel)"
        mask-color="color-mix(in srgb, var(--color-paper) 60%, transparent)" />
      <Controls position="bottom-left" :show-fit-view="false" :show-zoom="false" :show-interactive="false">
        <ControlButton aria-label="Phóng to" title="Phóng to" @click="zoomIn()"><UiIcon name="plus" class="size-4" /></ControlButton>
        <ControlButton aria-label="Thu nhỏ" title="Thu nhỏ" @click="zoomOut()"><UiIcon name="minus" class="size-4" /></ControlButton>
        <!-- Vue Flow's own fit ignores the readable-zoom rule and the 100% cap, so the board fits itself. -->
        <ControlButton aria-label="Vừa khung nhìn" title="Vừa khung nhìn" @click="fit(true, true)"><UiIcon name="maximize-2" class="size-4" /></ControlButton>
        <ControlButton aria-label="Tự xếp các khối" title="Tự xếp các khối" @click="layout"><UiIcon name="layout-grid" class="size-4" /></ControlButton>
      </Controls>
    </VueFlow>
    <!-- The run's dot: a glowing disc on the current edge's path, drawn in flow coordinates. -->
    <svg v-if="dot" class="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
      <g class="blk-dot-layer" :transform="`translate(${vp.x} ${vp.y}) scale(${vp.zoom})`">
        <circle class="blk-dot-halo" :cx="dot.x" :cy="dot.y" />
        <circle class="blk-dot" :cx="dot.x" :cy="dot.y" />
      </g>
    </svg>
    <SelectionToolbar v-if="bar" class="absolute z-20 -translate-x-1/2" :style="{ left: `${bar.left}px`, top: `${bar.top}px` }" :count="bar.count" :group="groupState"
      @copy="copySelection" @group="groupSelection" @remove="removeSelected" />
    <div ref="cardBox" class="absolute top-3 left-3 z-20"><slot name="card" /></div>
    <!-- The drop preview: landing spot (red where it would cover a block), ⊕ on the aimed edge, the aimed port and a line to the spot. -->
    <svg v-if="hint" class="pointer-events-none absolute inset-0 size-full overflow-visible" aria-hidden="true">
      <g :transform="`translate(${hint.vp.x} ${hint.vp.y}) scale(${hint.vp.zoom})`">
        <path v-if="hint.port && hint.place" class="blk-drop-line" :d="`M${hint.port.x} ${hint.port.y}L${hint.place.x} ${hint.place.y + hint.place.h / 2}`" />
        <rect v-if="hint.place" class="blk-drop-place" :class="{ 'blk-drop-bad': hint.bad }" :x="hint.place.x" :y="hint.place.y" :width="hint.place.w" :height="hint.place.h" />
        <rect v-for="(r, i) in hint.places" :key="i" class="blk-drop-place" :x="r.x" :y="r.y" :width="r.w" :height="r.h" />
        <circle v-if="hint.port" class="blk-drop-port" :cx="hint.port.x" :cy="hint.port.y" />
        <g v-if="hint.at" class="blk-drop-mark" :transform="`translate(${hint.at.x} ${hint.at.y})`"><circle /><text>+</text></g>
      </g>
    </svg>
    <!-- What a dragged chain would do, said beside the aimed edge: the splice, or why it is only a move. -->
    <div v-if="hint?.label" class="blk-drop-label" :class="{ 'blk-drop-label-bad': hint.label.bad }" role="status"
      :style="{ left: `${hint.label.at.x * hint.vp.zoom + hint.vp.x}px`, top: `${hint.label.at.y * hint.vp.zoom + hint.vp.y}px` }">{{ hint.label.text }}</div>
    <!-- The ghost: a compact block under the pointer, at the board's zoom over the board; on the document, above the palette. -->
    <Teleport to="body">
      <div v-if="ghost" class="blk-ghost" :class="{ 'blk-ghost-back': ghost.back }"
        :style="{ translate: `${ghost.x}px ${ghost.y}px`, scale: ghost.scale }" aria-hidden="true">
        <div class="blk-step grid size-24 place-items-center border bg-canvas">
          <span class="blk-tile grid size-13 place-items-center" :class="TILE[KIND_FAMILY[ghost.kind] as keyof typeof TILE] ?? TILE.data">
            <svg class="size-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" v-html="KIND_SVG[ghost.kind]" />
          </span>
        </div>
        <div class="mt-2 w-24 text-center text-small font-semibold text-charcoal">{{ titleOf(ghost.kind) }}</div>
      </div>
    </Teleport>
    <BlockHoverCard v-if="hover" ref="cardRef" :facts="hover.facts" :at="hover.at" />
    <select v-if="displayOptions && !tryOpen" :value="display" @change="display = detailMode(($event.target as HTMLSelectElement).value)" aria-label="Chi tiết khối" title="Chi tiết khối"
      class="absolute top-3 right-3 z-10 h-9 max-w-44 cursor-pointer rounded-button border border-field bg-canvas px-2 text-small text-steel hover:border-blue">
      <option value="auto">Theo mức thu phóng</option>
      <option value="compact">Thu gọn</option>
      <option value="detail">Luôn hiện chi tiết</option>
    </select>
    <UiDialog :open="!!pending" title="Chọn trường hợp đi tiếp" confirm-label="Chèn bước" cancel-label="Hủy"
      :confirm-disabled="!chosen" @confirm="confirmInsert" @close="pending = null">
      <template v-if="pending">
        <p class="text-body wrap-anywhere">Chèn <strong>{{ pending.plan.node.name }}</strong> sau {{ nameOf(pending.plan.from) }}.</p>
        <fieldset class="flex min-w-0 flex-col gap-2">
          <legend class="mb-2 text-body font-semibold wrap-anywhere">Trường hợp nào sẽ nối đến {{ nameOf(pending.plan.to) }}?</legend>
          <label v-for="port in pending.plan.ports" :key="port" class="flex min-h-11 cursor-pointer items-center gap-3 rounded-button border px-3 py-2 text-body"
            :class="chosen === port ? 'border-blue bg-blue-tint' : 'border-field hover:bg-paper'">
            <input v-model="chosen" type="radio" name="continuation" :value="port" />
            <span class="wrap-anywhere">{{ PORT_LABEL(pending.plan.node)[port] || 'Đi tiếp' }}</span>
            <span v-if="chosen && chosen !== port" class="ml-auto text-small text-steel">Chưa nối</span>
          </label>
        </fieldset>
        <p class="text-small text-steel">Nối các trường hợp còn lại bằng dấu cộng trên sơ đồ trước khi đưa vào sử dụng.</p>
      </template>
    </UiDialog>
    <InsertPicker v-if="picker" :context="pickerTitle" :at="picker.at" :with-end="!!picker.target.port" :port="picker.target.port?.port" @pick="insertPicked" @close="closePicker" />
  </div>
</template>
