<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The head of every page: the way back with the name of the place, the title, one short line, and at the right the one main
     action. The h1 takes the focus when a page opens (tabindex -1), so a screen reader says where it is. -->
<script setup lang="ts">
import { ref } from 'vue'
import UiButton from './UiButton.vue'

defineProps<{ title: string; description?: string; back?: { label: string; href: string } }>()
const heading = ref<HTMLElement | null>(null)
defineExpose({ focus: () => heading.value?.focus?.({ preventScroll: true }) })
</script>

<template>
  <header class="flex flex-col gap-1 print:hidden">
    <UiButton v-if="back" variant="quiet" icon="arrow-left" :href="back.href" class="self-start">{{ back.label }}</UiButton>
    <div class="flex flex-wrap items-start justify-between gap-x-4 gap-y-3">
      <div class="min-w-0 flex-1 basis-60">
        <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h1 ref="heading" tabindex="-1" class="min-w-0 font-display text-page font-extrabold tracking-page text-balance text-charcoal wrap-anywhere focus:outline-none">{{ title }}</h1>
          <slot name="status" />
        </div>
        <p v-if="description" class="mt-1 max-w-4xl text-body text-fog wrap-anywhere">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="flex flex-wrap items-center gap-2 max-sm:w-full max-sm:*:grow"><slot name="actions" /></div>
    </div>
  </header>
</template>
