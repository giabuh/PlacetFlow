<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Sticky top bar: where you are (breadcrumb), what is loading, refresh, and a shortcut to the catalog. The shortcut is secondary:
     each screen keeps its one primary button for its own decisive action. Good news (ui/toast.ts) takes the place of the breadcrumb for a
     moment: the one room that holds no control at any width, and nothing moves. Below lg the buttons are icons to leave it that room. -->
<script setup lang="ts">
import { computed } from 'vue'
import UiButton from '../ui/UiButton.vue'
import UiIcon from '../ui/UiIcon.vue'
import UiIconButton from '../ui/UiIconButton.vue'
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
      <UiIconButton icon="menu" label="Mở menu" class="md:hidden" aria-controls="sidebar" :aria-expanded="menuOpen" @click="emit('menu', $event)" />
      <UiIconButton :icon="sidebarCollapsed ? 'panel-left-open' : 'panel-left-close'" class="max-md:hidden"
        :label="sidebarCollapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'" :title="sidebarCollapsed ? 'Mở rộng thanh bên (Ctrl+B)' : 'Thu gọn thanh bên (Ctrl+B)'"
        aria-controls="sidebar" :aria-expanded="!sidebarCollapsed" aria-keyshortcuts="Control+B Meta+B" @click="emit('toggle-sidebar')" />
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
        class="flex h-10 cursor-pointer items-center gap-3 rounded-button border border-field bg-canvas px-3 text-small text-steel transition-colors hover:border-steel hover:text-charcoal max-lg:w-10 max-lg:justify-center max-lg:px-0" @click="emit('search')">
        <UiIcon name="search" />
        <span class="max-lg:sr-only">Tìm nhanh</span>
        <kbd class="rounded-input border border-ash bg-canvas px-1.5 font-mono text-micro font-semibold text-slate max-lg:hidden" aria-hidden="true">Ctrl K</kbd>
      </button>
      <UiIconButton icon="refresh-cw" label="Làm mới" variant="secondary" :disabled="!!busy" @click="emit('refresh')" />
      <button v-if="assistant !== undefined" type="button" aria-controls="tro-ly-noi" :aria-expanded="assistant" :aria-label="assistant ? 'Đóng trợ lý' : 'Mở trợ lý'" title="Trợ lý"
        class="grid size-10 cursor-pointer place-items-center rounded-button bg-blue text-canvas hover:bg-blue-deep sm:hidden" @click="emit('assistant')">
        <UiIcon name="sparkles" class="size-5" />
      </button>
      <UiButton v-if="canStart" variant="primary" icon="plus" class="max-sm:hidden" @click="emit('create')">Tạo {{ t('deNghi') }}</UiButton>
    </div>
  </header>
</template>
