<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The same thing seen another way (Các bước / Sơ đồ, 7 / 30 / 90 ngày): two to four short names.
     With `id` each choice has the id `${id}-${item.id}`. -->
<script setup lang="ts" generic="V extends string | number">
import UiIcon from './UiIcon.vue'

defineProps<{ id?: string; items: readonly { id: V; label: string; icon?: string; disabled?: boolean }[]; label: string }>()
const current = defineModel<V>({ required: true })
</script>

<template>
  <div role="group" :aria-label="label" class="inline-flex max-w-full gap-0.5 rounded-button border border-field bg-paper p-0.5">
    <button v-for="x in items" :id="id && `${id}-${x.id}`" :key="x.id" type="button" :aria-pressed="x.id === current" :disabled="x.disabled"
      class="inline-flex h-8.5 min-w-0 grow cursor-pointer justify-center items-center gap-1.5 rounded-input px-3 text-small font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-55"
      :class="x.id === current ? 'bg-canvas text-blue-deep outline outline-field' : 'text-steel hover:text-charcoal'"
      @click="current = x.id"><UiIcon v-if="x.icon" :name="x.icon" /><span class="min-w-0 truncate">{{ x.label }}</span></button>
  </div>
</template>
