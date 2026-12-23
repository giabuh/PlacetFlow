<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Renders the toast queue (ui/toast.ts) bottom right, on a phone at the top: a form keeps its main button at the bottom there, and of several good news only the last shows. Mounted once by the app shell.
     topBar: the page has the top bar, which shows good news where it covers no control (UiNotice.vue); only failures come here. -->
<script setup lang="ts">
import { computed } from 'vue'
import UiIcon from './UiIcon.vue'
import UiIconButton from './UiIconButton.vue'
import { toasts, dismiss } from './toast.ts'

const props = defineProps<{ topBar?: boolean }>()
const shown = computed(() => props.topBar ? toasts.filter((t) => t.tone === 'bad') : toasts)
</script>

<template>
  <div aria-live="polite" class="fixed inset-x-3.5 top-3.5 z-60 flex flex-col items-end gap-2 sm:top-auto sm:right-5 sm:bottom-5 sm:left-auto">
    <div v-for="t in shown" :key="t.id" class="flex w-full items-start gap-2.5 rounded-md border border-ash bg-canvas p-3 shadow-overlay sm:w-toast"
      :class="t.tone !== 'bad' && 'max-sm:not-last:hidden'">
      <span class="grid size-6.5 shrink-0 place-items-center rounded-input" aria-hidden="true"
        :class="t.tone === 'bad' ? 'bg-red-tint text-red' : 'bg-green-tint text-green'"><UiIcon :name="t.tone === 'bad' ? 'circle-alert' : 'check'" /></span>
      <p class="min-w-0 flex-1 text-small wrap-anywhere"><b class="font-semibold">{{ t.title }}</b><template v-if="t.message"><br />{{ t.message }}</template></p>
      <UiIconButton icon="x" label="Đóng thông báo" size="sm" @click="dismiss(t.id)" />
    </div>
  </div>
</template>
