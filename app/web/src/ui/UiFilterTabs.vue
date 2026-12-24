<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Chips that narrow one list, one at a time, each with how many it leaves. For the parts of a page use UiTabs.
     With `id` each chip has the id `${id}-${item.id}`. On a phone they stay on
     one line that scrolls; with `wrap` they take the lines they need, where a cut name would be the only sign of another choice. -->
<script setup lang="ts" generic="V extends string">
import UiCount from './UiCount.vue'

defineProps<{ id?: string; items: readonly { id: V; label: string; count?: number }[]; label: string; wrap?: boolean }>()
const current = defineModel<V>({ required: true })
</script>

<template>
  <div role="group" :aria-label="label" class="flex gap-2" :class="wrap ? 'flex-wrap' : 'max-sm:overflow-x-auto max-sm:p-0.5 sm:flex-wrap'">
    <button v-for="x in items" :id="id && `${id}-${x.id}`" :key="x.id" type="button" :aria-pressed="x.id === current"
      class="inline-flex h-9 max-w-full shrink-0 cursor-pointer items-center gap-2 rounded-pill border px-3.5 text-small font-semibold transition-colors pointer-coarse:h-10"
      :class="x.id === current ? 'border-blue bg-blue-tint text-blue-deep' : 'border-field bg-canvas text-charcoal hover:border-steel hover:bg-paper'"
      @click="current = x.id"><span class="min-w-0 truncate">{{ x.label }}</span><UiCount v-if="x.count !== undefined" :value="x.count" :tone="x.id === current ? 'strong' : 'neutral'" /></button>
  </div>
</template>
