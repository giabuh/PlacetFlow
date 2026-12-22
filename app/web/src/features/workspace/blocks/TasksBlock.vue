<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The cases whose open step waits for the viewer. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { ago, dateTime } from '../../../core/format.ts'
import UiButton from '../../../ui/UiButton.vue'
import { usePage } from '../context.ts'
import { useRecords } from '../records.ts'
import BlockCard from './BlockCard.vue'
import BlockState from './BlockState.vue'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const { found, error, loading, load } = useRecords(() => ({ scope: 'waiting', stages: props.block.stages, limit: 20 }))
const rows = computed(() => found.value?.rows ?? [])
</script>

<template>
  <BlockCard :block="block" title="Cần bạn xử lý" flush>
    <template v-if="found?.total" #actions><span class="text-small text-steel tabular-nums">{{ found.total }} việc</span></template>
    <BlockState :error="error" :loading="loading" :ready="!!found" :empty="!rows.length" empty-text="Bạn không có việc nào đang chờ." @retry="load">
      <ul class="divide-y divide-ash">
        <li v-for="r in rows" :key="r.id" class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4.5 py-3">
          <div class="min-w-0">
            <p class="text-body font-semibold wrap-anywhere">{{ r.title }}</p>
            <p class="text-small text-steel wrap-anywhere">{{ r.step?.name }}<template v-if="r.since"> · <time :datetime="r.since" :title="dateTime(r.since)">{{ ago(r.since) }}</time></template></p>
          </div>
          <UiButton :data-case="r.id" :aria-label="`Xử lý ${r.title}`" @click="page.data.act({ kind: 'task', id: r.id })">Xử lý</UiButton>
        </li>
      </ul>
      <p v-if="found!.total > rows.length" class="border-t border-ash px-4.5 py-3 text-small text-steel">Còn {{ found!.total - rows.length }} việc nữa, sẽ hiện ra khi bạn xử lý xong các việc trên.</p>
    </BlockState>
  </BlockCard>
</template>
