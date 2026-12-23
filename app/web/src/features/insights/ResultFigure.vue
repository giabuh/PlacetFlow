<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- How the cases of one application ended in the period: completed and rejected, and of the completed ones those a review step
     approved. The bar is the approval rate; without any decision there is none, and the dash says why. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import type { OverviewTableRow } from '../../../../server/insights/types.ts'
import { number } from '../../core/format.ts'
import { t } from '../../core/terms.ts'
import UiIcon from '../../ui/UiIcon.vue'

const props = defineProps({ row: { type: Object as PropType<OverviewTableRow>, required: true } })
const emit = defineEmits<{ source: [figure: 'completed' | 'approved' | 'rejected', words: string] }>()
const why = computed(() => (props.row.completed + props.row.rejected ? `Không có tỷ lệ duyệt: không ${t('hoSo')} nào kết thúc trong kỳ đã qua bước duyệt` : 'Chưa có kết quả trong kỳ'))
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
    <div v-if="row.approvalRate !== null" role="img" :title="`Tỷ lệ duyệt ${row.approvalRate}%`" :aria-label="`Tỷ lệ duyệt ${row.approvalRate}%`"
      class="flex h-1.5 w-20 shrink-0 overflow-hidden rounded-pill bg-red"><span class="block h-full bg-green" :style="{ width: `${row.approvalRate}%` }" /></div>
    <span v-else :title="why" class="w-20 shrink-0 text-steel"><span aria-hidden="true">—</span><span class="sr-only">{{ why }}</span></span>
    <button type="button" :aria-label="`Nguồn của Hoàn thành, ${row.name}: ${number(row.completed)}`" title="Hoàn thành trong kỳ"
      class="inline-flex min-h-6 min-w-6 cursor-pointer text-left items-center gap-0.5 font-semibold tabular-nums text-blue hover:underline" @click="emit('source', 'completed', 'Hoàn thành')">{{ number(row.completed) }}<UiIcon name="check" class="size-4" /></button>
    <button type="button" :aria-label="`Nguồn của Từ chối, ${row.name}: ${number(row.rejected)}`" title="Từ chối trong kỳ"
      class="inline-flex min-h-6 min-w-6 cursor-pointer text-left items-center gap-0.5 font-semibold tabular-nums text-red hover:underline" @click="emit('source', 'rejected', 'Từ chối')">{{ number(row.rejected) }}<UiIcon name="x" class="size-4" /></button>
    <button v-if="row.approved" type="button" :aria-label="`Nguồn của Đã duyệt, ${row.name}: ${number(row.approved)}`"
      class="min-h-6 min-w-6 cursor-pointer text-left text-micro font-medium tabular-nums text-steel underline decoration-field decoration-dotted underline-offset-2 hover:text-blue" @click="emit('source', 'approved', 'Đã duyệt')">{{ number(row.approved) }} đã duyệt</button>
  </div>
</template>
