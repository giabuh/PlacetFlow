<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One blockFacts row in the side panel: a flow row (word → target) or a small grey label over chips or text. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import { TONE } from '../model/tile-tones.ts'
import type { BlockFactsRow } from './types.ts'
import UiIcon from '../../../ui/UiIcon.vue'

defineProps({ row: { type: Object as PropType<BlockFactsRow>, required: true } })
</script>

<template>
  <div v-if="row.port" class="flex items-start gap-1.5 text-body">
    <span class="flex-none font-semibold" :class="[TONE[row.tone], row.tone === 'label' && 'w-20 whitespace-nowrap pt-0.5']"><UiIcon v-if="row.icon" :name="row.icon" class="mr-1 inline size-4" />{{ row.word }}</span>
    <UiIcon name="arrow-right" class="mt-0.75 size-4 text-fog" />
    <span class="min-w-0 text-charcoal wrap-anywhere">{{ row.to }}</span>
  </div>
  <div v-else class="flex flex-col gap-1">
    <h3 class="text-label font-semibold uppercase tracking-wider text-fog">{{ row.label }}</h3>
    <ul v-if="row.chips" class="flex flex-wrap gap-1.5">
      <li v-for="c in row.chips" :key="c" class="max-w-full rounded-md border border-ash bg-row-hover px-2 text-small text-slate wrap-anywhere">{{ c }}</li>
    </ul>
    <p v-else class="text-body text-charcoal wrap-anywhere">{{ row.text }}</p>
  </div>
</template>
