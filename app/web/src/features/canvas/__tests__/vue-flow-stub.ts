// SPDX-License-Identifier: Apache-2.0
// Vue Flow with its board swapped for a stand-in, so CanvasBoard mounts in the fake tree of mount-sfc.mts (the real board
// needs a DOM). The flow element carries the board's props and handlers (nodes, edges, onNodeClick…) for a test to call.
import { defineComponent, h, inject, ref } from 'vue'

export * from '@vue-flow/core'
export const VueFlow = defineComponent({ inheritAttrs: false, setup: (_, { attrs }) => { const board = inject('canvas-board', null); return () => h('vueflow', { ...attrs, id: 'flow', board }) } })
// What the board's selection rectangle ended with; a test sets it before calling onSelectionEnd.
export const selectedNodes = ref<{ id: string; [k: string]: unknown }[]>([])
// Where the camera was sent, in order.
export const views: { x: number; y: number; zoom: number }[] = []
export const useVueFlow = () => ({
  getSelectedNodes: selectedNodes,
  setCenter() {}, setViewport(v: { x: number; y: number; zoom: number }) { views.push(v) }, screenToFlowCoordinate: <T>(p: T): T => p, applyNodeChanges() {}, applyEdgeChanges() {}, getNodes: ref<unknown[]>([]),
  getViewport: () => ({ x: 0, y: 0, zoom: 1 }), dimensions: ref({ width: 0, height: 0 }), findNode: () => null, updateNode() {},
})
