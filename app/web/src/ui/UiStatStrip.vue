<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Compact stat strip: four figures in one card (1x4 on wide screens, 2x2 below lg). Pressing a figure opens its source
     dialog; trend against the previous period is a compact +N / −N chip with the previous count in title. -->
<script setup lang="ts">
// @ts-nocheck
import { onBeforeUnmount, reactive, watch } from 'vue'
import { number } from '../core/format.ts'
import { card } from './classes.ts'
import { countUp } from './count-up.ts'

const props = defineProps({
  items: { type: Array, required: true },
  format: { type: Function, default: number },
  onSource: { type: Function, default: null },
})

const shown = reactive({})
const stops = new Map()
watch(() => props.items.map((c) => [c.id, c.value]), (next, prev = []) => {
  const old = new Map(prev)
  for (const [id, to] of next) {
    stops.get(id)?.()
    if (typeof to !== 'number') {
      shown[id] = to
      continue
    }
    const from = old.has(id) && typeof old.get(id) === 'number' ? old.get(id) : 0
    stops.set(id, countUp(from, to, (n) => { shown[id] = n }))
  }
}, { immediate: true })
onBeforeUnmount(() => { for (const stop of stops.values()) stop() })

const displayOf = (c) => {
  const v = Object.hasOwn(shown, c.id) ? shown[c.id] : c.value
  return typeof v === 'number' ? props.format(Math.round(v)) : String(v ?? '')
}
const exactOf = (v) => (typeof v === 'number' ? props.format(v) : String(v ?? ''))

const deltaOf = (c) => {
  if (typeof c.value !== 'number' || !Number.isFinite(c.trend?.prev)) return null
  const d = c.value - c.trend.prev
  if (d === 0) return null
  return {
    text: d > 0 ? `+${props.format(d)}` : `\u2212${props.format(Math.abs(d))}`,
    cls: d > 0 ? 'bg-blue-tint text-blue' : 'bg-paper text-steel',
    title: `Kỳ trước: ${props.format(c.trend.prev)}`,
  }
}

const okOf = (c) => c.okChip ?? (c.id === 'stale' && c.value === 0 ? 'ổn' : null)

const sourceLabelOf = (c) => {
  const prev = Number.isFinite(c.trend?.prev) ? `, kỳ trước ${props.format(c.trend.prev)}` : ''
  return `Nguồn của ${c.label}: ${exactOf(c.value)}${prev}`
}

const cellBorder = (i) => [
  i % 2 === 1 && 'max-lg:border-l max-lg:border-ash',
  i >= 2 && 'max-lg:border-t max-lg:border-ash',
  i % 4 !== 0 && 'lg:border-l lg:border-ash',
  i >= 4 && 'lg:border-t lg:border-ash',
]
</script>

<template>
  <div class="grid grid-cols-2 overflow-hidden lg:grid-cols-4" :class="card">
    <div v-for="(c, i) in items" :id="c.id ? `so-lieu-${c.id}` : undefined" :key="c.id ?? i"
      class="flex min-w-0 flex-col gap-0.5 px-4 py-3.5 sm:px-4.5" :class="cellBorder(i)">
      <button v-if="onSource" :id="c.id ? `so-lieu-nut-${c.id}` : undefined" type="button" title="Bấm để xem nguồn"
        :aria-label="sourceLabelOf(c)"
        class="cursor-pointer self-start text-left font-display text-page font-extrabold tabular-nums tracking-stat text-charcoal underline decoration-silver decoration-dotted underline-offset-4 hover:text-blue sm:text-stat"
        @click="onSource(c)">{{ displayOf(c) }}</button>
      <p v-else class="font-display text-page font-extrabold tabular-nums tracking-stat text-charcoal sm:text-stat">{{ displayOf(c) }}</p>
      <p class="flex flex-wrap items-center gap-1.5 text-small text-fog wrap-anywhere" :title="c.shortLabel || c.mobileLabel ? c.label : undefined">
        <template v-if="c.mobileLabel && c.mobileLabel !== (c.shortLabel || c.label)">
          <span class="sm:hidden">{{ c.mobileLabel }}</span>
          <span class="max-sm:hidden">{{ c.shortLabel || c.label }}</span>
        </template>
        <span v-else>{{ c.shortLabel || c.label }}</span>
        <span v-if="okOf(c)" class="rounded-pill bg-green-tint px-2 py-0.5 text-micro font-semibold text-green">{{ okOf(c) }}</span>
        <span v-if="deltaOf(c)" :title="deltaOf(c).title" class="rounded-pill px-2 py-0.5 text-micro font-semibold tabular-nums"
          :class="deltaOf(c).cls">{{ deltaOf(c).text }}</span>
      </p>
      <p v-if="c.note" class="text-micro text-amber wrap-anywhere">{{ c.note }}</p>
    </div>
  </div>
</template>
