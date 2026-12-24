<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A collapsed group on the board (spec 2026-11-11 nhom-khoi §1.3): one block-sized card with the group's icon (a turning arrow for an automatic one), its name,
     "N quy tắc" or "N khối" under it, a chip, and a chevron that opens it. Its input is the first member's, its ports the last member's. -->
<script setup lang="ts">
import { computed, inject, type PropType } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import type { BlockNodeData } from '../model/flow-view.ts'
import type { CanvasBoardCtx } from './types.ts'
import UiIcon from '../../../ui/UiIcon.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps({ id: String, data: { type: Object as PropType<BlockNodeData & { group: string }>, required: true }, selected: Boolean })
const board = inject<CanvasBoardCtx | null>('canvas-board', null)
const RING: Record<string, string> = { producer: 'ring-2 ring-green', user: 'ring-2 ring-blue', path: 'ring-2 ring-blue', dim: 'opacity-40' }
const ring = () => [RING[props.data.role!], props.data.tried === 'dim' ? RING.dim : props.data.tried === 'visited' ? 'ring-2 ring-blue' : '', props.data.current ? 'ring-4 blk-pulse' : '']
const TONE: Record<string, string> = { ok: 'text-green', bad: 'text-red-deep', warn: 'text-amber', neutral: 'text-slate' }
const DOT: Record<string, string> = { ok: 'handle-ok', bad: 'handle-bad', warn: 'handle-warn' }
const original = computed(() => !!board?.originals?.value?.has(props.id))
const mid = computed(() => (props.data.h ? `${props.data.h / 2}px` : undefined))
const edge = () => (props.data.errors ? 'border-red' : props.selected ? 'border-blue ring-2 ring-blue/40' : 'border-blue/40')
</script>

<template>
  <div class="group relative w-full cursor-pointer text-charcoal" :class="{ 'blk-dim': board?.flow.value && !board.flow.value.nodes.has(id) }" :style="{ height: data.h ? `${data.h}px` : undefined }">
    <div class="blk-group-sheet blk-step absolute inset-0 border" aria-hidden="true" />
    <div class="blk-body blk-step blk-group-body absolute inset-0 grid place-items-center border bg-canvas transition group-hover:-translate-y-px" :class="[edge(), ...ring(), original ? 'ring-2 ring-blue' : '']">
      <Handle v-if="data.hasInput" id="in" type="target" :position="Position.Left" class="blk-in" :style="{ top: mid }" />
      <Handle id="note" type="target" :position="Position.Top" :connectable="false" class="opacity-0" />
      <span class="blk-tile grid size-13 place-items-center bg-blue-tint text-heading font-bold text-blue" aria-hidden="true"><UiIcon :name="data.icon" class="size-7" /></span>
    </div>
    <button :id="`group-open-${id}`" type="button" :aria-label="`Nhóm ${data.name}`" aria-expanded="false" title="Mở nhóm" class="blk-chevron nodrag nopan absolute z-10 grid size-6 cursor-pointer place-items-center rounded-pill border border-blue bg-canvas p-0 text-blue hover:bg-blue hover:text-canvas"
      @click.stop="board?.toggleGroup(data.group)" @dblclick.stop>
      <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    <div class="blk-badges absolute -top-2.5 z-10 flex flex-row-reverse gap-1 text-micro font-bold">
      <span v-if="data.errors" :aria-label="`${data.errors} lỗi`" class="rounded-pill border border-red bg-red-tint px-1.5 text-red-deep">{{ data.errors }}</span>
      <span v-if="data.warnings" :aria-label="`${data.warnings} cảnh báo`" class="rounded-pill border border-amber bg-amber-tint px-1.5 text-amber">{{ data.warnings }}</span>
      <span v-if="data.personal" aria-label="Có dữ liệu cá nhân" role="img" class="grid place-items-center rounded-pill border border-smoke bg-canvas px-1.5"><UiIcon name="lock" class="size-3" /></span>
      <span v-if="data.assistant" :aria-label="`${data.assistant} ghi chú của trợ lý`" class="inline-flex items-center gap-0.5 rounded-pill border border-violet bg-canvas px-1.5 text-violet"><UiIcon name="sparkles" class="size-3" />{{ data.assistant }}</span>
      <span v-if="data.uncovered" :aria-label="`${data.uncovered} đường chưa có kịch bản đi qua trong nhóm`" class="rounded-pill border border-red bg-canvas px-1.5 text-red-deep">{{ data.uncovered }} chưa chạy</span>
    </div>
    <span v-if="original" class="blk-original-badge pointer-events-none absolute -top-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-pill bg-blue px-2 text-micro font-semibold text-canvas">bước gốc</span>
    <div class="pointer-events-none absolute left-1/2 top-full mt-2 w-40 -translate-x-1/2 text-center">
      <div class="pointer-events-auto mx-auto line-clamp-2 w-fit max-w-full text-small font-semibold leading-4 text-blue-deep">{{ data.name }}</div>
      <div class="mt-0.5 truncate text-micro text-fog">{{ data.title }}</div>
      <div v-if="data.badge" :title="data.badge" class="mx-auto mt-1 max-w-full truncate rounded-pill bg-blue-tint px-2 text-small text-blue-deep">{{ data.badge }}</div>
    </div>
    <template v-for="row in data.rows" :key="row.port">
      <Handle :id="row.port" type="source" :position="Position.Right" :title="row.label" :style="{ top: `${row.y}px` }"
        class="blk-out after:absolute after:-inset-2" :class="[DOT[row.tone], { 'handle-error': row.error }]" />
      <span v-if="row.short" class="blk-port-label pointer-events-none absolute -mt-1 -translate-y-full whitespace-nowrap text-small font-semibold"
        :class="row.error ? 'text-red-deep' : TONE[row.tone] ?? TONE.neutral" :style="{ top: `${row.y}px` }">{{ row.short }}</span>
      <template v-if="row.free">
        <span class="blk-stub absolute h-0 w-6 border-t border-dashed border-silver" :style="{ top: `${row.y}px` }" />
        <button type="button" :aria-label="row.label ? `Thêm bước sau đường ${row.label}` : 'Thêm bước tiếp theo'" data-insert-trigger
          class="blk-add nodrag nopan absolute grid size-5 -translate-y-1/2 cursor-pointer place-items-center rounded-md border border-silver bg-canvas text-title leading-none text-steel hover:border-blue hover:text-blue"
          :style="{ top: `${row.y}px` }" @click.stop="board?.insertPort(id, row.port, $event.currentTarget)"><UiIcon name="plus" class="size-3.5" /></button>
      </template>
    </template>
  </div>
</template>
