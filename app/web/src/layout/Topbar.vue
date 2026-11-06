<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Sticky top bar: where you are (breadcrumb), what is loading, refresh, and a shortcut to the catalog. The shortcut is secondary:
     each screen keeps its one primary button for its own decisive action. -->
<script setup>
import { computed } from 'vue'
import UiButton from '../ui/UiButton.vue'
import { t } from '../core/terms.js'

const props = defineProps({ crumb: String, busy: String, canStart: Boolean, menuOpen: Boolean })
const emit = defineEmits(['menu', 'apps', 'search', 'refresh', 'create'])
const trail = computed(() => String(props.crumb ?? '').split(' / ').filter(Boolean))
</script>

<template>
  <header class="sticky top-0 z-20 flex h-15 items-center justify-between gap-3 border-b border-ash bg-canvas px-4 sm:px-6">
    <div class="flex min-w-0 items-center gap-3">
      <button type="button" class="grid size-9 shrink-0 cursor-pointer place-items-center rounded-input border border-ash bg-canvas md:hidden"
        aria-label="Mở menu" aria-controls="sidebar" :aria-expanded="menuOpen" @click="emit('menu', $event)">☰</button>
      <nav aria-label="Vị trí" class="min-w-0 truncate text-small text-fog">
        <template v-for="(c, i) in trail" :key="i">
          <span v-if="i" class="px-1 text-silver" aria-hidden="true">/</span>
          <span :class="i === trail.length - 1 ? 'font-semibold text-charcoal' : ''" :aria-current="i === trail.length - 1 ? 'page' : undefined">{{ c }}</span>
        </template>
      </nav>
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <span role="status" class="text-small text-fog max-sm:sr-only">{{ busy }}</span>
      <UiButton aria-label="Ứng dụng" class="max-sm:hidden" @click="emit('apps')">Ứng dụng</UiButton>
      <button type="button" aria-keyshortcuts="Control+K Meta+K"
        class="flex h-9 cursor-pointer items-center gap-3 rounded-full border border-ash bg-paper-soft px-3 hover:border-smoke-hover text-small text-fog max-sm:px-2.5" @click="emit('search')">
        <span>Tìm nhanh</span>
        <kbd class="rounded-input border border-ash bg-canvas px-1.5 font-sans text-micro text-fog max-md:hidden" aria-hidden="true">Ctrl K</kbd>
      </button>
      <UiButton :disabled="!!busy" class="max-sm:px-2.5" @click="emit('refresh')">Làm mới</UiButton>
      <UiButton v-if="canStart" variant="primary" class="max-sm:hidden" @click="emit('create')">+ Tạo {{ t('deNghi') }}</UiButton>
    </div>
  </header>
</template>
