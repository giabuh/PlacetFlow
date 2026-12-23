<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What matters less, one press away. A native <details>, so it works from the keyboard and in the browser's own page search.
     `summary` names what is inside; #summary replaces it when the line carries more than a name. `framed` gives it the border of a panel. -->
<script setup lang="ts">
import UiIcon from './UiIcon.vue'

defineProps<{ summary?: string; framed?: boolean }>()
const open = defineModel<boolean>('open', { default: false })
</script>

<template>
  <details class="group/disclosure min-w-0" :class="framed && 'rounded-card border border-ash bg-canvas'" :open="open" @toggle="open = ($event.target as HTMLDetailsElement).open">
    <summary class="flex min-h-10 cursor-pointer list-none items-center gap-2 rounded-button text-body font-semibold text-charcoal hover:text-blue-deep"
      :class="framed && 'px-4.5 py-2'">
      <UiIcon name="chevron-right" class="text-fog transition-transform group-open/disclosure:rotate-90" />
      <span class="min-w-0 flex-1 wrap-anywhere"><slot name="summary">{{ summary }}</slot></span>
    </summary>
    <div :class="framed ? 'px-4.5 pb-4.5' : 'pt-1 pb-2'"><slot /></div>
  </details>
</template>
