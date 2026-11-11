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
// The route is drawn as computed. While a block is dragged the handles move off it, so the route is recomputed from the live
// endpoints with the lane it was given (the lane is kept until the drop). The tolerance covers the handle's own offset.
const NEAR = 8
const route = computed(() => {
  const r = props.data?.route
  const g = props.data?.geo
  if (!r) return null
  const live = { sx: props.sourceX, sy: props.sourceY, tx: props.targetX, ty: props.targetY }
  if (!g || Object.keys(live).every((k) => !Number.isFinite(live[k]) || Math.abs(live[k] - g[k]) <= NEAR)) return r
  return routeOf({ ...g, ...live }, props.data.boxes, { [g.id]: props.data.lane })
})
const bezier = computed(() => getBezierPath(props))
const edgePath = computed(() => route.value?.path ?? bezier.value[0])
const spot = computed(() => insertSpot(route.value ?? { mid: { x: bezier.value[1], y: bezier.value[2] } }))
const back = computed(() => route.value?.kind === 'back')
const tag = computed(() => (props.data?.label && props.data.label !== props.data.word ? props.data.label : ''))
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
  <g class="group">
    <BaseEdge :id="id" :path="edgePath" :marker-end="markerEnd" :style="[style, back ? { strokeDasharray: '6 4' } : null]" :interaction-width="16" />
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
