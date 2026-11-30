<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Mỗi giá trị giao cho": what each value of the rule result hands the task to (a group or the data's own approvers). -->
<script setup lang="ts">
// @ts-nocheck
import { computed } from 'vue'
import { valueLabel } from '../model/output-values.ts'
import { labelsFor } from '../model/label-ctx.ts'
import ValueIcon from './ValueIcon.vue'

const props = defineProps({ output: { type: Object, required: true }, graph: { type: Object, required: true }, catalog: { type: Object, required: true } })
const labelOf = computed(() => labelsFor(props.graph, props.catalog))
</script>

<template>
  <div class="flex flex-col gap-1 rounded-card bg-canvas p-3">
    <h3 class="text-small font-semibold">Mỗi giá trị giao cho</h3>
    <ul class="flex flex-col gap-1 text-body">
      <li v-for="v in output.values" :key="v.code ?? v.var" class="flex items-center gap-2">
        <ValueIcon :kind="v.from === 'data' ? 'data' : 'group'" class="size-4 shrink-0 text-fog" />
        <span class="min-w-0 wrap-anywhere">{{ v.from === 'data' ? labelOf(v.var) : valueLabel(v, catalog.roles) }}</span>
      </li>
    </ul>
  </div>
</template>
