<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The small graph of the impact panel: the request in the middle, what it touches around it, the department records and
     precedents behind those. Plain SVG; every node is a button that says where it comes from. -->
<script setup>
import { computed, ref, watch } from 'vue'
import { ringLayout } from './impact.js'
import { t, T } from '../../core/terms.js'

const props = defineProps({ graph: { type: Object, required: true }, lit: { type: Array, default: () => [] } })
const KIND = computed(() => ({ Request: T('hoSo'), Budget: 'Ngân sách', Unit: T('donVi'), Person: 'Người', Vendor: 'Nhà cung cấp', Category: 'Loại chi', Record: `${T('hoSo')} ${t('phongBan')}` }))
const layout = computed(() => ringLayout(props.graph, { width: 400, height: 360 }))
const on = computed(() => new Set(props.lit))
const picked = ref(null)
watch(() => props.graph, () => { picked.value = null })
const pickedNode = computed(() => layout.value.nodes.find((n) => n.id === picked.value) ?? null)
const short = (s) => (s.length > 16 ? `${s.slice(0, 15)}…` : s)
</script>

<template>
  <figure class="flex flex-col gap-2">
    <svg viewBox="0 0 400 360" class="h-auto w-full" role="group" :aria-label="`Đồ thị liên quan: ${graph.nodes.length} nút`">
      <line v-for="(e, i) in layout.edges" :key="i" :x1="e.x1" :y1="e.y1" :x2="e.x2" :y2="e.y2" stroke-width="1.5"
        :class="on.has(e.source) && on.has(e.target) ? 'stroke-blue' : 'stroke-smoke'" />
      <g v-for="n in layout.nodes" :key="n.id" role="button" tabindex="0" class="cursor-pointer"
        :aria-label="`${KIND[n.kind] ?? n.kind}: ${n.label}. Nguồn: ${n.from}`" :aria-pressed="picked === n.id"
        @click="picked = n.id" @keydown.enter.prevent="picked = n.id" @keydown.space.prevent="picked = n.id">
        <circle :cx="n.x" :cy="n.y" :r="n.ring === 0 ? 14 : 10" stroke-width="2"
          :class="[n.ring === 0 ? 'fill-blue' : 'fill-canvas', on.has(n.id) || picked === n.id ? 'stroke-blue' : 'stroke-steel']" />
        <text :x="n.x" :y="n.y + (n.ring === 0 ? 28 : 22)" text-anchor="middle" font-size="12" class="fill-charcoal">{{ short(n.label) }}</text>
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
