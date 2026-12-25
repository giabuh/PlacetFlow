<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Chips that narrow one list, one at a time, each with how many it leaves. For the parts of a page use UiTabs.
     With `id` each chip has the id `${id}-${item.id}`. They take the lines they need: a cut name would be the only sign of another choice. -->
<script setup lang="ts" generic="V extends string">
import UiCount from './UiCount.vue'

defineProps<{ id?: string; items: readonly { id: V; label: string; count?: number }[]; label: string }>()
const current = defineModel<V>({ required: true })
</script>

<template>
  <div role="group" :aria-label="label" class="flex flex-wrap gap-2">
    <button v-for="x in items" :id="id && `${id}-${x.id}`" :key="x.id" type="button" :aria-pressed="x.id === current"
      class="inline-flex min-h-9 max-w-full shrink-0 cursor-pointer items-center gap-2 rounded-pill border px-3.5 py-1 text-left text-small font-semibold transition-colors pointer-coarse:min-h-10"
      :class="x.id === current ? 'border-blue bg-blue-tint text-blue-deep' : 'border-field bg-canvas text-charcoal hover:border-steel hover:bg-paper'"
      @click="current = x.id"><span class="min-w-0 wrap-anywhere">{{ x.label }}</span><UiCount v-if="x.count !== undefined" :value="x.count" :tone="x.id === current ? 'strong' : 'neutral'" /></button>
  </div>
</template>
