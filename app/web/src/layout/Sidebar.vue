<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Left navigation, 232px, with a right border at every width. Its header is the organization block (name and initial). Below 760px it is a drawer the shell opens and closes. `unit` is the user's role label. -->
<script setup>
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'
import { routeOf } from '../core/router.js'
import { initials } from './nav.js'
import { config } from '../core/terms.js'
import NavIcon from './NavIcon.vue'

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
  <aside id="sidebar" class="print:hidden fixed inset-y-0 left-0 z-40 sidebar-focus flex w-68 flex-col border-r-2 border-sidebar-border bg-sidebar-bg text-sidebar-text shadow-subtle transition-transform md:translate-x-0"
    :class="open ? 'translate-x-0 shadow-pop' : '-translate-x-full'">
    <div class="m-3 mb-1 shrink-0 rounded-md border border-sidebar-border bg-canvas p-2.5 shadow-subtle">
      <div class="flex items-center justify-between gap-2">
        <a :href="routeOf('home')" aria-label="Về cổng ứng dụng" class="flex min-w-0 items-center gap-2.5 rounded-button" @click.prevent="emit('navigate', 'home')">
          <span class="grid size-9 shrink-0 place-items-center rounded-input border border-blue-deep bg-blue p-1 font-display text-small font-extrabold text-canvas shadow-press" aria-hidden="true">{{ orgInitial || 'PF' }}</span>
          <span class="flex min-w-0 flex-col">
            <span class="truncate text-small font-extrabold text-charcoal" :title="org">{{ org }}<template v-if="!org">&nbsp;</template></span>
            <!-- A blank line until the role list arrives, so the block does not change height. -->
            <span class="truncate text-micro text-sidebar-muted">{{ unit }}<template v-if="!unit">&nbsp;</template></span>
          </span>
        </a>
        <a :href="routeOf('home')" title="Về Cổng ứng dụng"
          class=" inline-flex h-7 shrink-0 items-center gap-1 rounded-input border border-smoke bg-paper-soft px-2 text-micro font-bold text-slate shadow-press-neutral transition hover:border-blue hover:bg-blue-tint hover:text-blue-deep max-md:hidden"
          @click.prevent="emit('navigate', 'home')">
          <span aria-hidden="true">⊞</span>
          <span>Cổng</span>
        </a>
        <button type="button" class="grid size-8 shrink-0 cursor-pointer place-items-center rounded-input border border-smoke bg-paper-soft text-charcoal md:hidden" aria-label="Đóng menu" @click="emit('close')">×</button>
      </div>
      <div class="mt-2 flex items-center justify-between border-t border-dashed border-ash pt-1.5 text-label">
        <span class="inline-flex items-center gap-1.5 font-semibold text-green">
          <span class="size-1.5 rounded-full bg-green" aria-hidden="true"></span>
          <span>SSO · Đã xác thực</span>
        </span>
        <span class="inline-flex items-center gap-1 font-mono font-semibold text-sidebar-muted"><img src="/logo.svg" alt="" class="size-4" />PlacetFlow</span>
      </div>
    </div>

    <nav aria-label="Chức năng" class="sidebar-scroll flex flex-1 flex-col gap-3 overflow-y-auto px-3 py-2">
      <div v-for="g in groups" :key="g.label" class="flex flex-col gap-1 rounded-md border border-sidebar-border bg-canvas p-2 shadow-subtle">
        <div class="mb-0.5 flex items-center justify-between gap-2 border-b border-dashed border-ash px-1.5 pb-1.5">
          <p class="text-label font-extrabold tracking-wider uppercase text-charcoal">{{ g.label }}</p>
        </div>
        <!-- A long name is cut to one line: `title` shows it in full on hover, and on keyboard focus the line wraps
             (min-h, not h, so the wrapped row can grow). The accessible name is the full text either way. -->
        <button v-for="i in g.items" :key="i.id" type="button" :aria-current="i.id === current ? 'page' : undefined" :title="i.title"
          class="group relative flex min-h-10 cursor-pointer items-center gap-2.5 rounded-input border px-2 py-1 text-left text-small transition-colors"
          :class="i.id === current ? 'border-blue bg-sidebar-active font-bold text-blue-deep shadow-subtle' : 'border-transparent font-medium text-sidebar-text hover:border-ash hover:bg-sidebar-hover hover:text-charcoal'" @click="emit('navigate', i.id)">
          <span v-if="i.id === current" class="absolute inset-y-1.5 -left-1 w-1 rounded-r-full bg-blue" aria-hidden="true"></span>
          <span aria-hidden="true" class="grid size-7 shrink-0 place-items-center rounded-input border transition-colors"
            :class="i.id === current ? 'border-blue-deep bg-blue text-canvas shadow-press' : 'border-ash bg-paper-soft text-slate group-hover:border-blue group-hover:bg-blue-tint group-hover:text-blue-deep'"><NavIcon :name="i.icon" /></span>
          <span class="min-w-0 flex-1 truncate group-focus-visible:py-1.5 group-focus-visible:whitespace-normal">{{ i.title }}</span>
          <span v-if="i.count" class="rounded-pill border px-1.75 py-0.25 font-mono text-micro font-bold tabular-nums"
            :class="i.id === current ? 'border-blue-deep bg-blue text-canvas' : 'border-ash bg-paper text-slate'">{{ i.count }}</span>
        </button>
      </div>
    </nav>

    <div ref="footer" class="relative shrink-0 border-t border-sidebar-border p-3">
      <button type="button" class="flex w-full cursor-pointer items-center gap-2.5 rounded-md border border-sidebar-border bg-canvas p-2 text-left shadow-subtle transition-colors hover:border-blue hover:bg-sidebar-hover"
        :aria-expanded="menu" aria-label="Tài khoản" @click="menu = !menu">
        <span class="grid size-8 shrink-0 place-items-center rounded-input border border-blue bg-blue-tint font-display text-micro font-bold text-blue-deep" aria-hidden="true">{{ initials(user.name) }}</span>
        <span class="min-w-0 flex-1">
          <span class="block truncate text-small font-bold text-charcoal">{{ user.name }}</span>
          <span class="block truncate font-mono text-micro text-sidebar-muted">{{ user.username }}</span>
        </span>
        <span class="text-sidebar-muted" aria-hidden="true">•••</span>
      </button>
      <!-- After its button in the DOM so Tab goes from the button into the menu; placed above it visually. -->
      <div v-if="menu" class="absolute bottom-full left-0 mb-1 w-full rounded-md border border-smoke bg-canvas p-1.5 shadow-overlay">
        <a :href="routeOf('passkey')" class="block w-full rounded-input px-2.5 py-2 text-left font-medium text-charcoal hover:bg-sidebar-hover" @click="menu = false">Passkey của tôi</a>
        <button type="button" class="w-full cursor-pointer rounded-input px-2.5 py-2 text-left font-medium text-red hover:bg-red-tint" @click="emit('logout')">Đăng xuất</button>
      </div>
    </div>
  </aside>
</template>
