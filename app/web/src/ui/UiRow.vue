<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One line of a list: its state, its title, one line of facts, one action. The list around it is a plain
     <ul class="divide-y divide-ash">. With `href` the title is the link; the button in #action says the same verb everywhere
     (Xử lý for what waits, Xem for the rest). On a phone the action stands under the text. `short` cuts the title after two lines, on a
     page that only leads on. -->
<script setup lang="ts">
defineProps<{ title?: string; meta?: string; href?: string; short?: boolean }>()
</script>

<template>
  <li class="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4.5 py-3.5">
    <div class="min-w-0 flex-1 basis-60">
      <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <slot name="title">
          <a v-if="href" :href="href" :title="short ? title : undefined" class="min-w-0 py-0.5 font-semibold text-charcoal wrap-anywhere hover:text-blue hover:underline" :class="short && 'line-clamp-2'">{{ title }}</a>
          <span v-else class="min-w-0 py-0.5 font-semibold text-charcoal wrap-anywhere">{{ title }}</span>
        </slot>
        <slot name="status" />
      </div>
      <p v-if="meta || $slots.meta" class="mt-0.5 text-small text-fog wrap-anywhere"><slot name="meta">{{ meta }}</slot></p>
      <slot />
    </div>
    <div v-if="$slots.action" class="flex shrink-0 flex-wrap items-center gap-3"><slot name="action" /></div>
  </li>
</template>
