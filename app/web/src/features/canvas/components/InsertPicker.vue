<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The block picker that opens at a + button: search, then the block list; Esc or a click outside closes it. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, type PropType } from 'vue'
import BlockList from './BlockList.vue'
import { input } from '../../../ui/classes.ts'
import type { CanvasPoint } from '../model/types.ts'

defineProps({ context: String, at: { type: Object as PropType<CanvasPoint>, required: true }, withEnd: Boolean, port: { type: String, default: undefined } })
const emit = defineEmits(['pick', 'close'])
const q = ref('')
const root = ref<HTMLElement | null>(null)
const search = ref<HTMLInputElement | null>(null)
// The + that opened the picker is not "outside": clicking it toggles the picker itself.
const firstMatch = () => root.value?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.click()
const outside = (e: PointerEvent) => { if (!root.value?.contains(e.target as Node | null) && !(e.target as HTMLElement).closest?.('[data-insert-trigger]')) emit('close') }
onMounted(() => { document.addEventListener('pointerdown', outside, true); search.value?.focus() })
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside, true))
</script>

<template>
  <div ref="root" data-theme-current role="dialog" aria-label="Chọn khối để chèn"
    class="nodrag nopan absolute z-20 flex max-h-80 w-72 flex-col overflow-y-auto rounded-lg border border-card-border bg-canvas shadow-subtle"
    :style="{ left: `${at.x}px`, top: `${at.y}px` }" @keydown.esc.stop.prevent="emit('close')">
    <div class="sticky top-0 z-10 border-b border-ash bg-canvas p-2">
      <p v-if="context" class="mb-2 line-clamp-2 text-small font-semibold wrap-anywhere">{{ context }}</p>
      <input ref="search" @keydown.enter.prevent.stop="firstMatch" v-model="q" type="search" aria-label="Tìm khối" placeholder="Tìm khối" :class="input" class="w-full">
    </div>
    <div class="p-2"><BlockList :query="q" :with-end="withEnd" :port="port" @pick="emit('pick', $event)" /></div>
  </div>
</template>
