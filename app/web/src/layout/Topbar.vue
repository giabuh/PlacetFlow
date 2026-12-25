<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Sticky top bar, the same on every page: the menu, the way into the quick search, what is loading, refresh, the assistant. The page
     says its own name and has its own way back (UiPageHeader). Good news (ui/toast.ts) takes the place of the search field for a moment: nothing moves, and it
     lies over no control. On a phone there is no room for it here: it stands above the daily places (AppShell.vue). -->
<script setup lang="ts">
import { computed } from 'vue'
import UiButton from '../ui/UiButton.vue'
import UiIcon from '../ui/UiIcon.vue'
import UiIconButton from '../ui/UiIconButton.vue'
import UiNotice from '../ui/UiNotice.vue'
import { t } from '../core/terms.ts'
import { news } from '../ui/toast.ts'

defineProps({ busy: String, menuOpen: Boolean, sidebarCollapsed: Boolean,
  // Whether the assistant is open; left out for who has none.
  assistant: { type: Boolean, default: undefined },
  unread: Boolean }) // an answer waits behind it
const emit = defineEmits(['menu', 'toggle-sidebar', 'search', 'refresh', 'assistant'])
const told = computed(() => news().length > 0)
</script>

<template>
  <header class="print:hidden sticky top-0 z-20 flex h-topbar items-center gap-3 border-b border-ash bg-canvas px-4 max-sm:gap-2 sm:px-6">
    <UiIconButton icon="menu" label="Mở menu" class="md:hidden" aria-controls="sidebar" :aria-expanded="menuOpen" @click="emit('menu', $event)" />
    <UiIconButton :icon="sidebarCollapsed ? 'panel-left-open' : 'panel-left-close'" class="max-md:hidden"
      :label="sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'" :title="sidebarCollapsed ? 'Mở rộng thanh bên (Ctrl+B)' : 'Thu gọn thanh bên (Ctrl+B)'"
      aria-controls="sidebar" :aria-expanded="!sidebarCollapsed" aria-keyshortcuts="Control+B Meta+B" @click="emit('toggle-sidebar')" />
    <div class="relative flex min-w-0 flex-1 items-center self-stretch">
      <button id="open-search" type="button" aria-label="Tìm nhanh" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"
        class="flex h-10 w-full max-w-verify cursor-text items-center gap-2.5 rounded-input border border-field bg-canvas px-3 text-left text-body text-fog hover:border-steel" :class="{ 'sm:invisible': told }" @click="emit('search')">
        <UiIcon name="search" />
        <span class="min-w-0 flex-1 truncate">Tìm<span class="max-sm:hidden"> việc, {{ t('deNghi') }}, trang…</span></span>
        <kbd class="rounded-input border border-ash px-1.5 font-mono text-label font-semibold text-slate max-lg:hidden" aria-hidden="true">Ctrl K</kbd>
      </button>
      <UiNotice class="absolute inset-0 max-sm:hidden" :class="{ 'pointer-events-none': !told }" />
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <span role="status" class="text-small text-fog max-lg:sr-only">{{ busy }}</span>
      <UiIconButton icon="refresh-cw" label="Làm mới" :disabled="!!busy" @click="emit('refresh')" />
      <span v-if="assistant !== undefined" class="relative">
        <UiButton id="open-assistant" icon="sparkles" title="Trợ lý (Ctrl+J)" aria-keyshortcuts="Control+J Meta+J" aria-controls="tro-ly" :aria-expanded="assistant" @click="emit('assistant')">Trợ lý<span v-if="unread" class="sr-only">, có câu trả lời mới</span></UiButton>
        <span v-if="unread" id="assistant-unread" class="pointer-events-none absolute -top-1 -right-1 size-3 rounded-pill border-2 border-canvas bg-blue" aria-hidden="true"></span>
      </span>
    </div>
  </header>
</template>
