<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Sticky top bar: where you are, what is loading, refresh, and a shortcut to the catalog. The shortcut is secondary:
     each screen keeps its one primary button for its own decisive action. -->
<script setup>
import { computed } from 'vue'
import UiButton from '../ui/UiButton.vue'
import { t } from '../core/terms.js'

const props = defineProps({ title: String, crumb: String, busy: String, canStart: Boolean, menuOpen: Boolean })
const emit = defineEmits(['menu', 'apps', 'search', 'refresh', 'create'])
// The breadcrumb's path before the page: "Công việc / Hộp việc" shows "Công việc /" then the page title as the h1.
const trail = computed(() => String(props.crumb ?? '').split(' / ').slice(0, -1).join(' / '))
</script>

<template>
  <header class="sticky top-0 z-20 flex h-15 items-center justify-between gap-3 border-b border-ash bg-canvas/94 px-3.5 backdrop-blur-md md:px-6">
    <div class="flex min-w-0 items-center gap-3">
      <button type="button" class="grid size-9 shrink-0 cursor-pointer place-items-center rounded-input border border-ash bg-canvas md:hidden"
        aria-label="Mở menu" aria-controls="sidebar" :aria-expanded="menuOpen" @click="emit('menu', $event)">☰</button>
      <div class="flex min-w-0 items-baseline gap-2">
        <p v-if="trail" class="shrink-0 text-fog max-md:hidden">{{ trail }} <span class="px-1 text-silver" aria-hidden="true">/</span></p>
        <h1 class="truncate font-display text-title font-bold">{{ title }}</h1>
      </div>
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <span role="status" class="text-small text-fog max-sm:sr-only">{{ busy }}</span>
      <UiButton aria-label="Ứng dụng" class="max-sm:hidden" @click="emit('apps')">Ứng dụng</UiButton>
      <UiButton aria-keyshortcuts="Control+K Meta+K" class="max-sm:px-2.5" @click="emit('search')">
        <span>Tìm nhanh</span>
        <kbd class="rounded-input border border-ash bg-paper px-1.5 py-0.5 font-sans text-micro text-fog max-md:hidden" aria-hidden="true">Ctrl K</kbd>
      </UiButton>
      <UiButton :disabled="!!busy" class="max-sm:px-2.5" @click="emit('refresh')">Làm mới</UiButton>
      <UiButton v-if="canStart" variant="primary" class="max-sm:hidden" @click="emit('create')">+ Tạo {{ t('deNghi') }}</UiButton>
    </div>
  </header>
</template>
