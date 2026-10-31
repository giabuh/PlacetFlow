<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Living style guide: every token and shared component in one page. Add each new component here. -->
<script setup>
const colors = [
  ['bg-canvas', 'canvas'], ['bg-paper', 'paper'], ['bg-paper-soft', 'paper-soft'], ['bg-ash', 'ash'], ['bg-smoke', 'smoke'],
  ['bg-ink', 'ink'], ['bg-charcoal', 'charcoal'], ['bg-slate', 'slate'], ['bg-steel', 'steel'], ['bg-fog', 'fog'], ['bg-silver', 'silver'],
  ['bg-blue', 'blue'], ['bg-blue-deep', 'blue-deep'], ['bg-blue-tint', 'blue-tint'], ['bg-green', 'green'], ['bg-green-tint', 'green-tint'],
  ['bg-amber', 'amber'], ['bg-amber-tint', 'amber-tint'], ['bg-red', 'red'], ['bg-red-deep', 'red-deep'], ['bg-red-tint', 'red-tint'], ['bg-violet', 'violet'],
]
const sizes = [['text-micro', '11px'], ['text-small', '12px'], ['text-body', '14px'], ['text-title', '15px'], ['text-heading', '18px'], ['text-page', '24px'], ['text-stat', '30px']]
</script>

<template>
  <main class="mx-auto flex max-w-page flex-col gap-10 p-4 md:p-7">
    <header>
      <p class="text-micro uppercase text-fog">DX-OS · hệ thống giao diện</p>
      <h1 class="text-page font-semibold">Trưng bày giao diện</h1>
    </header>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Màu</h2>
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        <div v-for="[cls, name] in colors" :key="name" class="overflow-hidden rounded-card border border-ash">
          <div class="h-12" :class="cls"></div>
          <p class="px-3 py-2 text-small">{{ name }}</p>
        </div>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <h2 class="text-title font-semibold">Chữ</h2>
      <p v-for="[cls, px] in sizes" :key="cls" :class="cls">{{ px }} · Trình duyệt số cho phòng ban</p>
    </section>
  </main>
</template>
