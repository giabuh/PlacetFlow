<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One real number with its label (Giao diện V2: small label, big number, the comparison in one bordered pill). `trend` ({ pct, prev }) adds the change against the previous period;
     `pct` is null when the previous period had nothing to compare with, and then only the old number is shown. A numeric `value` counts up when it
     arrives or changes, shown through `format`; `tone` and `icon` give the card its coloured mark; the default slot (e.g. "Nguồn") sits bottom right. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch, type PropType } from 'vue'
import { card } from './classes.ts'
import { countUp } from './count-up.ts'

type StatTrend = { pct?: number | null; prev?: number | string }

const props = defineProps({
  label: { type: String, required: true },
  value: { type: [String, Number], required: true },
  format: { type: Function as PropType<(n: number) => string>, default: (n: number) => String(n) },
  note: String,
  trend: { type: Object as PropType<StatTrend | null>, default: null },
  compareLabel: { type: String, default: 'so với kỳ trước' },
  tone: { type: String, default: 'blue' },
  icon: { type: String, default: '' },
})

const TONE: Record<string, string> = { blue: 'bg-blue-tint text-blue', green: 'bg-green-tint text-green', amber: 'bg-amber-tint text-amber', red: 'bg-red-tint text-red-deep', violet: 'bg-paper text-violet' }
// Stroke icons on a 24 grid.
const ICON: Record<string, string> = {
  activity: 'M3 12h4l3-7 4 14 3-7h4',
  clock: 'M12 7v5l3 2M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0',
  check: 'M20 6 9 17l-5-5',
  doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h4',
  inbox: 'M3 13h5l1 3h6l1-3h5M5 5h14l2 8v6H3v-6z',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
}

const shown = ref<string | number>(props.value)
let stop = () => {}
watch(() => props.value, (to, from) => {
  stop()
  if (typeof to !== 'number') { shown.value = to; return }
  stop = countUp(typeof from === 'number' ? from : 0, to, (n) => { shown.value = n })
}, { immediate: true })
onBeforeUnmount(() => stop())
const display = computed(() => (typeof shown.value === 'number' ? props.format(Math.round(shown.value)) : shown.value))

// Rounded to one decimal; a missing or non-finite pct means there is no percentage to show.
const pct = computed(() => (Number.isFinite(props.trend?.pct) ? Math.round((props.trend!.pct as number) * 10) / 10 : null))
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
  <article class="flex flex-col p-4.5 transition duration-200 hover:-translate-y-0.5 motion-reduce:transition-none" :class="card">
    <div class="flex items-start justify-between gap-3">
      <p class="pt-1 text-small font-medium text-steel wrap-anywhere">{{ label }}</p>
      <span v-if="ICON[icon]" class="flex size-9 shrink-0 items-center justify-center rounded-button" :class="TONE[tone] ?? TONE.blue" aria-hidden="true">
        <svg viewBox="0 0 24 24" class="size-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path :d="ICON[icon]" /></svg>
      </span>
    </div>
    <p class="mt-1 font-display text-stat font-extrabold tabular-nums tracking-stat">{{ display }}</p>
    <p v-if="note" class="mt-1 text-micro text-fog wrap-anywhere">{{ note }}</p>
    <div v-if="pill || trend || $slots.default" class="mt-auto flex flex-wrap items-center justify-between gap-2 pt-3">
      <p v-if="pill" class="inline-flex flex-wrap items-center gap-1 rounded-pill border px-2.5 py-0.5 text-micro font-medium" :class="pill.cls">
        <template v-if="pill.arrow"><span aria-hidden="true">{{ pill.arrow }}</span><span class="sr-only">{{ pill.word }} </span></template>{{ pill.text }} {{ compareLabel }}
      </p>
      <p v-else-if="trend" class="rounded-pill border border-ash bg-paper-soft px-2.5 py-0.5 text-micro text-steel">Kỳ trước: {{ trend.prev }}</p>
      <span v-else></span>
      <slot />
    </div>
  </article>
</template>
