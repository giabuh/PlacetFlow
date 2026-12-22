<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed } from 'vue'
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { RecordPage } from '../../../../../server/workspaces/types.ts'
import { usePage } from '../context.ts'
import { boardColumns } from '../view.ts'
import RecordCard from './RecordCard.vue'

const props = defineProps<{ found: RecordPage; fields: FlowField[]; stages?: string[]; searching?: boolean }>()
const emit = defineEmits<{ open: [id: string] }>()
const page = usePage()
const columns = computed(() => boardColumns(page.value.app.steps, props.found, { stages: props.stages, searching: props.searching }))
</script>

<template>
  <p v-if="page.device === 'phone' && columns.length > 1" class="px-4.5 pt-3 text-small text-steel">Vuốt ngang để xem {{ columns.length }} cột.</p>
  <div tabindex="0" role="region" :aria-label="`${page.app.subject} theo bước`" class="flex snap-x scroll-px-4 items-start gap-3 overflow-x-auto p-4">
    <section v-for="c in columns" :key="c.id" :aria-label="`${c.name}, ${c.total}`" class="w-64 shrink-0 grow snap-start rounded-md bg-paper p-2.5">
      <h4 class="mb-2 flex items-baseline justify-between gap-2 px-1 text-body font-semibold"><span class="min-w-0 wrap-anywhere">{{ c.name }}</span><span class="font-normal text-steel tabular-nums">{{ c.total }}</span></h4>
      <ul v-if="c.rows.length" class="flex max-h-dialog flex-col gap-2 overflow-y-auto">
        <li v-for="r in c.rows" :key="r.id"><RecordCard :row="r" :fields="fields.slice(0, 2)" @open="emit('open', $event)" /></li>
      </ul>
      <p v-else class="px-1 pb-1 text-small text-steel">{{ c.total ? 'Chưa hiện ở đây.' : 'Trống' }}</p>
      <p v-if="c.rows.length && c.total > c.rows.length" class="px-1 pt-2 text-small text-steel">Còn {{ c.total - c.rows.length }} nữa.</p>
    </section>
  </div>
</template>
