<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Left navigation: 272px expanded or 72px icon rail on desktop when collapsed. Below 760px it is a full drawer the shell opens and closes. `unit` is the user's role label. -->
<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { routeOf } from '../core/router.ts'
import { foldItems, initials, type NavGroup, type ShellUser } from './nav.ts'
import { config } from '../core/terms.ts'
import NavIcon from './NavIcon.vue'

const props = defineProps({ groups: { type: Array as PropType<NavGroup[]>, required: true }, current: String, user: { type: Object as PropType<ShellUser>, required: true }, unit: String, open: Boolean, collapsed: Boolean })
const emit = defineEmits(['navigate', 'logout', 'close'])
const org = computed(() => config.value.orgName)
const orgInitial = computed(() => ([...org.value][0] ?? '').toLocaleUpperCase('vi'))
const menu = ref(false)
const unfolded = ref(false)
const footer = ref<HTMLElement | null>(null)
const view = computed(() => props.groups.map((g) => ({ ...g, ...(g.fold ? foldItems(g.items, props.current, unfolded.value) : { shown: g.items, more: 0 }) })))

const outside = (event: MouseEvent) => { if (menu.value && !footer.value?.contains(event.target as Node | null)) menu.value = false }
const escape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || !menu.value) return
  menu.value = false
  event.stopPropagation()
}
onMounted(() => { document.addEventListener('click', outside); document.addEventListener('keydown', escape, true) })
onBeforeUnmount(() => { document.removeEventListener('click', outside); document.removeEventListener('keydown', escape, true) })
</script>

<template>
  <aside id="sidebar" :role="open ? 'dialog' : undefined" :aria-modal="open || undefined" aria-label="Điều hướng" :data-collapsed="collapsed ? 'true' : undefined"
    class="print:hidden fixed inset-y-0 left-0 z-40 sidebar-focus sidebar-slide flex flex-col border-r-2 border-sidebar-border bg-sidebar-bg text-sidebar-text shadow-subtle motion-reduce:transition-none md:translate-x-0"
    :class="[open ? 'translate-x-0 shadow-pop' : '-translate-x-full', collapsed ? 'w-68 md:w-18' : 'w-68']">
    <div v-if="collapsed" class="mx-2 mt-3 mb-1 shrink-0 rounded-md border border-sidebar-border bg-canvas p-1.5 shadow-subtle">
      <a :href="routeOf('home')" aria-label="Về cổng ứng dụng" :title="org ? `${org} — Về cổng ứng dụng` : 'Về cổng ứng dụng'"
        class="relative mx-auto flex size-10 items-center justify-center rounded-button" @click.prevent="emit('navigate', 'home')">
        <span class="grid size-9 shrink-0 place-items-center rounded-input border border-blue-deep bg-blue p-1 font-display text-small font-extrabold text-canvas shadow-press" aria-hidden="true">{{ orgInitial || 'PF' }}</span>
        <span class="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-canvas bg-green" title="SSO · Đã xác thực" aria-hidden="true"></span>
      </a>
    </div>
    <div v-else class="m-3 mb-1 shrink-0 rounded-md border border-sidebar-border bg-canvas p-2.5 shadow-subtle">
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
          class="inline-flex h-7 shrink-0 items-center gap-1 rounded-input border border-smoke bg-paper-soft px-2 text-micro font-bold text-slate shadow-press-neutral transition hover:border-blue hover:bg-blue-tint hover:text-blue-deep max-md:hidden"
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

    <nav aria-label="Chức năng" class="sidebar-scroll flex flex-1 flex-col overflow-y-auto py-2" :class="collapsed ? 'gap-2 px-2' : 'gap-3 px-3'">
      <div v-for="g in view" :key="g.label" class="flex flex-col gap-1 rounded-md border border-sidebar-border bg-canvas shadow-subtle"
        :class="collapsed ? 'items-center p-1.5' : 'p-2'">
        <div v-if="!collapsed" class="mb-0.5 flex items-center justify-between gap-2 border-b border-dashed border-ash px-1.5 pb-1.5">
          <p class="text-label font-extrabold tracking-wider uppercase text-charcoal">{{ g.label }}</p>
        </div>
        <p v-else class="sr-only">{{ g.label }}</p>
        <!-- A long name is cut to one line: `title` shows it in full on hover, and on keyboard focus the line wraps
             (min-h, not h, so the wrapped row can grow). The accessible name is the full text either way. -->
        <button v-for="i in g.shown" :key="i.id" type="button" :aria-current="i.id === current ? 'page' : undefined"
          :title="i.count ? `${i.title} (${i.count})` : i.title"
          class="group relative flex cursor-pointer items-center rounded-input border text-left text-small transition-colors"
          :class="[
            collapsed ? 'size-10 justify-center p-0' : 'min-h-10 gap-2.5 px-2 py-1',
            i.id === current ? 'border-blue bg-sidebar-active font-bold text-blue-deep shadow-subtle' : 'border-transparent font-medium text-sidebar-text hover:border-ash hover:bg-sidebar-hover hover:text-charcoal',
          ]" @click="emit('navigate', i.id)">
          <span v-if="i.id === current" class="absolute inset-y-1.5 -left-1 w-1 rounded-r-full bg-blue" aria-hidden="true"></span>
          <span aria-hidden="true" class="grid size-7 shrink-0 place-items-center rounded-input border transition-colors"
            :class="i.id === current ? 'border-blue-deep bg-blue text-canvas shadow-press' : 'border-ash bg-paper-soft text-slate group-hover:border-blue group-hover:bg-blue-tint group-hover:text-blue-deep'"><span v-if="i.letters" class="text-label font-bold">{{ i.letters }}</span><NavIcon v-else :name="i.icon" /></span>
          <span :class="collapsed ? 'sr-only' : 'min-w-0 flex-1 truncate group-focus-visible:py-1.5 group-focus-visible:whitespace-normal'">{{ i.title }}</span>
          <span v-if="i.count && !collapsed" class="rounded-pill border px-1.75 py-0.25 font-mono text-micro font-bold tabular-nums"
            :class="i.id === current ? 'border-blue-deep bg-blue text-canvas' : 'border-ash bg-paper text-slate'">{{ i.count }}</span>
          <span v-if="i.count && collapsed" aria-hidden="true"
            class="absolute -top-1 -right-1 grid min-w-4.5 place-items-center rounded-pill border border-canvas px-1 font-mono text-label leading-4 font-bold tabular-nums shadow-subtle"
            :class="i.id === current ? 'bg-blue-deep text-canvas' : 'bg-blue text-canvas'">{{ i.count > 99 ? '99+' : i.count }}</span>
        </button>
        <button v-if="g.more || (g.fold && unfolded && foldItems(g.items, current, false).more)" type="button" :aria-expanded="unfolded" :title="g.more ? `Xem thêm ${g.more}` : 'Thu gọn'"
          class="min-h-8 cursor-pointer rounded-input text-left text-small font-medium text-blue-deep hover:underline" :class="collapsed ? 'px-1 text-center' : 'px-2'" @click="unfolded = !unfolded">
          {{ g.more ? (collapsed ? `+${g.more}` : `Xem thêm ${g.more} ứng dụng`) : 'Thu gọn' }}
        </button>
      </div>
    </nav>

    <div ref="footer" class="relative shrink-0 border-t border-sidebar-border" :class="collapsed ? 'p-2' : 'p-3'">
      <button type="button"
        class="flex w-full cursor-pointer items-center rounded-md border border-sidebar-border bg-canvas text-left shadow-subtle transition-colors hover:border-blue hover:bg-sidebar-hover"
        :class="collapsed ? 'justify-center p-1.5' : 'gap-2.5 p-2'"
        :title="collapsed ? `${user.name} (${user.username})` : undefined"
        :aria-expanded="menu" aria-label="Tài khoản" @click="menu = !menu">
        <span class="grid size-8 shrink-0 place-items-center rounded-input border border-blue bg-blue-tint font-display text-micro font-bold text-blue-deep" aria-hidden="true">{{ initials(user.name) }}</span>
        <span v-if="!collapsed" class="min-w-0 flex-1">
          <span class="block truncate text-small font-bold text-charcoal">{{ user.name }}</span>
          <span class="block truncate font-mono text-micro text-sidebar-muted">{{ user.username }}</span>
        </span>
        <span v-if="!collapsed" class="text-sidebar-muted" aria-hidden="true">•••</span>
      </button>
      <!-- After its button in the DOM so Tab goes from the button into the menu; placed above it (or beside the rail) visually. -->
      <div v-if="menu"
        class="absolute z-50 rounded-md border border-smoke bg-canvas p-1.5 shadow-overlay"
        :class="collapsed ? 'bottom-2 left-full ml-2 w-56' : 'bottom-full left-0 mb-1 w-full'">
        <div v-if="collapsed" class="mb-1 border-b border-ash px-2.5 pb-1.5">
          <p class="truncate text-small font-bold text-charcoal">{{ user.name }}</p>
          <p class="truncate font-mono text-micro text-sidebar-muted">{{ user.username }}</p>
        </div>
        <a :href="routeOf('account')" class="block w-full rounded-input px-2.5 py-2 text-left font-medium text-charcoal hover:bg-sidebar-hover" @click="menu = false">Tài khoản và mật khẩu</a>
        <button type="button" class="w-full cursor-pointer rounded-input px-2.5 py-2 text-left font-medium text-red hover:bg-red-tint" @click="emit('logout')">Đăng xuất</button>
      </div>
    </div>
  </aside>
</template>
