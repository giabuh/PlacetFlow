<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Page frame: sidebar, top bar, the page heading row, the shared error, then the screen. -->
<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onBeforeUnmount, type ComponentPublicInstance, type PropType } from 'vue'
import type { NavGroup, ShellUser } from './nav.ts'
import Sidebar from './Sidebar.vue'
import Topbar from './Topbar.vue'
import UiAlert from '../ui/UiAlert.vue'
import UiToastStack from '../ui/UiToastStack.vue'
import { vVaoTrang } from '../ui/reveal.ts'

const SIDEBAR_KEY = 'placetflow-sidebar-collapsed'
const readCollapsed = () => {
  try { return typeof localStorage !== 'undefined' && localStorage.getItem(SIDEBAR_KEY) === '1' } catch { return false }
}
const writeCollapsed = (value: boolean) => {
  try { if (typeof localStorage !== 'undefined') localStorage.setItem(SIDEBAR_KEY, value ? '1' : '0') } catch {}
}

defineProps({
  groups: { type: Array as PropType<NavGroup[]>, required: true },
  current: String,
  title: String,
  heading: String,
  desc: String,
  crumb: String,
  busy: String,
  user: { type: Object as PropType<ShellUser>, required: true },
  unit: String,
  canStart: Boolean,
  assistant: { type: Boolean, default: undefined },
  error: String,
  // A full-bleed page (the canvas) fills the area under the top bar: no heading row, no page padding.
  bleed: Boolean,
  // A page with its own top row (Tổng quan, an open case) drops the visual heading row while keeping padding and an sr-only h1.
  noHeader: Boolean,
})
const emit = defineEmits(['navigate', 'search', 'refresh', 'create', 'logout', 'assistant'])

// Below 760px the sidebar is a drawer: while closed it is inert (no Tab stops, hidden from screen readers);
// opening moves focus into it and closing gives focus back to the ☰ button.
const main = ref<HTMLElement>()
const drawer = ref(false)
const desktop = ref(true)
const collapsed = ref(readCollapsed())
const rail = computed(() => desktop.value && collapsed.value)
const sidebar = ref<ComponentPublicInstance | null>(null)
let opener: HTMLElement | null = null
let wide: MediaQueryList | null = null

function openDrawer(event?: Event) {
  opener = event?.currentTarget as HTMLElement | null ?? null
  drawer.value = true
  nextTick(() => sidebar.value?.$el.querySelector('nav button')?.focus())
}
function closeDrawer() {
  if (!drawer.value) return
  drawer.value = false
  nextTick(() => opener?.focus())
}
function toggleSidebar() {
  collapsed.value = !collapsed.value
  writeCollapsed(collapsed.value)
}
function navigate(id: string) {
  closeDrawer()
  emit('navigate', id)
  nextTick(() => main.value?.focus({preventScroll:true}))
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
  <div class="min-h-screen" :class="bleed ? 'bg-ledger' : 'bg-paper-soft'">
    <button v-if="!drawer" type="button" class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-canvas focus:p-3" @click="main?.focus()">Đến nội dung chính</button>
    <div v-if="drawer" class="fixed inset-0 z-30 bg-ink/45 md:hidden" aria-hidden="true" @click="closeDrawer"></div>
    <Sidebar ref="sidebar" :groups="groups" :current="current" :user="user" :unit="unit" :open="drawer" :collapsed="rail" :inert="(!drawer && !desktop) || undefined"
      @navigate="navigate" @logout="emit('logout')" @close="closeDrawer" />
    <div :inert="drawer || undefined" class="shell-slide min-w-0 motion-reduce:transition-none md:min-h-screen print:ml-0"
      :class="rail ? 'md:ml-18' : 'md:ml-68'">
      <Topbar :crumb="crumb" :busy="busy" :can-start="canStart" :assistant="assistant" :menu-open="drawer" :sidebar-collapsed="rail"
        @menu="openDrawer" @toggle-sidebar="toggleSidebar" @apps="navigate('home')" @search="emit('search')" @refresh="emit('refresh')" @create="emit('create')" @assistant="emit('assistant')" />
      <!-- The page name is the one h1, here; the top bar keeps the breadcrumb and the buttons. -->
      <main ref="main" tabindex="-1" class="scroll-mt-16" :class="bleed ? 'flex min-h-0 flex-col' : 'mx-auto max-w-wide px-4 py-5 sm:px-6 lg:px-8 lg:py-6'">
        <h1 v-if="bleed || noHeader" class="sr-only">{{ heading || title }}</h1>
        <header v-else :key="heading || title" class="rise-in mb-5 flex print:hidden flex-wrap items-start justify-between gap-x-4 gap-y-3">
          <div class="min-w-0 flex-1">
            <h1 class="font-display text-page font-extrabold tracking-page text-charcoal wrap-anywhere">{{ heading || title }}</h1>
            <p v-if="desc" class="mt-1 text-body text-fog wrap-anywhere">{{ desc }}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2"><slot name="page-actions" /></div>
        </header>
        <UiAlert v-if="error" tone="error" :class="bleed ? 'm-4' : 'mb-5'">{{ error }}</UiAlert>
        <!-- Every page's blocks arrive in turn (ui/reveal.ts); the full-screen canvas keeps still. -->
        <div v-if="!bleed" v-vao-trang class="vao-trang"><slot /></div>
        <slot v-else />
      </main>
    </div>
    <UiToastStack top-bar />
  </div>
</template>
