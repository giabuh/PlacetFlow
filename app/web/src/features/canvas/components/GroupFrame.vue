<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The frame of an expanded group (spec 2026-11-11 nhom-khoi §1.3): a soft rounded background behind its members, a header with the
     group's name and a chevron that collapses it. Only the header takes the pointer; the members above it keep theirs. -->
<script setup lang="ts">
import { inject, type PropType } from 'vue'
import type { GroupFrameNodeData } from '../model/flow-view.ts'
import type { CanvasBoardCtx } from './types.ts'

defineOptions({ inheritAttrs: false })
defineProps({ id: String, data: { type: Object as PropType<GroupFrameNodeData>, required: true } })
const board = inject<CanvasBoardCtx | null>('canvas-board', null)
</script>

<template>
  <div class="blk-frame size-full">
    <div class="blk-frame-head flex items-center justify-between gap-2 pl-4 pr-2 text-small font-semibold text-blue-deep" @mouseenter="board?.hoverFrame(id, true)" @mouseleave="board?.hoverFrame(id, false)">
      <span class="min-w-0 truncate">{{ data.header }}</span>
      <button :id="`group-close-${id}`" type="button" :aria-label="`Nhóm ${data.name}`" aria-expanded="true" title="Thu gọn nhóm" class="nodrag nopan grid size-6 shrink-0 cursor-pointer place-items-center rounded-pill border border-blue bg-canvas p-0 text-blue hover:bg-blue hover:text-canvas"
        @click.stop="board?.toggleGroup(data.group)">
        <svg class="size-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
      </button>
    </div>
  </div>
</template>
