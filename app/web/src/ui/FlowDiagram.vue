<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A small SVG diagram of a process graph ({ start, nodes, edges }, the wire shape of the graph answer). `current` is the id
     of the step to mark and scroll to; `direction` is 'down' or 'right'. The frame scrolls inside itself, so the page never
     scrolls sideways, and a text list of the steps follows for screen readers. `toggle` adds the button that shows the automatic
     steps one by one (otherwise they are always shown). Reduction lives in flow-simplify.js, layout in flow-layout.js. -->
<script setup>
import { computed, ref, onMounted, watch, useId } from 'vue'
import UiButton from './UiButton.vue'
import { simplifyGraph } from './flow-simplify.js'
import { layoutGraph, stepList, wrapLabel, scrollFor, nodeLabel } from './flow-layout.js'

const props = defineProps({
  graph: { type: Object, required: true },
  current: { type: String, default: null },
  direction: { type: String, default: 'down' },
  fit: { type: Boolean, default: false }, // scale to the frame's width, never past the drawing's own size
  toggle: { type: Boolean, default: false }, // offer the button that splits grouped automatic steps
  label: { type: String, default: 'Sơ đồ các bước' },
})

const arrow = useId()
const toggleId = useId()
const frame = ref(null)
const detail = ref(false)
const simple = computed(() => simplifyGraph(props.graph, { detail: props.toggle ? detail.value : true }))
const layout = computed(() => layoutGraph(simple.value.graph, { direction: props.direction }))
const steps = computed(() => stepList(simple.value.graph, layout.value))
const current = computed(() => (props.current ? simple.value.resolve(props.current) : null))
const LINE = 14

const isGateway = (n) => n.kind.endsWith('Gateway')
const isCurrent = (n) => current.value !== null && (n.ref ?? n.id) === current.value
// The server's builder names a rejected flow this; ends reached by it are rejections, any other end is an approval.
const REJECT_LABEL = 'Từ chối'
const rejected = computed(() => {
  const ref = new Map(layout.value.nodes.map((n) => [n.id, n.ref ?? n.id]))
  return new Set(layout.value.edges.filter((e) => e.label === REJECT_LABEL).map((e) => ref.get(e.to)))
})
// A box says its name, then (small) the members of a group and the timer.
const rows = (n) => [
  ...(n.kind === 'boundaryEvent' ? ['◷', 'Hết giờ'] : wrapLabel(nodeLabel(n))).map((text) => ({ text })),
  ...(n.memberNames ? wrapLabel(n.memberNames.join(' · '), 17, 1).map((text) => ({ text, small: true })) : []),
  ...(n.timer ? [{ text: `◷ ${n.timer}`, small: true }] : []),
]
const rowY = (n, i, all) => n.cy + (i - (all.length - 1) / 2) * LINE + 4
const tinted = (n) => isCurrent(n) || n.kind === 'endEvent'
const dashed = (n) => n.kind === 'serviceTask' || n.kind === 'group' || n.kind === 'boundaryEvent'
const boxClass = (n) => {
  if (isCurrent(n)) return 'fill-blue-tint stroke-blue'
  if (n.kind === 'endEvent') return rejected.value.has(n.ref ?? n.id) ? 'fill-red-tint stroke-red' : 'fill-green-tint stroke-green'
  return n.review ? 'fill-canvas stroke-charcoal' : 'fill-canvas stroke-smoke'
}
const diamond = (n) => `${n.cx},${n.cy - 24} ${n.cx + 24},${n.cy} ${n.cx},${n.cy + 24} ${n.cx - 24},${n.cy}`
// flow-layout.js puts a label beside a vertical segment this far off it, and this far along it.
const LABEL_SIDE = 6
const LABEL_ALONG = 14
// labelAt is only an anchor: a label left of a vertical segment ends at it.
const labelEnd = (e) => e.points.slice(1).some((q, i) => {
  const p = e.points[i]
  return p[0] === q[0] && p[0] - LABEL_SIDE === e.labelAt[0] && p[1] + LABEL_ALONG * Math.sign(q[1] - p[1]) === e.labelAt[1]
})
const next = (s) => (s.label ? `${s.label}: tiếp theo ${nodeLabel(s)}` : `tiếp theo ${nodeLabel(s)}`)

// Not scrollIntoView: that also scrolls the page around the frame.
function reveal() {
  const box = frame.value
  const at = box && current.value ? scrollFor(layout.value, current.value, box.clientWidth, box.clientHeight) : null
  if (at) box.scrollTo(at)
}
onMounted(reveal)
watch(() => [props.current, props.graph], reveal, { flush: 'post' })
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
          <text v-if="e.label" :x="e.labelAt[0]" :y="e.labelAt[1]" :text-anchor="labelEnd(e) ? 'end' : 'start'" class="fill-steel text-small">{{ e.label }}</text>
        </template>
        <g v-for="n in layout.nodes" :key="n.id">
          <title>{{ nodeLabel(n) }}</title>
          <template v-if="isGateway(n)">
            <polygon :points="diamond(n)" stroke-width="2" class="fill-canvas stroke-smoke" />
            <text v-if="n.name" :x="direction === 'down' ? n.cx + 32 : n.cx" :y="direction === 'down' ? n.cy + 4 : n.cy - 32" :text-anchor="direction === 'down' ? 'start' : 'middle'" class="fill-charcoal text-small">{{ wrapLabel(n.name, 17, 1)[0] }}</text>
          </template>
          <template v-else>
            <rect :x="n.cx - n.w / 2" :y="n.cy - n.h / 2" :width="n.w" :height="n.h" :rx="n.kind.endsWith('Event') ? 32 : 8" stroke-width="2"
              :stroke-dasharray="dashed(n) ? '6 4' : undefined" :class="boxClass(n)" />
            <circle v-if="isCurrent(n)" :cx="n.cx + n.w / 2 - 12" :cy="n.cy - n.h / 2 + 12" r="4" class="fill-blue" />
            <text text-anchor="middle" class="fill-charcoal text-small">
              <tspan v-for="(row, i) in rows(n)" :key="i" :x="n.cx" :y="rowY(n, i, rows(n))" :class="row.small ? (tinted(n) ? 'fill-steel' : 'fill-fog') : undefined">{{ row.text }}</tspan>
            </text>
          </template>
        </g>
      </svg>
    </div>
    <ol class="sr-only">
      <li v-for="s in steps" :key="s.id">{{ nodeLabel(s) }}{{ (s.ref ?? s.id) === current ? ': đang ở bước này' : '' }}{{ s.next.map((x) => `; ${next(x)}`).join('') }}</li>
    </ol>
  </div>
</template>
