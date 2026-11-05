<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The edge into the step-through block: the base path, and a dot that travels along it once unless motion is reduced. -->
<script setup>
import { computed } from 'vue'
import { BaseEdge, getSmoothStepPath } from '@vue-flow/core'

const props = defineProps({
  id: String, sourceX: Number, sourceY: Number, targetX: Number, targetY: Number, sourcePosition: String, targetPosition: String,
  markerEnd: String, style: Object, label: [String, Object],
})
const edgePath = computed(() => getSmoothStepPath(props)[0])
const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
</script>

<template>
  <BaseEdge :id="id" :path="edgePath" :marker-end="markerEnd" :style="style" :label="label" />
  <circle v-if="!still" r="5" fill="currentColor" class="text-blue">
    <animateMotion dur="1.2s" repeatCount="1" :path="edgePath" />
  </circle>
</template>
