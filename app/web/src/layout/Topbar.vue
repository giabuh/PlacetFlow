<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Sticky top bar: where you are (breadcrumb), what is loading, refresh, and a shortcut to the catalog. The shortcut is secondary:
     each screen keeps its one primary button for its own decisive action. Good news (ui/toast.ts) takes the place of the breadcrumb for a
     moment: the one room that holds no control at any width, and nothing moves. Below lg the buttons are icons to leave it that room. -->
<script setup lang="ts">
import { computed } from 'vue'
import UiButton from '../ui/UiButton.vue'
import NavIcon from './NavIcon.vue'
import { t } from '../core/terms.ts'
import UiNotice from '../ui/UiNotice.vue'
import { news } from '../ui/toast.ts'

const props = defineProps({ crumb: String, busy: String, canStart: Boolean, menuOpen: Boolean, sidebarCollapsed: Boolean,
  // Whether the assistant is open; left out for who has none. Wider screens have its floating button (TroLyNoi.vue).
  assistant: { type: Boolean, default: undefined } })
const emit = defineEmits(['menu', 'toggle-sidebar', 'apps', 'search', 'refresh', 'create', 'assistant'])
const trail = computed(() => String(props.crumb ?? '').split(' / ').filter(Boolean))
</script>

<template>
  <header class="print:hidden sticky top-0 z-20 flex h-topbar items-center justify-between gap-3 border-b border-ash bg-canvas px-4 sm:px-6">
    <div class="flex min-w-0 flex-1 items-center gap-3 self-stretch">
      <button type="button" class="grid size-9 shrink-0 cursor-pointer place-items-center rounded-input border border-ash bg-canvas md:hidden"
        aria-label="Mở menu" aria-controls="sidebar" :aria-expanded="menuOpen" @click="emit('menu', $event)">☰</button>
      <button type="button"
        class="hidden size-9 shrink-0 cursor-pointer place-items-center rounded-input border border-smoke bg-paper-soft text-slate shadow-subtle transition hover:border-blue hover:bg-blue-tint hover:text-blue-deep md:grid"
        :aria-label="sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'"
        :title="sidebarCollapsed ? 'Mở rộng thanh bên (Ctrl+B)' : 'Thu gọn thanh bên (Ctrl+B)'"
        aria-controls="sidebar" :aria-expanded="!sidebarCollapsed" aria-keyshortcuts="Control+B Meta+B"
        @click="emit('toggle-sidebar')">
        <NavIcon :name="sidebarCollapsed ? 'panel-left-open' : 'panel-left-close'" />
      </button>
      <div class="relative flex min-w-0 flex-1 items-center self-stretch">
      <nav aria-label="Vị trí" class="min-w-0 truncate text-small text-fog" :class="{ 'opacity-0': news().length }">
        <template v-for="(c, i) in trail" :key="i">
          <span v-if="i" class="px-1 text-silver max-sm:hidden" aria-hidden="true">/</span>
          <span :class="i === trail.length - 1 ? 'font-semibold text-charcoal' : 'max-sm:hidden'" :aria-current="i === trail.length - 1 ? 'page' : undefined">{{ c }}</span>
        </template>
      </nav>
      <UiNotice class="absolute inset-0" />
      </div>
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <span role="status" class="text-small text-fog max-lg:sr-only" :class="{ 'sr-only': news().length }">{{ busy }}</span>
      <button type="button" aria-keyshortcuts="Control+K Meta+K"
        class="flex h-9 cursor-pointer items-center gap-3 rounded-button border border-smoke bg-paper-soft px-3 text-small text-fog shadow-subtle transition hover:border-smoke-hover hover:text-charcoal max-lg:px-2.5" @click="emit('search')">
        <svg class="size-4 lg:hidden" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/></svg>
        <span class="max-lg:sr-only">Tìm nhanh</span>
        <kbd class="rounded-input border border-ash bg-canvas px-1.5 font-mono text-micro font-semibold text-slate max-lg:hidden" aria-hidden="true">Ctrl K</kbd>
      </button>
      <UiButton :disabled="!!busy" class="max-lg:px-2.5" @click="emit('refresh')">
        <svg class="size-4 lg:hidden" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" /></svg>
        <span class="max-lg:sr-only">Làm mới</span>
      </UiButton>
      <button v-if="assistant !== undefined" type="button" aria-controls="tro-ly-noi" :aria-expanded="assistant" :aria-label="assistant ? 'Đóng trợ lý' : 'Mở trợ lý'" title="Trợ lý"
        class="grid size-9 cursor-pointer place-items-center rounded-button bg-blue text-canvas hover:bg-blue-deep sm:hidden" @click="emit('assistant')">
        <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" aria-hidden="true"><path d="M12 2l1.9 5.6 5.6 1.9-5.6 1.9L12 17l-1.9-5.6-5.6-1.9 5.6-1.9z" /><path d="M19 15l.8 2.2 2.2.8-2.2.8L19 21l-.8-2.2-2.2-.8 2.2-.8z" /></svg>
      </button>
      <UiButton v-if="canStart" variant="primary" class="max-sm:hidden" @click="emit('create')">+ Tạo {{ t('deNghi') }}</UiButton>
    </div>
  </header>
</template>
