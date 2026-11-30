<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The twin as a Neo4j-style circular graph with spring motion (spec 10, C4). Shared by the explorer and the showcase.
     `readonly` (showcase): fitted, no pan, zoom, hover, drag or selection. `pulsing` is a Set of node keys that glow. -->
<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount, type PropType } from 'vue'
import { layoutRadial, circleEdge, LINK_DIST, type RadialEdge } from './layout.ts'
import { nodeClasses, kindLabel, edgeLabel, groupOf, type TwinEdge } from './ban-sao.ts'
import { focusSet } from '../../ui/graph-draw.ts'
import { createDrag } from './drag.ts'
import UiButton from '../../ui/UiButton.vue'

type GraphViewNode = { key: string; kind: string; label: string; an?: number }
type LivePos = { cx: number; cy: number; vx?: number; vy?: number; pinned: boolean }
type LiveEdge = RadialEdge & { relLabel: string }

const props = defineProps({
  nodes: { type: Array as PropType<GraphViewNode[]>, default: () => [] },
  edges: { type: Array as PropType<TwinEdge[]>, default: () => [] },
  selected: { type: String as PropType<string | null>, default: null },
  pulsing: { type: Set as PropType<Set<string>>, default: () => new Set<string>() },
  readonly: Boolean,
})
const emit = defineEmits(['select'])

const laid = computed(() => layoutRadial(props.nodes, props.edges))
const byKey = computed(() => new Map(props.nodes.map((n) => [n.key, n])))

// Live animated/dragged positions: { [key]: { cx, cy, vx, vy, pinned } }.
const livePos = ref<Record<string, LivePos>>({})
let rafId = 0

function stopMotion() {
  if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId)
  rafId = 0
}
onBeforeUnmount(stopMotion)

// Spring-physics animation tick: smoothly pulls nodes toward their target spring equilibrium and keeps LINK_DIST between neighbours.
function startSpring() {
  if (props.readonly || typeof requestAnimationFrame !== 'function' || rafId) return
  const step = () => {
    rafId = 0
    const targets = new Map(laid.value.nodes.map((n) => [n.key, n]))
    const next = { ...livePos.value }
    let moving = false

    // If a node is being dragged or pinned, pull its non-pinned neighbours toward LINK_DIST around it.
    for (const e of laid.value.edges) {
      const a = next[e.src]
      const b = next[e.dst]
      if (!a || !b) continue
      const dx = b.cx - a.cx
      const dy = b.cy - a.cy
      const dist = Math.hypot(dx, dy) || 1
      const force = ((dist - LINK_DIST) / dist) * 0.08
      if (a.pinned && !b.pinned) {
        b.vx = (b.vx ?? 0) - dx * force
        b.vy = (b.vy ?? 0) - dy * force
      } else if (b.pinned && !a.pinned) {
        a.vx = (a.vx ?? 0) + dx * force
        a.vy = (a.vy ?? 0) + dy * force
      }
    }

    for (const [key, t] of targets) {
      const cur = next[key]
      if (!cur || cur.pinned) continue
      const tx = t.cx
      const ty = t.cy
      const dx = tx - cur.cx
      const dy = ty - cur.cy
      const vx = ((cur.vx ?? 0) + dx * 0.16) * 0.72
      const vy = ((cur.vy ?? 0) + dy * 0.16) * 0.72
      if (Math.hypot(dx, dy) > 0.4 || Math.hypot(vx, vy) > 0.25) {
        next[key] = { ...cur, cx: Math.round((cur.cx + vx) * 10) / 10, cy: Math.round((cur.cy + vy) * 10) / 10, vx, vy }
        moving = true
      } else {
        next[key] = { ...cur, cx: tx, cy: ty, vx: 0, vy: 0 }
      }
    }
    livePos.value = next
    if (moving) rafId = requestAnimationFrame(step)
  }
  rafId = requestAnimationFrame(step)
}

// When nodes are added/expanded on the client, spawn new nodes from their parent's current position and bloom outward with spring motion.
watch(() => laid.value.nodes, (nodes, prev) => {
  if (typeof window === 'undefined' || props.readonly) return
  const prevKeys = new Set((prev ?? []).map((n) => n.key))
  const cur = { ...livePos.value }
  let hasNew = false
  for (const n of nodes) {
    if (!cur[n.key]) {
      const parentPos = n.parentKey ? (cur[n.parentKey] ?? nodes.find((p) => p.key === n.parentKey)) : null
      if (prevKeys.size > 0 && parentPos) {
        cur[n.key] = { cx: parentPos.cx, cy: parentPos.cy, vx: (n.cx - parentPos.cx) * 0.12, vy: (n.cy - parentPos.cy) * 0.12, pinned: false }
        hasNew = true
      } else {
        cur[n.key] = { cx: n.cx, cy: n.cy, vx: 0, vy: 0, pinned: false }
      }
    } else if (!cur[n.key].pinned && (Math.abs(cur[n.key].cx - n.cx) > 1 || Math.abs(cur[n.key].cy - n.cy) > 1)) {
      hasNew = true
    }
  }
  livePos.value = cur
  if (hasNew) startSpring()
}, { immediate: true })

const items = computed(() => laid.value.nodes.map((p) => {
  const moved = livePos.value[p.key]
  const cx = moved ? moved.cx : p.cx
  const cy = moved ? moved.cy : p.cy
  const node = byKey.value.get(p.key)! as GraphViewNode & { an: number }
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
const liveEdges = computed((): LiveEdge[] => laid.value.edges.map((e) => {
  const s = itemByKey.value.get(e.src)
  const d = itemByKey.value.get(e.dst)
  if (!s || !d) return { ...e, relLabel: e.kind ? edgeLabel(e.kind) : '' }
  const ce = circleEdge(s, d, e.kind)
  return { ...ce, relLabel: e.kind ? edgeLabel(e.kind) : '' }
}))

// About 7.5 px a character at 14 px: 24 fit the caption pill below a circle.
const LABEL_CHARS = 24
const short = (s: string) => (s.length > LABEL_CHARS ? `${s.slice(0, LABEL_CHARS - 1)}…` : s)

// View: zoom k around the centre, pan in drawing units.
const k = ref(1)
const pan = ref({ x: 0, y: 0 })
const W = computed(() => Math.max(laid.value.width, 1))
const H = computed(() => Math.max(laid.value.height, 1))
const shape = computed(() => `${laid.value.width}x${laid.value.height}|${laid.value.nodes.map((n) => n.key).join(',')}`)
watch([shape, () => props.selected], ([s, key], [before]) => {
  if (s !== before && !before) { k.value = 1; pan.value = { x: 0, y: 0 }; return }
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
const zoom = (f: number) => { k.value = Math.min(32, Math.max(0.25, k.value * f)) }
const fit = () => {
  k.value = 1
  pan.value = { x: 0, y: 0 }
  const resetPos: Record<string, LivePos> = {}
  for (const n of laid.value.nodes) resetPos[n.key] = { ...(livePos.value[n.key] ?? n), pinned: false }
  livePos.value = resetPos
  startSpring()
}
function onWheel(e: WheelEvent) {
  if (props.readonly || e.deltaY === 0) return
  e.preventDefault()
  zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2)
}

const drag = createDrag()
const draggingNodeKey = ref<string | null>(null)
function downCanvas(e: PointerEvent) {
  if (props.readonly) return
  draggingNodeKey.value = null
  drag.down(e.clientX, e.clientY, { ...pan.value })
}
function downNode(item: { key: string; cx: number; cy: number }, e: PointerEvent) {
  if (props.readonly) return
  draggingNodeKey.value = item.key
  drag.down(e.clientX, e.clientY, { cx: item.cx, cy: item.cy })
}
function move(e: PointerEvent) {
  const d = drag.move(e.clientX, e.clientY)
  if (!d) return
  const rect = (e.currentTarget as Element).getBoundingClientRect()
  const unit = Math.max(W.value / k.value / Math.max(rect.width, 1), H.value / k.value / Math.max(rect.height, 1))
  if (draggingNodeKey.value) {
    const key = draggingNodeKey.value
    livePos.value = {
      ...livePos.value,
      [key]: {
        cx: Math.round((d.pan.cx + d.dx * unit) * 10) / 10,
        cy: Math.round((d.pan.cy + d.dy * unit) * 10) / 10,
        vx: 0,
        vy: 0,
        pinned: true,
      },
    }
    startSpring()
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
const click = (key: string) => { if (!props.readonly && !drag.moved) emit('select', key) }
const press = (key: string) => { if (!props.readonly) emit('select', key) }
const label = (n: GraphViewNode) => `${kindLabel(n.kind)}: ${n.label}`

// Focus: the hovered node, else the selected one, if it is drawn.
const hovered = ref<string | null>(null)
const hover = (key: string | null) => { if (!props.readonly) hovered.value = key }
const focusKey = computed(() => [hovered.value, props.selected].find((key) => key && byKey.value.has(key)) ?? null)
const focus = computed(() => focusSet(laid.value.edges, focusKey.value))
const faded = (key: string) => !!focus.value && !focus.value.has(key)
const edgeActive = (e: LiveEdge) => !!focusKey.value && (e.src === focusKey.value || e.dst === focusKey.value)
const edgeFaded = (e: LiveEdge) => !!focus.value && !edgeActive(e)
const edgeClass = (e: LiveEdge) => {
  if (!focus.value) return 'stroke-smoke stroke-1'
  return edgeActive(e) ? 'stroke-blue stroke-2' : 'stroke-smoke stroke-1 opacity-30'
}
const edgeFlowClass = (e: LiveEdge) => (edgeActive(e) ? 'stroke-blue stroke-2' : 'stroke-steel stroke-1.5')
const arrowClass = (e: LiveEdge) => {
  if (!focus.value) return 'fill-steel'
  return edgeActive(e) ? 'fill-blue' : 'fill-smoke opacity-30'
}
const edgeLabelShown = (e: LiveEdge) => {
  if (!e.relLabel) return false
  if (focusKey.value) return e.src === focusKey.value || e.dst === focusKey.value
  return items.value.length <= 36
}
</script>

<template>
  <div class="relative h-full min-h-80 w-full">
    <svg :viewBox="box" class="block size-full touch-none select-none" :class="readonly ? '' : 'cursor-grab'" role="group"
      :aria-label="`Bản sao số: ${nodes.length} mục`" @wheel="onWheel" @pointerdown="downCanvas" @pointermove="move" @pointerup="up" @pointerleave="up" @pointercancel="up">
      <g v-for="e in liveEdges" :key="`${e.src}|${e.dst}`">
        <path :d="e.d" fill="none" :class="edgeClass(e)" />
        <path v-if="!readonly && !edgeFaded(e)" :d="e.d" fill="none" stroke-dasharray="7 5" :class="edgeFlowClass(e)">
          <animate attributeName="stroke-dashoffset" from="24" to="0" :dur="edgeActive(e) ? '0.6s' : '1.35s'" repeatCount="indefinite" />
        </path>
        <polygon v-if="!readonly && !edgeFaded(e)" :points="edgeActive(e) ? '-6,-4.5 6,0 -6,4.5' : '-4.5,-3 4.5,0 -4.5,3'" :class="edgeActive(e) ? 'fill-blue' : 'fill-steel'">
          <animateMotion :path="e.d" :dur="edgeActive(e) ? '1.05s' : '2.1s'" rotate="auto" repeatCount="indefinite" />
        </polygon>
        <polygon :points="e.arrow" :class="arrowClass(e)" />
        <g v-if="edgeLabelShown(e)" :transform="`translate(${e.mx}, ${e.my}) rotate(${e.angle ?? 0})`">
          <rect x="-38" y="-9" width="76" height="18" rx="9" stroke-width="1" class="fill-canvas stroke-ash" />
          <text x="0" y="3.5" text-anchor="middle" font-size="10.5" font-weight="600" class="fill-charcoal">{{ e.relLabel }}</text>
        </g>
      </g>
      <g v-for="i in items" :key="i.key" :class="[readonly ? '' : 'cursor-pointer', faded(i.key) ? 'opacity-30 focus-visible:opacity-100' : '']"
        v-bind="readonly ? {} : { role: 'button', tabindex: 0, 'aria-label': label(i.node), 'aria-pressed': selected === i.key }"
        @pointerdown.stop="downNode(i, $event)" @click="click(i.key)" @keydown.enter.prevent="press(i.key)" @keydown.space.prevent="press(i.key)"
        @pointerenter="hover(i.key)" @pointerleave="hover(null)">
        <title>{{ i.node.label }}</title>
        <circle :cx="i.cx" :cy="i.cy" :r="i.r + 4" :class="nodeClasses(i.node.kind, { selected: selected === i.key, pulsing: pulsing.has(i.key) })" />
        <circle :cx="i.cx" :cy="i.cy" :r="i.r" :class="i.group.bar" />
        <text :x="i.cx" :y="i.cy + 4" text-anchor="middle" font-size="11" font-weight="700" class="fill-canvas">{{ kindLabel(i.node.kind) }}</text>
        <rect :x="i.cx - 84" :y="i.cy + i.r + 7" width="168" height="22" rx="11" stroke-width="1" class="fill-canvas stroke-ash" />
        <text :x="i.cx" :y="i.cy + i.r + 22" text-anchor="middle" font-size="12" font-weight="600" class="fill-charcoal">{{ short(i.node.label) }}</text>
        <template v-if="i.node.an > 0">
          <circle :cx="Math.round(i.cx + i.r * 0.78)" :cy="Math.round(i.cy - i.r * 0.78)" r="12" stroke-width="1.5" class="fill-canvas stroke-charcoal" />
          <text :x="Math.round(i.cx + i.r * 0.78)" :y="Math.round(i.cy - i.r * 0.78) + 4" text-anchor="middle" font-size="11" font-weight="700" class="fill-charcoal">+{{ i.node.an }}</text>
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
