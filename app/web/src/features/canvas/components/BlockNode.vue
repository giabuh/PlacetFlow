<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One block on the board, n8n style: a compact body with the kind's icon, the name and kind under it, an output handle per port with its short label beside it, and the error, warning and data badges. Start and outcomes are shaped milestones; an outcome copy is a small circle with the end's name to its right. -->
<script setup lang="ts">
import { computed, inject, type PropType } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { KIND_FAMILY, KIND_SVG } from '../model/blocks.ts'
import type { BlockNodeData, FlowPortRow } from '../model/flow-view.ts'
import type { CanvasBoardCtx } from './types.ts'
import UiIcon from '../../../ui/UiIcon.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps({ id: String, data: { type: Object as PropType<BlockNodeData & { settle?: boolean }>, required: true }, selected: Boolean })
const board = inject<CanvasBoardCtx | null>('canvas-board', null)
const detail = computed(() => {
  if (!board?.detailed?.value) return ''
  const lines = props.data.summary?.lines ?? []
  const first = lines.find((line) => line.muted) ?? lines.find((line) => line.text !== props.data.name)
  return first?.text || ''
})
const RING: Record<string, string> = { producer: 'ring-2 ring-green', user: 'ring-2 ring-blue', path: 'ring-2 ring-blue', dim: 'opacity-40' }
// A reached outcome lights up by what it is, beyond its static tint.
const reached = () => (props.data.milestone === 'end' ? { approved: 'ring-4 ring-green', rejected: 'ring-4 ring-red' }[props.data.outcome!] : null)
const original = computed(() => !!board?.originals?.value?.has(props.id)) // a block the hovered group repeats
const ring = () => [original.value ? 'ring-2 ring-blue' : '', RING[props.data.role!], props.data.tried === 'dim' ? RING.dim : props.data.tried === 'visited' ? reached() ?? 'ring-2 ring-blue' : '', props.data.current ? 'ring-4 blk-pulse' : '']
const TONE: Record<string, string> = { ok: 'text-green', bad: 'text-red-deep', warn: 'text-amber', neutral: 'text-slate' }
const DOT: Record<string, string> = { ok: 'handle-ok', bad: 'handle-bad', warn: 'handle-warn' }
const OUTCOME: Record<string, string> = { approved: 'border-green bg-green-tint text-green', rejected: 'border-red bg-red-tint text-red-deep' }
const TILE: Record<string, string> = { data: 'bg-paper text-steel', people: 'bg-blue-tint text-blue', system: 'bg-violet/10 text-violet' }
const end = computed(() => props.data.milestone === 'end')
const copy = computed(() => !!props.data.copyOf)
const icon = computed(() => (end.value ? KIND_SVG[props.data.outcome!] : KIND_SVG[props.data.kind]))
// Outcomes are circles, the start has a large left radius, steps are rounded squares.
const shape = () => [end.value ? `rounded-pill ${OUTCOME[props.data.outcome!] ?? 'bg-canvas'}` : props.data.milestone === 'start' ? 'blk-start bg-blue-tint text-blue' : 'blk-step bg-canvas',
  props.data.unconnected ? 'border-dashed' : '']
const edge = () => (props.data.errors ? 'border-red' : props.selected ? 'border-blue ring-2 ring-blue/40' : end.value ? '' : props.data.milestone === 'start' ? 'border-blue' : 'border-smoke group-hover:border-silver')
const addAfter = (row: FlowPortRow, e: MouseEvent) => board?.insertPort(props.id, row.port, e.currentTarget)
const mid = computed(() => (props.data.h ? `${props.data.h / 2}px` : undefined))
</script>

<template>
  <div class="group relative w-full cursor-pointer text-charcoal" :class="{ 'blk-settle': data.settle, 'blk-dim': board?.flow.value && !board.flow.value.nodes.has(id) }" :style="{ height: data.h ? `${data.h}px` : undefined }">
    <div class="blk-body absolute inset-0 grid place-items-center border transition group-hover:-translate-y-px"
      :class="[...shape(), edge(), ...ring()]">
      <Handle v-if="data.hasInput" id="in" type="target" :position="Position.Left" class="blk-in" :style="{ top: mid }" />
      <Handle id="note" type="target" :position="Position.Top" :connectable="false" class="opacity-0" />
      <span v-if="end || data.milestone === 'start'" class="grid place-items-center">
        <svg :class="copy ? 'size-5.5' : 'size-7.5'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="icon" />
      </span>
      <span v-else class="blk-tile grid size-13 place-items-center" :class="TILE[KIND_FAMILY[data.kind]] ?? TILE.data">
        <svg class="size-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" v-html="icon" />
      </span>
    </div>
    <span v-if="original" class="pointer-events-none absolute -top-7 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-pill bg-blue px-2 text-micro font-semibold text-canvas">bước gốc</span>
    <div class="blk-badges absolute -top-2.5 z-10 flex flex-row-reverse gap-1 text-micro font-bold">
      <span v-if="data.errors" :aria-label="`${data.errors} lỗi`" class="rounded-pill border border-red bg-red-tint px-1.5 text-red-deep">{{ data.errors }}</span>
      <span v-if="data.warnings" :aria-label="`${data.warnings} cảnh báo`" class="rounded-pill border border-amber bg-amber-tint px-1.5 text-amber">{{ data.warnings }}</span>
      <span v-if="data.personal" aria-label="Có dữ liệu cá nhân" role="img" class="grid place-items-center rounded-pill border border-smoke bg-canvas px-1.5"><UiIcon name="lock" class="size-3" /></span>
      <span v-if="data.assistant" :aria-label="`${data.assistant} ghi chú của trợ lý`" class="inline-flex items-center gap-0.5 rounded-pill border border-violet bg-canvas px-1.5 text-violet"><UiIcon name="sparkles" class="size-3" />{{ data.assistant }}</span>
      <button v-for="uid in data.unresolvedIds ?? []" :key="uid" type="button" aria-label="Chọn giá trị thay cho tham chiếu chưa có" title="Tham chiếu chưa khớp"
        class="nodrag nopan cursor-pointer rounded-pill border border-red bg-red-tint px-1.5 text-red-deep" @click.stop="board?.unresolved(uid)">?</button>
      <span v-if="data.unconnected && !data.milestone" aria-label="Chưa nối với bước nào" title="Chưa nối với bước nào" class="my-auto size-2.5 rounded-pill border border-canvas bg-amber" />
    </div>
    <!-- The end's name beside its copy; every other block names itself under its body. -->
    <div v-if="copy" class="pointer-events-none absolute left-11 top-1/2 -translate-y-1/2 whitespace-nowrap text-small font-medium text-steel">{{ data.name }}</div>
    <div v-else class="pointer-events-none absolute left-1/2 top-full mt-2 w-40 -translate-x-1/2 text-center">
      <div class="pointer-events-auto mx-auto line-clamp-2 w-fit max-w-full text-small font-semibold leading-4 text-charcoal">{{ data.name }}</div>
      <div v-if="!end && detail" class="mt-0.5 truncate text-small text-steel" :title="detail">{{ detail }}</div>
      <div v-else-if="!end && data.name !== data.title" class="mt-0.5 truncate text-micro text-fog">{{ data.title }}</div>
      <div v-if="data.chip" :title="data.chip" class="mx-auto mt-1 max-w-full truncate rounded-pill bg-blue-tint px-2 text-small text-blue-deep">{{ data.chip }}</div>
    </div>
    <template v-for="row in data.rows" :key="row.port">
      <Handle :id="row.port" type="source" :position="Position.Right" :title="row.label" :style="{ top: `${row.y}px` }"
        class="blk-out after:absolute after:-inset-2" :class="[DOT[row.tone], { 'handle-error': row.error }]" />
      <span v-if="row.short" class="blk-port-label pointer-events-none absolute whitespace-nowrap text-small font-semibold"
        :class="[row.free && data.rows.length > 1 ? 'ml-11 -translate-y-1/2' : '-mt-1 -translate-y-full', row.error ? 'text-red-deep' : TONE[row.tone] ?? TONE.neutral]" :style="{ top: `${row.y}px` }">{{ row.short }}</span>
      <template v-if="row.free">
        <span class="blk-stub absolute h-0 w-6 border-t border-dashed border-silver" :style="{ top: `${row.y}px` }" />
        <button type="button" :aria-label="row.label ? `Thêm bước sau đường ${row.label}` : 'Thêm bước tiếp theo'" data-insert-trigger
          :title="row.label ? `Chưa nối · ${row.label}` : 'Thêm bước tiếp theo'"
          :class="{ 'bg-amber-tint! border-amber!': data.rows.length > 1 }"
          class="blk-add nodrag nopan absolute grid size-5 -translate-y-1/2 cursor-pointer place-items-center rounded-md border border-silver bg-canvas text-title leading-none text-steel hover:border-blue hover:text-blue"
          :style="{ top: `${row.y}px` }" @click.stop="addAfter(row, $event)"><UiIcon name="plus" class="size-3.5" /></button>
      </template>
    </template>
  </div>
</template>
