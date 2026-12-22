<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { RecordRow } from '../../../../../server/workspaces/types.ts'
import { ago, dateTime } from '../../../core/format.ts'
import { showValue } from '../view.ts'
import StepBadge from './StepBadge.vue'

defineProps<{ row: RecordRow; fields: FlowField[]; step?: boolean }>()
const emit = defineEmits<{ open: [id: string] }>()
</script>

<template>
  <button type="button" :data-case="row.id" class="flex w-full min-w-0 cursor-pointer flex-col gap-2 rounded-md border border-ash bg-canvas p-3 text-left text-body hover:border-blue" @click="emit('open', row.id)">
    <strong class="font-semibold wrap-anywhere">{{ row.title }}</strong>
    <StepBadge v-if="step" :row="row" />
    <span v-for="f in fields" :key="f.id" class="block text-small wrap-anywhere"><span class="text-steel">{{ f.name }}:</span> {{ showValue(f.type, row.values[f.id]) }}</span>
    <span class="flex flex-wrap items-center gap-x-2 text-small text-steel">
      <time :datetime="row.since ?? row.endedAt ?? row.startedAt" :title="dateTime(row.since ?? row.endedAt ?? row.startedAt)">{{ ago(row.since ?? row.endedAt ?? row.startedAt) }}</time>
      <b v-if="row.taskId && !step" class="font-semibold text-amber">Chờ bạn xử lý</b>
    </span>
  </button>
</template>
