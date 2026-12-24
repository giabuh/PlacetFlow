<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The frame of the pages opened without an account: whose page it is, one narrow column, who runs it and what on. The sign-in page of Keycloak
     draws the same one (platform/keycloak/themes/placetflow). `home` makes the name the heading of the page; elsewhere it leads to the first page. -->
<script setup lang="ts">
defineProps<{ org: string; home?: boolean }>()
const initial = (name: string): string => ([...name][0] ?? '').toLocaleUpperCase('vi')
</script>

<template>
  <div class="flex min-h-screen flex-col bg-paper-soft text-body text-charcoal">
    <main class="mx-auto flex w-full max-w-verify grow flex-col gap-5 px-4 pt-8 pb-10 wrap-anywhere sm:pt-14">
      <header class="flex min-w-0" :class="home ? 'flex-col gap-4' : 'items-center gap-3'">
        <span v-if="org" class="grid size-10 shrink-0 place-items-center rounded-input bg-blue font-display text-title font-extrabold text-canvas" aria-hidden="true">{{ initial(org) }}</span>
        <img v-else src="/logo.svg" alt="" class="size-10 shrink-0" />
        <h1 v-if="home" class="min-w-0 font-display text-page font-bold tracking-page">{{ org || 'PlacetFlow' }}</h1>
        <a v-else href="/" class="min-w-0 py-1 font-display text-title font-bold hover:text-blue hover:underline">{{ org || 'PlacetFlow' }}</a>
      </header>
      <slot />
    </main>
    <footer class="mx-auto flex w-full max-w-verify flex-col gap-1.5 px-4 pb-6 text-small text-steel">
      <p v-if="org" class="wrap-anywhere">Trang này do {{ org }} vận hành.</p>
      <a v-if="!home" href="/" class="self-start py-1 font-semibold text-blue underline hover:text-blue-deep">Về trang đầu</a>
      <p class="flex items-center gap-1.5 text-micro text-fog"><img src="/logo.svg" alt="" class="size-4" />Chạy bằng PlacetFlow</p>
    </footer>
  </div>
</template>
