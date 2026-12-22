<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Figures side by side. Without a measure: what waits for the viewer, what is open, what has ended. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { number } from '../../../core/format.ts'
import { card } from '../../../ui/classes.ts'
import { usePage } from '../context.ts'
import { fieldsOf } from '../data.ts'
import { useRecords } from '../records.ts'
import { OUTCOME, figures, inline, type Figure } from '../view.ts'
import BlockState from './BlockState.vue'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const exact = computed(() => !props.block.measure || (props.block.measure.by === 'stage' && !props.block.measure.sum))
const { found, error, loading, load } = useRecords(() => ({ scope: props.block.scope, stages: props.block.stages, limit: exact.value ? 1 : 200 }))
const view = computed((): { items: Figure[]; partial: boolean } => {
  const rows = found.value
  if (!rows) return { items: [], partial: false }
  const { app } = page.value
  if (props.block.measure) return figures(props.block.measure, rows, { steps: app.steps, fields: fieldsOf(app), stages: props.block.stages })
  const open = Object.entries(rows.counts).filter(([id]) => !Object.hasOwn(OUTCOME, id) && (!props.block.stages?.length || props.block.stages.includes(id)))
  return { partial: false, items: [
    { id: 'waiting', label: 'Cần bạn xử lý', value: app.waiting },
    { id: 'open', label: 'Đang thực hiện', value: open.reduce((n, [, v]) => n + v, 0) },
    ...(props.block.stages?.length ? [] : [{ id: 'approved', label: OUTCOME.approved, value: rows.counts.approved ?? 0 }]),
    ...(rows.counts.rejected && !props.block.stages?.length ? [{ id: 'rejected', label: OUTCOME.rejected, value: rows.counts.rejected }] : []),
  ] }
})
const columns = computed(() => page.value.device === 'phone' ? 'grid-cols-2' : { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3' }[view.value.items.length] ?? 'grid-cols-4')
</script>

<template>
  <section :aria-label="block.title || 'Số liệu'">
    <h3 v-if="block.title" class="mb-2 font-display text-title font-bold wrap-anywhere">{{ block.title }}</h3>
    <div class="overflow-hidden" :class="card" :data-accent="block.tone === 'accent' ? page.app.palette : undefined">
      <BlockState :error="error" :loading="loading" :ready="!!found" :empty="!view.items.length" empty-text="Chưa có số liệu." @retry="load">
        <dl class="-mb-px -ml-px grid" :class="columns">
          <div v-for="f in view.items" :key="f.id" class="flex min-w-0 flex-col-reverse justify-end border-b border-l border-ash px-4 py-3.5">
            <dt class="text-small wrap-anywhere" :class="block.tone !== 'accent' && 'text-steel'">{{ f.label }}</dt>
            <dd class="font-display text-page font-extrabold tabular-nums wrap-anywhere">{{ number(f.value, 2) }}</dd>
          </div>
        </dl>
        <p v-if="view.partial" class="border-t border-ash px-4 py-2 text-small text-amber">Chỉ tính trên {{ found!.rows.length }} {{ inline(page.app.subject) }} mới nhất.</p>
      </BlockState>
    </div>
  </section>
</template>
