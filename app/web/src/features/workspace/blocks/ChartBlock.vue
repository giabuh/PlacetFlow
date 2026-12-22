<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { number } from '../../../core/format.ts'
import UiBarList from '../../../ui/UiBarList.vue'
import { usePage } from '../context.ts'
import { fieldsOf } from '../data.ts'
import { useMeasure } from '../records.ts'
import { figures, inline } from '../view.ts'
import BlockCard from './BlockCard.vue'
import BlockState from './BlockState.vue'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const measure = computed(() => ({ ...props.block.measure, by: props.block.measure?.by ?? 'stage' as const }))
const { found, error, loading, load } = useMeasure(() => ({ ...measure.value, scope: props.block.scope, stages: props.block.stages }))
const fields = computed(() => fieldsOf(page.value.app))
const nameOf = (id: string | undefined) => fields.value.find((f) => f.id === id)?.name ?? ''
const items = computed(() => found.value ? figures(measure.value, found.value, fields.value) : [])
const subject = computed(() => inline(page.value.app.subject))
const what = computed(() => measure.value.sum ? 'Tổng ' + inline(nameOf(measure.value.sum)) : 'Số ' + subject.value)
const title = computed(() => `${what.value} theo ${measure.value.by === 'month' ? 'tháng' : measure.value.by === 'field' ? inline(nameOf(measure.value.field)) : 'bước'}`)
// A long tail of single values would bury the ones that matter.
const rows = computed(() => (measure.value.by === 'month' ? items.value.slice(-12) : items.value.slice(0, 12))
  .map((f) => ({ key: f.id, label: f.label, segments: [{ label: what.value, value: f.value, tone: 'info' }] })))
</script>

<template>
  <BlockCard :block="block" :title="title" flush>
    <BlockState :error="error" :loading="loading" :ready="!!found" :empty="!items.some((f) => f.value)" empty-text="Chưa có số liệu để vẽ." @retry="load">
      <div class="p-4.5">
        <UiBarList :rows="rows" :format="(v: number) => number(v, 2)" />
        <p v-if="items.length > rows.length" class="mt-3 text-small text-steel">Đang hiện {{ rows.length }} trên {{ items.length }} nhóm.</p>
        <p v-if="found!.truncated" class="mt-3 text-small text-amber">Có quá nhiều {{ subject }} nên biểu đồ chưa tính hết.</p>
      </div>
    </BlockState>
  </BlockCard>
</template>
