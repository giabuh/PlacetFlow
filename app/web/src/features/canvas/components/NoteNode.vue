<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A sticky note: free text committed on blur, and a link to one block. -->
<script setup lang="ts">
import { inject, ref, watch, type PropType } from 'vue'
import { Handle, Position } from '@vue-flow/core'
import { cleanText } from '../model/text.ts'
import type { NoteNodeData } from '../model/flow-view.ts'
import type { CanvasBoardCtx } from './types.ts'
import UiIcon from '../../../ui/UiIcon.vue'

defineOptions({ inheritAttrs: false })
const props = defineProps({ id: String, data: { type: Object as PropType<NoteNodeData>, required: true }, selected: Boolean })
const board = inject<CanvasBoardCtx | null>('canvas-board', null)
const text = ref(props.data.text)
watch(() => props.data.text, (t) => { text.value = t })
function commit() {
  const clean = cleanText(text.value)
  text.value = clean
  if (clean !== props.data.text) board?.noteText(props.id, clean)
}
</script>

<template>
  <div class="flex h-full w-full flex-col gap-1 rounded-card border bg-amber-tint p-2 text-charcoal"
    :class="[selected ? 'border-blue ring-2 ring-blue/40' : 'border-amber', board?.flow.value && 'blk-dim']">
    <!-- The textarea is nodrag, so this strip is the grip that moves the note, and the only way to remove it with the mouse. -->
    <div class="flex cursor-grab items-center justify-between text-small text-steel">
      <span aria-hidden="true">⠿ Ghi chú</span>
      <button type="button" aria-label="Xóa ghi chú" class="nodrag nopan grid size-6 cursor-pointer place-items-center rounded-pill hover:bg-paper hover:text-charcoal" @click.stop="board?.noteRemove(id)"><UiIcon name="x" class="size-4" /></button>
    </div>
    <textarea v-model="text" maxlength="2000" aria-label="Ghi chú" rows="3"
      class="nodrag nopan nowheel min-h-0 w-full flex-1 resize-none bg-transparent text-small outline-none" @blur="commit" />
    <div class="flex items-center justify-end gap-2">
      <button v-if="data.linked" type="button" class="nodrag nopan cursor-pointer text-small text-blue hover:underline" @click.stop="board?.noteLink(id, null)">Bỏ nối</button>
      <button type="button" aria-label="Nối ghi chú với một khối" :aria-pressed="board?.linking.value === id"
        class="nodrag nopan grid size-6 cursor-pointer place-items-center rounded-pill border hover:bg-paper" :class="board?.linking.value === id ? 'border-blue bg-canvas text-blue' : 'border-amber'"
        @click.stop="board?.linkNote(id)"><UiIcon name="link" class="size-4" /></button>
    </div>
    <Handle id="link" type="source" :position="Position.Bottom" :connectable="false" class="opacity-0" />
  </div>
</template>
