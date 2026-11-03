<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A small SVG diagram of a process graph ({ start, nodes, edges }, the wire shape of the graph answer). `current` is the id
     of the step to mark and scroll to; `direction` is 'down' or 'right'. The frame scrolls inside itself, so the page never
     scrolls sideways, and a text list of the steps follows for screen readers. Layout lives in flow-layout.js. -->
<script setup>
import { computed, ref, onMounted, watch, useId } from 'vue'
import { layoutGraph, stepList, wrapLabel, scrollFor, nodeLabel } from './flow-layout.js'

const props = defineProps({
  graph: { type: Object, required: true },
  current: { type: String, default: null },
  direction: { type: String, default: 'down' },
  fit: { type: Boolean, default: false }, // scale to the frame's width, never past the drawing's own size
  label: { type: String, default: 'Sơ đồ các bước' },
})

const arrow = useId()
const frame = ref(null)
const layout = computed(() => layoutGraph(props.graph, { direction: props.direction }))
const steps = computed(() => stepList(props.graph, layout.value))
const LINE = 14

const isGateway = (n) => n.kind.endsWith('Gateway')
const isCurrent = (n) => n.id === props.current
const lines = (n) => (n.kind === 'boundaryEvent' ? ['◷', 'Hết giờ'] : wrapLabel(nodeLabel(n)))
const lineY = (n, i, all) => n.cy + (i - (all.length - 1) / 2) * LINE + 4
const dashed = (n) => n.kind === 'serviceTask' || n.kind === 'boundaryEvent'
const boxClass = (n) => (isCurrent(n) ? 'fill-blue-tint stroke-blue' : n.review ? 'fill-canvas stroke-charcoal' : 'fill-canvas stroke-smoke')
const diamond = (n) => `${n.cx},${n.cy - 24} ${n.cx + 24},${n.cy} ${n.cx},${n.cy + 24} ${n.cx - 24},${n.cy}`

// Not scrollIntoView: that also scrolls the page around the frame.
function reveal() {
  const box = frame.value
  const at = box && props.current ? scrollFor(layout.value, props.current, box.clientWidth, box.clientHeight) : null
  if (at) box.scrollTo(at)
}
onMounted(reveal)
watch(() => [props.current, props.graph], reveal, { flush: 'post' })
</script>

<template>
  <div>
    <div ref="frame" tabindex="0" role="group" :aria-label="label" :class="fit ? '' : 'max-h-screen'" class="overflow-auto rounded-card border border-ash bg-paper-soft">
      <svg :width="fit ? '100%' : layout.width" :height="fit ? undefined : layout.height" :viewBox="`0 0 ${layout.width} ${layout.height}`"
        :style="fit ? `max-width: ${layout.width}px` : undefined" :preserveAspectRatio="fit ? 'xMidYMin meet' : undefined" class="block" aria-hidden="true">
        <defs>
          <marker :id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M 0 0 L 10 5 L 0 10 z" class="fill-fog" />
          </marker>
        </defs>
        <polyline v-for="e in layout.edges" :key="`${e.from}>${e.to}`" :points="e.points.map((p) => p.join(',')).join(' ')" fill="none"
          class="stroke-fog" stroke-width="1" :stroke-dasharray="e.back ? '4 4' : undefined" :marker-end="`url(#${arrow})`" />
        <g v-for="n in layout.nodes" :key="n.id">
          <title>{{ nodeLabel(n) }}</title>
          <polygon v-if="isGateway(n)" :points="diamond(n)" stroke-width="2" class="fill-canvas stroke-smoke" />
          <template v-else>
            <rect :x="n.cx - n.w / 2" :y="n.cy - n.h / 2" :width="n.w" :height="n.h" :rx="n.kind.endsWith('Event') ? 32 : 8" stroke-width="2"
              :stroke-dasharray="dashed(n) ? '6 4' : undefined" :class="boxClass(n)" />
            <circle v-if="isCurrent(n)" :cx="n.cx + n.w / 2 - 12" :cy="n.cy - n.h / 2 + 12" r="4" class="fill-blue" />
            <text text-anchor="middle" class="fill-charcoal text-small">
              <tspan v-for="(line, i) in lines(n)" :key="i" :x="n.cx" :y="lineY(n, i, lines(n))">{{ line }}</tspan>
            </text>
          </template>
        </g>
      </svg>
    </div>
    <ol class="sr-only">
      <li v-for="s in steps" :key="s.id">{{ nodeLabel(s) }}{{ s.id === current ? ': đang ở bước này' : '' }}{{ s.next.length ? `; tiếp theo: ${s.next.map(nodeLabel).join(', ')}` : '' }}</li>
    </ol>
  </div>
</template>
