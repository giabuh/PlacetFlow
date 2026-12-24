<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Khi Duyệt, chuyển tới [ ]": where one way out of a step leads, chosen from a list, so nobody has to draw a line. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import UiField from '../../../ui/UiField.vue'
import UiSelect from '../../../ui/UiSelect.vue'
import { targetOf, setWayOps } from '../model/step-ops.ts'
import { wayChoices, wayLabel } from '../model/step-view.ts'
import type { CanvasGraph } from '../model/types.ts'

const props = defineProps({
  graph: { type: Object as PropType<CanvasGraph>, required: true },
  node: { type: String, required: true },
  port: { type: String, required: true },
  when: { type: String, required: true },
  // Inside a case the words before are already on the screen.
  label: { type: String, default: '' },
})
const emit = defineEmits(['ops'])
const id = computed(() => `i-way-${props.port}`)
const way = computed(() => ({ source: props.node, port: props.port }))
const several = computed(() => props.graph.edges.filter((e) => e.source === props.node && e.port === props.port).length > 1)
</script>

<template>
  <UiField :id="id" :label="label || wayLabel(when)" :error="several ? 'Đang nối tới nhiều nơi. Chọn lại một nơi.' : undefined">
    <UiSelect :id="id" :data-way="port" placeholder="Chọn bước tiếp theo" :options="wayChoices(graph, node)" :model-value="several ? '' : targetOf(graph, way) ?? ''" @update:model-value="emit('ops', setWayOps(graph, way, $event))" />
  </UiField>
</template>
