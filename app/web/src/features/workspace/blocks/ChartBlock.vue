<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { number } from '../../../core/format.ts'
import UiBarList from '../../../ui/UiBarList.vue'
import { usePage } from '../context.ts'
import { fieldsOf } from '../data.ts'
import { useRecords } from '../records.ts'
import { figures, inline } from '../view.ts'
import BlockCard from './BlockCard.vue'
import BlockState from './BlockState.vue'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const measure = computed(() => ({ ...props.block.measure, by: props.block.measure?.by ?? 'stage' as const }))
const { found, error, loading, load } = useRecords(() => ({ scope: props.block.scope, stages: props.block.stages, limit: measure.value.by === 'stage' && !measure.value.sum ? 1 : 200 }))
const fields = computed(() => fieldsOf(page.value.app))
const nameOf = (id: string | undefined) => fields.value.find((f) => f.id === id)?.name ?? ''
const view = computed(() => found.value ? figures(measure.value, found.value, { steps: page.value.app.steps, fields: fields.value, stages: props.block.stages }) : { items: [], partial: false })
const subject = computed(() => inline(page.value.app.subject))
const what = computed(() => measure.value.sum ? 'Tổng ' + inline(nameOf(measure.value.sum)) : 'Số ' + subject.value)
const title = computed(() => `${what.value} theo ${measure.value.by === 'month' ? 'tháng' : measure.value.by === 'field' ? inline(nameOf(measure.value.field)) : 'bước'}`)
// A long tail of single values would bury the ones that matter.
const rows = computed(() => (measure.value.by === 'month' ? view.value.items.slice(-12) : view.value.items.slice(0, 12))
  .map((f) => ({ key: f.id, label: f.label, segments: [{ label: what.value, value: f.value, tone: 'info' }] })))
</script>

<template>
  <BlockCard :block="block" :title="title" flush>
    <BlockState :error="error" :loading="loading" :ready="!!found" :empty="!view.items.some((f) => f.value)" empty-text="Chưa có số liệu để vẽ." @retry="load">
      <div class="p-4.5">
        <UiBarList :rows="rows" :format="(v: number) => number(v, 2)" />
        <p v-if="view.items.length > rows.length" class="mt-3 text-small text-steel">Đang hiện {{ rows.length }} trên {{ view.items.length }} nhóm.</p>
        <p v-if="view.partial" class="mt-3 text-small text-amber">Biểu đồ chỉ tính trên {{ found!.rows.length }} {{ subject }} mới nhất.</p>
      </div>
    </BlockState>
  </BlockCard>
</template>
