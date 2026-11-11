<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A flow edge: the path with its arrowhead, the label the user set beside its source and a ⊕ at the middle of its path (interim, until the edge runs on live routes), and a dot that travels along it once each time it becomes the current try step, unless motion is reduced. -->
<script setup>
import { computed, inject, nextTick, ref, watch } from 'vue'
import { BaseEdge, getSmoothStepPath } from '@vue-flow/core'
import { insertSpot } from '../model/edge-route.js'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  id: String, sourceX: Number, sourceY: Number, targetX: Number, targetY: Number, sourcePosition: String, targetPosition: String,
  markerEnd: String, style: Object, data: { type: Object, default: () => ({}) },
})
const board = inject('canvas-board', null)
const path = computed(() => getSmoothStepPath(props))
const edgePath = computed(() => path.value[0])
const spot = computed(() => insertSpot({ mid: { x: path.value[1], y: path.value[2] } })) // the rewrite onto live routes comes with the edge component task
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
  <BaseEdge :id="id" :path="edgePath" :marker-end="markerEnd" :style="style" />
  <circle v-if="!still" r="5" fill="currentColor" class="text-blue" :visibility="moving ? 'visible' : 'hidden'">
    <animateMotion ref="run" begin="indefinite" dur="1.2s" repeatCount="1" fill="freeze" :path="edgePath" @endEvent="moving = false" />
  </circle>
  <!-- The label sits beside its own port (not at the midpoint), so edges that share a channel keep separate labels. -->
  <foreignObject v-if="data?.label" :x="sourceX + 6" :y="sourceY - 20" height="40" width="128" class="overflow-visible">
    <div class="pointer-events-none flex h-full items-center">
      <span :title="data.label" class="pointer-events-auto line-clamp-2 max-w-full break-words rounded-lg border border-ash bg-canvas px-1.5 text-center text-micro font-semibold leading-tight" :class="TONE[data.tone] ?? TONE.neutral">{{ data.label }}</span>
    </div>
  </foreignObject>
  <foreignObject v-if="data?.insert" :x="spot.x - 10" :y="spot.y - 10" width="20" height="20" class="overflow-visible">
    <button type="button" aria-label="Chèn khối vào đây" title="Chèn khối vào đây"
      data-insert-trigger class="nodrag nopan size-5 cursor-pointer rounded-pill border border-smoke bg-canvas text-micro text-slate hover:border-blue hover:text-blue" @click.stop="board?.insertEdge(id, $event.currentTarget)">＋</button>
  </foreignObject>
</template>
