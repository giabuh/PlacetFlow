<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The twin as a Neo4j-style circular graph (spec 10, C4). Shared by the explorer and the showcase. `readonly` (showcase):
     fitted, no pan, zoom, hover, drag or selection. `pulsing` is a Set of node keys that glow for a moment. Token classes only. -->
<script setup>
import { computed, ref, watch } from 'vue'
import { layoutRadial, circleEdge } from './layout.js'
import { nodeClasses, kindLabel, edgeLabel, groupOf } from './ban-sao.js'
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

const laid = computed(() => layoutRadial(props.nodes, props.edges))
const byKey = computed(() => new Map(props.nodes.map((n) => [n.key, n])))
// User-dragged node positions: { [key]: { cx, cy } }. Cleared on "Vừa khung" or when the node set resets.
const customPos = ref({})

const items = computed(() => laid.value.nodes.map((p) => {
  const moved = customPos.value[p.key]
  const cx = moved ? moved.cx : p.cx
  const cy = moved ? moved.cy : p.cy
  const node = byKey.value.get(p.key)
  return {
    ...p,
    cx,
    cy,
    x: cx - p.r,
    y: cy - p.r,
    node,
    group: groupOf(node.kind),
  }
}))
const itemByKey = computed(() => new Map(items.value.map((i) => [i.key, i])))
const liveEdges = computed(() => laid.value.edges.map((e) => {
  const s = itemByKey.value.get(e.src)
  const d = itemByKey.value.get(e.dst)
  if (!s || !d) return e
  const ce = circleEdge(s, d, e.kind)
  return { ...ce, relLabel: e.kind ? edgeLabel(e.kind) : '' }
}))

// About 7.5 px a character at 14 px: 24 fit the caption pill below a circle.
const LABEL_CHARS = 24
const short = (s) => (s.length > LABEL_CHARS ? `${s.slice(0, LABEL_CHARS - 1)}…` : s)

// View: zoom k around the centre, pan in drawing units.
const k = ref(1)
const pan = ref({ x: 0, y: 0 })
const W = computed(() => Math.max(laid.value.width, 1))
const H = computed(() => Math.max(laid.value.height, 1))
const shape = computed(() => `${laid.value.width}x${laid.value.height}|${laid.value.nodes.map((n) => n.key).join(',')}`)
watch([shape, () => props.selected], ([s, key], [before]) => {
  if (s !== before) { k.value = 1; pan.value = { x: 0, y: 0 }; return }
  if (props.readonly || !key || k.value <= 1) return
  const n = itemByKey.value.get(key)
  if (!n) return
  const w = W.value / k.value
  const h = H.value / k.value
  const vx = W.value / 2 - pan.value.x
  const vy = H.value / 2 - pan.value.y
  if (Math.abs(n.cx - vx) > w * 0.35 || Math.abs(n.cy - vy) > h * 0.35) pan.value = { x: W.value / 2 - n.cx, y: H.value / 2 - n.cy }
}, { immediate: true })
const box = computed(() => {
  const w = W.value / k.value
  const h = H.value / k.value
  return `${(W.value - w) / 2 - pan.value.x} ${(H.value - h) / 2 - pan.value.y} ${w} ${h}`
})
const zoom = (f) => { k.value = Math.min(32, Math.max(0.25, k.value * f)) }
const fit = () => { k.value = 1; pan.value = { x: 0, y: 0 }; customPos.value = {} }
function onWheel(e) {
  if (props.readonly || e.deltaY === 0) return
  e.preventDefault()
  zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2)
}

const drag = createDrag()
const draggingNodeKey = ref(null)
function downCanvas(e) {
  if (props.readonly) return
  draggingNodeKey.value = null
  drag.down(e.clientX, e.clientY, { ...pan.value })
}
function downNode(item, e) {
  if (props.readonly) return
  draggingNodeKey.value = item.key
  drag.down(e.clientX, e.clientY, { cx: item.cx, cy: item.cy })
}
function move(e) {
  const d = drag.move(e.clientX, e.clientY)
  if (!d) return
  const rect = e.currentTarget.getBoundingClientRect()
  const unit = Math.max(W.value / k.value / Math.max(rect.width, 1), H.value / k.value / Math.max(rect.height, 1))
  if (draggingNodeKey.value) {
    customPos.value = {
      ...customPos.value,
      [draggingNodeKey.value]: {
        cx: Math.round((d.pan.cx + d.dx * unit) * 10) / 10,
        cy: Math.round((d.pan.cy + d.dy * unit) * 10) / 10,
      },
    }
  } else {
    pan.value = { x: d.pan.x + d.dx * unit, y: d.pan.y + d.dy * unit }
  }
}
// The click a drag ends with comes after pointerup: it is ignored, then the flag is cleared so the keyboard always selects.
const up = () => {
  draggingNodeKey.value = null
  drag.up()
  setTimeout(drag.settle, 0)
}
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
const arrowClass = (e) => {
  if (!focus.value) return 'fill-smoke'
  return e.src === focusKey.value || e.dst === focusKey.value ? 'fill-blue' : 'fill-smoke opacity-30'
}
const edgeLabelShown = (e) => {
  if (!e.relLabel) return false
  if (focusKey.value) return e.src === focusKey.value || e.dst === focusKey.value
  return items.value.length <= 24
}
</script>

<template>
  <div class="relative h-full min-h-80 w-full">
    <svg :viewBox="box" class="block size-full touch-none select-none" :class="readonly ? '' : 'cursor-grab'" role="group"
      :aria-label="`Bản sao số: ${nodes.length} mục`" @wheel="onWheel" @pointerdown="downCanvas" @pointermove="move" @pointerup="up" @pointerleave="up" @pointercancel="up">
      <g v-for="e in liveEdges" :key="`${e.src}|${e.dst}`">
        <path :d="e.d" fill="none" :class="edgeClass(e)" />
        <polygon :points="e.arrow" :class="arrowClass(e)" />
        <g v-if="edgeLabelShown(e)">
          <rect :x="e.mx - 34" :y="e.my - 9" width="68" height="17" rx="8" stroke-width="1" class="fill-canvas stroke-ash" />
          <text :x="e.mx" :y="e.my + 3" text-anchor="middle" font-size="10" class="fill-fog">{{ e.relLabel }}</text>
        </g>
      </g>
      <g v-for="i in items" :key="i.key" :class="[readonly ? '' : 'cursor-pointer', faded(i.key) ? 'opacity-30 focus-visible:opacity-100' : '']"
        v-bind="readonly ? {} : { role: 'button', tabindex: 0, 'aria-label': label(i.node), 'aria-pressed': selected === i.key }"
        @pointerdown.stop="downNode(i, $event)" @click="click(i.key)" @keydown.enter.prevent="press(i.key)" @keydown.space.prevent="press(i.key)"
        @pointerenter="hover(i.key)" @pointerleave="hover(null)">
        <title>{{ i.node.label }}</title>
        <circle :cx="i.cx" :cy="i.cy" :r="i.r" :class="nodeClasses(i.node.kind, { selected: selected === i.key, pulsing: pulsing.has(i.key) })" />
        <circle :cx="i.cx" :cy="i.cy - 11" r="4.5" :class="i.group.bar" />
        <text :x="i.cx" :y="i.cy + 6" text-anchor="middle" font-size="11" font-weight="600" class="fill-steel">{{ kindLabel(i.node.kind) }}</text>
        <rect :x="i.cx - 84" :y="i.cy + i.r + 5" width="168" height="22" rx="11" stroke-width="1" class="fill-canvas stroke-ash" />
        <text :x="i.cx" :y="i.cy + i.r + 20" text-anchor="middle" font-size="12" font-weight="500" class="fill-charcoal">{{ short(i.node.label) }}</text>
        <template v-if="i.node.an > 0">
          <circle :cx="Math.round(i.cx + i.r * 0.72)" :cy="Math.round(i.cy - i.r * 0.72)" r="12" stroke-width="1.5" class="fill-canvas stroke-smoke" />
          <text :x="Math.round(i.cx + i.r * 0.72)" :y="Math.round(i.cy - i.r * 0.72) + 4" text-anchor="middle" font-size="11" font-weight="600" class="fill-steel">+{{ i.node.an }}</text>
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
