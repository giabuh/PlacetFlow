<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The small graph of the assistant's reading (spec AI làm giúp, K3+K4): a column per step, left to right, lit with the
     nodes that step read; a pulsing dot while a step still runs. The steps' list beside it says the same in words. -->
<script setup>
import { computed } from 'vue'
import { cotDoThi, viTri } from './suy-luan.js'

const props = defineProps({ buoc: { type: Array, required: true } })
const W = 640
const H = 170
const cols = computed(() => viTri(cotDoThi(props.buoc), { w: W, h: H }))
// One colour per kind of node, theme tokens only.
const TONE = {
  Unit: 'fill-blue-tint stroke-blue', Category: 'fill-blue-tint stroke-blue', Budget: 'fill-green-tint stroke-green',
  Request: 'fill-canvas stroke-steel', TongHop: 'fill-canvas stroke-steel', Process: 'fill-amber-tint stroke-amber', Clause: 'fill-amber-tint stroke-amber',
}
const tone = (kind) => TONE[kind] ?? 'fill-canvas stroke-ash'
const cut = (s) => { const t = String(s ?? ''); return t.length > 18 ? `${t.slice(0, 17)}…` : t }
// Each node of a column joins every node of the column before it.
const edges = computed(() => cols.value.slice(1).flatMap((c, i) => {
  const from = cols.value[i].nut.length ? cols.value[i].nut : [{ x: cols.value[i].x, y: H / 2 }]
  const to = c.nut.length ? c.nut : [{ x: c.x, y: H / 2 }]
  return from.flatMap((a) => to.map((b) => ({ k: `${c.ma}-${a.key ?? a.x}-${b.key ?? b.x}`, a, b, cho: c.cho })))
}))
const label = computed(() => cols.value.flatMap((c) => c.nut.map((n) => n.nhan)).filter(Boolean).join(', '))
</script>

<template>
  <svg v-if="cols.length" :viewBox="`0 0 ${W} ${H}`" class="mx-auto h-auto w-full max-w-2xl" role="img" :aria-label="`Các dữ liệu trợ lý đã đọc: ${label || 'đang đọc'}`">
    <line v-for="e in edges" :key="e.k" :x1="e.a.x" :y1="e.a.y" :x2="e.b.x" :y2="e.b.y" class="stroke-ash" stroke-width="1.5" :stroke-dasharray="e.cho ? '4 4' : null" />
    <g v-for="c in cols" :key="c.ma">
      <circle v-if="c.cho" :cx="c.x" :cy="c.y" r="7" class="animate-pulse fill-blue" />
      <g v-for="n in c.nut" :key="n.key">
        <circle :cx="n.x" :cy="n.y" r="9" :class="tone(n.kind)" stroke-width="2" />
        <text :x="n.x" :y="n.y + 24" text-anchor="middle" class="fill-charcoal text-micro">{{ cut(n.nhan) }}</text>
      </g>
    </g>
  </svg>
</template>
