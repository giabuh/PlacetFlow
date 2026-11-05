<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One block on the board: icon, name, kind, a row with an output handle per port, and the error, warning and data badges. -->
<script setup>
import { inject } from 'vue'
import { Handle, Position } from '@vue-flow/core'

defineOptions({ inheritAttrs: false })
const props = defineProps({ id: String, data: { type: Object, required: true }, selected: Boolean })
const board = inject('canvas-board', null)
const RING = { producer: 'ring-2 ring-green', user: 'ring-2 ring-blue', path: 'ring-2 ring-blue', dim: 'opacity-40' }
const ring = () => [RING[props.data.role], props.data.tried === 'dim' ? RING.dim : props.data.tried === 'visited' ? 'ring-2 ring-blue' : '', props.data.current ? 'ring-4' : '']
const empty = (port) => board && !board.connected.value.has(`${props.id}:${port}`)
</script>

<template>
  <div class="w-full rounded-card border bg-canvas text-charcoal shadow-subtle"
    :class="[data.errors ? 'border-red' : selected ? 'border-blue shadow-ring' : 'border-smoke', ...ring()]">
    <Handle v-if="data.hasInput" id="in" type="target" :position="Position.Left" />
    <Handle id="note" type="target" :position="Position.Top" :connectable="false" class="opacity-0" />
    <div class="flex items-start gap-2 px-3 py-2">
      <span class="text-title" aria-hidden="true">{{ data.icon }}</span>
      <div class="min-w-0 flex-1">
        <div class="truncate text-body font-semibold">{{ data.name }}</div>
        <div class="truncate text-small text-steel">{{ data.title }}</div>
      </div>
      <span v-if="data.errors" :aria-label="`${data.errors} lỗi`" class="rounded-pill bg-red-tint px-2 text-micro font-semibold text-red-deep">{{ data.errors }}</span>
      <span v-if="data.warnings" :aria-label="`${data.warnings} cảnh báo`" class="rounded-pill bg-amber-tint px-2 text-micro font-semibold text-amber">{{ data.warnings }}</span>
      <span v-if="data.personal" aria-label="Có dữ liệu cá nhân" role="img">🔒</span>
      <span v-if="data.assistant" :aria-label="`${data.assistant} ghi chú của trợ lý`" class="rounded-pill border border-violet px-2 text-micro font-semibold text-violet">✦ {{ data.assistant }}</span>
      <button v-for="uid in data.unresolvedIds ?? []" :key="uid" type="button" aria-label="Chọn giá trị thay cho tham chiếu chưa có" title="Tham chiếu chưa khớp"
        class="nodrag nopan cursor-pointer rounded-pill bg-red-tint px-2 text-micro font-semibold text-red-deep" @click.stop="board?.unresolved(uid)">?</button>
    </div>
    <div v-if="data.chip" class="mx-3 mb-2 truncate rounded-pill bg-blue-tint px-2 text-small text-blue-deep">{{ data.chip }}</div>
    <div v-for="row in data.rows" :key="row.port" class="relative flex items-center justify-between gap-2 border-t border-ash px-3 py-1 text-small">
      <span class="min-w-0 truncate" :class="row.error ? 'text-red-deep' : 'text-slate'">{{ row.label }}</span>
      <button v-if="empty(row.port)" type="button" :aria-label="row.label ? `Thêm khối sau cổng ${row.label}` : 'Thêm khối tiếp theo'"
        class="nodrag nopan mr-2 size-5 cursor-pointer rounded-pill border border-smoke bg-canvas text-micro hover:bg-paper" @click.stop="board.attach(id, row.port)">＋</button>
      <Handle :id="row.port" type="source" :position="Position.Right" :class="{ 'handle-error': row.error }" />
    </div>
  </div>
</template>
