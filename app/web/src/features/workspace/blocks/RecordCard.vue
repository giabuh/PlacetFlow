<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed } from 'vue'
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { RecordRow } from '../../../../../server/workspaces/types.ts'
import { ago, dateTime } from '../../../core/format.ts'
import { showValue } from '../view.ts'
import CasePhoto from './CasePhoto.vue'
import StepBadge from './StepBadge.vue'
import { holderText } from '../../../../../server/requests/holder.ts'

// cover: a photo field whose first picture heads the card.
const props = defineProps<{ row: RecordRow; fields: FlowField[]; step?: boolean; cover?: FlowField }>()
const emit = defineEmits<{ open: [id: string] }>()
// A row of a register has none.
const since = computed(() => props.row.since ?? props.row.endedAt ?? props.row.startedAt)
</script>

<template>
  <button type="button" :data-case="row.id" class="flex w-full min-w-0 cursor-pointer flex-col gap-2 rounded-md border border-ash bg-canvas p-3 text-left text-body hover:border-blue" @click="emit('open', row.id)">
    <CasePhoto v-if="cover" :id="row.id" :field="cover.id" :at="0" :name="Number(row.values[cover.id]) > 1 ? `${cover.name} 1` : cover.name" size="cover" />
    <strong class="font-semibold wrap-anywhere">{{ row.title }}</strong>
    <StepBadge v-if="step" :row="row" />
    <span v-else-if="row.holder?.instead" class="text-small text-charcoal wrap-anywhere">{{ holderText(row.holder) }}</span>
    <span v-for="f in fields" :key="f.id" class="block text-small wrap-anywhere"><span class="text-steel">{{ f.name }}:</span> {{ showValue(f.type, row.values[f.id]) }}</span>
    <span v-if="since || (row.taskId && !step)" class="flex flex-wrap items-center gap-x-2 text-small text-steel">
      <time v-if="since" :datetime="since" :title="dateTime(since)">{{ ago(since) }}</time>
      <b v-if="row.taskId && !step" class="font-semibold text-amber">Chờ bạn xử lý</b>
    </span>
  </button>
</template>
