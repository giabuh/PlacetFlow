<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One stacked bar per row. A bar is as long as its row total compared with the biggest row; inside it the segments
     are sized by value. Colour is the tone (good green, bad red, wait amber, info blue); each segment carries a
     `title` and the numbers are repeated as text for screen readers, so colour is never the only carrier.
     `format` writes a total or a segment value (for example money from format.ts); the bar widths use the raw numbers. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'

type BarSegment = { label: string; value: number; tone: string }
type BarRow = { key: string | number; label: string; segments: BarSegment[] }

const props = defineProps({
  rows: { type: Array as PropType<BarRow[]>, required: true },
  empty: { type: String, default: 'Chưa có dữ liệu.' },
  format: { type: Function as PropType<(v: number) => string | number>, default: (v: number) => v },
})

const FILL: Record<string, string> = { good: 'bg-green', bad: 'bg-red', wait: 'bg-amber', info: 'bg-blue' }
const fill = (tone: string) => FILL[tone] ?? 'bg-smoke'
const amount = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0)
const share = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 10000) / 100 : 0)

const view = computed(() => {
  const rows = props.rows.map((r) => ({ ...r, segments: r.segments.map((s) => ({ ...s, value: amount(s.value) })) }))
    .map((r) => ({ ...r, total: r.segments.reduce((sum, s) => sum + s.value, 0) }))
  const biggest = Math.max(0, ...rows.map((r) => r.total))
  return rows.map((r) => ({
    ...r,
    width: share(r.total, biggest),
    shown: props.format(r.total),
    text: r.segments.map((s) => `${s.label}: ${props.format(s.value)}`).join(', '),
    parts: r.segments.filter((s) => s.value > 0).map((s) => ({ ...s, width: share(s.value, r.total), title: `${s.label}: ${props.format(s.value)}` })),
  }))
})
// Nothing above zero: the figures stand alone, without a row of empty bars.
const drawn = computed(() => view.value.some((r) => r.total > 0))
// One legend entry per tone, named after the first segment that uses it.
const legend = computed(() => {
  const seen = new Map<string, string>()
  for (const r of props.rows) for (const s of r.segments) if (!seen.has(s.tone)) seen.set(s.tone, s.label)
  return [...seen].map(([tone, label]) => ({ tone, label }))
})
</script>

<template>
  <div class="min-w-0">
    <p v-if="!rows.length" class="flex h-40 items-center justify-center rounded-card bg-paper-soft px-4 text-center text-body text-fog">{{ empty }}</p>
    <template v-else>
      <ul class="flex flex-col gap-4">
        <li v-for="r in view" :key="r.key">
          <div class="flex items-baseline justify-between gap-3 text-body">
            <span class="min-w-0 wrap-anywhere">{{ r.label }}</span>
            <b class="shrink-0 font-semibold tabular-nums">{{ r.shown }}</b>
          </div>
          <div v-if="drawn" class="mt-1.5 h-2 rounded-pill bg-paper" aria-hidden="true">
            <div class="flex h-full overflow-hidden rounded-pill" :style="{ width: `${r.width}%` }">
              <span v-for="(s, i) in r.parts" :key="i" class="h-full" :class="fill(s.tone)" :style="{ width: `${s.width}%` }" :title="s.title"></span>
            </div>
          </div>
          <span class="sr-only">{{ r.text }}</span>
        </li>
      </ul>
      <ul v-if="drawn" class="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-small text-steel">
        <li v-for="item in legend" :key="item.tone" class="flex items-center gap-2">
          <span class="size-2 shrink-0 rounded-pill" :class="fill(item.tone)" aria-hidden="true"></span>
          <span>{{ item.label }}</span>
        </li>
      </ul>
    </template>
  </div>
</template>
