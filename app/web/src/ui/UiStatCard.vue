<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One real number with its label (Giao diện V2: small label, big number, the comparison in one bordered pill). `trend` ({ pct, prev }) adds the change against the previous period;
     `pct` is null when the previous period had nothing to compare with, and then only the old number is shown. -->
<script setup>
import { computed } from 'vue'
import { card } from './classes.js'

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
  // The arrow is for the eye; a screen reader hears the word instead of the arrow's character name.
  if (n > 0) return { cls: 'border-green-tint bg-green-tint text-green', arrow: '↗', word: 'Tăng', text: `${n}%` }
  if (n < 0) return { cls: 'border-red-tint bg-red-tint text-red-deep', arrow: '↘', word: 'Giảm', text: `${Math.abs(n)}%` }
  return { cls: 'border-ash bg-paper text-steel', arrow: '', word: '', text: '0%' }
})
</script>

<template>
  <article class="flex flex-col items-start p-4.5" :class="card">
    <p class="text-small text-fog wrap-anywhere">{{ label }}</p>
    <p class="mt-2 font-display text-stat font-extrabold tabular-nums tracking-stat">{{ value }}</p>
    <p v-if="pill" class="mt-2 inline-flex flex-wrap items-center gap-1 rounded-pill border px-2.5 py-0.5 text-micro font-medium" :class="pill.cls">
      <template v-if="pill.arrow"><span aria-hidden="true">{{ pill.arrow }}</span><span class="sr-only">{{ pill.word }} </span></template>{{ pill.text }} {{ compareLabel }}
    </p>
    <p v-else-if="trend" class="mt-2 rounded-pill border border-ash bg-paper-soft px-2.5 py-0.5 text-micro text-steel">Kỳ trước: {{ trend.prev }}</p>
    <p v-if="note" class="text-micro text-fog wrap-anywhere" :class="trend ? 'mt-1.5' : 'mt-2'">{{ note }}</p>
    <div v-if="$slots.default" class="mt-2"><slot /></div>
  </article>
</template>
