<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A small SVG diagram of a process graph ({ start, nodes, edges }, the wire shape of the graph answer). `current` is the id
     of the step to mark and scroll to; `direction` is 'down' or 'right'. The frame scrolls inside itself, so the page never
     scrolls sideways, and a text list of the steps follows for screen readers. `toggle` adds the button that shows the automatic
     steps one by one (otherwise they are always shown). Reduction lives in flow-simplify.ts, layout in
     flow-layout.ts. -->
<script setup lang="ts">
import { computed, ref, onMounted, watch, useId, inject, type PropType } from 'vue'
import UiButton from './UiButton.vue'
import { simplifyGraph, type FlowGraph } from './flow-simplify.ts'
import { layoutGraph, stepList, wrapLabel, scrollFor, nodeLabel, NAME_CHARS, type FlowDirection, type LayoutNode, type StepListNext } from './flow-layout.ts'

const props = defineProps({
  graph: { type: Object as PropType<FlowGraph>, required: true },
  current: { type: String as PropType<string | null>, default: null },
  direction: { type: String as PropType<FlowDirection>, default: 'down' },
  fit: { type: Boolean, default: false }, // scale to the frame's width, never past the drawing's own size
  toggle: { type: Boolean, default: false }, // offer the button that splits grouped automatic steps
  label: { type: String, default: 'Sơ đồ các bước' },
})

// Canvas.vue provides true: the process canvas keeps its old look.
const legacy = inject('legacyTheme', false)
const arrow = useId()
const toggleId = useId()
const frame = ref<HTMLElement | null>(null)
const detail = ref(false)
const simple = computed(() => simplifyGraph(props.graph, { detail: props.toggle ? detail.value : true }))
const layout = computed(() => layoutGraph(simple.value.graph, { direction: props.direction }))
const steps = computed(() => stepList(simple.value.graph, layout.value))
const current = computed(() => (props.current ? simple.value.resolve(props.current) : null))
const LINE = 14

type BoxRow = { text: string; small?: boolean }

const isGateway = (n: LayoutNode) => n.kind.endsWith('Gateway')
const isCurrent = (n: LayoutNode) => current.value !== null && (n.ref ?? n.id) === current.value
// The server's builder names a rejected flow this; ends reached by it are rejections, any other end is an approval.
const REJECT_LABEL = 'Từ chối'
const rejected = computed(() => {
  const ref = new Map(layout.value.nodes.map((n) => [n.id, n.ref ?? n.id]))
  const named = layout.value.nodes.filter((n) => n.kind === 'endEvent' && n.name === REJECT_LABEL).map((n) => n.ref ?? n.id)
  return new Set([...layout.value.edges.filter((e) => e.tag === REJECT_LABEL).map((e) => ref.get(e.to)), ...named])
})
// A box says its name, then (small) the members of a group and the timer.
const rows = (n: LayoutNode): BoxRow[] => [
  ...(n.kind === 'boundaryEvent' ? ['◷', 'Hết giờ'] : wrapLabel(nodeLabel(n), NAME_CHARS, Math.max(2, 4 - (!!n.memberNames as unknown as number) - (!!n.timer as unknown as number)))).map((text) => ({ text })),
  ...(n.memberNames ? wrapLabel(n.memberNames.join(' · '), NAME_CHARS, 1).map((text) => ({ text, small: true })) : []),
  ...(n.timer ? [{ text: `◷ ${n.timer}`, small: true }] : []),
]
const rowY = (n: LayoutNode, i: number, all: BoxRow[]) => n.cy + (i - (all.length - 1) / 2) * LINE + 4
const tinted = (n: LayoutNode) => isCurrent(n) || n.kind === 'endEvent'
const dashed = (n: LayoutNode) => n.kind === 'serviceTask' || n.kind === 'group' || n.kind === 'boundaryEvent'
const boxClass = (n: LayoutNode) => {
  if (isCurrent(n)) return 'fill-blue-tint stroke-blue'
  if (n.kind === 'endEvent') return rejected.value.has(n.ref ?? n.id) ? 'fill-red-tint stroke-red' : 'fill-green-tint stroke-green'
  return n.review ? 'fill-canvas stroke-charcoal' : legacy ? 'fill-canvas stroke-smoke' : 'fill-canvas stroke-card-border'
}
const diamond = (n: LayoutNode) => `${n.cx},${n.cy - 24} ${n.cx + 24},${n.cy} ${n.cx},${n.cy + 24} ${n.cx - 24},${n.cy}`
const next = (s: StepListNext) => (s.label ? `${s.label}: tiếp theo ${nodeLabel(s)}` : `tiếp theo ${nodeLabel(s)}`)

// Not scrollIntoView: that also scrolls the page around the frame.
function reveal() {
  const box = frame.value
  const target = current.value
  const at = box && target ? scrollFor(layout.value, target, box.clientWidth, box.clientHeight) : null
  if (at) box!.scrollTo(at)
}
onMounted(reveal)
watch(() => [props.current, props.graph], reveal, { flush: 'post' })
</script>

<template>
  <div>
    <UiButton v-if="toggle"
      :id="toggleId" size="sm" class="mb-2 aria-pressed:bg-ash aria-pressed:border-charcoal" :aria-pressed="detail" @click="detail = !detail">Chi tiết các bước tự động</UiButton>
    <div ref="frame" tabindex="0" role="group" :aria-label="label" :class="[fit ? '' : 'max-h-screen', 'overflow-auto rounded-card', legacy ? 'border border-ash bg-paper-soft' : 'border-2 border-card-border bg-paper']">
      <svg :width="fit ? '100%' : layout.width" :height="fit ? undefined : layout.height" :viewBox="`0 0 ${layout.width} ${layout.height}`"
        :style="fit ? `max-width: ${layout.width}px` : undefined" :preserveAspectRatio="fit ? 'xMidYMin meet' : undefined" class="block" aria-hidden="true">
        <defs>
          <marker :id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" :class="legacy ? 'fill-fog' : 'fill-smoke'" />
          </marker>
        </defs>
        <template v-for="e in layout.edges" :key="`${e.from}>${e.to}`">
          <polyline :points="e.points.map((p) => p.join(',')).join(' ')" fill="none" :class="legacy ? 'stroke-fog' : 'stroke-smoke'" stroke-width="1"
            :stroke-dasharray="e.back ? '4 4' : undefined" :marker-end="`url(#${arrow})`" />
          <text v-if="e.label" :x="e.labelAt[0]" :y="e.labelAt[1]" :text-anchor="e.labelAnchor" class="fill-steel text-small">{{ e.label }}</text>
        </template>
        <g v-for="n in layout.nodes" :key="n.id">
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
            <circle v-if="isCurrent(n)" :cx="n.cx + n.w / 2 - 12" :cy="n.cy - n.h / 2 + 12" r="4" class="fill-blue" />
            <text text-anchor="middle" class="fill-charcoal text-small">
              <tspan v-for="(row, i) in rows(n)" :key="i" :x="n.cx" :y="rowY(n, i, rows(n))" :class="row.small ? (tinted(n) ? 'fill-steel' : 'fill-fog') : undefined">{{ row.text }}</tspan>
            </text>
          </template>
        </g>
      </svg>
    </div>
    <ol class="sr-only">
      <li v-for="s in steps" :key="s.id">{{ nodeLabel(s) }}{{ s.id === current ? ': đang ở bước này' : '' }}{{ s.next.map((x) => `; ${next(x)}`).join('') }}</li>
    </ol>
  </div>
</template>
