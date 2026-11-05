<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The canvas surface: Vue Flow in controlled mode. Every change leaves as graph ops; the parent owns the graph. -->
<script setup>
import { computed, provide, ref, shallowRef, watch } from 'vue'
import { VueFlow, applyChanges, useVueFlow } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import { Controls } from '@vue-flow/controls'
import { MiniMap } from '@vue-flow/minimap'
import '@vue-flow/core/dist/style.css'
import '@vue-flow/controls/dist/style.css'
import '@vue-flow/minimap/dist/style.css'
import UiButton from '../../ui/UiButton.vue'
import BlockNode from './BlockNode.vue'
import Palette from './Palette.vue'
import { opsFromConnect, opsFromEdgeChanges, opsFromKey, opsFromNodeChanges } from './board-events.js'
import { newBlockOps } from './blocks.js'
import { NODE_SIZE } from './contract.js'
import { toFlowEdges, toFlowNodes } from './flow-view.js'
import { autoLayout } from './layout.js'
import { applyOps, connectOps, moveOps } from './ops.js'

const props = defineProps({
  graph: { type: Object, required: true },
  findings: { type: Array, default: () => [] },
  dataMap: { type: Object, default: () => ({}) },
  selection: { type: String, default: null },
  editing: Boolean,
})
const emit = defineEmits(['ops', 'select', 'undo', 'redo'])
const { fitView, setCenter, screenToFlowCoordinate } = useVueFlow()
const root = ref(null)
const attach = ref(null)

// Vue Flow measures the node's height itself, so a branch with many ports grows past the default size.
const nodes = shallowRef([])
const edges = shallowRef([])
watch(() => [props.graph, props.findings, props.dataMap, props.selection], () => {
  nodes.value = toFlowNodes(props.graph, { findings: props.findings, dataMap: props.dataMap, selection: props.selection }).map((n) => ({ ...n, height: undefined }))
  edges.value = toFlowEdges(props.graph, { findings: props.findings }).map((e) => ({ ...e, class: e.data.error ? 'edge-error' : '' }))
}, { immediate: true })

provide('canvas-board', {
  connected: computed(() => new Set(props.graph.edges.map((e) => `${e.source}:${e.port}`))),
  attach: (node, port) => { attach.value = { node, port } },
})

const send = (ops) => { if (ops?.length) emit('ops', ops) }
// Dimension and in-flight drag changes only keep Vue Flow's own copy honest; removals go through ops alone.
const keep = (changes) => changes.filter((c) => c.type !== 'remove')
const onNodesChange = (changes) => {
  nodes.value = applyChanges(keep(changes), nodes.value)
  send(opsFromNodeChanges(props.graph, changes))
}
const onEdgesChange = (changes) => {
  edges.value = applyChanges(keep(changes), edges.value)
  send(opsFromEdgeChanges(props.graph, changes))
}
const onConnect = (c) => send(opsFromConnect(props.graph, c))

const typing = (el) => el?.closest?.('input, textarea, select, [contenteditable="true"]')
function onKey(e) {
  if (typing(e.target)) return
  const r = opsFromKey(props.graph, props.selection, e)
  if (e.key === 'Escape') attach.value = null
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
function pick(kind) {
  if (attach.value) {
    const from = props.graph.nodes.find((n) => n.id === attach.value.node)
    return add(kind, { x: from.position.x + from.size.w + 80, y: from.position.y })
  }
  const box = root.value.getBoundingClientRect()
  const c = screenToFlowCoordinate({ x: box.left + box.width / 2, y: box.top + box.height / 2 })
  add(kind, { x: Math.round(c.x - NODE_SIZE.w / 2), y: Math.round(c.y - NODE_SIZE.h / 2) })
}
function onDrop(e) {
  const kind = e.dataTransfer?.getData('application/x-dxos-block')
  if (!kind) return
  e.preventDefault()
  attach.value = null
  const p = screenToFlowCoordinate({ x: e.clientX, y: e.clientY })
  add(kind, { x: Math.round(p.x), y: Math.round(p.y) })
}

defineExpose({
  focusNode(id) {
    const n = props.graph.nodes.find((x) => x.id === id)
    if (!n) return
    setCenter(n.position.x + n.size.w / 2, n.position.y + n.size.h / 2, { zoom: 1, duration: 200 })
    emit('select', id)
  },
  fit: () => fitView({ padding: 0.2 }),
})
</script>

<template>
  <div ref="root" class="relative h-full min-h-80 w-full" tabindex="0" aria-label="Khung vẽ" @keydown="onKey" @dragover.prevent @drop="onDrop">
    <VueFlow :nodes="nodes" :edges="edges" :apply-default="false" :delete-key-code="null" :disable-keyboard-a11y="true" fit-view-on-init
      :min-zoom="0.2" :max-zoom="2" @nodes-change="onNodesChange" @edges-change="onEdgesChange" @connect="onConnect"
      @node-click="({ node }) => emit('select', node.id)" @node-drag-start="({ node }) => emit('select', node.id)"
      @pane-click="emit('select', null); attach = null">
      <template #node-block="p"><BlockNode v-bind="p" /></template>
      <Background variant="dots" />
      <MiniMap position="bottom-right" pannable zoomable />
      <Controls position="bottom-left" />
    </VueFlow>
    <div class="absolute top-3 left-3 z-10"><Palette :editing="editing" :attach="attach" @pick="pick" @cancel="attach = null" /></div>
    <div class="absolute top-3 right-3 z-10">
      <UiButton size="sm" aria-label="Tự xếp các khối" @click="emit('ops', moveOps(autoLayout(graph)))">⤢ Tự xếp</UiButton>
    </div>
  </div>
</template>
