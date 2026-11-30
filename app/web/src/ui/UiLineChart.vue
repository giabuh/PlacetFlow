<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Hand-drawn SVG line chart: one or two series over a run of days (labels are YYYY-MM-DD). The first series is blue
     with a tinted area, the second green. The SVG is stretched to the card width (`preserveAspectRatio="none"`), so
     strokes use `vector-effect="non-scaling-stroke"` and the axis labels are HTML, not SVG text.
     Whole-number marks on the left; a point per day; pointing at (or arrowing through) the plot shows that day's figures.
     A screen reader gets the `ariaLabel` plus a table with every day. The table sits in an sr-only box, not sr-only
     itself: a table never shrinks below its content, so on its own it would widen a narrow page.
     All zeros: a sentence replaces the chart. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import { date } from '../core/format.ts'
import { valueTicks, dayTicks } from './chart-scale.ts'

type ChartSeries = { id: string; label: string; values?: number[] }

const props = defineProps({
  labels: { type: Array as PropType<string[]>, required: true },
  series: { type: Array as PropType<ChartSeries[]>, required: true },
  ariaLabel: { type: String, required: true },
})

const W = 760
const H = 160
const PAD_X = 2
const PAD_TOP = 8
const PAD_BOTTOM = 4
const STROKE = ['stroke-blue', 'stroke-green']
const DOT = ['bg-blue', 'bg-green']

const days = computed(() => props.labels.length)
const lines = computed(() => props.series.slice(0, 2).map((s, i) => {
  const values = props.labels.map((_, d) => (Number.isFinite(s.values?.[d]) ? s.values![d] : 0))
  return { id: s.id, label: s.label, values, total: values.reduce((a, b) => a + b, 0), index: i }
}))
const peak = computed(() => Math.max(0, ...lines.value.flatMap((l) => l.values)))
// A line needs two days at least, and a chart needs something above zero.
const hasData = computed(() => days.value >= 2 && peak.value > 0)

const plotHeight = H - PAD_TOP - PAD_BOTTOM
const xOf = (d: number) => PAD_X + (d * (W - 2 * PAD_X)) / (days.value - 1)
const marks = computed(() => valueTicks(peak.value))
const top = computed(() => marks.value.at(-1)!)
const yOf = (v: number) => PAD_TOP + plotHeight - (v / top.value) * plotHeight
const round = (n: number) => Math.round(n * 10) / 10
const pct = (n: number, of: number) => `${round((n / of) * 100)}%`

const grid = computed(() => marks.value.map((v) => ({ v, y: round(yOf(v)) })))
const paths = computed(() => (hasData.value ? lines.value.map((l) => {
  const line = l.values.map((v, d) => `${d ? 'L' : 'M'}${round(xOf(d))},${round(yOf(v))}`).join(' ')
  const area = `${line} L${round(xOf(days.value - 1))},${PAD_TOP + plotHeight} L${round(xOf(0))},${PAD_TOP + plotHeight} Z`
  return { line, area }
}) : []))

const ticks = computed(() => {
  if (!hasData.value) return []
  const picked = dayTicks(days.value)
  const last = picked.length - 1
  // On a phone every other date goes, the last one stays.
  return picked.map((d, j) => ({ key: d, text: dayMonth(props.labels[d]), left: pct(xOf(d), W),
    shift: [j === 0 ? '' : j === last ? '-translate-x-full' : '-translate-x-1/2', j % 2 && j !== last ? 'max-sm:hidden' : ''] }))
})
// A point per day while they stay apart; on 90 days only the pointed day gets its points.
const points = computed(() => (days.value <= 31 ? lines.value.flatMap((l) => l.values.map((v, d) => ({ key: `${l.id}-${d}`, d, i: l.index, v }))) : []))

// The day under the pointer or picked with the arrow keys.
const hover = ref<number | null>(null)
function point(e: PointerEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  hover.value = Math.max(0, Math.min(days.value - 1, Math.round(((e.clientX - r.left) / r.width) * (days.value - 1))))
}
function step(e: KeyboardEvent) {
  const by = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number | undefined>)[e.key]
  if (e.key === 'Escape') hover.value = null
  if (!by) return
  e.preventDefault()
  hover.value = Math.max(0, Math.min(days.value - 1, (hover.value ?? (by > 0 ? -1 : days.value)) + by))
}

function dayMonth(iso: string) {
  const [, month, day] = String(iso).split('-')
  return day && month ? `${day}/${month}` : String(iso)
}
// A YYYY-MM-DD label as dd/mm/yyyy; a label that is not a date is shown as it is.
const fullDay = (iso: string) => date(iso) || String(iso)
</script>

<template>
  <div class="min-w-0">
    <p v-if="!hasData" class="flex h-32 items-center justify-center rounded-card bg-paper-soft px-4 text-center text-body text-fog sm:h-38">
      Chưa có dữ liệu trong kỳ
    </p>
    <template v-else>
      <ul class="mb-2.5 flex flex-wrap gap-x-5 gap-y-1 text-small text-steel">
        <li v-for="l in lines" :key="l.id" class="flex items-center gap-2">
          <span class="size-2 shrink-0 rounded-pill" :class="DOT[l.index]" aria-hidden="true"></span>
          <span>{{ l.label }}</span>
          <b class="font-semibold text-charcoal">{{ l.total }}</b>
        </li>
      </ul>

      <div class="flex gap-2">
        <div class="relative h-28 w-6 shrink-0 sm:h-38" aria-hidden="true">
          <span v-for="g in grid" :key="g.v" class="absolute right-0 -translate-y-1/2 text-micro tabular-nums text-fog" :style="{ top: pct(g.y, H) }">{{ g.v }}</span>
        </div>
        <div class="min-w-0 flex-1">
          <!-- Focusable for the arrow keys; the day's figures are also in the table below for a screen reader. -->
          <div class="relative cursor-crosshair rounded-input outline-none focus-visible:shadow-focus" role="group" tabindex="0"
            aria-label="Biểu đồ: dùng phím mũi tên trái, phải để xem từng ngày" @pointermove="point" @pointerleave="hover = null"
            @keydown="step" @blur="hover = null">
            <svg role="img" :aria-label="ariaLabel" :viewBox="`0 0 ${W} ${H}`" preserveAspectRatio="none" class="block h-28 w-full sm:h-38">
              <line v-for="g in grid" :key="g.v" x1="0" :x2="W" :y1="g.y" :y2="g.y" class="stroke-grid-line" stroke-width="1" vector-effect="non-scaling-stroke" />
              <!-- Keyed by the period, so the lines draw again from the left when it changes. -->
              <g :key="labels.length" class="reveal-x">
                <path v-if="paths[0]" :d="paths[0].area" class="fill-blue-tint stroke-none" />
                <path v-for="(p, i) in paths" :key="lines[i].id" :d="p.line" fill="none" :class="STROKE[i]" stroke-width="2"
                  stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
              </g>
            </svg>
            <span v-if="hover !== null" class="pointer-events-none absolute inset-y-0 w-px bg-smoke" :style="{ left: pct(xOf(hover), W) }" aria-hidden="true"></span>
            <!-- Points are HTML: inside the stretched SVG a circle would turn into an oval. -->
            <span v-for="p in points" :key="p.key" class="pointer-events-none absolute size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-pill"
              :class="DOT[p.i]" :style="{ left: pct(xOf(p.d), W), top: pct(yOf(p.v), H) }" aria-hidden="true"></span>
            <template v-if="hover !== null">
              <span v-for="l in lines" :key="l.id" class="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-pill border-2 border-canvas"
                :class="DOT[l.index]" :style="{ left: pct(xOf(hover), W), top: pct(yOf(l.values[hover]), H) }" aria-hidden="true"></span>
              <div class="pointer-events-none absolute top-0 z-10 min-w-36 rounded-card border border-ash bg-canvas px-3 py-2 shadow-subtle"
                :class="hover < days / 2 ? 'ml-3' : '-ml-3 -translate-x-full'" :style="{ left: pct(xOf(hover), W) }" aria-hidden="true">
                <p class="text-micro font-semibold text-charcoal">{{ fullDay(labels[hover]) }}</p>
                <p v-for="l in lines" :key="l.id" class="mt-1 flex items-center justify-between gap-4 text-micro text-steel">
                  <span class="flex items-center gap-1.5"><span class="size-2 rounded-pill" :class="DOT[l.index]"></span>{{ l.label }}</span>
                  <b class="font-semibold tabular-nums text-charcoal">{{ l.values[hover] }}</b>
                </p>
              </div>
            </template>
          </div>
          <div class="relative mt-2 h-4.5" aria-hidden="true">
            <span v-for="t in ticks" :key="t.key" class="absolute top-0 whitespace-nowrap text-micro text-fog" :class="t.shift" :style="{ left: t.left }">{{ t.text }}</span>
          </div>
        </div>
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
