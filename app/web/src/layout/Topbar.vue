<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Sticky top bar: where you are, what is loading, refresh, and a shortcut to the catalog. The shortcut is secondary:
     each screen keeps its one primary button for its own decisive action. -->
<script setup>
import UiButton from '../ui/UiButton.vue'
import { t } from '../terms.js'

defineProps({ title: String, crumb: String, busy: String, canStart: Boolean, menuOpen: Boolean })
const emit = defineEmits(['menu', 'refresh', 'create'])
</script>

<template>
  <header class="sticky top-0 z-20 flex h-18 items-center justify-between gap-3 border-b border-ash bg-canvas/94 px-3.5 backdrop-blur-md md:px-7">
    <div class="flex min-w-0 items-center gap-3">
      <button type="button" class="grid size-9 shrink-0 cursor-pointer place-items-center rounded-button border border-ash bg-canvas md:hidden"
        aria-label="Mở menu" aria-controls="sidebar" :aria-expanded="menuOpen" @click="emit('menu', $event)">☰</button>
      <div class="min-w-0">
        <p class="truncate text-micro text-fog">{{ crumb }}</p>
        <h1 class="mt-0.5 truncate text-heading font-semibold">{{ title }}</h1>
      </div>
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <span role="status" class="text-small text-fog max-sm:sr-only">{{ busy }}</span>
      <UiButton :disabled="!!busy" @click="emit('refresh')">Làm mới</UiButton>
      <UiButton v-if="canStart" class="max-sm:hidden" @click="emit('create')">＋ Tạo {{ t('deNghi') }}</UiButton>
    </div>
  </header>
</template>
