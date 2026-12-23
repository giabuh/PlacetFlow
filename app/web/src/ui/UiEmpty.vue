<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Nothing here: what is missing, one sentence on when it comes or what to do, and one button when the person can act.
     Only for a list that was read and is empty; one that did not load is a UiAlert with Thử lại. -->
<script setup lang="ts">
import UiIcon from './UiIcon.vue'

defineProps<{ title: string; text?: string; icon?: string }>()
</script>

<template>
  <div class="flex flex-col items-center gap-1 px-4.5 py-10 text-center">
    <UiIcon v-if="icon" :name="icon" class="mb-2 size-7 text-fog" />
    <p class="max-w-md font-semibold text-charcoal wrap-anywhere">{{ title }}</p>
    <p v-if="text || $slots.default" class="max-w-md text-small text-fog wrap-anywhere"><slot>{{ text }}</slot></p>
    <div v-if="$slots.action" class="mt-3 flex flex-wrap justify-center gap-2"><slot name="action" /></div>
  </div>
</template>
