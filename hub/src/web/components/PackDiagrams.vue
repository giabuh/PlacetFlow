<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, watch, onErrorCaptured } from 'vue'
import FlowDiagram from '@core-ui/FlowDiagram.vue'
import UiAlert from '@core-ui/UiAlert.vue'
import UiTabs from '@core-ui/UiTabs.vue'
import type { PackGraph } from '../../worker/types.ts'

const props = defineProps<{ graphs: PackGraph[] }>()
const sel = ref(props.graphs[0]?.key ?? '')
const failed = ref(false)
// Downwards it is readable at its own size on a wide screen; on a phone it runs to the right and scrolls inside its frame, starting at the first step.
const wide = matchMedia('(min-width: 760px)').matches
const current = computed(() => props.graphs.find((g) => g.key === sel.value) ?? props.graphs[0])

// A new pack or a different tab gets a fresh try.
watch(() => props.graphs, () => { sel.value = props.graphs[0]?.key ?? '' })
watch(current, () => { failed.value = false })

// One bad graph must never break the page.
onErrorCaptured(() => { failed.value = true; return false })
</script>

<template>
  <UiTabs v-if="graphs.length > 1" id="so-do" v-model="sel" label="Quy trình trong mẫu" class="mb-3" :items="graphs.map((g) => ({ id: g.key, label: g.name }))" />
  <div :id="`so-do-panel-${current.key}`" :role="graphs.length > 1 ? 'tabpanel' : undefined" :aria-labelledby="graphs.length > 1 ? `so-do-tab-${current.key}` : undefined">
    <UiAlert v-if="failed">Không vẽ được sơ đồ này. Tệp của mẫu vẫn tải về được.</UiAlert>
    <FlowDiagram v-else :key="current.key" :graph="current.graph" :direction="wide ? 'down' : 'right'" :fit="wide" toggle :label="current.name" />
  </div>
</template>
