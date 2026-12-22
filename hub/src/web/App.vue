<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { api } from './lib/api.ts'
import type { MeResponse, MeUser } from '../worker/types.ts'

const user = ref<MeUser | null>(null)
const loaded = ref(false)
const repo = 'https://github.com/giabuh/PlacetFlow'

onMounted(async () => {
  try { user.value = (await api.get<MeResponse>('/api/me')).user } catch { user.value = null }
  loaded.value = true
})
async function logout() {
  try { await api.post('/auth/logout') } finally { location.assign('/') }
}
const initials = computed(() => (user.value?.login ?? '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'PF')
const link = 'rounded-input px-3 py-1.5 text-small font-semibold text-steel transition hover:bg-paper hover:text-ink hover:no-underline whitespace-nowrap'
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <a class="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:bg-canvas focus:p-3" href="#hub-content">Đến nội dung chính</a>
    <header class="sticky top-0 z-20 border-b border-ash bg-canvas/90 backdrop-blur-md">
      <div class="mx-auto flex max-w-page flex-wrap items-center gap-x-6 gap-y-2 px-4 py-3">
        <RouterLink to="/" class="flex flex-1 items-center gap-2.5 font-display text-[16px] font-extrabold tracking-page text-ink hover:no-underline lg:flex-none">
          <span class="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-input bg-blue text-canvas shadow-subtle" aria-hidden="true">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
              <rect x="3" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="3" width="7" height="7" rx="1.5" />
              <rect x="14" y="14" width="7" height="7" rx="1.5" />
              <path d="M10 6.5h4M17.5 10v4" />
            </svg>
          </span>
          <span>Placet<span class="text-blue">Flow</span></span>
          <span class="hidden h-4 w-px bg-smoke sm:inline-block" aria-hidden="true"></span>
          <span class="hidden font-sans text-small font-semibold tracking-normal text-fog sm:inline">Kho cộng đồng</span>
        </RouterLink>

        <nav aria-label="Chính" class="order-3 flex w-full gap-1 overflow-x-auto [scrollbar-width:none] lg:order-none lg:w-auto lg:flex-1">
          <RouterLink to="/" :class="link" active-class="" exact-active-class="!bg-blue-tint !text-blue-deep">Khám phá</RouterLink>
          <RouterLink to="/dang-len" :class="link" active-class="!bg-blue-tint !text-blue-deep">Đăng lên</RouterLink>
          <RouterLink to="/cua-toi" :class="link" active-class="!bg-blue-tint !text-blue-deep">Của tôi</RouterLink>
          <RouterLink v-if="user?.maintainer" to="/kiem-duyet" :class="link" active-class="!bg-blue-tint !text-blue-deep">Kiểm duyệt</RouterLink>
          <RouterLink to="/tin-cay" :class="link" active-class="!bg-blue-tint !text-blue-deep">Tin cậy</RouterLink>
        </nav>

        <div v-if="loaded" class="flex items-center gap-2.5">
          <template v-if="user">
            <span class="inline-flex max-w-44 items-center gap-2 rounded-pill border border-ash bg-paper-soft py-1 pl-1.5 pr-2.5 text-small font-semibold text-slate">
              <span class="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-pill bg-ink text-[11px] font-bold text-canvas" aria-hidden="true">{{ initials }}</span>
              <span class="truncate">@{{ user.login }}</span>
            </span>
            <button type="button" class="cursor-pointer rounded-button border border-smoke bg-canvas px-3 py-1.5 text-small font-semibold text-slate transition hover:border-smoke-hover hover:bg-paper hover:text-ink" @click="logout">Đăng xuất</button>
          </template>
          <a v-else href="/auth/login" class="rounded-button bg-blue px-3.5 py-1.5 text-small font-semibold text-canvas shadow-subtle transition hover:bg-blue-deep hover:no-underline">Đăng nhập bằng GitHub</a>
        </div>
      </div>
    </header>

    <main id="hub-content" tabindex="-1" class="mx-auto w-full max-w-page flex-1 px-4 pb-16 pt-6"><RouterView /></main>

    <footer class="border-t border-ash bg-canvas px-4 py-5 text-center text-small text-fog">
      Kho cộng đồng PlacetFlow · mã nguồn mở Apache-2.0 · <a :href="repo" target="_blank" rel="noopener" class="font-medium text-blue hover:underline">Mã nguồn PlacetFlow</a>
    </footer>
  </div>
</template>
