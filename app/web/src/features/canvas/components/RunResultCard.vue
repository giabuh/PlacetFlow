<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The end of one animated run, top-left of the board (spec 2026-11-11 §4.4): where it ended, how many steps, whether it matched. -->
<script setup lang="ts">
import type { PropType } from 'vue'

defineProps({
  text: { type: String, required: true }, // "Kết thúc: …" or the stop message
  steps: { type: Number, required: true },
  ok: { type: Boolean as PropType<boolean | null>, default: null }, // null: nothing was predicted to compare with
})
defineEmits(['path', 'all'])
</script>

<template>
  <div id="run-card" role="status" class="flex max-w-sm flex-col gap-2 rounded-card border border-ash bg-canvas p-3 text-small shadow-pop">
    <p class="flex flex-wrap items-center gap-x-2">
      <strong class="font-semibold">{{ text }}</strong>
      <span class="text-fog">{{ `· ${steps} bước` }}</span>
      <span v-if="ok !== null" class="font-semibold" :class="ok ? 'text-green' : 'text-red-deep'">{{ ok ? '✓ khớp' : '✕ lệch' }}</span>
    </p>
    <div class="flex flex-wrap gap-2">
      <button id="run-view-path" type="button" class="cursor-pointer rounded-button border border-smoke bg-canvas px-2.5 py-1 hover:bg-paper" @click="$emit('path')">Xem cả đường đi</button>
      <button id="run-view-all" type="button" class="cursor-pointer rounded-button border border-smoke bg-canvas px-2.5 py-1 hover:bg-paper" @click="$emit('all')">Xem toàn bộ</button>
    </div>
  </div>
</template>
