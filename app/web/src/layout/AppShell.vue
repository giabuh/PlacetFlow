<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Page frame: sidebar, top bar, the page heading row, the shared error, then the screen. -->
<script setup>
import { ref, onMounted, onBeforeUnmount } from 'vue'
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
  canStart: Boolean,
  error: String,
})
const emit = defineEmits(['navigate', 'refresh', 'create', 'logout'])
const drawer = ref(false)

function navigate(id) {
  drawer.value = false
  emit('navigate', id)
}
const escape = (event) => { if (event.key === 'Escape') drawer.value = false }
onMounted(() => document.addEventListener('keydown', escape))
onBeforeUnmount(() => document.removeEventListener('keydown', escape))
</script>

<template>
  <div class="min-h-screen">
    <div v-if="drawer" class="fixed inset-0 z-30 bg-ink/32 md:hidden" aria-hidden="true" @click="drawer = false"></div>
    <Sidebar :groups="groups" :current="current" :user="user" :open="drawer" @navigate="navigate" @logout="emit('logout')" @close="drawer = false" />
    <div class="min-w-0 md:pl-60">
      <Topbar :title="title" :crumb="crumb" :busy="busy" :can-start="canStart" @menu="drawer = true" @refresh="emit('refresh')" @create="emit('create')" />
      <main class="mx-auto max-w-page p-3.5 md:p-7">
        <div class="mb-5.5 flex flex-wrap items-start justify-between gap-4">
          <div class="min-w-0">
            <h2 class="text-page font-semibold">{{ heading }}</h2>
            <p class="mt-1.5 text-fog">{{ desc }}</p>
          </div>
          <slot name="page-actions" />
        </div>
        <UiAlert v-if="error" tone="error" class="mb-4">{{ error }}</UiAlert>
        <slot />
      </main>
    </div>
    <UiToastStack />
  </div>
</template>
