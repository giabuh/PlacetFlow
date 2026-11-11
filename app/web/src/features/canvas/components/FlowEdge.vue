<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A flow edge: its live route (bezier, lane around blocks, or dashed back edge) with a small open arrowhead, a tag for a label the user set, a ⊕ insert button at the middle of the path shown on hover, and a dot that travels along it once each time it becomes the current try step, unless motion is reduced. -->
<script setup>
import { computed, inject, nextTick, ref, watch } from 'vue'
import { BaseEdge, getBezierPath } from '@vue-flow/core'
import { insertSpot, routeOf } from '../model/edge-route.js'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  id: String, sourceX: Number, sourceY: Number, targetX: Number, targetY: Number, sourcePosition: String, targetPosition: String,
  markerEnd: String, style: Object, data: { type: Object, default: () => ({}) },
})
const board = inject('canvas-board', null)
// The route is drawn as computed. When the live endpoints are off the model's (a block is being dragged), the route is
// recomputed from them with the lane it was given, so the lane stays put until the drop.
const SAME = 0.5 // float noise only
const route = computed(() => {
  const r = props.data?.route
  const g = props.data?.geo
  if (!r) return null
  const live = { sx: props.sourceX, sy: props.sourceY, tx: props.targetX, ty: props.targetY }
  if (!g || Object.keys(live).every((k) => !Number.isFinite(live[k]) || Math.abs(live[k] - g[k]) < SAME)) return r
  return routeOf({ ...g, ...live }, props.data.boxes, { [g.id]: props.data.lane })
})
const bezier = computed(() => getBezierPath(props))
const edgePath = computed(() => route.value?.path ?? bezier.value[0])
const spot = computed(() => insertSpot(route.value ?? { mid: { x: bezier.value[1], y: bezier.value[2] } }))
const back = computed(() => route.value?.kind === 'back')
// The flow highlight: a dim edge is outside the focused block's flow; an outgoing one carries a moving dash (an overlay stroke, so a back edge keeps its own dashes).
const dim = computed(() => !!board?.flow.value && !board.flow.value.edges.has(props.id))
const out = computed(() => !!board?.flow.value?.out.has(props.id))
// Hidden when the port's word already says it (e.g. "Bổ sung" in "Yêu cầu bổ sung").
const tag = computed(() => {
  const l = props.data?.label?.trim()
  return l && !(props.data.word ?? '').toLowerCase().includes(l.toLowerCase()) ? props.data.label : ''
})
const TONE = { ok: 'text-green', bad: 'text-red-deep', warn: 'text-amber', neutral: 'text-slate' }
const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
// Hidden until the run starts and again once it ends, so the dot never rests at the flow origin.
const run = ref(null)
const moving = ref(false)
watch(() => props.data?.running, async (on) => {
  if (!on) return
  moving.value = true
  await nextTick()
  run.value?.beginElement?.()
}, { immediate: true })
</script>

<template>
  <g class="group" :class="{ 'blk-dim': dim }">
    <BaseEdge :id="id" :path="edgePath" :marker-end="markerEnd" :style="[style, back ? { strokeDasharray: '6 4' } : null]" :interaction-width="16" />
    <path v-if="out" class="blk-flow-dash" :d="edgePath" />
    <circle v-if="!still" r="5" fill="currentColor" class="text-blue" :visibility="moving ? 'visible' : 'hidden'">
      <animateMotion ref="run" begin="indefinite" dur="1.2s" repeatCount="1" fill="freeze" :path="edgePath" @endEvent="moving = false" />
    </circle>
    <!-- A label the user set that differs from the port's own word sits just under the path's start; a back edge names its port on the lane. -->
    <foreignObject v-if="tag" :x="sourceX + 8" :y="sourceY + 4" height="20" width="128" class="overflow-visible">
      <span :title="tag" class="pointer-events-auto inline-block max-w-full truncate rounded-lg border border-ash bg-canvas px-1.5 text-micro font-semibold leading-tight" :class="TONE[data.tone] ?? TONE.neutral">{{ tag }}</span>
    </foreignObject>
    <foreignObject v-if="back && data?.word" :x="spot.x - 140" :y="spot.y - 10" height="20" width="108" class="overflow-visible">
      <span class="pointer-events-none flex h-5 justify-end"><span class="truncate rounded-lg border border-ash bg-canvas px-1.5 text-micro font-semibold leading-tight" :class="TONE[data.tone] ?? TONE.neutral">{{ data.word }}</span></span>
    </foreignObject>
    <foreignObject v-if="data?.insert" :x="spot.x - 10" :y="spot.y - 10" width="20" height="20" class="overflow-visible opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
      <button type="button" aria-label="Chèn khối vào đây" title="Chèn khối vào đây"
        data-insert-trigger class="nodrag nopan size-5 cursor-pointer rounded-pill border border-smoke bg-canvas text-micro text-slate hover:border-blue hover:text-blue" @click.stop="board?.insertEdge(id, $event.currentTarget)">＋</button>
    </foreignObject>
  </g>
</template>
