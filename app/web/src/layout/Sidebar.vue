<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Left navigation: 240px, or a 72px icon rail on desktop when collapsed. Below 760px it is a drawer the shell opens and closes.
     Flat: the organization, creating, daily work, applications, then managing and administration, which fold and stay as the person
     left them. `unit` is the user's role label, `links` the rest of the account menu, `ready` whether everything that decides on the entries is known:
     they come all at once, so that nothing moves under the pointer afterwards. -->
<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { routeOf } from '../core/router.ts'
import { foldItems, initials, type AccountLink, type NavGroup, type ShellUser } from './nav.ts'
import { config, t } from '../core/terms.ts'
import UiButton from '../ui/UiButton.vue'
import UiCount from '../ui/UiCount.vue'
import UiIcon from '../ui/UiIcon.vue'
import UiIconButton from '../ui/UiIconButton.vue'

const props = defineProps({ groups: { type: Array as PropType<NavGroup[]>, required: true }, current: String, user: { type: Object as PropType<ShellUser>, required: true }, unit: String,
  canCreate: Boolean, links: { type: Array as PropType<AccountLink[]>, default: () => [] }, ready: { type: Boolean, default: true }, open: Boolean, collapsed: Boolean })
const emit = defineEmits(['navigate', 'logout', 'close'])
const org = computed(() => config.value.orgName)
const orgInitial = computed(() => ([...org.value][0] ?? '').toLocaleUpperCase('vi'))
const menu = ref(false)
const unfolded = ref(false)
const footer = ref<HTMLElement | null>(null)

// Creating is a button, not a row: on its page the button wears the colours of what is chosen.
const CHOSEN = 'border-blue! bg-blue-tint! text-blue-deep!'
const FOLDS = ['manage', 'system']
const FOLD_KEY = 'placetflow-nav-open'
const kept = ref<Record<string, boolean>>((() => { try { return JSON.parse(localStorage.getItem(FOLD_KEY) ?? '{}') ?? {} } catch { return {} } })())
// Nothing is hidden until the person hides it: a closed group is not looked into by somebody new.
const isOpen = (id: string) => kept.value[id] ?? true
function fold(id: string) {
  kept.value = { ...kept.value, [id]: !isOpen(id) }
  try { localStorage.setItem(FOLD_KEY, JSON.stringify(kept.value)) } catch { /* it opens as before next time */ }
}
const view = computed(() => props.groups.map((g) => {
  if (g.id === 'apps') return { ...g, folds: false, open: true, ...foldItems(g.items, props.current, unfolded.value) }
  const folds = FOLDS.includes(g.id) && !props.collapsed, open = !folds || isOpen(g.id)
  // The page one is on stays in sight in a closed group.
  return { ...g, folds, open, shown: open ? g.items : g.items.filter((i) => i.id === props.current), more: 0 }
}))

const outside = (event: MouseEvent) => { if (menu.value && !footer.value?.contains(event.target as Node | null)) menu.value = false }
const escape = (event: KeyboardEvent) => {
  if (event.key !== 'Escape' || !menu.value) return
  menu.value = false
  // The menu goes with the focus in it: back to the button that opened it.
  footer.value?.querySelector('button')?.focus()
  event.stopPropagation()
}
onMounted(() => { document.addEventListener('click', outside); document.addEventListener('keydown', escape, true) })
onBeforeUnmount(() => { document.removeEventListener('click', outside); document.removeEventListener('keydown', escape, true) })
</script>

<template>
  <aside id="sidebar" :role="open ? 'dialog' : undefined" :aria-modal="open || undefined" aria-label="Điều hướng" :data-collapsed="collapsed ? 'true' : undefined"
    class="print:hidden fixed inset-y-0 left-0 z-40 sidebar-focus sidebar-slide flex flex-col border-r border-ash bg-sidebar-bg text-sidebar-text motion-reduce:transition-none md:translate-x-0"
    :class="[open ? 'translate-x-0 shadow-overlay' : '-translate-x-full', collapsed ? 'w-72 md:w-18' : 'w-72 md:w-60']">
    <div class="flex shrink-0 items-center gap-1 pt-3 pb-1" :class="collapsed ? 'justify-center px-2' : 'px-3'">
      <a :href="routeOf('home')" :aria-label="org ? `${org}, về trang chính` : 'Về trang chính'" :title="org || undefined"
        class="flex min-h-10 min-w-0 flex-1 items-center gap-2.5 rounded-button" :class="collapsed ? 'justify-center' : 'px-1'" @click.exact.prevent="emit('navigate', 'home')">
        <span class="grid size-8 shrink-0 place-items-center rounded-input bg-blue font-display text-small font-extrabold text-canvas" aria-hidden="true">{{ orgInitial || 'PF' }}</span>
        <span v-if="!collapsed" class="line-clamp-3 min-w-0 font-bold text-charcoal wrap-anywhere">{{ org || 'PlacetFlow' }}</span>
      </a>
      <UiIconButton icon="x" label="Đóng menu" class="md:hidden" @click="emit('close')" />
    </div>

    <nav aria-label="Chức năng" class="sidebar-scroll flex flex-1 flex-col gap-4 overflow-y-auto pt-2 pb-4" :class="collapsed ? 'items-center px-2' : 'px-3'">
      <div v-if="!ready" role="status" aria-label="Đang tải menu" class="flex flex-col gap-2.5"><div v-for="n in 6" :key="n" class="h-9 rounded-button bg-sidebar-hover" :class="collapsed && 'w-10'"></div></div>
      <template v-if="ready && canCreate">
        <UiIconButton v-if="collapsed" id="nav-create" icon="plus" :label="`Tạo ${t('deNghi')}`" variant="secondary" :class="current === 'catalog' && CHOSEN" :href="routeOf('catalog')" :aria-current="current === 'catalog' ? 'page' : undefined" @click.exact.prevent="emit('navigate', 'catalog')" />
        <UiButton v-else id="nav-create" icon="plus" class="w-full" :class="current === 'catalog' && CHOSEN" :href="routeOf('catalog')" :aria-current="current === 'catalog' ? 'page' : undefined" @click.exact.prevent="emit('navigate', 'catalog')">Tạo {{ t('deNghi') }}</UiButton>
      </template>
      <div v-for="g in ready ? view : []" :key="g.id" role="group" :aria-label="g.label" class="flex flex-col gap-0.5" :class="collapsed && 'items-center not-first:border-t not-first:border-sidebar-border not-first:pt-3'">
        <button v-if="g.folds" :id="`nav-fold-${g.id}`" type="button" :aria-expanded="g.open"
          class="flex min-h-8 cursor-pointer items-center justify-between gap-2 rounded-button px-2 text-left text-micro font-semibold text-sidebar-muted hover:bg-sidebar-hover hover:text-charcoal pointer-coarse:min-h-10" @click="fold(g.id)">
          {{ g.label }}<UiIcon :name="g.open ? 'chevron-up' : 'chevron-down'" />
        </button>
        <p v-else-if="g.id === 'apps' && !collapsed" class="px-2 py-1 text-micro font-semibold text-sidebar-muted" aria-hidden="true">{{ g.label }}</p>
        <!-- A long name is cut to one line: `title` shows it in full on hover, and on keyboard focus the line wraps
             (min-h, not h, so the wrapped row can grow). The accessible name is the full text either way. -->
        <a v-for="i in g.shown" :key="i.id" :href="i.href" :aria-current="i.id === current ? 'page' : undefined"
          :title="i.count ? `${i.title} (${i.count})` : i.title"
          class="group relative flex items-center rounded-button text-small transition-colors"
          :class="[
            collapsed ? 'size-10 justify-center' : 'min-h-9 gap-2.5 px-2 py-1 pointer-coarse:min-h-11',
            i.id === current ? 'bg-canvas font-semibold text-blue-deep' : 'font-medium text-sidebar-text hover:bg-sidebar-hover hover:text-charcoal',
          ]" @click.exact.prevent="emit('navigate', i.id)">
          <span v-if="i.letters" aria-hidden="true" class="grid size-6 shrink-0 place-items-center rounded-input border bg-canvas text-label font-bold" :class="i.id === current ? 'border-blue' : 'border-ash'">{{ i.letters }}</span>
          <span v-else aria-hidden="true" class="grid size-6 shrink-0 place-items-center"><UiIcon :name="i.icon" /></span>
          <span :class="collapsed ? 'sr-only' : 'min-w-0 flex-1 truncate group-focus-visible:py-1.5 group-focus-visible:whitespace-normal'">{{ i.title }}</span>
          <UiCount v-if="i.count" :value="i.count" tone="strong" label="đang chờ" :class="collapsed && 'absolute -top-1 -right-1'" />
        </a>
        <button v-if="g.more || (g.id === 'apps' && unfolded && foldItems(g.items, current, false).more)" type="button" :aria-expanded="unfolded" :title="g.more ? `Xem tất cả ${g.items.length} ứng dụng` : 'Thu gọn'"
          class="min-h-8 cursor-pointer rounded-button text-left text-small font-medium text-blue-deep hover:underline pointer-coarse:min-h-10" :class="collapsed ? 'px-1 text-center' : 'px-2'" @click="unfolded = !unfolded">
          {{ g.more ? (collapsed ? `+${g.more}` : `Xem tất cả (${g.items.length})`) : 'Thu gọn' }}
        </button>
      </div>
    </nav>

    <div ref="footer" class="relative shrink-0 border-t border-sidebar-border" :class="collapsed ? 'p-2' : 'p-3'">
      <button id="account" type="button"
        class="flex w-full cursor-pointer items-center rounded-button text-left transition-colors hover:bg-sidebar-hover"
        :class="collapsed ? 'justify-center p-1.5' : 'gap-2.5 p-1.5'"
        :title="collapsed ? `${user.name} (${user.username})` : undefined"
        :aria-expanded="menu" :aria-label="`Tài khoản: ${user.name}`" @click="menu = !menu">
        <span class="grid size-8 shrink-0 place-items-center rounded-pill bg-blue-tint font-display text-micro font-bold text-blue-deep" aria-hidden="true">{{ initials(user.name) }}</span>
        <span v-if="!collapsed" class="min-w-0 flex-1">
          <span class="line-clamp-2 text-small font-semibold text-charcoal wrap-anywhere">{{ user.name }}</span>
          <!-- A blank line until the role list arrives, so the block does not change height. -->
          <span class="line-clamp-3 text-micro text-sidebar-muted wrap-anywhere">{{ unit }}<template v-if="!unit">&nbsp;</template></span>
        </span>
        <span v-if="!collapsed" class="text-sidebar-muted" aria-hidden="true"><UiIcon name="ellipsis" /></span>
      </button>
      <!-- After its button in the DOM so Tab goes from the button into the menu; placed above it (or beside the rail) visually. -->
      <div v-if="menu" id="account-menu"
        class="absolute z-50 rounded-md border border-ash bg-canvas p-1.5 shadow-overlay"
        :class="collapsed ? 'bottom-2 left-full ml-2 w-64' : 'inset-x-2 bottom-full mb-1'">
        <div class="mb-1 border-b border-ash px-2.5 pt-1 pb-2">
          <p class="text-small font-semibold text-charcoal wrap-anywhere">{{ user.name }}</p>
          <p class="text-micro text-sidebar-muted wrap-anywhere">{{ user.username }}</p>
        </div>
        <a v-for="l in links" :key="l.id" :href="l.href" :target="l.external ? '_blank' : undefined" :rel="l.external ? 'noopener' : undefined"
          class="flex min-h-10 items-center gap-2 rounded-input px-2.5 py-1.5 text-small font-medium text-charcoal hover:bg-sidebar-hover" @click="menu = false; emit('close')">
          <span class="min-w-0 flex-1 wrap-anywhere">{{ l.label }}</span>
          <UiIcon v-if="l.external" name="arrow-up-right" class="text-fog" /><span v-if="l.external" class="sr-only">(mở thẻ mới)</span>
        </a>
        <button type="button" class="mt-1 min-h-10 w-full cursor-pointer rounded-input px-2.5 py-1.5 text-left text-small font-medium text-red hover:bg-red-tint" @click="emit('logout')">Đăng xuất</button>
        <p v-if="links.some((l) => l.id === 'chat')" class="px-2.5 pt-1 pb-1.5 text-label text-fog">Máy dùng chung: đóng cả thẻ Chat sau khi đăng xuất.</p>
      </div>
    </div>
  </aside>
</template>
