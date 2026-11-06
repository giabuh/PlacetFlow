<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The twin as a dagre-laid SVG (spec 10, C4). Shared by the explorer and the showcase. `readonly` (showcase): fitted, no
     pan, zoom or selection. `pulsing` is a Set of node keys that glow for a moment. Token classes only. -->
<script setup>
import { computed, ref } from 'vue'
import { layoutGraph } from './layout.js'
import { groupOf, kindLabel } from './ban-sao.js'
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
const box = computed(() => {
  const w = W.value / k.value
  const h = H.value / k.value
  return `${(W.value - w) / 2 - pan.value.x} ${(H.value - h) / 2 - pan.value.y} ${w} ${h}`
})
const zoom = (f) => { k.value = Math.min(4, Math.max(0.25, k.value * f)) }
const fit = () => { k.value = 1; pan.value = { x: 0, y: 0 } }
function onWheel(e) {
  if (props.readonly) return
  e.preventDefault()
  zoom(e.deltaY < 0 ? 1.15 : 1 / 1.15)
}
let drag = null
let moved = false
function down(e) {
  if (props.readonly) return
  drag = { x: e.clientX, y: e.clientY, pan: { ...pan.value } }
  moved = false
}
function move(e) {
  if (!drag) return
  const rect = e.currentTarget.getBoundingClientRect()
  const unit = Math.max(W.value / k.value / rect.width, H.value / k.value / rect.height)
  const dx = e.clientX - drag.x
  const dy = e.clientY - drag.y
  if (Math.abs(dx) + Math.abs(dy) > 4) moved = true
  if (moved) pan.value = { x: drag.pan.x + dx * unit, y: drag.pan.y + dy * unit }
}
const up = () => { drag = null }
const pick = (key) => { if (!props.readonly && !moved) emit('select', key) }
const label = (n) => `${kindLabel(n.kind)}: ${n.label}`
const nodeClass = (n) => [groupOf(n.kind).classes, props.selected === n.key ? 'stroke-charcoal' : '', props.pulsing.has(n.key) ? 'animate-pulse motion-reduce:animate-none stroke-red' : '']
</script>

<template>
  <div class="relative h-full min-h-80 w-full">
    <svg :viewBox="box" class="block size-full touch-none select-none" :class="readonly ? '' : 'cursor-grab'" role="group"
      :aria-label="`Bản sao số: ${nodes.length} mục`" @wheel="onWheel" @pointerdown="down" @pointermove="move" @pointerup="up" @pointerleave="up">
      <path v-for="e in laid.edges" :key="`${e.src}|${e.dst}`" :d="path(e.points)" fill="none"
        :stroke-width="selected && (e.src === selected || e.dst === selected) ? 2 : 1"
        :class="selected && (e.src === selected || e.dst === selected) ? 'stroke-blue' : 'stroke-smoke'" />
      <g v-for="i in items" :key="i.key" :class="readonly ? '' : 'cursor-pointer'" v-bind="readonly ? {} : { role: 'button', tabindex: 0, 'aria-label': label(i.node), 'aria-pressed': selected === i.key }"
        @click="pick(i.key)" @keydown.enter.prevent="pick(i.key)" @keydown.space.prevent="pick(i.key)">
        <title>{{ i.node.label }}</title>
        <rect :x="i.x" :y="i.y" :width="i.w" :height="i.h" rx="8" :stroke-width="selected === i.key ? 3 : 1.5" :class="nodeClass(i.node)" />
        <text :x="i.x + 10" :y="i.y + i.h / 2 + 4" font-size="12" class="fill-charcoal">{{ short(i.node.label) }}</text>
        <text v-if="i.node.an > 0" :x="i.x + i.w" :y="i.y - 4" text-anchor="end" font-size="11" class="fill-steel">+{{ i.node.an }}</text>
      </g>
    </svg>
    <div v-if="!readonly" class="absolute right-2 bottom-2 flex gap-1.5">
      <UiButton size="sm" aria-label="Phóng to" @click="zoom(1.25)">+</UiButton>
      <UiButton size="sm" aria-label="Thu nhỏ" @click="zoom(0.8)">−</UiButton>
      <UiButton size="sm" @click="fit">Vừa khung</UiButton>
    </div>
  </div>
</template>
