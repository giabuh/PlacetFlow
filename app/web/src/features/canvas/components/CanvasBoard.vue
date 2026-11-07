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
import TryEdge from './TryEdge.vue'
import Palette from './Palette.vue'
import { withoutRemovals, attachAt, isBlockKind, opsFromConnect, opsFromEdgeChanges, opsFromKey, opsFromLayout, opsFromNodeChanges, revealShift, startViewport, viewCentre } from '../model/board-events.js'
import { newBlockOps } from '../model/blocks.js'
import { NODE_SIZE } from '../model/contract.js'
import { toFlowEdges, toFlowNodes } from '../model/flow-view.js'
import { autoLayout } from '../model/layout.js'
import { applyOps, connectOps } from '../model/ops.js'

const props = defineProps({
  graph: { type: Object, required: true },
  findings: { type: Array, default: () => [] },
  dataMap: { type: Object, default: () => ({}) },
  selection: { type: String, default: null },
  editing: Boolean,
  overlay: { type: Object, default: null },
  // Whether the palette starts open: null = open on a new process (no edges), the + rail on an existing one.
  paletteOpen: { type: Boolean, default: null },
  assistantNotes: { type: Object, default: () => ({}) },
})
const emit = defineEmits(['ops', 'select', 'undo', 'redo', 'unresolved', 'note-text', 'note-link'])
const { setCenter, screenToFlowCoordinate, applyNodeChanges, applyEdgeChanges, getNodes, getViewport, setViewport, dimensions, findNode } = useVueFlow()
const root = ref(null)
const attach = ref(null)
const linking = ref(null) // read by the provide below, so declared before it

// Vue Flow measures the node's height itself, so a branch with many ports grows past the default size.
const nodes = shallowRef([])
const edges = shallowRef([])
let dragging = false
let stale = false
function rebuild() {
  stale = false
  nodes.value = toFlowNodes(props.graph, { findings: props.findings, dataMap: props.dataMap, selection: props.selection, overlay: props.overlay, assistantNotes: props.assistantNotes }).map((n) => ({ ...n, height: undefined }))
  edges.value = toFlowEdges(props.graph, { findings: props.findings, overlay: props.overlay }).map((e) => ({ ...e, selected: e.id === props.selection, class: e.data.error ? 'edge-error' : e.data.role === 'dim' || e.data.tried === 'dim' ? 'opacity-40' : '' }))
}
// A graph replaced mid-drag (a check answer) would make the dragged block jump, so it waits for the drop.
watch(() => [props.graph, props.findings, props.dataMap, props.selection, props.overlay, props.assistantNotes], () => (dragging ? (stale = true) : rebuild()), { immediate: true })

provide('canvas-board', {
  connected: computed(() => new Set(props.graph.edges.map((e) => `${e.source}:${e.port}`))),
  attach: (node, port) => { attach.value = { node, port } },
  unresolved: (id) => emit('unresolved', id),
  noteText: (id, text) => emit('note-text', { id, text }),
  noteLink: (id, target) => emit('note-link', { id, target }),
  noteRemove: (id) => send(opsFromNodeChanges(props.graph, [{ type: 'remove', id }])),
  linkNote: (id) => { linking.value = id },
  linking,
})
// Link mode: the next block clicked is the note's target; Escape or a click on the board cancels.
function onNodeClick({ node }) {
  if (linking.value && node.type === 'block') {
    emit('note-link', { id: linking.value, target: node.id })
    linking.value = null
  } else emit('select', node.id)
}

const send = (ops) => { if (ops?.length) emit('ops', ops) }
// Dimension and in-flight drag changes only keep Vue Flow's own copy honest.
const onNodesChange = (changes) => {
  // The documented controlled-flow pattern: the store's own nodes follow the drag, the graph only changes through ops.
  applyNodeChanges(withoutRemovals(changes))
  const drags = changes.filter((c) => c.type === 'position')
  if (drags.some((c) => c.dragging)) dragging = true
  else if (drags.length) dragging = false
  send(opsFromNodeChanges(props.graph, changes, getNodes.value))
  if (!dragging && stale) nextTick(rebuild)
}
const onEdgesChange = (changes) => {
  applyEdgeChanges(withoutRemovals(changes))
  send(opsFromEdgeChanges(props.graph, changes))
}
const onConnect = (c) => send(opsFromConnect(props.graph, c))

const typing = (el) => el?.closest?.('input, textarea, select, [contenteditable="true"]')
function onKey(e) {
  if (typing(e.target)) return
  const r = opsFromKey(props.graph, props.selection, e)
  if (e.key === 'Escape') { attach.value = null; linking.value = null }
  if (r === null) return
  e.preventDefault()
  if (r === 'undo' || r === 'redo') emit(r)
  else send(r)
}

function add(kind, at) {
  const { id, ops } = newBlockOps(props.graph, kind, at)
  if (!attach.value) return send(ops)
  const { node, port } = attach.value
  attach.value = null
  send([...ops, ...connectOps(applyOps(props.graph, ops), { source: node, port, target: id })])
}
const centred = (p) => ({ x: Math.round(p.x - NODE_SIZE.w / 2), y: Math.round(p.y - NODE_SIZE.h / 2) })
function pick(kind) {
  if (attach.value) {
    const at = attachAt(props.graph, attach.value)
    if (!at) { attach.value = null; return }
    return add(kind, at)
  }
  const box = root.value.getBoundingClientRect()
  const c = screenToFlowCoordinate({ x: box.left + box.width / 2, y: box.top + box.height / 2 })
  add(kind, centred(c))
}
function onDrop(e) {
  const kind = e.dataTransfer?.getData('application/x-dxos-block')
  if (!isBlockKind(kind)) return
  e.preventDefault()
  attach.value = null
  const p = screenToFlowCoordinate({ x: e.clientX, y: e.clientY })
  add(kind, centred(p))
}

const layout = () => send(opsFromLayout(props.graph, autoLayout(props.graph)))

function fit() {
  const v = startViewport(props.graph, dimensions.value)
  if (v) setViewport(v)
}
let fitted = false
watch(() => dimensions.value.width, (w) => {
  if (w > 0 && !fitted) { fitted = true; fit() }
}, { immediate: true })

defineExpose({
  focusNode(id) {
    const n = props.graph.nodes.find((x) => x.id === id)
    if (!n) return
    setCenter(n.position.x + n.size.w / 2, n.position.y + n.size.h / 2, { zoom: 1, duration: 200 })
    emit('select', id)
  },
  viewCentre: () => viewCentre(getViewport(), dimensions.value),
  // Pans, never zooms, and only when the block is not fully in view (the screen calls it on a selection).
  revealNode(id) {
    const n = props.graph.nodes.find((x) => x.id === id)
    if (!n || !dimensions.value.width) return
    const h = findNode(id)?.dimensions?.height || n.size.h
    const v = getViewport()
    const shift = revealShift({ node: { x: n.position.x, y: n.position.y, w: n.size.w, h }, viewport: v, size: dimensions.value })
    if (!shift) return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    setViewport({ x: v.x + shift.dx, y: v.y + shift.dy, zoom: v.zoom }, { duration: still ? 0 : 200 })
  },
  fit,
})
</script>

<template>
  <div ref="root" class="relative h-full min-h-80 w-full" tabindex="0" aria-label="Khung vẽ" @keydown="onKey" @dragover.prevent @drop="onDrop">
    <VueFlow :nodes="nodes" :edges="edges" :apply-default="false" :delete-key-code="null" :disable-keyboard-a11y="true"
      :min-zoom="0.2" :max-zoom="2" @nodes-change="onNodesChange" @edges-change="onEdgesChange" @connect="onConnect"
      @node-click="onNodeClick" @node-drag-start="({ node }) => emit('select', node.id)" @edge-click="({ edge }) => graph.edges.some((x) => x.id === edge.id) && emit('select', edge.id)"
      @pane-click="emit('select', null); attach = null; linking = null">
      <template #node-block="p"><BlockNode v-bind="p" /></template>
      <template #node-note="p"><NoteNode v-bind="p" /></template>
      <template #edge-try="p"><TryEdge v-bind="p" /></template>
      <Background variant="dots" />
      <MiniMap position="bottom-right" pannable zoomable node-color="var(--color-smoke)" node-stroke-color="var(--color-steel)"
        mask-color="color-mix(in srgb, var(--color-paper) 60%, transparent)" />
      <Controls position="bottom-left">
        <ControlButton aria-label="Tự xếp các khối" title="Tự xếp các khối" @click="layout">⤢</ControlButton>
      </Controls>
    </VueFlow>
    <div class="absolute top-16 left-3 z-10"><Palette :editing="editing" :start="paletteOpen ?? props.graph.edges.length === 0" :attach="attach" @pick="pick" @cancel="attach = null" /></div>
  </div>
</template>
