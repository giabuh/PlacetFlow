<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The twin as a dagre-laid SVG (spec 10, C4). Shared by the explorer and the showcase. `readonly` (showcase): fitted, no
     pan, zoom, hover or selection. `pulsing` is a Set of node keys that glow for a moment. Token classes only. The drawing
     folds crowded ranks into columns to fill its frame, fits itself whenever what is drawn changes, and while a node is hovered
     or selected keeps it and its neighbours clear and fades the rest. -->
<script setup>
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { layoutFitting } from './layout.js'
import { nodeClasses, kindLabel, groupOf } from './ban-sao.js'
import { focusSet } from '../../ui/graph-draw.js'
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

// The frame's shape, measured once mounted (16:9 until then and on the server), to one decimal so a resize relays out rarely.
const frame = ref(null)
const aspect = ref(16 / 9)
let observer = null
onMounted(() => {
  if (typeof ResizeObserver === 'undefined' || !frame.value) return
  observer = new ResizeObserver(([entry]) => {
    const { width, height } = entry.contentRect
    if (width > 0 && height > 0) aspect.value = Math.round((width / height) * 10) / 10
  })
  observer.observe(frame.value)
})
onBeforeUnmount(() => observer?.disconnect())

const laid = computed(() => layoutFitting(props.nodes, props.edges, aspect.value))
const byKey = computed(() => new Map(props.nodes.map((n) => [n.key, n])))
const items = computed(() => laid.value.nodes.map((p) => ({ ...p, node: byKey.value.get(p.key), group: groupOf(byKey.value.get(p.key).kind) })))
// About 7.5 px a character at 14 px: 24 fit the 200 px node beside its strip.
const LABEL_CHARS = 24
const short = (s) => (s.length > LABEL_CHARS ? `${s.slice(0, LABEL_CHARS - 1)}…` : s)

// View: zoom k around the centre, pan in drawing units.
const k = ref(1)
const pan = ref({ x: 0, y: 0 })
const W = computed(() => Math.max(laid.value.width, 1))
const H = computed(() => Math.max(laid.value.height, 1))
// What is drawn, as text: the parent passes new arrays on every selection, and only a different drawing is refitted.
const shape = computed(() => `${laid.value.width}x${laid.value.height}|${laid.value.nodes.map((n) => n.key).join(',')}`)
// A new drawing is fitted to the frame, where every node shows. Zoomed in, a selected node far from the middle of the view
// is brought to it.
watch([shape, () => props.selected], ([s, key], [before]) => {
  if (s !== before) { k.value = 1; pan.value = { x: 0, y: 0 }; return }
  if (props.readonly || !key || k.value <= 1) return
  const n = laid.value.nodes.find((p) => p.key === key)
  if (!n) return
  const w = W.value / k.value
  const h = H.value / k.value
  const cx = n.x + n.w / 2
  const cy = n.y + n.h / 2
  const vx = W.value / 2 - pan.value.x
  const vy = H.value / 2 - pan.value.y
  if (Math.abs(cx - vx) > w * 0.35 || Math.abs(cy - vy) > h * 0.35) pan.value = { x: W.value / 2 - cx, y: H.value / 2 - cy }
}, { immediate: true })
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

// Focus: the hovered node, else the selected one, if it is drawn.
const hovered = ref(null)
const hover = (key) => { if (!props.readonly) hovered.value = key }
const focusKey = computed(() => [hovered.value, props.selected].find((key) => key && byKey.value.has(key)) ?? null)
const focus = computed(() => focusSet(laid.value.edges, focusKey.value))
const faded = (key) => !!focus.value && !focus.value.has(key)
const edgeClass = (e) => {
  if (!focus.value) return 'stroke-smoke stroke-1'
  return e.src === focusKey.value || e.dst === focusKey.value ? 'stroke-blue stroke-2' : 'stroke-smoke stroke-1 opacity-30'
}
</script>

<template>
  <div ref="frame" class="relative h-full min-h-80 w-full">
    <svg :viewBox="box" class="block size-full touch-none select-none" :class="readonly ? '' : 'cursor-grab'" role="group"
      :aria-label="`Bản sao số: ${nodes.length} mục`" @wheel="onWheel" @pointerdown="down" @pointermove="move" @pointerup="up" @pointerleave="up" @pointercancel="up">
      <path v-for="e in laid.edges" :key="`${e.src}|${e.dst}`" :d="e.d" fill="none" :class="edgeClass(e)" />
      <g v-for="i in items" :key="i.key" :class="[readonly ? '' : 'cursor-pointer', faded(i.key) ? 'opacity-30 focus-visible:opacity-100' : '']"
        v-bind="readonly ? {} : { role: 'button', tabindex: 0, 'aria-label': label(i.node), 'aria-pressed': selected === i.key }"
        @click="click(i.key)" @keydown.enter.prevent="press(i.key)" @keydown.space.prevent="press(i.key)" @pointerenter="hover(i.key)" @pointerleave="hover(null)">
        <title>{{ i.node.label }}</title>
        <rect :x="i.x" :y="i.y" :width="i.w" :height="i.h" rx="10" :class="nodeClasses(i.node.kind, { selected: selected === i.key, pulsing: pulsing.has(i.key) })" />
        <rect :x="i.x + 6" :y="i.y + 10" width="4" :height="i.h - 20" rx="2" :class="i.group.bar" />
        <text :x="i.x + 18" :y="i.y + 20" font-size="11" class="fill-steel">{{ kindLabel(i.node.kind) }}</text>
        <text :x="i.x + 18" :y="i.y + 39" font-size="14" font-weight="500" class="fill-charcoal">{{ short(i.node.label) }}</text>
        <template v-if="i.node.an > 0">
          <rect :x="i.x + i.w - 32" :y="i.y - 9" width="36" height="18" rx="9" stroke-width="1" class="fill-canvas stroke-smoke" />
          <text :x="i.x + i.w - 14" :y="i.y + 4" text-anchor="middle" font-size="11" class="fill-steel">+{{ i.node.an }}</text>
        </template>
      </g>
    </svg>
    <div v-if="!readonly" class="absolute right-2 bottom-2 flex gap-1.5">
      <UiButton size="sm" aria-label="Phóng to" @click="zoom(1.35)">+</UiButton>
      <UiButton size="sm" aria-label="Thu nhỏ" @click="zoom(1 / 1.35)">−</UiButton>
      <UiButton size="sm" @click="fit">Vừa khung</UiButton>
    </div>
  </div>
</template>
