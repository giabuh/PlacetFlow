<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The end of one animated run, top-left of the board (spec 2026-11-11 §4.4): where it ended, how many steps, whether it matched. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import UiIcon from '../../../ui/UiIcon.vue'
import UiButton from '../../../ui/UiButton.vue'

defineProps({
  text: { type: String, required: true }, // "Kết thúc: …" or the stop message
  steps: { type: Number, required: true },
  ok: { type: Boolean as PropType<boolean | null>, default: null }, // null: nothing was predicted to compare with
})
defineEmits(['path', 'all'])
</script>

<template>
  <div id="run-card" role="status" class="flex max-w-sm flex-col gap-2 rounded-card border border-ash bg-canvas p-3 text-small shadow-overlay">
    <p class="flex flex-wrap items-center gap-x-2">
      <strong class="font-semibold">{{ text }}</strong>
      <span class="text-fog">{{ `· ${steps} bước` }}</span>
      <span v-if="ok !== null" class="inline-flex items-center gap-1 font-semibold" :class="ok ? 'text-green' : 'text-red-deep'"><UiIcon :name="ok ? 'check' : 'x'" class="size-4" />{{ ok ? 'đi đúng các bước bạn đặt' : 'khác các bước bạn đặt' }}</span>
    </p>
    <div class="flex flex-wrap gap-2">
      <UiButton id="run-view-path" size="sm" @click="$emit('path')">Xem cả đường đi</UiButton>
      <UiButton id="run-view-all" size="sm" @click="$emit('all')">Xem toàn bộ</UiButton>
    </div>
  </div>
</template>
