<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One line of a list: its state, its title, one line of facts, one action. The list around it is a plain
     <ul class="divide-y divide-ash">. With `href` the title is the link; the button in #action says the same verb everywhere
     (Xử lý for what waits, Xem for the rest). On a phone the action stands under the text. `short` cuts the title after two lines, on a
     page that only leads on. `locked` says who can open a line that this reader follows but cannot open; its title does not look like a link. -->
<script setup lang="ts">
import UiIcon from './UiIcon.vue'

defineProps<{ title?: string; meta?: string; href?: string; short?: boolean; locked?: string }>()
</script>

<template>
  <li class="flex flex-wrap items-center gap-x-4 gap-y-2.5 px-4.5 py-3.5">
    <div class="min-w-0 flex-1 basis-60">
      <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <slot name="title">
          <a v-if="href" :href="href" :title="short ? title : undefined" class="min-w-0 py-0.5 font-semibold text-charcoal wrap-anywhere hover:text-blue hover:underline" :class="short && 'line-clamp-2'">{{ title }}</a>
          <span v-else class="min-w-0 py-0.5 text-charcoal wrap-anywhere" :class="!locked && 'font-semibold'">{{ title }}</span>
        </slot>
        <slot name="status" />
      </div>
      <p v-if="meta || $slots.meta" class="mt-0.5 text-small text-fog wrap-anywhere"><slot name="meta">{{ meta }}</slot></p>
      <slot />
      <p v-if="locked" class="mt-0.5 flex items-start gap-1.5 text-small text-fog"><UiIcon name="lock" class="mt-0.75 size-3.5 shrink-0" /><span class="min-w-0">{{ locked }}</span></p>
    </div>
    <div v-if="$slots.action" class="flex shrink-0 flex-wrap items-center gap-3"><slot name="action" /></div>
  </li>
</template>
