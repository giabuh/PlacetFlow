<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Renders the toast queue (ui/toast.ts) bottom right; mounted once by the app shell. -->
<script setup lang="ts">
import { toasts, dismiss } from './toast.ts'
</script>

<template>
  <div aria-live="polite" class="fixed inset-x-3.5 bottom-3.5 z-60 flex flex-col items-end gap-2 sm:left-auto sm:right-5 sm:bottom-5">
    <div v-for="t in toasts" :key="t.id" class="flex w-full items-start gap-2.5 rounded-md border-2 border-card-border bg-canvas p-3 shadow-overlay sm:w-toast">
      <span class="grid size-6.5 shrink-0 place-items-center rounded-input" aria-hidden="true"
        :class="t.tone === 'bad' ? 'bg-red-tint text-red' : t.tone === 'info' ? 'bg-blue-tint text-blue-deep' : 'bg-green-tint text-green'">{{ t.tone === 'bad' ? '!' : t.tone === 'info' ? 'i' : '✓' }}</span>
      <p class="min-w-0 flex-1 text-small wrap-anywhere"><b class="font-semibold">{{ t.title }}</b><template v-if="t.message"><br />{{ t.message }}</template></p>
      <button type="button" class="cursor-pointer text-fog hover:text-charcoal" aria-label="Đóng thông báo" @click="dismiss(t.id)">×</button>
    </div>
  </div>
</template>
