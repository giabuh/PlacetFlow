<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The small graph of the impact panel: the request in the middle, what it touches around it, the department records and
     precedents behind those. Plain SVG; every node is a button that says where it comes from. -->
<script setup lang="ts">
import { computed, ref, watch, type PropType } from 'vue'
import type { ImpactGraph, ImpactGraphNode } from '../../../../server/ekg/types.ts'
import { ringLayout } from './impact.ts'
import { t, T } from '../../core/terms.ts'

type LayoutNode = ImpactGraphNode & { x: number; y: number }

const props = defineProps({ graph: { type: Object as PropType<ImpactGraph>, required: true }, lit: { type: Array as PropType<string[]>, default: () => [] } })
const KIND = computed<Record<string, string>>(() => ({ Request: T('hoSo'), Budget: 'Ngân sách', Unit: T('donVi'), Person: 'Người', Vendor: 'Nhà cung cấp', Category: 'Loại chi', Record: `${T('hoSo')} ${t('phongBan')}` }))
const layout = computed(() => ringLayout(props.graph, { width: 440, height: 300 }))
const on = computed(() => new Set(props.lit))
const picked = ref<string | null>(null)
watch(() => props.graph, () => { picked.value = null })
const pickedNode = computed(() => layout.value.nodes.find((n) => n.id === picked.value) ?? null)
const FONT = 13
const short = (s: string) => (s.length > 11 ? `${s.slice(0, 10)}…` : s)
// A full slice has ~17 nodes whose labels would pile up: only the centre, ring 1 and the lit path are written out; the rest are read from the caption.
const named = (n: LayoutNode) => n.ring < 2 || on.value.has(n.id)
// The viewBox hugs the nodes and their labels (about 0.55 em per character); the svg is never drawn wider than it, so labels stay at 13 px or below.
const boxWidth = computed(() => box.value.split(' ')[2])
const box = computed(() => {
  const ns = layout.value.nodes
  const half = (n: LayoutNode) => (!named(n) ? 0 : short(n.label).length * FONT * 0.55) / 2
  const x0 = Math.min(...ns.map((n) => n.x - Math.max(half(n), 14)))
  const x1 = Math.max(...ns.map((n) => n.x + Math.max(half(n), 14)))
  const y0 = Math.min(...ns.map((n) => n.y - 16))
  const y1 = Math.max(...ns.map((n) => n.y + (!named(n) ? 10 : n.ring === 0 ? 32 : 26) + 4))
  return `${Math.floor(x0)} ${Math.floor(y0)} ${Math.ceil(x1 - x0)} ${Math.ceil(y1 - y0)}`
})
</script>

<template>
  <figure class="flex flex-col gap-2">
    <svg :viewBox="box" :style="`max-width: ${boxWidth}px`" class="mx-auto block h-auto w-full" role="group" :aria-label="`Đồ thị liên quan: ${graph.nodes.length} nút`">
      <line v-for="(e, i) in layout.edges" :key="i" :x1="e.x1" :y1="e.y1" :x2="e.x2" :y2="e.y2" stroke-width="1.5"
        :class="on.has(e.source) && on.has(e.target) ? 'stroke-blue' : 'stroke-smoke'" />
      <g v-for="n in layout.nodes" :key="n.id" role="button" tabindex="0" class="cursor-pointer"
        :aria-label="`${KIND[n.kind] ?? n.kind}: ${n.label}. Nguồn: ${n.from}`" :aria-pressed="picked === n.id"
        @click="picked = n.id" @keydown.enter.prevent="picked = n.id" @keydown.space.prevent="picked = n.id">
        <circle :cx="n.x" :cy="n.y" :r="n.ring === 0 ? 14 : 10" stroke-width="2"
          :class="[n.ring === 0 ? 'fill-blue' : 'fill-canvas', on.has(n.id) || picked === n.id ? 'stroke-blue' : 'stroke-steel']" />
        <text v-if="named(n)" :x="n.x" :y="n.y + (n.ring === 0 ? 30 : 24)" text-anchor="middle" :font-size="FONT" class="fill-charcoal">{{ short(n.label) }}</text>
      </g>
    </svg>
    <figcaption class="text-micro wrap-anywhere" :class="pickedNode ? 'text-steel' : 'text-fog'">
      <template v-if="pickedNode">
        <b class="font-medium text-charcoal">{{ pickedNode.label }}</b> · {{ KIND[pickedNode.kind] ?? pickedNode.kind }} · nguồn: {{ pickedNode.from }}<template v-if="pickedNode.facts"> · {{ pickedNode.facts }}</template>
      </template>
      <template v-else>Chọn một nút để xem nó lấy từ đâu.</template>
    </figcaption>
  </figure>
</template>
