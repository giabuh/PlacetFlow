<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The twin as a dagre-laid SVG (spec 10, C4). Shared by the explorer and the showcase. `readonly` (showcase): fitted, no
     pan, zoom or selection. `pulsing` is a Set of node keys that glow for a moment. Token classes only. -->
<script setup>
import { computed, ref, watch } from 'vue'
import { layoutGraph } from './layout.js'
import { nodeClasses, kindLabel } from './ban-sao.js'
import { createDrag } from './drag.js'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps({
  nodes: { type: Array, default: () => [] },
  edges: { type: Array, default: () => [] },
  selected: { type: String, default: null },
  pulsing: { type: Set, default: () => new Set() },
  readonly: Boolean,
})
const emit = defineEmits(['select'])

const laid = computed(() => layoutGraph(props.nodes, props.edges))
const byKey = computed(() => new Map(props.nodes.map((n) => [n.key, n])))
const items = computed(() => laid.value.nodes.map((p) => ({ ...p, node: byKey.value.get(p.key) })))
const path = (points) => points.map((p, i) => `${i ? 'L' : 'M'}${Math.round(p.x)} ${Math.round(p.y)}`).join(' ')
const short = (s) => (s.length > 22 ? `${s.slice(0, 21)}…` : s)

// View: zoom k around the centre, pan in drawing units.
const k = ref(1)
const pan = ref({ x: 0, y: 0 })
const W = computed(() => Math.max(laid.value.width, 1))
const H = computed(() => Math.max(laid.value.height, 1))
watch(H, (h, prev) => {
  if (!props.readonly && (!prev || prev <= 1) && h > 900) k.value = Math.min(3.2, h / 850)
}, { immediate: true })
watch(() => props.selected, (key) => {
  if (props.readonly || !key) return
  const n = laid.value.nodes.find((p) => p.key === key)
  if (!n) return
  const w = W.value / k.value
  const h = H.value / k.value
  const cx = n.x + n.w / 2
  const cy = n.y + n.h / 2
  const vx = W.value / 2 - pan.value.x
  const vy = H.value / 2 - pan.value.y
  if (Math.abs(cx - vx) > w * 0.35 || Math.abs(cy - vy) > h * 0.35) {
    pan.value = { x: W.value / 2 - cx, y: H.value / 2 - cy }
  }
})
const box = computed(() => {
  const w = W.value / k.value
  const h = H.value / k.value
  return `${(W.value - w) / 2 - pan.value.x} ${(H.value - h) / 2 - pan.value.y} ${w} ${h}`
})
const zoom = (f) => { k.value = Math.min(32, Math.max(0.25, k.value * f)) }
const fit = () => { k.value = 1; pan.value = { x: 0, y: 0 } }
function onWheel(e) {
  if (props.readonly || e.deltaY === 0) return
  e.preventDefault()
  zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2)
}
const drag = createDrag()
function down(e) {
  if (!props.readonly) drag.down(e.clientX, e.clientY, { ...pan.value })
}
function move(e) {
  const d = drag.move(e.clientX, e.clientY)
  if (!d) return
  const rect = e.currentTarget.getBoundingClientRect()
  const unit = Math.max(W.value / k.value / rect.width, H.value / k.value / rect.height)
  pan.value = { x: d.pan.x + d.dx * unit, y: d.pan.y + d.dy * unit }
}
// The click a drag ends with comes after pointerup: it is ignored, then the flag is cleared so the keyboard always selects.
const up = () => { drag.up(); setTimeout(drag.settle, 0) }
const click = (key) => { if (!props.readonly && !drag.moved) emit('select', key) }
const press = (key) => { if (!props.readonly) emit('select', key) }
const label = (n) => `${kindLabel(n.kind)}: ${n.label}`
</script>

<template>
  <div class="relative h-full min-h-80 w-full">
    <svg :viewBox="box" class="block size-full touch-none select-none" :class="readonly ? '' : 'cursor-grab'" role="group"
      :aria-label="`Bản sao số: ${nodes.length} mục`" @wheel="onWheel" @pointerdown="down" @pointermove="move" @pointerup="up" @pointerleave="up" @pointercancel="up">
      <path v-for="e in laid.edges" :key="`${e.src}|${e.dst}`" :d="path(e.points)" fill="none"
        :class="selected && (e.src === selected || e.dst === selected) ? 'stroke-blue stroke-2' : 'stroke-smoke stroke-1'" />
      <g v-for="i in items" :key="i.key" :class="readonly ? '' : 'cursor-pointer'" v-bind="readonly ? {} : { role: 'button', tabindex: 0, 'aria-label': label(i.node), 'aria-pressed': selected === i.key }"
        @click="click(i.key)" @keydown.enter.prevent="press(i.key)" @keydown.space.prevent="press(i.key)">
        <title>{{ i.node.label }}</title>
        <rect :x="i.x" :y="i.y" :width="i.w" :height="i.h" rx="8" :class="nodeClasses(i.node.kind, { selected: selected === i.key, pulsing: pulsing.has(i.key) })" />
        <text :x="i.x + 10" :y="i.y + i.h / 2 + 4" font-size="12" class="fill-charcoal">{{ short(i.node.label) }}</text>
        <text v-if="i.node.an > 0" :x="i.x + i.w" :y="i.y - 4" text-anchor="end" font-size="11" class="fill-steel">+{{ i.node.an }}</text>
      </g>
    </svg>
    <div v-if="!readonly" class="absolute right-2 bottom-2 flex gap-1.5">
      <UiButton size="sm" aria-label="Phóng to" @click="zoom(1.35)">+</UiButton>
      <UiButton size="sm" aria-label="Thu nhỏ" @click="zoom(1 / 1.35)">−</UiButton>
      <UiButton size="sm" @click="fit">Vừa khung</UiButton>
    </div>
  </div>
</template>
