<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- ⓘ: the small print of a card (who wrote it, how fresh, that the reviewer decides), one press away instead of always shown. -->
<script setup lang="ts">
import { ref, watch, onBeforeUnmount, type PropType } from 'vue'

defineProps({ id: { type: String, required: true }, lines: { type: Array as PropType<string[]>, required: true }, down: Boolean })
const open = ref(false)
const root = ref<HTMLElement | null>(null)
// A press anywhere else closes it: Safari does not focus a pressed button, so blur alone never fires there.
const outside = (e: Event) => { if (!root.value?.contains?.(e.target as Node | null)) open.value = false }
watch(open, (now) => {
  if (now) document.addEventListener('pointerdown', outside)
  else document.removeEventListener('pointerdown', outside)
})
onBeforeUnmount(() => document.removeEventListener('pointerdown', outside))
</script>

<template>
  <span ref="root" class="relative inline-flex">
    <button :id="id" type="button" aria-label="Ghi chú" :aria-expanded="open" :aria-controls="open ? `${id}-noi-dung` : undefined"
      class="grid size-7 place-items-center rounded-pill border border-ash text-small text-steel hover:bg-paper"
      @click="open = !open" @keydown="(e) => e.key === 'Escape' && (open = false)" @blur="open = false">ⓘ</button>
    <!-- Upward inside cards so the bottom edge never clips it; `down` opens downward when placed at the top of a page. -->
    <span v-if="open" :id="`${id}-noi-dung`" role="note"
      class="absolute right-0 z-20 flex w-72 max-w-xs flex-col gap-1 rounded-md border border-ash bg-canvas p-3 text-micro text-steel shadow-subtle"
      :class="down ? 'top-full mt-1' : 'bottom-full mb-1'">
      <span v-for="l in lines" :key="l">{{ l }}</span>
    </span>
  </span>
</template>
