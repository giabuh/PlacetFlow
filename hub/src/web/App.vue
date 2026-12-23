<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, nextTick, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import UiButton from '@core-ui/UiButton.vue'
import logo from '../../../app/web/public/logo.svg'
import { api } from './lib/api.ts'
import type { MeResponse, MeUser } from '../worker/types.ts'

const router = useRouter()
const user = ref<MeUser | null>(null)
const loaded = ref(false)
const main = ref<HTMLElement | null>(null)

onMounted(async () => {
  try { user.value = (await api.get<MeResponse>('/api/me')).user } catch { user.value = null }
  loaded.value = true
})
async function logout() {
  try { await api.post('/auth/logout') } finally { location.assign('/') }
}

// The shared components draw plain links; one that leads to a page of the hub changes the page without loading it again.
function follow(e: MouseEvent) {
  const a = (e.target as Element).closest?.('a')
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.target || a.hasAttribute('download')) return
  if (a.origin !== location.origin || a.getAttribute('href')!.startsWith('#') || /^\/(api|auth|catalog)\//.test(a.pathname)) return
  e.preventDefault()
  router.push(a.pathname + a.search)
}
// A new page is read from its start, not from the link that has gone.
router.afterEach(async (to, from) => {
  if (to.path === from.path || !from.matched.length) return
  await nextTick()
  main.value?.focus({ preventScroll: true })
})
const link = 'inline-flex h-10 shrink-0 items-center rounded-button px-3 text-small font-semibold text-steel hover:bg-paper hover:text-charcoal'
const here = 'bg-blue-tint text-blue-deep!'
</script>

<template>
  <div class="flex min-h-screen flex-col" @click="follow">
    <a class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-canvas focus:p-3" href="#hub-content">Đến nội dung chính</a>
    <header class="border-b border-ash bg-canvas">
      <div class="mx-auto flex max-w-page flex-wrap items-center gap-x-6 gap-y-1 px-4 py-2.5">
        <RouterLink to="/" class="flex h-10 flex-1 items-center gap-2.5 lg:flex-none">
          <img :src="logo" alt="" class="size-7" />
          <span class="font-display text-title font-extrabold tracking-page">Kho mẫu <span class="font-semibold text-fog">PlacetFlow</span></span>
        </RouterLink>
        <nav aria-label="Chính" class="order-3 -mx-3 flex w-full flex-wrap gap-x-1 lg:order-none lg:mx-0 lg:w-auto lg:flex-1">
          <RouterLink to="/" :class="link" :exact-active-class="here">Tìm mẫu</RouterLink>
          <RouterLink to="/dang-len" :class="link" :active-class="here">Đăng mẫu</RouterLink>
          <RouterLink v-if="user" to="/cua-toi" :class="link" :active-class="here">Mẫu của tôi</RouterLink>
          <RouterLink v-if="user?.maintainer" to="/kiem-duyet" :class="link" :active-class="here">Kiểm duyệt</RouterLink>
          <RouterLink to="/tin-cay" :class="link" :active-class="here">Độ tin cậy</RouterLink>
        </nav>
        <div v-if="loaded" class="flex min-w-0 items-center gap-3">
          <template v-if="user">
            <span class="hidden max-w-40 truncate text-small text-fog md:block">{{ user.login }}</span>
            <UiButton size="sm" @click="logout">Đăng xuất</UiButton>
          </template>
          <UiButton v-else size="sm" href="/auth/login">Đăng nhập</UiButton>
        </div>
      </div>
    </header>

    <main id="hub-content" ref="main" tabindex="-1" class="mx-auto w-full max-w-page flex-1 px-4 pt-6 pb-16 focus:outline-none">
      <!-- The list stays as it was left: its filters, its place, the card that was opened. -->
      <RouterView v-slot="{ Component }"><KeepAlive include="Home"><component :is="Component" /></KeepAlive></RouterView>
    </main>

    <footer class="border-t border-ash px-4 py-5 text-center text-small text-fog">
      Mẫu do cộng đồng đóng góp, người kiểm duyệt xem trước khi đăng. <a href="https://github.com/giabuh/PlacetFlow" target="_blank" rel="noopener" class="text-blue underline">Mã nguồn PlacetFlow</a>
    </footer>
  </div>
</template>
