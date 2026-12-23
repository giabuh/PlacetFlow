<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Figures side by side. Without a measure: what waits for the viewer, what is open, what has ended. A number of cases opens the list of
     them, when the block counts them all: the list shows as many. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { number } from '../../../core/format.ts'
import { card } from '../../../ui/classes.ts'
import { usePage } from '../context.ts'
import { fieldsOf } from '../data.ts'
import { useFigures } from '../records.ts'
import { OUTCOME, figures, inline, placeCode, readPlace, type Chip, type Figure } from '../view.ts'
import BlockState from './BlockState.vue'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
// app.waiting is the whole application's. A block that shows less counts what waits among its own cases: a question takes one
// scope, so for the viewer's own cases the rows that wait are read (at most what the server gives at once) and counted here.
const narrowed = computed(() => !!props.block.stages?.length || (props.block.scope ?? 'all') !== 'all')
const { found, error, loading, load } = useFigures(() => props.block.measure ? { ...props.block.measure, scope: props.block.scope, stages: props.block.stages } : null, () => ({ scope: props.block.scope, limit: 1 }),
  () => narrowed.value && props.block.scope !== 'done' ? { scope: 'waiting', stages: props.block.stages, limit: props.block.scope === 'mine' ? 2000 : 1 } : null)
const items = computed((): Figure[] => {
  const { app } = page.value
  if (found.value?.measured) return figures(props.block.measure ?? {}, found.value.measured, fieldsOf(app))
  const counts = found.value?.page?.counts
  if (!counts) return []
  const only = props.block.stages?.length ? new Set(props.block.stages) : null
  const open = Object.entries(counts).filter(([id]) => !Object.hasOwn(OUTCOME, id) && (!only || only.has(id)))
  const waits = found.value?.waiting
  const waiting = !narrowed.value ? app.waiting : props.block.scope === 'mine' ? waits?.rows.filter((r) => r.mine).length : waits?.total
  return [
    ...(waiting === undefined ? [] : [{ id: 'waiting', label: 'Chờ bạn', value: waiting }]),
    { id: 'open', label: 'Đang xử lý', value: open.reduce((n, [, v]) => n + v, 0) },
    ...(only ? [] : [{ id: 'approved', label: OUTCOME.approved, value: counts.approved ?? 0 },
      ...(['rejected', 'cancelled', 'withdrawn'] as const).filter((id) => counts[id]).map((id) => ({ id, label: OUTCOME[id], value: counts[id]! }))]),
  ]
})
const counted = computed(() => !narrowed.value && (props.block.measure ? props.block.measure.by === 'stage' && !props.block.measure.sum : true))
const listOf = (id: string): string | undefined => !counted.value ? undefined : id === 'waiting' || id === 'open' || Object.hasOwn(OUTCOME, id) ? placeCode({ chip: id as Chip, stages: [] }) : readPlace(id, page.value.app.steps) && id
const columns = computed(() => page.value.device === 'phone' ? 'grid-cols-2' : { 1: 'grid-cols-1', 2: 'grid-cols-2', 3: 'grid-cols-3', 5: 'grid-cols-5' }[items.value.length] ?? 'grid-cols-4')
</script>

<template>
  <section :aria-label="block.title || 'Số liệu'">
    <h3 v-if="block.title" class="mb-2 font-display text-title font-bold wrap-anywhere">{{ block.title }}</h3>
    <div class="overflow-hidden" :class="card" :data-accent="block.tone === 'accent' ? page.app.palette : undefined">
      <BlockState :error="error" :loading="loading" :ready="!!found" :empty="!items.length" empty-text="Chưa có số liệu." @retry="load">
        <dl class="-mb-px -ml-px grid" :class="columns">
          <div v-for="f in items" :key="f.id" class="relative flex min-w-0 flex-col-reverse justify-end border-b border-l border-ash px-4 py-3.5" :class="listOf(f.id) && 'hover:bg-row-hover'">
            <dt class="text-small wrap-anywhere" :class="block.tone !== 'accent' && 'text-steel'">
              <button v-if="listOf(f.id)" type="button" class="cursor-pointer text-left text-blue-deep underline-offset-2 after:absolute after:inset-0 hover:underline" :aria-label="`${f.label}: xem danh sách`" @click="page.data.act({ kind: 'list', at: listOf(f.id)! })">{{ f.label }}</button>
              <template v-else>{{ f.label }}</template>
            </dt>
            <dd class="font-display text-page font-extrabold tabular-nums wrap-anywhere">{{ number(f.value, 2) }}</dd>
          </div>
        </dl>
        <p v-if="found!.measured?.truncated ?? (found!.page?.truncated || found!.waiting?.truncated)" class="border-t border-ash px-4 py-2 text-small text-amber">Có quá nhiều {{ inline(page.app.subject) }} nên số liệu chưa tính hết.</p>
      </BlockState>
    </div>
  </section>
</template>
