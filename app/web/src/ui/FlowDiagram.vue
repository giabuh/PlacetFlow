<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A small SVG diagram of a process graph ({ start, nodes, edges }, the wire shape of the graph answer). `current` is the id
     of the step to mark and scroll to; `direction` is 'down' or 'right'. The frame scrolls inside itself, so the page never
     scrolls sideways, and a text list of the steps follows for screen readers. `toggle` adds the button that shows the automatic
     steps one by one (otherwise they are always shown). `walk` (ordered node ids, flow-walk.js) draws a dry run: the boxes
     it passes light up one after another, numbered, the others fade. Reduction lives in flow-simplify.js, layout in
     flow-layout.js. -->
<script setup>
import { computed, ref, onMounted, onBeforeUnmount, watch, useId } from 'vue'
import UiButton from './UiButton.vue'
import { simplifyGraph } from './flow-simplify.js'
import { layoutGraph, stepList, wrapLabel, scrollFor, nodeLabel, NAME_CHARS } from './flow-layout.js'
import { walkMarks } from './flow-walk.js'

const props = defineProps({
  graph: { type: Object, required: true },
  current: { type: String, default: null },
  direction: { type: String, default: 'down' },
  fit: { type: Boolean, default: false }, // scale to the frame's width, never past the drawing's own size
  toggle: { type: Boolean, default: false }, // offer the button that splits grouped automatic steps
  label: { type: String, default: 'Sơ đồ các bước' },
  walk: { type: Array, default: () => [] },
})

// A new walk starts from nothing and reveals one box every STEP_MS; with reduced motion it is shown whole at once.
const STEP_MS = 650
const shown = ref(0)
let timer = null
function startWalk() {
  clearInterval(timer)
  const all = props.walk.length
  const still = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  shown.value = still ? all : Math.min(1, all)
  if (shown.value >= all) return
  timer = setInterval(() => {
    shown.value += 1
    if (shown.value >= all) clearInterval(timer)
  }, STEP_MS)
}
watch(() => props.walk, startWalk, { immediate: true })
onBeforeUnmount(() => clearInterval(timer))

const arrow = useId()
const toggleId = useId()
const frame = ref(null)
const detail = ref(false)
const simple = computed(() => simplifyGraph(props.graph, { detail: props.toggle ? detail.value : true }))
const layout = computed(() => layoutGraph(simple.value.graph, { direction: props.direction }))
const steps = computed(() => stepList(simple.value.graph, layout.value))
const current = computed(() => (props.current ? simple.value.resolve(props.current) : null))
const marks = computed(() => walkMarks(props.walk, shown.value, (id) => simple.value.resolve(id)))
const walking = computed(() => props.walk.length > 0)
const markOf = (n) => marks.value.get(n.ref ?? n.id) ?? null
// While a walk is drawn, a box it has not reached fades so the path stands out.
const faded = (n) => walking.value && !markOf(n)
// The box the walk is at, for scrolling: the last one revealed.
const walkAt = computed(() => (walking.value && shown.value ? simple.value.resolve(props.walk[shown.value - 1]) : null))
const LINE = 14

const isGateway = (n) => n.kind.endsWith('Gateway')
const isCurrent = (n) => current.value !== null && (n.ref ?? n.id) === current.value
// The server's builder names a rejected flow this; ends reached by it are rejections, any other end is an approval.
const REJECT_LABEL = 'Từ chối'
const rejected = computed(() => {
  const ref = new Map(layout.value.nodes.map((n) => [n.id, n.ref ?? n.id]))
  const named = layout.value.nodes.filter((n) => n.kind === 'endEvent' && n.name === REJECT_LABEL).map((n) => n.ref ?? n.id)
  return new Set([...layout.value.edges.filter((e) => e.tag === REJECT_LABEL).map((e) => ref.get(e.to)), ...named])
})
// A box says its name, then (small) the members of a group and the timer.
const rows = (n) => [
  ...(n.kind === 'boundaryEvent' ? ['◷', 'Hết giờ'] : wrapLabel(nodeLabel(n), NAME_CHARS, Math.max(2, 4 - !!n.memberNames - !!n.timer))).map((text) => ({ text })),
  ...(n.memberNames ? wrapLabel(n.memberNames.join(' · '), NAME_CHARS, 1).map((text) => ({ text, small: true })) : []),
  ...(n.timer ? [{ text: `◷ ${n.timer}`, small: true }] : []),
]
const rowY = (n, i, all) => n.cy + (i - (all.length - 1) / 2) * LINE + 4
const tinted = (n) => isCurrent(n) || n.kind === 'endEvent'
const dashed = (n) => n.kind === 'serviceTask' || n.kind === 'group' || n.kind === 'boundaryEvent'
const boxClass = (n) => {
  const mark = markOf(n)
  if (mark?.state === 'here') return 'fill-blue-tint stroke-blue'
  if (mark && n.kind !== 'endEvent') return 'fill-green-tint stroke-green'
  if (isCurrent(n)) return 'fill-blue-tint stroke-blue'
  if (n.kind === 'endEvent') return rejected.value.has(n.ref ?? n.id) ? 'fill-red-tint stroke-red' : 'fill-green-tint stroke-green'
  return n.review ? 'fill-canvas stroke-charcoal' : 'fill-canvas stroke-smoke'
}
const diamond = (n) => `${n.cx},${n.cy - 24} ${n.cx + 24},${n.cy} ${n.cx},${n.cy + 24} ${n.cx - 24},${n.cy}`
const next = (s) => (s.label ? `${s.label}: tiếp theo ${nodeLabel(s)}` : `tiếp theo ${nodeLabel(s)}`)

// Not scrollIntoView: that also scrolls the page around the frame.
function reveal() {
  const box = frame.value
  const target = walkAt.value ?? current.value
  if (props.fit && walkAt.value) return follow(walkAt.value)
  const at = box && target ? scrollFor(layout.value, target, box.clientWidth, box.clientHeight) : null
  if (at) box.scrollTo(at)
}
// A fitted drawing does not scroll inside itself: the column around it does (the designer's side column), or else the
// page, so the walk is followed there, and only when the box is out of sight.
function follow(id) {
  const svg = frame.value?.querySelector('svg')
  const node = layout.value.nodes.find((n) => n.id === id)
  let column = frame.value?.parentElement
  while (column && !(['auto', 'scroll'].includes(getComputedStyle(column).overflowY) && column.scrollHeight > column.clientHeight)) column = column.parentElement
  if (!svg || !node) return
  const drawn = svg.getBoundingClientRect()
  const view = column ? column.getBoundingClientRect() : { top: 0, bottom: window.innerHeight }
  const y = drawn.top + node.cy * (drawn.width / layout.value.width)
  if (y > view.top + 40 && y < view.bottom - 40) return
  const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const by = { top: y - (view.top + view.bottom) / 2, behavior: still ? 'auto' : 'smooth' }
  if (column) column.scrollBy(by)
  else window.scrollBy(by)
}
onMounted(reveal)
watch(() => [props.current, props.graph, walkAt.value], reveal, { flush: 'post' })
</script>

<template>
  <div>
    <UiButton v-if="toggle"
      :id="toggleId" size="sm" class="mb-2 aria-pressed:bg-ash aria-pressed:border-charcoal" :aria-pressed="detail" @click="detail = !detail">Chi tiết các bước tự động</UiButton>
    <div ref="frame" tabindex="0" role="group" :aria-label="label" :class="fit ? '' : 'max-h-screen'" class="overflow-auto rounded-card border border-ash bg-paper-soft">
      <svg :width="fit ? '100%' : layout.width" :height="fit ? undefined : layout.height" :viewBox="`0 0 ${layout.width} ${layout.height}`"
        :style="fit ? `max-width: ${layout.width}px` : undefined" :preserveAspectRatio="fit ? 'xMidYMin meet' : undefined" class="block" aria-hidden="true">
        <defs>
          <marker :id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" class="fill-fog" />
          </marker>
        </defs>
        <template v-for="e in layout.edges" :key="`${e.from}>${e.to}`">
          <polyline :points="e.points.map((p) => p.join(',')).join(' ')" fill="none" class="stroke-fog" stroke-width="1"
            :stroke-dasharray="e.back ? '4 4' : undefined" :marker-end="`url(#${arrow})`" />
          <text v-if="e.label" :x="e.labelAt[0]" :y="e.labelAt[1]" :text-anchor="e.labelAnchor" class="fill-steel text-small">{{ e.label }}</text>
        </template>
        <g v-for="n in layout.nodes" :key="n.id" class="transition-opacity" :class="faded(n) && 'opacity-35'">
          <title>{{ nodeLabel(n) }}</title>
          <template v-if="isGateway(n)">
            <polygon :points="diamond(n)" stroke-width="2" class="fill-amber-tint stroke-amber" />
            <text v-if="n.ask" :text-anchor="n.ask.anchor" class="fill-charcoal text-small">
              <tspan v-for="(line, i) in n.ask.lines" :key="i" :x="n.ask.x" :y="n.ask.y + LINE * i">{{ line }}</tspan>
            </text>
          </template>
          <template v-else>
            <rect :x="n.cx - n.w / 2" :y="n.cy - n.h / 2" :width="n.w" :height="n.h" :rx="n.kind.endsWith('Event') ? 32 : 8" stroke-width="2"
              :stroke-dasharray="dashed(n) ? '6 4' : undefined" :class="boxClass(n)" />
            <circle v-if="isCurrent(n) && !walking" :cx="n.cx + n.w / 2 - 12" :cy="n.cy - n.h / 2 + 12" r="4" class="fill-blue" />
            <g v-if="markOf(n)">
              <circle :cx="n.cx - n.w / 2 + 2" :cy="n.cy - n.h / 2 + 2" r="10" :class="markOf(n).state === 'here' ? 'fill-blue' : 'fill-green'" />
              <text :x="n.cx - n.w / 2 + 2" :y="n.cy - n.h / 2 + 6" text-anchor="middle" class="fill-canvas text-micro font-semibold">{{ markOf(n).order }}</text>
            </g>
            <text text-anchor="middle" class="fill-charcoal text-small">
              <tspan v-for="(row, i) in rows(n)" :key="i" :x="n.cx" :y="rowY(n, i, rows(n))" :class="row.small ? (tinted(n) ? 'fill-steel' : 'fill-fog') : undefined">{{ row.text }}</tspan>
            </text>
          </template>
        </g>
      </svg>
    </div>
    <p v-if="walking" class="sr-only" aria-live="polite">{{ shown >= walk.length ? `Chạy thử xong: đi qua ${marks.size} ô.` : '' }}</p>
    <ol class="sr-only">
      <li v-for="s in steps" :key="s.id">{{ nodeLabel(s) }}{{ s.id === current ? ': đang ở bước này' : '' }}{{ s.next.map((x) => `; ${next(x)}`).join('') }}</li>
    </ol>
  </div>
</template>
