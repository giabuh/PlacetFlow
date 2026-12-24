<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Figures side by side in one panel (four or five on a wide screen, two on a phone). With `onSource` a figure is a button that
     opens the list of what it counts; `trend` says in words how far the figure is from the period before (`than`), and nothing when that
     period had nothing: growth from zero reads like a result. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { number } from '../core/format.ts'
import { card } from './classes.ts'

type StatStripItem = {
  id?: string
  label: string
  shortLabel?: string
  mobileLabel?: string
  value: number | string
  note?: string // needs attention, in amber
  hint?: string // more about the figure, quiet
  bad?: boolean // the number itself is a warning
  okChip?: string | null
  trend?: { prev?: number | null; than?: string } | null
}

const props = defineProps({
  items: { type: Array as PropType<StatStripItem[]>, required: true },
  format: { type: Function as PropType<(n: number) => string>, default: number },
  onSource: { type: Function as PropType<((c: StatStripItem) => void) | null>, default: null },
})

const displayOf = (c: StatStripItem) => (typeof c.value === 'number' ? props.format(c.value) : String(c.value ?? ''))

const deltaOf = (c: StatStripItem): string => {
  if (typeof c.value !== 'number' || !c.trend?.prev) return ''
  const d = c.value - c.trend.prev, than = c.trend.than ?? 'kỳ trước'
  return d === 0 ? `Bằng ${than}` : `${d > 0 ? '+' : '\u2212'}${props.format(Math.abs(d))} so với ${than}`
}

const okOf = (c: StatStripItem) => c.okChip ?? (c.id === 'stale' && c.value === 0 ? 'ổn' : null)

const openLabelOf = (c: StatStripItem) => {
  const delta = deltaOf(c)
  return `${c.label}: ${displayOf(c)}${delta && `, ${delta}`}, mở danh sách`
}

// Four in a row on a wide screen, or five when there are just five: no figure is left alone on a line.
const wide = computed(() => (props.items.length === 5 ? 5 : 4))
const cellBorder = (i: number) => [
  i % 2 === 1 && 'max-lg:border-l max-lg:border-ash',
  i >= 2 && 'max-lg:border-t max-lg:border-ash',
  i % wide.value !== 0 && 'lg:border-l lg:border-ash',
  i >= wide.value && 'lg:border-t lg:border-ash',
]
</script>

<template>
  <div class="grid grid-cols-2 overflow-hidden" :class="[card, wide === 5 ? 'lg:grid-cols-5' : 'lg:grid-cols-4']">
    <div v-for="(c, i) in items" :id="c.id ? `so-lieu-${c.id}` : undefined" :key="c.id ?? i"
      class="flex min-w-0 flex-col gap-0.5 px-4 py-3.5 sm:px-4.5" :class="cellBorder(i)">
      <button v-if="onSource" :id="c.id ? `so-lieu-nut-${c.id}` : undefined" type="button" title="Xem danh sách"
        :aria-label="openLabelOf(c)"
        class="flex min-h-10 cursor-pointer items-center self-stretch rounded-button text-left font-display text-stat font-extrabold tabular-nums tracking-stat hover:underline"
        :class="c.bad ? 'text-red-deep' : 'text-blue'"
        @click="onSource(c)">{{ displayOf(c) }}</button>
      <p v-else class="flex min-h-10 items-center font-display text-stat font-extrabold tabular-nums tracking-stat" :class="c.bad ? 'text-red-deep' : 'text-charcoal'">{{ displayOf(c) }}</p>
      <p class="flex flex-wrap items-center gap-1.5 text-small text-fog wrap-anywhere" :title="c.shortLabel || c.mobileLabel ? c.label : undefined">
        <template v-if="c.mobileLabel && c.mobileLabel !== (c.shortLabel || c.label)">
          <span class="sm:hidden">{{ c.mobileLabel }}</span>
          <span class="max-sm:hidden">{{ c.shortLabel || c.label }}</span>
        </template>
        <span v-else>{{ c.shortLabel || c.label }}</span>
        <span v-if="okOf(c)" class="rounded-pill bg-green-tint px-2 py-0.5 text-micro font-semibold text-green">{{ okOf(c) }}</span>
      </p>
      <p v-if="deltaOf(c)" class="text-micro text-steel tabular-nums">{{ deltaOf(c) }}</p>
      <p v-if="c.note" class="text-micro text-amber wrap-anywhere">{{ c.note }}</p>
      <p v-if="c.hint" class="text-micro text-fog wrap-anywhere">{{ c.hint }}</p>
    </div>
  </div>
</template>
