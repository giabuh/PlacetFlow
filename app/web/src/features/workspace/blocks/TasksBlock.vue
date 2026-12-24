<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The cases whose open step waits for the viewer, the longest wait first. -->
<script setup lang="ts">
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import UiButton from '../../../ui/UiButton.vue'
import { usePage } from '../context.ts'
import { useRecords } from '../records.ts'
import { columnsOf, placeCode } from '../view.ts'
import BlockCard from './BlockCard.vue'
import BlockState from './BlockState.vue'
import RecordList from './RecordList.vue'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const { found, error, loading, load } = useRecords(() => ({ scope: 'waiting', stages: props.block.stages, limit: 5 }))
</script>

<template>
  <BlockCard :block="block" title="Chờ bạn xử lý" flush>
    <template v-if="found?.total" #actions><span class="text-small text-steel tabular-nums">{{ found.total }} việc</span></template>
    <BlockState :error="error" :loading="loading" :ready="!!found" :empty="!found?.rows.length" empty-text="Bạn không có việc nào đang chờ." @retry="load">
      <RecordList :found="found!" :fields="columnsOf(block.fields)" @open="page.data.act({ kind: 'task', id: $event })" />
      <div v-if="found!.total > found!.rows.length" class="border-t border-ash px-4.5 py-3">
        <UiButton variant="quiet" @click="page.data.act({ kind: 'list', at: placeCode({ chip: 'waiting', stages: block.stages ?? [] }) })">Xem cả {{ found!.total }} việc</UiButton>
      </div>
    </BlockState>
  </BlockCard>
</template>
