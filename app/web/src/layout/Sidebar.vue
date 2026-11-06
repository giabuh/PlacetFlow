<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Left navigation, 240px. Below 760px it is a drawer the shell opens and closes (with its own right border); from 760px
     the line beside it is AppShell's, so it spans long pages. `unit` is the user's role label. -->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { routeOf } from '../core/router.js'
import { initials } from './nav.js'
import { config, t } from '../core/terms.js'

defineProps({ groups: { type: Array, required: true }, current: String, user: { type: Object, required: true }, unit: String, open: Boolean })
const emit = defineEmits(['navigate', 'logout', 'close'])
const org = computed(() => config.value.orgName)
const orgInitial = computed(() => ([...org.value][0] ?? '').toLocaleUpperCase('vi'))
const menu = ref(false)
const footer = ref(null)

const outside = (event) => { if (menu.value && !footer.value?.contains(event.target)) menu.value = false }
const escape = (event) => {
  if (event.key !== 'Escape' || !menu.value) return
  menu.value = false
  event.stopPropagation()
}
onMounted(() => { document.addEventListener('click', outside); document.addEventListener('keydown', escape, true) })
onBeforeUnmount(() => { document.removeEventListener('click', outside); document.removeEventListener('keydown', escape, true) })
</script>

<template>
  <aside id="sidebar" class="fixed inset-y-0 left-0 z-40 sidebar-focus flex w-60 flex-col bg-sidebar-bg text-sidebar-text md:border-r-0 px-3 py-4 transition-transform md:translate-x-0"
    :class="open ? 'translate-x-0 shadow-pop' : '-translate-x-full'">
    <div class="flex h-10.5 items-center justify-between px-2">
      <a :href="routeOf('home')" aria-label="Về cổng ứng dụng" class="flex items-center gap-2.5 rounded-button" @click.prevent="emit('navigate', 'home')">
        <span class="grid size-8 place-items-center rounded-input bg-canvas font-display text-micro font-extrabold text-blue-deep" aria-hidden="true">DX</span>
        <span class="flex flex-col">
          <span class="font-display text-title font-bold text-canvas">DX-OS</span>
          <span class="text-micro text-sidebar-muted">Điều hành {{ t('quyTrinh') }}</span>
        </span>
      </a>
      <button type="button" class="grid size-9 cursor-pointer place-items-center rounded-button border border-sidebar-chip text-canvas md:hidden" aria-label="Đóng menu" @click="emit('close')">×</button>
    </div>

    <div class="mt-3 mb-2 flex items-center gap-2.25 rounded-md bg-sidebar-chip p-2.25">
      <span class="grid size-7.5 shrink-0 place-items-center rounded-button bg-canvas text-small font-semibold text-blue-deep" aria-hidden="true">{{ orgInitial }}</span>
      <span class="min-w-0">
        <span class="block truncate font-medium text-canvas" :title="org">{{ org }}<template v-if="!org">&nbsp;</template></span>
        <!-- A blank line until the role list arrives, so the block does not change height. -->
        <span class="block truncate text-micro text-sidebar-muted">{{ unit }}<template v-if="!unit">&nbsp;</template></span>
      </span>
    </div>

    <nav aria-label="Chức năng" class="sidebar-scroll -mx-3 flex flex-col gap-0.75 overflow-y-auto px-3">
      <template v-for="g in groups" :key="g.label">
        <p class="px-2.5 pt-3.5 pb-1.5 text-micro font-semibold tracking-wide uppercase text-sidebar-muted">{{ g.label }}</p>
        <!-- A long name is cut to one line: `title` shows it in full on hover, and on keyboard focus the line wraps.
             The accessible name is the full text either way. -->
        <button v-for="i in g.items" :key="i.id" type="button" :aria-current="i.id === current ? 'page' : undefined" :title="i.title"
          class="group relative flex min-h-9 cursor-pointer items-center gap-2.5 rounded-button px-2.5 text-left"
          :class="i.id === current ? 'bg-sidebar-active font-semibold text-canvas' : 'text-sidebar-text hover:bg-sidebar-chip'" @click="emit('navigate', i.id)">
          <span v-if="i.id === current" class="absolute inset-y-1 -left-3 w-1 rounded-pill bg-accent-500" aria-hidden="true"></span>
          <span aria-hidden="true" class="grid size-8 shrink-0 place-items-center rounded-input text-small font-semibold"
            :class="i.id === current ? 'bg-accent-400 text-accent-text shadow-press-accent' : 'bg-sidebar-chip text-canvas'">{{ [...i.title][0]?.toLocaleUpperCase('vi') }}</span>
          <span class="min-w-0 flex-1 truncate group-focus-visible:py-2 group-focus-visible:whitespace-normal">{{ i.title }}</span>
          <span v-if="i.count" class="rounded-pill px-1.75 text-micro tabular-nums"
            :class="i.id === current ? 'bg-canvas text-blue-deep' : 'bg-sidebar-chip text-canvas'">{{ i.count }}</span>
        </button>
      </template>
    </nav>

    <div ref="footer" class="relative mt-auto border-t border-sidebar-chip pt-3">
      <button type="button" class="flex w-full cursor-pointer items-center gap-2.25 rounded-button p-2.25 text-left hover:bg-sidebar-chip"
        :aria-expanded="menu" aria-label="Tài khoản" @click="menu = !menu">
        <span class="grid size-7.5 shrink-0 place-items-center rounded-pill bg-sidebar-chip text-micro font-semibold text-canvas" aria-hidden="true">{{ initials(user.name) }}</span>
        <span class="min-w-0 flex-1">
          <span class="block truncate font-medium text-canvas">{{ user.name }}</span>
          <span class="block truncate text-micro text-sidebar-muted">{{ user.username }}</span>
        </span>
        <span class="text-sidebar-muted" aria-hidden="true">•••</span>
      </button>
      <!-- After its button in the DOM so Tab goes from the button into the menu; placed above it visually. -->
      <div v-if="menu" class="absolute bottom-full left-0 mb-1 w-full rounded-md bg-canvas p-1.5 shadow-overlay">
        <button type="button" class="w-full cursor-pointer rounded-input px-2.5 py-2 text-left text-red hover:bg-paper" @click="emit('logout')">Đăng xuất</button>
      </div>
    </div>
  </aside>
</template>
