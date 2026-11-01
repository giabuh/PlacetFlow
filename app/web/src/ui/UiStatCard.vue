<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One real number with its label. `trend` ({ pct, prev }) adds the change against the previous period;
     `pct` is null when the previous period had nothing to compare with, and then only the old number is shown. -->
<script setup>
import { computed } from 'vue'

const props = defineProps({
  label: { type: String, required: true },
  value: { type: [String, Number], required: true },
  note: String,
  trend: { type: Object, default: null },
  compareLabel: { type: String, default: 'so với kỳ trước' },
})

// Rounded to one decimal; a missing or non-finite pct means there is no percentage to show.
const pct = computed(() => (Number.isFinite(props.trend?.pct) ? Math.round(props.trend.pct * 10) / 10 : null))
const pill = computed(() => {
  const n = pct.value
  if (n === null) return null
  if (n > 0) return { cls: 'bg-green-tint text-green', text: `↗ ${n}%` }
  if (n < 0) return { cls: 'bg-red-tint text-red-deep', text: `↘ ${Math.abs(n)}%` }
  return { cls: 'bg-paper text-steel', text: '0%' }
})
</script>

<template>
  <article class="rounded-card border border-ash bg-canvas p-4">
    <p class="text-body text-fog">{{ label }}</p>
    <p class="mt-4 text-stat font-semibold tracking-stat">{{ value }}</p>
    <p v-if="pill" class="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
      <span class="inline-flex items-center rounded-pill px-2 py-1 text-micro font-medium" :class="pill.cls">{{ pill.text }}</span>
      <span class="text-micro text-fog">{{ compareLabel }}</span>
    </p>
    <p v-else-if="trend" class="mt-2 text-micro text-fog">Kỳ trước: {{ trend.prev }}</p>
    <p v-if="note" class="text-micro text-fog" :class="trend ? 'mt-1' : 'mt-2'">{{ note }}</p>
  </article>
</template>
