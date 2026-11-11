<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The canvas surface: Vue Flow in controlled mode. Every change leaves as graph ops; the parent owns the graph. -->
<script setup>
import { computed, nextTick, provide, ref, shallowRef, watch } from 'vue'
import { VueFlow, useVueFlow } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { Controls, ControlButton } from '@vue-flow/controls'
import { MiniMap } from '@vue-flow/minimap'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/controls/dist/style.css'
import '@vue-flow/minimap/dist/style.css'
import BlockNode from './BlockNode.vue'
import NoteNode from './NoteNode.vue'
import FlowEdge from './FlowEdge.vue'
import InsertPicker from './InsertPicker.vue'
import BlockHoverCard from './BlockHoverCard.vue'
import { blockFacts } from '../model/block-facts.js'
import { withoutRemovals, dropOps, isBlockKind, opsFromConnect, opsFromEdgeChanges, opsFromKey, opsFromLayout, opsFromNodeChanges, revealShift, startViewport, viewCentre } from '../model/board-events.js'
import { newBlockOps } from '../model/blocks.js'
import { insertOnEdgeOps, insertOnPortOps } from '../model/insert.js'
import { NODE_SIZE } from '../model/contract.js'
import { LABEL_H } from '../model/geometry.js'
import { toFlowEdges, toFlowNodes } from '../model/flow-view.js'
import { autoLayout } from '../model/layout.js'
import { cannotRemove } from '../model/ops.js'
import { baseOf, boxOf, deleteTarget, isCopy } from '../model/copies.js'
import { toast } from '../../../ui/toast.js'

const props = defineProps({
  graph: { type: Object, required: true },
  findings: { type: Array, default: () => [] },
  dataMap: { type: Object, default: () => ({}) },
  selection: { type: String, default: null },
  editing: Boolean,
  overlay: { type: Object, default: null },
  assistantNotes: { type: Object, default: () => ({}) },
  catalog: { type: Object, default: null },
  hoverDelay: { type: Number, default: 300 },
})
const emit = defineEmits(['ops', 'select', 'undo', 'redo', 'unresolved', 'note-text', 'note-link', 'open-form'])
const { setCenter, screenToFlowCoordinate, applyNodeChanges, applyEdgeChanges, getNodes, getViewport, setViewport, dimensions, findNode } = useVueFlow()
const root = ref(null)
const linking = ref(null) // read by the provide below, so declared before it

// Vue Flow measures the node's height itself, so a branch with many ports grows past the default size.
const nodes = shallowRef([])
const edges = shallowRef([])
let dragging = false
let stale = false
function rebuild() {
  stale = false
  nodes.value = toFlowNodes(props.graph, { findings: props.findings, dataMap: props.dataMap, selection: props.selection, overlay: props.overlay, assistantNotes: props.assistantNotes, catalog: props.catalog }).map((n) => ({ ...n, height: undefined }))
  edges.value = toFlowEdges(props.graph, { findings: props.findings, overlay: props.overlay, catalog: props.catalog }).map((e) => ({ ...e, selected: e.id === props.selection, class: e.data.error ? 'edge-error' : e.data.role === 'dim' || e.data.tried === 'dim' ? 'opacity-40' : '' }))
}
// A graph replaced mid-drag (a check answer) would make the dragged block jump, so it waits for the drop.
watch(() => [props.graph, props.findings, props.dataMap, props.selection, props.overlay, props.assistantNotes, props.catalog], () => (dragging ? (stale = true) : rebuild()), { immediate: true })

provide('canvas-board', {
  connected: computed(() => new Set(props.graph.edges.map((e) => `${e.source}:${e.port}`))),
  insertEdge: (id, el) => openPicker({ edge: id }, el),
  insertPort: (source, port, el) => openPicker({ port: { source, port } }, el),
  unresolved: (id) => emit('unresolved', id),
  noteText: (id, text) => emit('note-text', { id, text }),
  noteLink: (id, target) => emit('note-link', { id, target }),
  noteRemove: (id) => send(opsFromNodeChanges(props.graph, [{ type: 'remove', id }])),
  linkNote: (id) => { linking.value = id },
  linking,
})
// An outcome copy selects its end; the copy clicked last is kept so Delete removes only its edge (spec §2.4).
let lastCopy = null
watch(() => props.selection, (s) => { if (baseOf(lastCopy) !== s) lastCopy = null })
// Link mode: the next block clicked is the note's target; Escape or a click on the board cancels.
function onNodeClick({ node }) {
  const id = baseOf(node.id)
  lastCopy = null
  if (linking.value && node.type === 'block') {
    emit('note-link', { id: linking.value, target: id })
    linking.value = null
  } else if (props.graph.nodes.find((n) => n.id === id)?.kind === 'start') emit('open-form', id)
  else {
    lastCopy = isCopy(node.id) ? node.id : null
    emit('select', id)
  }
}

const send = (ops) => { if (ops?.length) emit('ops', ops) }
// Dimension and in-flight drag changes only keep Vue Flow's own copy honest.
const onNodesChange = (changes) => {
  // The documented controlled-flow pattern: the store's own nodes follow the drag, the graph only changes through ops.
  applyNodeChanges(withoutRemovals(changes))
  const drags = changes.filter((c) => c.type === 'position')
  if (drags.some((c) => c.dragging)) { dragging = true; hideCard() }
  else if (drags.length) dragging = false
  send(opsFromNodeChanges(props.graph, changes, getNodes.value))
  if (!dragging && stale) nextTick(rebuild)
}
const onEdgesChange = (changes) => {
  applyEdgeChanges(withoutRemovals(changes))
  send(opsFromEdgeChanges(props.graph, changes))
}
// The hover card (spec §2.3): 300 ms after the pointer rests on a block, never while dragging, panning or zooming, nor on the
// selected block. A copy shows its end's card. Hide is immediate.
const hover = shallowRef(null) // { facts, at }
const cardRef = ref(null)
let hoverTimer = null
let moving = false
const hideCard = () => { clearTimeout(hoverTimer); hover.value = null }
function showCard(node, el) {
  const base = props.graph.nodes.find((n) => n.id === baseOf(node.id))
  const box = root.value?.getBoundingClientRect?.()
  const r = el?.getBoundingClientRect?.()
  if (!base || !box || !r || !props.catalog || dragging || moving || base.id === props.selection) return
  const W = 300
  const cx = r.left + r.width / 2 - box.left
  const left = Math.round(Math.min(Math.max(cx - W / 2, 8), box.width - W - 8))
  const at = { left, top: Math.round(r.top - box.top - 14), arrow: Math.round(Math.min(Math.max(cx - left, 22), W - 22) - 6), up: true }
  hover.value = { facts: blockFacts(base, props.graph, { catalog: props.catalog, dataMap: props.dataMap, findings: props.findings }), at }
  // No room above: flip below the block's name (the label under the body is about LABEL_H at zoom 1).
  nextTick(() => {
    const h = cardRef.value?.$el?.offsetHeight ?? 0
    if (hover.value && at.top - h < 8) hover.value = { ...hover.value, at: { ...at, up: false, top: Math.round(r.bottom - box.top + LABEL_H * getViewport().zoom + 12) } }
  })
}
function onEnter({ event, node }) {
  hideCard()
  if (node.type !== 'block') return
  const el = event?.target?.closest?.('.vue-flow__node') ?? event?.target
  hoverTimer = setTimeout(() => showCard(node, el), props.hoverDelay)
}
const moveTo = (on) => { moving = on; if (on) hideCard() }
watch(() => props.selection, hideCard)

const onConnect = (c) => send(opsFromConnect(props.graph, c))

const typing = (el) => el?.closest?.('input, textarea, select, [contenteditable="true"]')
function onKey(e) {
  if (typing(e.target)) return
  if ((e.key === 'Delete' || e.key === 'Backspace') && props.selection) {
    const why = cannotRemove(props.graph, [deleteTarget(props.graph, props.selection, lastCopy)])
    if (why) { e.preventDefault(); toast({ title: why, tone: 'bad' }); return }
  }
  const r = opsFromKey(props.graph, props.selection, e, lastCopy)
  if (e.key === 'Escape') linking.value = null
  if (r === null) return
  e.preventDefault()
  if (r === 'undo' || r === 'redo') emit(r)
  else send(r)
}

// A palette click puts the block at the view centre.
function pick(kind) {
  const box = root.value.getBoundingClientRect()
  const c = screenToFlowCoordinate({ x: box.left + box.width / 2, y: box.top + box.height / 2 })
  send(newBlockOps(props.graph, kind, { x: Math.round(c.x - NODE_SIZE.w / 2), y: Math.round(c.y - NODE_SIZE.h / 2) }).ops)
}

// The + picker: opens under the button; a pick inserts on the edge or after the port. Focus returns to the + (or the board).
const picker = ref(null) // { target: { edge } | { port }, trigger, at }
function openPicker(target, trigger) {
  if (picker.value?.trigger === trigger) return closePicker()
  const box = root.value.getBoundingClientRect()
  const r = trigger.getBoundingClientRect()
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
function insertPicked(kind) {
  const { edge, port } = picker.value.target
  try { send((edge ? insertOnEdgeOps(props.graph, edge, kind) : insertOnPortOps(props.graph, port, kind)).ops) } catch (err) { toast({ title: err.message, tone: 'bad' }) }
  closePicker()
}

// Rendered edge paths (flow coordinates, sampled every 8 px) and free handles' centres, for dropping a block onto them.
function edgePaths() {
  const out = {}
  for (const e of props.graph.edges) {
    const el = root.value.querySelector(`.vue-flow__edge[data-id="${e.id}"] .vue-flow__edge-path`)
    if (!el?.getTotalLength) continue
    const len = el.getTotalLength()
    out[e.id] = Array.from({ length: Math.ceil(len / 8) + 1 }, (_, i) => { const p = el.getPointAtLength(Math.min(len, i * 8)); return { x: p.x, y: p.y } })
  }
  return out
}
function portPoints() {
  const out = {}
  for (const h of root.value.querySelectorAll('.vue-flow__handle.source')) {
    const r = h.getBoundingClientRect()
    out[`${h.dataset.nodeid}:${h.dataset.handleid}`] = screenToFlowCoordinate({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
  }
  return out
}
function onDrop(e) {
  const kind = e.dataTransfer?.getData('application/x-dxos-block')
  if (!isBlockKind(kind)) return
  e.preventDefault()
  const p = screenToFlowCoordinate({ x: e.clientX, y: e.clientY })
  send(dropOps(props.graph, kind, p, { edgePaths: edgePaths(), portPoints: portPoints() }))
}

const layout = () => send(opsFromLayout(props.graph, autoLayout(props.graph)))

// The opening view keeps the readable clamp; the fit button (whole = true) shows the whole graph at any zoom the board allows.
function fit(whole = false) {
  const v = startViewport(props.graph, dimensions.value, whole === true ? { minZoom: 0.2 } : {})
  if (v) setViewport(v)
}
let fitted = false
watch(() => dimensions.value.width, (w) => {
  if (w > 0 && !fitted) { fitted = true; fit() }
}, { immediate: true })

defineExpose({
  // The docked palette (placed by the screen) picks through these.
  pick,
  focusNode(id) {
    const b = boxOf(props.graph, id)
    if (!b) return
    lastCopy = null
    setCenter(b.x + b.w / 2, b.y + b.h / 2, { zoom: 1, duration: 200 })
    emit('select', id)
  },
  viewCentre: () => viewCentre(getViewport(), dimensions.value),
  // Pans, never zooms, and only when the block is not fully in view (the screen calls it on a selection).
  revealNode(id) {
    const b = boxOf(props.graph, id)
    if (!b || !dimensions.value.width) return
    const h = findNode(b.id)?.dimensions?.height || b.h
    const v = getViewport()
    const shift = revealShift({ node: { ...b, h }, viewport: v, size: dimensions.value })
    if (!shift) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    setViewport({ x: v.x + shift.dx, y: v.y + shift.dy, zoom: v.zoom }, { duration: still ? 0 : 200 })
  },
  fit: () => fit(true),
  // The opening view again: the start of the graph at a readable zoom.
  start: () => fit(),
})
</script>

<template>
  <div ref="root" class="relative h-full min-h-80 w-full" tabindex="0" aria-label="Khung vẽ" @keydown="onKey" @dragover.prevent @drop="onDrop">
    <VueFlow :nodes="nodes" :edges="edges" :apply-default="false" :delete-key-code="null" :disable-keyboard-a11y="true"
      :min-zoom="0.2" :max-zoom="2" @nodes-change="onNodesChange" @edges-change="onEdgesChange" @connect="onConnect"
      @viewport-change="picker && closePicker()" @node-click="onNodeClick" @node-drag-start="({ node }) => { hideCard(); emit('select', baseOf(node.id)) }" @node-mouse-enter="onEnter" @node-mouse-leave="hideCard"
      @move-start="moveTo(true)" @move-end="moveTo(false)" @edge-click="({ edge }) => graph.edges.some((x) => x.id === edge.id) && emit('select', edge.id)"
      @pane-click="emit('select', null); linking = null">
      <template #node-block="p"><BlockNode v-bind="p" /></template>
      <template #node-note="p"><NoteNode v-bind="p" /></template>
      <template #edge-flow="p"><FlowEdge v-bind="p" /></template>
      <Background variant="dots" />
      <MiniMap position="bottom-right" pannable zoomable node-color="var(--color-smoke)" node-stroke-color="var(--color-steel)"
        mask-color="color-mix(in srgb, var(--color-paper) 60%, transparent)" />
      <Controls position="bottom-left" :show-fit-view="false">
        <!-- Vue Flow's own fit ignores the readable-zoom rule and the 100% cap, so the board fits itself. -->
        <ControlButton aria-label="Vừa khung nhìn" title="Vừa khung nhìn" @click="fit(true)">⛶</ControlButton>
        <ControlButton aria-label="Tự xếp các khối" title="Tự xếp các khối" @click="layout">⤢</ControlButton>
      </Controls>
    </VueFlow>
    <BlockHoverCard v-if="hover" ref="cardRef" :facts="hover.facts" :at="hover.at" />
    <InsertPicker v-if="picker" :at="picker.at" :with-end="!!picker.target.port" @pick="insertPicked" @close="closePicker" />
  </div>
</template>
