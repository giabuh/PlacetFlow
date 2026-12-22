<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { dateTime } from '../../../core/format.ts'
import { usePage } from '../context.ts'
import BlockCard from './BlockCard.vue'

defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const events = computed(() => page.value.data.record?.events)
</script>

<template>
  <BlockCard v-if="events" :block="block" title="Quá trình xử lý">
    <ol v-if="events.length" class="flex flex-col gap-3">
      <li v-for="(e, i) in events" :key="i" class="flex flex-wrap gap-x-4 text-body"><time :datetime="e.at" class="w-32 shrink-0 text-small text-steel tabular-nums">{{ dateTime(e.at) }}</time><span class="min-w-0 flex-1 wrap-anywhere">{{ e.text }}</span></li>
    </ol>
    <p v-else class="text-body text-steel">Chưa có bước nào được ghi lại.</p>
  </BlockCard>
</template>
