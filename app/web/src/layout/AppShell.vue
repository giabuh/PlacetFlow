<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Page frame: sidebar, top bar, the page heading row, the shared error, then the screen. -->
<script setup>
import { ref, nextTick, onMounted, onBeforeUnmount } from 'vue'
import Sidebar from './Sidebar.vue'
import Topbar from './Topbar.vue'
import UiAlert from '../ui/UiAlert.vue'
import UiToastStack from '../ui/UiToastStack.vue'

defineProps({
  groups: { type: Array, required: true },
  current: String,
  title: String,
  heading: String,
  desc: String,
  crumb: String,
  busy: String,
  user: { type: Object, required: true },
  unit: String,
  canStart: Boolean,
  error: String,
})
const emit = defineEmits(['navigate', 'search', 'refresh', 'create', 'logout'])

// Below 760px the sidebar is a drawer: while closed it is inert (no Tab stops, hidden from screen readers);
// opening moves focus into it and closing gives focus back to the ☰ button.
const drawer = ref(false)
const desktop = ref(true)
const sidebar = ref(null)
let opener = null
let wide = null

function openDrawer(event) {
  opener = event?.currentTarget ?? null
  drawer.value = true
  nextTick(() => sidebar.value?.$el.querySelector('nav button')?.focus())
}
function closeDrawer() {
  if (!drawer.value) return
  drawer.value = false
  opener?.focus()
}
function navigate(id) {
  closeDrawer()
  emit('navigate', id)
}
const escape = (event) => { if (event.key === 'Escape') closeDrawer() }
const resize = (event) => {
  desktop.value = event.matches
  if (event.matches) drawer.value = false
}
onMounted(() => {
  wide = matchMedia('(min-width: 760px)')
  desktop.value = wide.matches
  wide.addEventListener('change', resize)
  document.addEventListener('keydown', escape)
})
onBeforeUnmount(() => {
  wide?.removeEventListener('change', resize)
  document.removeEventListener('keydown', escape)
})
</script>

<template>
  <div class="min-h-screen bg-paper-soft">
    <div v-if="drawer" class="fixed inset-0 z-30 bg-ink/32 md:hidden" aria-hidden="true" @click="closeDrawer"></div>
    <Sidebar ref="sidebar" :groups="groups" :current="current" :user="user" :unit="unit" :open="drawer" :inert="(!drawer && !desktop) || undefined"
      @navigate="navigate" @logout="emit('logout')" @close="closeDrawer" />
    <!-- From 760px the line between the sidebar and the page is this column's left border, so it runs the whole page
         height; the fixed sidebar is only as tall as the window. -->
    <div class="min-w-0 md:ml-60 md:min-h-screen md:border-l md:border-sidebar-bg">
      <Topbar :title="title" :crumb="crumb" :busy="busy" :can-start="canStart" :menu-open="drawer" @menu="openDrawer" @apps="navigate('home')" @search="emit('search')" @refresh="emit('refresh')" @create="emit('create')" />
      <!-- V2: the page name is the top bar's h1; the row here keeps the one-line description and the page's own actions. -->
      <main class="mx-auto max-w-page p-3.5 md:px-6 md:py-5">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p class="min-w-0 text-fog wrap-anywhere">{{ desc }}</p>
          <slot name="page-actions" />
        </div>
        <UiAlert v-if="error" tone="error" class="mb-4">{{ error }}</UiAlert>
        <slot />
      </main>
    </div>
    <UiToastStack />
  </div>
</template>
