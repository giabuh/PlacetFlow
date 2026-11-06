<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Hand-drawn SVG line chart: one or two series over a run of days (labels are YYYY-MM-DD). The first series is blue
     with a tinted area, the second green. The SVG is stretched to the card width (`preserveAspectRatio="none"`), so
     strokes use `vector-effect="non-scaling-stroke"` and the axis labels are HTML, not SVG text.
     A screen reader gets the `ariaLabel` plus a table with every day. The table sits in an sr-only box, not sr-only
     itself: a table never shrinks below its content, so on its own it would widen a narrow page.
     All zeros: a sentence replaces the chart. -->
<script setup>
import { computed } from 'vue'
import { date } from '../core/format.js'

const props = defineProps({
  labels: { type: Array, required: true },
  series: { type: Array, required: true },
  ariaLabel: { type: String, required: true },
})

const W = 760
const H = 240
const PAD_X = 2
const PAD_TOP = 20
const PAD_BOTTOM = 4
const GRID_LINES = 4
const MAX_TICKS = 6
const STROKE = ['stroke-blue', 'stroke-green']
const DOT = ['bg-blue', 'bg-green']

const days = computed(() => props.labels.length)
const lines = computed(() => props.series.slice(0, 2).map((s, i) => {
  const values = props.labels.map((_, d) => (Number.isFinite(s.values?.[d]) ? s.values[d] : 0))
  return { id: s.id, label: s.label, values, total: values.reduce((a, b) => a + b, 0), index: i }
}))
const peak = computed(() => Math.max(0, ...lines.value.flatMap((l) => l.values)))
// A line needs two days at least, and a chart needs something above zero.
const hasData = computed(() => days.value >= 2 && peak.value > 0)

const plotHeight = H - PAD_TOP - PAD_BOTTOM
const xOf = (d) => PAD_X + (d * (W - 2 * PAD_X)) / (days.value - 1)
const yOf = (v) => PAD_TOP + plotHeight - (v / peak.value) * plotHeight
const round = (n) => Math.round(n * 10) / 10

const grid = Array.from({ length: GRID_LINES }, (_, k) => round(PAD_TOP + (k * plotHeight) / (GRID_LINES - 1)))
const paths = computed(() => (hasData.value ? lines.value.map((l) => {
  const line = l.values.map((v, d) => `${d ? 'L' : 'M'}${round(xOf(d))},${round(yOf(v))}`).join(' ')
  const area = `${line} L${round(xOf(days.value - 1))},${PAD_TOP + plotHeight} L${round(xOf(0))},${PAD_TOP + plotHeight} Z`
  return { line, area }
}) : []))

// At most MAX_TICKS dates under the plot, evenly spread from the first day to the last.
const ticks = computed(() => {
  if (!hasData.value) return []
  const count = Math.min(MAX_TICKS, days.value)
  return Array.from({ length: count }, (_, j) => {
    const d = Math.round((j * (days.value - 1)) / (count - 1))
    return { key: d, text: dayMonth(props.labels[d]), left: round((xOf(d) / W) * 100), shift: j === 0 ? '' : j === count - 1 ? '-translate-x-full' : '-translate-x-1/2' }
  })
})

function dayMonth(iso) {
  const [, month, day] = String(iso).split('-')
  return day && month ? `${day}/${month}` : String(iso)
}
// A YYYY-MM-DD label as dd/mm/yyyy; a label that is not a date is shown as it is.
const fullDay = (iso) => date(iso) || String(iso)
</script>

<template>
  <div class="min-w-0">
    <p v-if="!hasData" class="flex h-40 items-center justify-center rounded-card bg-paper-soft px-4 text-center text-body text-fog">
      Chưa có dữ liệu trong kỳ
    </p>
    <template v-else>
      <ul class="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-small text-steel">
        <li v-for="l in lines" :key="l.id" class="flex items-center gap-2">
          <span class="size-2 shrink-0 rounded-pill" :class="DOT[l.index]" aria-hidden="true"></span>
          <span>{{ l.label }}</span>
          <b class="font-semibold text-charcoal">{{ l.total }}</b>
        </li>
      </ul>

      <div class="relative">
        <span class="absolute left-0 top-0 text-micro text-fog" aria-hidden="true">{{ peak }}</span>
        <svg role="img" :aria-label="ariaLabel" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" class="block h-60 w-full">
          <line v-for="y in grid" :key="y" x1="0" :x2="W" :y1="y" :y2="y" class="stroke-grid-line" stroke-width="1" vector-effect="non-scaling-stroke" />
          <path v-if="paths[0]" :d="paths[0].area" class="fill-blue-tint stroke-none" />
          <path v-for="(p, i) in paths" :key="lines[i].id" :d="p.line" fill="none" :class="STROKE[i]" stroke-width="2"
            stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
        </svg>
      </div>
      <div class="relative mt-2 h-4.5" aria-hidden="true">
        <span v-for="t in ticks" :key="t.key" class="absolute top-0 whitespace-nowrap text-micro text-fog" :class="t.shift" :style="{ left: `${t.left}%` }">{{ t.text }}</span>
      </div>

      <div class="sr-only">
        <table>
          <caption>{{ ariaLabel }}</caption>
          <thead>
            <tr>
              <th scope="col">Ngày</th>
              <th v-for="l in lines" :key="l.id" scope="col">{{ l.label }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(day, d) in labels" :key="d">
              <th scope="row">{{ fullDay(day) }}</th>
              <td v-for="l in lines" :key="l.id">{{ l.values[d] }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </div>
</template>
