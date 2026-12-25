<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Page frame: sidebar, top bar, the page heading row, the shared error, then the screen. -->
<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onBeforeUnmount, watch, type ComponentPublicInstance, type PropType } from 'vue'
import type { AccountLink, NavGroup, NavItem, ShellUser } from './nav.ts'
import BottomNav from './BottomNav.vue'
import Sidebar from './Sidebar.vue'
import Topbar from './Topbar.vue'
import UiAlert from '../ui/UiAlert.vue'
import UiNotice from '../ui/UiNotice.vue'
import UiToastStack from '../ui/UiToastStack.vue'
import UiPageHeader from '../ui/UiPageHeader.vue'

const SIDEBAR_KEY = 'placetflow-sidebar-collapsed'
const readCollapsed = () => {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(SIDEBAR_KEY) === '1' } catch { return false }
}
const writeCollapsed = (value: boolean) => {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(SIDEBAR_KEY, value ? '1' : '0') } catch {}
}

const props = defineProps({
  groups: { type: Array as PropType<NavGroup[]>, required: true },
  current: String,
  title: String,
  heading: String,
  desc: String,
  // The way back of a page below the first level, by the name of the place.
  back: Object as PropType<{ label: string; href: string }>,
  busy: String,
  user: { type: Object as PropType<ShellUser>, required: true },
  unit: String,
  canCreate: Boolean,
  links: Array as PropType<AccountLink[]>,
  ready: { type: Boolean, default: true }, // what the menu holds is known
  daily: { type: Array as PropType<NavItem[]>, default: () => [] }, // the bar at the bottom of a phone
  assistant: { type: Boolean, default: undefined }, // open; on a wide screen its column takes room beside the page
  unread: Boolean,
  error: String,
  // A full-bleed page (the canvas) fills the area under the top bar: no heading row, no page padding.
  bleed: Boolean,
  // A page that draws UiPageHeader itself (an application, a register), because its buttons follow what it read. It has the h1.
  ownHeader: Boolean,
})
const emit = defineEmits(['navigate', 'search', 'refresh', 'logout', 'assistant'])

// Below 760px the sidebar is a drawer: while closed it is inert (no Tab stops, hidden from screen readers);
// opening moves focus into it and closing gives focus back to the ☰ button.
const main = ref<HTMLElement>()
const header = ref<{ focus: () => void } | null>(null)
const plain = ref<HTMLElement | null>(null)
// A page opened: the reader starts at its name.
defineExpose({ focusHeading: () => (header.value ?? { focus: () => (plain.value ?? main.value?.querySelector<HTMLElement>('h1') ?? main.value)?.focus({ preventScroll: true }) }).focus() })
const drawer = ref(false)
const desktop = ref(true)
const collapsed = ref(readCollapsed())
// The canvas needs the width: there the rail stands until it is opened, and that choice is not kept.
const opened = ref(false)
const rail = computed(() => desktop.value && (props.bleed ? !opened.value : collapsed.value))
const sidebar = ref<ComponentPublicInstance | null>(null)
let opener: HTMLElement | null = null
let wide: MediaQueryList | null = null

const intoMenu = () => nextTick(() => sidebar.value?.$el.querySelector(props.ready ? 'nav a' : 'a')?.focus())
function openDrawer(event?: Event) {
  opener = event?.currentTarget as HTMLElement | null ?? null
  drawer.value = true
  intoMenu()
}
// Opened before the entries came: the reader goes on to them.
watch(() => props.ready, () => { if (drawer.value) intoMenu() })
function closeDrawer() {
  if (!drawer.value) return
  drawer.value = false
  nextTick(() => opener?.focus())
}
function toggleSidebar() {
  if (props.bleed) { opened.value = !opened.value; return }
  collapsed.value = !collapsed.value
  writeCollapsed(collapsed.value)
}
function navigate(id: string) {
  closeDrawer()
  emit('navigate', id)
}
const onKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') { closeDrawer(); return }
  if (!desktop.value || event.altKey || event.shiftKey) return
  if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'b') return
  const target = event.target as HTMLElement | null
  if (target?.closest?.('input, textarea, select, [contenteditable]')) return
  if (document.querySelector('[role="dialog"], dialog[open]')) return
  event.preventDefault()
  toggleSidebar()
}
const resize = (event: MediaQueryListEvent) => {
  desktop.value = event.matches
  if (event.matches) drawer.value = false
}
onMounted(() => {
  wide = matchMedia('(min-width: 760px)')
  desktop.value = wide.matches
  wide.addEventListener('change', resize)
  document.addEventListener('keydown', onKeydown)
})
onBeforeUnmount(() => {
  wide?.removeEventListener('change', resize)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div class="min-h-screen bg-paper-soft">
    <button v-if="!drawer" type="button" class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-canvas focus:p-3" @click="main?.focus()">Đến nội dung chính</button>
    <div v-if="drawer" class="fixed inset-0 z-30 bg-ink/45 md:hidden" aria-hidden="true" @click="closeDrawer"></div>
    <Sidebar ref="sidebar" :groups="groups" :current="current" :user="user" :unit="unit" :can-create="canCreate" :links="links" :ready="ready" :open="drawer" :collapsed="rail" :inert="(!drawer && !desktop) || undefined"
      @navigate="navigate" @logout="emit('logout')" @close="closeDrawer" />
    <div :inert="drawer || undefined" class="shell-slide flex min-h-dvh min-w-0 flex-col motion-reduce:transition-none print:ml-0"
      :class="[rail ? 'md:ml-18' : 'md:ml-60', assistant && 'dock:mr-assistant print:mr-0']">
      <Topbar :busy="busy" :assistant="assistant" :unread="unread" :menu-open="drawer" :sidebar-collapsed="rail"
        @menu="openDrawer" @toggle-sidebar="toggleSidebar" @search="emit('search')" @refresh="emit('refresh')" @assistant="emit('assistant')" />
      <!-- The page name is the one h1, here, with the way back above it. -->
      <main ref="main" tabindex="-1" class="scroll-mt-16 flex-1 focus:outline-none" :class="bleed ? 'flex min-h-0 flex-col' : 'mx-auto w-full max-w-wide px-4 py-5 max-sm:pb-24 sm:px-6 lg:px-8 lg:py-6'">
        <h1 v-if="bleed" ref="plain" tabindex="-1" class="sr-only">{{ heading || title }}</h1>
        <UiPageHeader v-else-if="!ownHeader" ref="header" :title="heading || title || ''" :description="desc" :back="back" class="mb-5">
          <template v-if="$slots['page-actions']" #actions><slot name="page-actions" /></template>
        </UiPageHeader>
        <UiAlert v-if="error" tone="error" :class="bleed ? 'm-4' : 'mb-5'">{{ error }}</UiAlert>
        <slot />
      </main>
      <!-- The last rows of the column, so they follow the sidebar and cover nothing: the bar of a page (UiActionBar puts it there), or the
           daily places. On a phone what was just done stands above them, outside the height of the page: nothing moves when it goes, and the
           page ends with room for it (max-sm:pb-24). -->
      <div class="action-bar">
        <div class="relative"><UiNotice class="pointer-events-none absolute inset-x-0 bottom-0 px-3 pb-2 sm:hidden" /></div>
        <div id="action-bar"></div>
        <BottomNav v-if="!bleed && daily.length" :items="daily" :current="current" @navigate="navigate" />
      </div>
    </div>
    <UiToastStack top-bar :class="assistant && 'dock:right-beside-assistant'" />
  </div>
</template>
