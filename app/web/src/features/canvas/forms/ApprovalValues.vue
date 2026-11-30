<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- "Mỗi giá trị giao cho": what each value of the rule result hands the task to (a group or the data's own approvers). -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { valueLabel } from '../model/output-values.ts'
import { labelsFor } from '../model/label-ctx.ts'
import type { CanvasGraph } from '../model/types.ts'
import type { UiCatalog } from './form-props.ts'
import ValueIcon from './ValueIcon.vue'

type ApprovalValue =
  | { from: 'custom'; code: string | number; label?: string; var?: never }
  | { from: 'group'; code: string; label?: string; var?: never }
  | { from: 'choice'; code: string; field: string; label?: string; var?: never }
  | { from: 'data'; var: string; label?: string; code?: undefined }

type ApprovalOutput = { values?: ApprovalValue[] }

const props = defineProps({ output: { type: Object as PropType<ApprovalOutput>, required: true }, graph: { type: Object as PropType<CanvasGraph>, required: true }, catalog: { type: Object as PropType<UiCatalog>, required: true } })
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
