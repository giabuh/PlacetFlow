<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One block on the board: icon, name, kind, a summary of its settings, a row with an output handle per port, and the error, warning and data badges. Start and outcomes are pill-shaped milestones. -->
<script setup>
import { inject } from 'vue'
import { Handle, Position } from '@vue-flow/core'

defineOptions({ inheritAttrs: false })
const props = defineProps({ id: String, data: { type: Object, required: true }, selected: Boolean })
const board = inject('canvas-board', null)
const RING = { producer: 'ring-2 ring-green', user: 'ring-2 ring-blue', path: 'ring-2 ring-blue', dim: 'opacity-40' }
// A reached outcome lights up by what it is, beyond its static tint.
const reached = () => (props.data.milestone === 'end' ? { approved: 'ring-4 ring-green', rejected: 'ring-4 ring-red' }[props.data.outcome] : null)
const ring = () => [RING[props.data.role], props.data.tried === 'dim' ? RING.dim : props.data.tried === 'visited' ? reached() ?? 'ring-2 ring-blue' : '', props.data.current ? 'ring-4' : '']
const TONE = { ok: 'text-green', bad: 'text-red-deep', warn: 'text-amber', neutral: 'text-slate' }
const DOT = { ok: 'handle-ok', bad: 'handle-bad', warn: 'handle-warn' }
const OUTCOME = { approved: 'border-green bg-green-tint', rejected: 'border-red bg-red-tint' }
// Outcomes are compact pills; the start keeps its field lines, so it gets a large radius instead of a pill that would clip them.
const shape = () => [props.data.milestone === 'end' ? 'rounded-pill' : props.data.milestone === 'start' ? 'rounded-lg' : 'rounded-card',
  props.data.milestone === 'end' ? OUTCOME[props.data.outcome] ?? 'bg-canvas' : props.data.milestone === 'start' ? 'bg-blue-tint' : 'bg-canvas', props.data.unconnected ? 'border-dashed' : '']
const addAfter = (row, e) => board?.insertPort(props.id, row.port, e.currentTarget)
</script>

<template>
  <div class="w-full border text-charcoal shadow-subtle"
    :class="[...shape(), data.errors ? 'border-red' : selected ? 'border-blue shadow-ring' : data.milestone === 'end' ? '' : 'border-smoke', ...ring()]">
    <Handle v-if="data.hasInput" id="in" type="target" :position="Position.Left" />
    <Handle id="note" type="target" :position="Position.Top" :connectable="false" class="opacity-0" />
    <div class="flex items-start gap-2 px-3 py-2">
      <span class="text-title" aria-hidden="true">{{ data.icon }}</span>
      <div class="min-w-0 flex-1">
        <div class="truncate text-body font-semibold">{{ data.name }}</div>
        <div v-if="data.name !== data.title" class="truncate text-small text-steel">{{ data.title }}</div>
      </div>
      <span v-if="data.errors" :aria-label="`${data.errors} lỗi`" class="rounded-pill bg-red-tint px-2 text-micro font-semibold text-red-deep">{{ data.errors }}</span>
      <span v-if="data.warnings" :aria-label="`${data.warnings} cảnh báo`" class="rounded-pill bg-amber-tint px-2 text-micro font-semibold text-amber">{{ data.warnings }}</span>
      <span v-if="data.personal" aria-label="Có dữ liệu cá nhân" role="img">🔒</span>
      <span v-if="data.assistant" :aria-label="`${data.assistant} ghi chú của trợ lý`" class="rounded-pill border border-violet px-2 text-micro font-semibold text-violet">✦ {{ data.assistant }}</span>
      <button v-for="uid in data.unresolvedIds ?? []" :key="uid" type="button" aria-label="Chọn giá trị thay cho tham chiếu chưa có" title="Tham chiếu chưa khớp"
        class="nodrag nopan cursor-pointer rounded-pill bg-red-tint px-2 text-micro font-semibold text-red-deep" @click.stop="board?.unresolved(uid)">?</button>
    </div>
    <div v-if="data.unconnected && !data.milestone" class="mx-3 mb-1 truncate text-small font-semibold text-amber">⚠ Chưa nối vào luồng</div>
    <ul v-if="data.kind !== 'branch' && data.summary?.lines.length" class="mx-3 mb-2 space-y-0.5 text-small" :class="data.milestone ? 'px-2' : ''">
      <li v-for="(l, i) in data.summary.lines" :key="i" class="flex gap-1.5 truncate" :class="l.muted ? 'italic text-fog' : 'text-slate'">
        <span v-if="l.icon" class="shrink-0 text-fog" aria-hidden="true">{{ l.icon }}</span><span class="truncate">{{ l.text }}</span>
      </li>
      <li v-if="data.summary.more" class="text-fog">+ {{ data.summary.more }} mục nữa</li>
    </ul>
    <div v-if="data.chip" :title="data.chip" class="mx-3 mb-2 truncate rounded-pill bg-blue-tint px-2 text-small text-blue-deep">{{ data.chip }}</div>
    <div v-for="row in data.rows" :key="row.port" class="relative flex items-center justify-between gap-2 border-t border-ash px-3 py-1 text-small">
      <span class="min-w-0 truncate" :class="row.error ? 'text-red-deep' : TONE[row.tone] ?? TONE.neutral">{{ row.label }}</span>
      <span v-if="row.free" class="ml-auto shrink-0 text-micro font-semibold text-red-deep">Chưa nối</span>
      <button v-if="row.free" type="button" :aria-label="row.label ? `Thêm khối sau cổng ${row.label}` : 'Thêm khối tiếp theo'"
        data-insert-trigger class="nodrag nopan mr-2 size-5 shrink-0 cursor-pointer rounded-pill border border-red bg-canvas text-micro text-red-deep hover:bg-red-tint" @click.stop="addAfter(row, $event)">＋</button>
      <Handle :id="row.port" type="source" :position="Position.Right" :class="[DOT[row.tone], { 'handle-error': row.error }]" />
    </div>
  </div>
</template>
