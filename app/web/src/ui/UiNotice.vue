<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The last good news (ui/toast.ts): in the room the top bar gives it, on a phone in a row of its own above the daily places. The region is
     always there, so what appears in it is read out. -->
<script setup lang="ts">
import { computed } from 'vue'
import UiIcon from './UiIcon.vue'
import { dismiss, news } from './toast.ts'

const notice = computed(() => news().at(-1))
</script>

<template>
  <div aria-live="polite" class="flex items-center">
    <div v-if="notice" :key="notice.id" data-notice class="flex max-h-full max-w-full items-center gap-2 rounded-input bg-green-tint px-2.5 py-1 max-sm:w-full max-sm:border max-sm:border-green max-sm:py-2">
      <UiIcon name="circle-check" class="text-green" />
      <p class="line-clamp-2 min-w-0 flex-1 text-small text-charcoal wrap-anywhere max-sm:line-clamp-none"><b class="font-semibold">{{ notice.title }}</b><template v-if="notice.message"> · {{ notice.message }}</template></p>
      <button type="button" class="grid size-6 shrink-0 cursor-pointer pointer-coarse:size-10 place-items-center text-slate hover:text-charcoal" aria-label="Đóng thông báo" @click="news().forEach((x) => dismiss(x.id))"><UiIcon name="x" /></button>
    </div>
  </div>
</template>
