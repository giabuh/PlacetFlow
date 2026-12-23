<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Pages of a list: words for the way back and on, numbers between them. On a phone the numbers give way to "2 / 7". -->
<script setup lang="ts">
import UiButton from './UiButton.vue'
import { pageWindow } from './table.ts'

defineProps<{ pages: number; note?: string; disabled?: boolean }>()
const page = defineModel<number>({ required: true })
const NUMBER = 'h-8 min-w-8 cursor-pointer rounded-button border px-1.5 text-small font-semibold tabular-nums disabled:cursor-not-allowed disabled:opacity-55'
</script>

<template>
  <nav aria-label="Phân trang" class="flex flex-wrap items-center justify-between gap-3 px-4.5 py-3.5">
    <span class="text-small text-fog">{{ note }}</span>
    <div class="flex flex-wrap items-center gap-1.5">
      <UiButton size="sm" icon="chevron-left" :disabled="disabled || page <= 1" @click="page -= 1">Trang trước</UiButton>
      <span class="px-1.5 text-small tabular-nums text-steel sm:hidden">{{ page }} / {{ pages }}</span>
      <template v-for="(n, i) in pageWindow(page, pages)" :key="n ?? `gap-${i}`">
        <span v-if="n === null" class="w-4 text-center text-fog max-sm:hidden" aria-hidden="true">…</span>
        <button v-else type="button" class="max-sm:hidden" :class="[NUMBER, n === page ? 'border-blue bg-blue-tint text-blue-deep' : 'border-transparent text-charcoal hover:bg-paper']"
          :disabled="disabled" :aria-label="`Trang ${n}`" :aria-current="n === page ? 'page' : undefined" @click="page = n">{{ n }}</button>
      </template>
      <UiButton size="sm" :disabled="disabled || page >= pages" @click="page += 1">Trang sau</UiButton>
    </div>
  </nav>
</template>
