<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import { ref, onMounted } from 'vue'
import { api } from './lib/api.js'

const user = ref(null)
const loaded = ref(false)
const menuOpen = ref(false)
const repo = 'https://github.com/giabuh/PlacetFlow'

onMounted(async () => {
  try { user.value = (await api.get('/api/me')).user } catch { user.value = null }
  loaded.value = true
})
async function logout() {
  try { await api.post('/auth/logout') } finally { location.assign('/') }
}
const link = 'rounded-input px-2.5 py-1.5 text-slate hover:bg-paper hover:no-underline whitespace-nowrap'
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <header class="sticky top-0 z-10 border-b border-ash bg-canvas">
      <div class="mx-auto flex max-w-page flex-wrap items-center gap-x-5 gap-y-2 px-4 py-3">
        <RouterLink to="/" class="flex-1 font-display text-heading font-bold text-ink hover:no-underline lg:flex-none">Placet<span class="text-blue">Flow</span> · Kho cộng đồng</RouterLink>
        <nav aria-label="Chính" class="order-3 flex w-full gap-1 overflow-x-auto [scrollbar-width:none] lg:order-none lg:w-auto lg:flex-1">
          <RouterLink to="/" :class="link" active-class="" exact-active-class="!bg-blue-tint !font-semibold !text-blue-deep">Khám phá</RouterLink>
          <RouterLink to="/dang-len" :class="link" active-class="!bg-blue-tint !font-semibold !text-blue-deep">Đăng lên</RouterLink>
          <RouterLink to="/cua-toi" :class="link" active-class="!bg-blue-tint !font-semibold !text-blue-deep">Của tôi</RouterLink>
          <RouterLink v-if="user?.maintainer" to="/kiem-duyet" :class="link" active-class="!bg-blue-tint !font-semibold !text-blue-deep">Kiểm duyệt</RouterLink>
          <RouterLink to="/tin-cay" :class="link" active-class="!bg-blue-tint !font-semibold !text-blue-deep">Tin cậy</RouterLink>
        </nav>
        <div v-if="loaded" class="flex items-center gap-2">
          <template v-if="user">
            <span class="max-w-40 truncate text-small text-fog">@{{ user.login }}</span>
            <button type="button" class="cursor-pointer rounded-button border border-smoke bg-canvas px-3 py-1 text-small hover:bg-paper" @click="logout">Đăng xuất</button>
          </template>
          <a v-else href="/auth/login" class="rounded-button bg-blue px-3 py-1.5 text-small font-semibold text-canvas hover:bg-blue-deep hover:no-underline">Đăng nhập bằng GitHub</a>
        </div>
      </div>
    </header>
    <main class="mx-auto w-full max-w-page flex-1 px-4 pb-16 pt-6"><RouterView /></main>
    <footer class="border-t border-ash px-4 py-5 text-center text-small text-fog">
      Kho cộng đồng PlacetFlow · mã nguồn mở Apache-2.0 · <a :href="repo" target="_blank" rel="noopener" class="text-blue">Mã nguồn PlacetFlow</a>
    </footer>
  </div>
</template>
