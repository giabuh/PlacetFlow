<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The edge into the step-through block: the base path, and a dot that travels along it once each time the edge becomes the current step, unless motion is reduced. -->
<script setup>
import { computed, nextTick, onMounted, ref } from 'vue'
import { BaseEdge, getSmoothStepPath } from '@vue-flow/core'

defineOptions({ inheritAttrs: false })
const props = defineProps({
  id: String, sourceX: Number, sourceY: Number, targetX: Number, targetY: Number, sourcePosition: String, targetPosition: String,
  markerEnd: String, style: Object, label: [String, Object],
})
const edgePath = computed(() => getSmoothStepPath(props)[0])
const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
// Hidden until the run starts and again once it ends, so the dot never rests at the flow origin.
const run = ref(null)
const moving = ref(false)
onMounted(async () => {
  moving.value = true
  await nextTick()
  run.value?.beginElement?.()
})
</script>

<template>
  <BaseEdge :id="id" :path="edgePath" :marker-end="markerEnd" :style="style" :label="label" />
  <circle v-if="!still" r="5" fill="currentColor" class="text-blue" :visibility="moving ? 'visible' : 'hidden'">
    <animateMotion ref="run" begin="indefinite" dur="1.2s" repeatCount="1" fill="freeze" :path="edgePath" @endEvent="moving = false" />
  </circle>
</template>
