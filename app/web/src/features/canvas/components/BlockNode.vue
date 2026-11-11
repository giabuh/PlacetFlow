<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One block on the board, n8n style: a compact body with the kind's icon, the name and kind under it, an output handle per port with its short label beside it, and the error, warning and data badges. Start and outcomes are shaped milestones; an outcome copy is a small circle with the end's name to its right. -->
<script setup>
import { computed, inject } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { KIND_FAMILY, KIND_SVG } from '../model/blocks.js'

defineOptions({ inheritAttrs: false })
const props = defineProps({ id: String, data: { type: Object, required: true }, selected: Boolean })
const board = inject('canvas-board', null)
const RING = { producer: 'ring-2 ring-green', user: 'ring-2 ring-blue', path: 'ring-2 ring-blue', dim: 'opacity-40' }
// A reached outcome lights up by what it is, beyond its static tint.
const reached = () => (props.data.milestone === 'end' ? { approved: 'ring-4 ring-green', rejected: 'ring-4 ring-red' }[props.data.outcome] : null)
const ring = () => [RING[props.data.role], props.data.tried === 'dim' ? RING.dim : props.data.tried === 'visited' ? reached() ?? 'ring-2 ring-blue' : '', props.data.current ? 'ring-4' : '']
const TONE = { ok: 'text-green', bad: 'text-red-deep', warn: 'text-amber', neutral: 'text-slate' }
const DOT = { ok: 'handle-ok', bad: 'handle-bad', warn: 'handle-warn' }
const OUTCOME = { approved: 'border-green bg-green-tint text-green', rejected: 'border-red bg-red-tint text-red-deep' }
const TILE = { data: 'bg-paper text-steel', people: 'bg-blue-tint text-blue', system: 'bg-violet/10 text-violet' }
const end = computed(() => props.data.milestone === 'end')
const copy = computed(() => !!props.data.copyOf)
const icon = computed(() => (end.value ? KIND_SVG[props.data.outcome] : KIND_SVG[props.data.kind]))
// Outcomes are circles, the start has a large left radius, steps are rounded squares.
const shape = () => [end.value ? `rounded-pill ${OUTCOME[props.data.outcome] ?? 'bg-canvas'}` : props.data.milestone === 'start' ? 'bg-blue-tint text-blue' : 'bg-canvas',
  props.data.unconnected ? 'border-dashed' : '']
const edge = () => (props.data.errors ? 'border-red' : props.selected ? 'border-blue shadow-ring' : end.value ? '' : props.data.milestone === 'start' ? 'border-blue' : 'border-smoke group-hover:border-silver')
const addAfter = (row, e) => board?.insertPort(props.id, row.port, e.currentTarget)
const radius = computed(() => (props.data.milestone === 'start' ? '44px 16px 16px 44px' : end.value ? undefined : '22px'))
const HALO = '0 0 2px var(--color-paper-soft), 0 0 3px var(--color-paper-soft), 0 0 4px var(--color-paper-soft)'
const mid = computed(() => (props.data.h ? `${props.data.h / 2}px` : undefined))
</script>

<template>
  <div class="group relative w-full cursor-pointer text-charcoal" :style="{ height: data.h ? `${data.h}px` : undefined }">
    <div class="absolute inset-0 grid place-items-center border shadow-subtle transition group-hover:-translate-y-px"
      :class="[...shape(), edge(), ...ring()]" :style="{ borderRadius: radius }">
      <Handle v-if="data.hasInput" id="in" type="target" :position="Position.Left" :style="{ top: mid, left: '-5px' }" />
      <Handle id="note" type="target" :position="Position.Top" :connectable="false" class="opacity-0" />
      <span v-if="end || data.milestone === 'start'" class="grid place-items-center">
        <svg :class="copy ? 'size-5.5' : 'size-7.5'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="icon" />
      </span>
      <span v-else class="grid size-13 place-items-center" style="border-radius: 15px" :class="TILE[KIND_FAMILY[data.kind]] ?? TILE.data">
        <svg class="size-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="icon" />
      </span>
    </div>
    <div v-if="!copy" class="absolute -top-2.5 z-10 flex flex-row-reverse gap-1 text-micro font-bold" style="right: -9px">
      <span v-if="data.errors" :aria-label="`${data.errors} lỗi`" class="rounded-pill border border-red bg-red-tint px-1.5 text-red-deep shadow-subtle">{{ data.errors }}</span>
      <span v-if="data.warnings" :aria-label="`${data.warnings} cảnh báo`" class="rounded-pill border border-amber bg-amber-tint px-1.5 text-amber shadow-subtle">{{ data.warnings }}</span>
      <span v-if="data.personal" aria-label="Có dữ liệu cá nhân" role="img" class="rounded-pill border border-smoke bg-canvas px-1.5 shadow-subtle">🔒</span>
      <span v-if="data.assistant" :aria-label="`${data.assistant} ghi chú của trợ lý`" class="rounded-pill border border-violet bg-canvas px-1.5 text-violet shadow-subtle">✦ {{ data.assistant }}</span>
      <button v-for="uid in data.unresolvedIds ?? []" :key="uid" type="button" aria-label="Chọn giá trị thay cho tham chiếu chưa có" title="Tham chiếu chưa khớp"
        class="nodrag nopan cursor-pointer rounded-pill border border-red bg-red-tint px-1.5 text-red-deep shadow-subtle" @click.stop="board?.unresolved(uid)">?</button>
      <span v-if="data.unconnected && !data.milestone" aria-label="Chưa nối vào luồng" title="Chưa nối vào luồng" class="my-auto size-2.5 rounded-pill border border-canvas bg-amber shadow-subtle" />
    </div>
    <!-- The end's name beside its copy; every other block names itself under its body. -->
    <div v-if="copy" class="pointer-events-none absolute left-11 top-1/2 -translate-y-1/2 whitespace-nowrap text-small font-medium text-steel">{{ data.name }}</div>
    <div v-else class="pointer-events-none absolute left-1/2 top-full mt-2 w-40 -translate-x-1/2 text-center">
      <div class="line-clamp-2 text-small font-semibold leading-4 text-charcoal">{{ data.name }}</div>
      <div v-if="!end && data.name !== data.title" class="mt-0.5 truncate text-micro text-fog">{{ data.title }}</div>
      <div v-if="data.chip" :title="data.chip" class="mx-auto mt-1 max-w-full truncate rounded-pill bg-blue-tint px-2 text-small text-blue-deep">{{ data.chip }}</div>
    </div>
    <template v-for="row in data.rows" :key="row.port">
      <Handle :id="row.port" type="source" :position="Position.Right" :title="row.label" :style="{ top: `${row.y}px`, right: '-5px' }"
        class="after:absolute after:-inset-2" :class="[DOT[row.tone], { 'handle-error': row.error }]" />
      <span v-if="row.short" class="pointer-events-none absolute -mt-1 -translate-y-full whitespace-nowrap text-small font-semibold"
        :class="row.error ? 'text-red-deep' : TONE[row.tone] ?? TONE.neutral" :style="{ left: 'calc(100% + 12px)', top: `${row.y}px`, textShadow: HALO }">{{ row.short }}</span>
      <template v-if="row.free">
        <span class="absolute h-0 w-6 border-t border-dashed border-silver" :style="{ left: 'calc(100% + 6px)', top: `${row.y}px`, borderTopWidth: '1.5px' }" />
        <button type="button" :aria-label="row.label ? `Thêm khối sau cổng ${row.label}` : 'Thêm khối tiếp theo'" data-insert-trigger
          class="nodrag nopan absolute grid size-5 -translate-y-1/2 cursor-pointer place-items-center rounded-md border border-silver bg-canvas text-title leading-none text-steel hover:border-blue hover:text-blue"
          :style="{ left: 'calc(100% + 30px)', top: `${row.y}px` }" @click.stop="addAfter(row, $event)">＋</button>
      </template>
    </template>
  </div>
</template>
