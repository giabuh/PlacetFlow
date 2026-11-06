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
  <aside id="sidebar" class="fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-ash bg-canvas md:border-r-0 px-3 py-4 transition-transform md:translate-x-0"
    :class="open ? 'translate-x-0 shadow-pop' : '-translate-x-full'">
    <div class="flex h-10.5 items-center justify-between px-2">
      <a :href="routeOf('home')" aria-label="Về cổng ứng dụng" class="flex items-center gap-2.5 rounded-button" @click.prevent="emit('navigate', 'home')">
        <span class="grid size-8 place-items-center rounded-button bg-blue text-micro font-semibold text-canvas" aria-hidden="true">DX</span>
        <span class="flex flex-col">
          <span class="text-title font-semibold">DX-OS</span>
          <span class="text-micro text-fog">Điều hành {{ t('quyTrinh') }}</span>
        </span>
      </a>
      <button type="button" class="grid size-9 cursor-pointer place-items-center rounded-button border border-ash md:hidden" aria-label="Đóng menu" @click="emit('close')">×</button>
    </div>

    <div class="mt-3 mb-2 flex items-center gap-2.25 rounded-card border border-ash bg-paper-soft p-2.25">
      <span class="grid size-7.5 shrink-0 place-items-center rounded-button bg-blue-tint text-small font-semibold text-blue-deep" aria-hidden="true">{{ orgInitial }}</span>
      <span class="min-w-0">
        <span class="block truncate font-medium" :title="org">{{ org }}<template v-if="!org">&nbsp;</template></span>
        <!-- A blank line until the role list arrives, so the block does not change height. -->
        <span class="block truncate text-micro text-fog">{{ unit }}<template v-if="!unit">&nbsp;</template></span>
      </span>
    </div>

    <nav aria-label="Chức năng" class="flex flex-col gap-0.75 overflow-y-auto">
      <template v-for="g in groups" :key="g.label">
        <p class="px-2.5 pt-3.5 pb-1.5 text-micro font-semibold tracking-wide uppercase text-fog">{{ g.label }}</p>
        <!-- A long name is cut to one line: `title` shows it in full on hover, and on keyboard focus the line wraps.
             The accessible name is the full text either way. -->
        <button v-for="i in g.items" :key="i.id" type="button" :aria-current="i.id === current ? 'page' : undefined" :title="i.title"
          class="group flex min-h-9 cursor-pointer items-center gap-2.5 rounded-button px-2.5 text-left"
          :class="i.id === current ? 'bg-blue-tint font-medium text-blue-deep' : 'text-slate hover:bg-paper'" @click="emit('navigate', i.id)">
          <span class="min-w-0 flex-1 truncate group-focus-visible:py-2 group-focus-visible:whitespace-normal">{{ i.title }}</span>
          <span v-if="i.count" class="rounded-pill px-1.75 text-micro tabular-nums"
            :class="i.id === current ? 'bg-canvas text-blue-deep' : 'bg-paper text-steel'">{{ i.count }}</span>
        </button>
      </template>
    </nav>

    <div ref="footer" class="relative mt-auto border-t border-ash pt-3">
      <button type="button" class="flex w-full cursor-pointer items-center gap-2.25 rounded-button p-2.25 text-left hover:bg-paper"
        :aria-expanded="menu" aria-label="Tài khoản" @click="menu = !menu">
        <span class="grid size-7.5 shrink-0 place-items-center rounded-pill border border-ash bg-paper text-micro font-semibold text-steel" aria-hidden="true">{{ initials(user.name) }}</span>
        <span class="min-w-0 flex-1">
          <span class="block truncate font-medium">{{ user.name }}</span>
          <span class="block truncate text-micro text-fog">{{ user.username }}</span>
        </span>
        <span class="text-fog" aria-hidden="true">•••</span>
      </button>
      <!-- After its button in the DOM so Tab goes from the button into the menu; placed above it visually. -->
      <div v-if="menu" class="absolute bottom-full left-0 mb-1 w-full rounded-button border border-ash bg-canvas p-1.5 shadow-pop">
        <button type="button" class="w-full cursor-pointer rounded-input px-2.5 py-2 text-left text-red hover:bg-paper" @click="emit('logout')">Đăng xuất</button>
      </div>
    </div>
  </aside>
</template>
