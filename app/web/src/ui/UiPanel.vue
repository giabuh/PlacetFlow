<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The container of a screen's parts: white, one thin border. `flush` drops the body padding so a table can fill it.
     tone="sunken" is for what matters less, on grey. The title is an h2; a panel inside another part passes :level="3". -->
<script setup lang="ts">
import { useId } from 'vue'

withDefaults(defineProps<{ title?: string; description?: string; flush?: boolean; tone?: 'plain' | 'sunken'; level?: 2 | 3 | 4 }>(), { tone: 'plain', level: 2 })
const id = useId()
</script>

<template>
  <section class="min-w-0 rounded-card border border-ash" :class="[tone === 'sunken' ? 'bg-paper-soft' : 'bg-canvas', flush && 'overflow-hidden']" :aria-labelledby="title ? id : undefined">
    <header v-if="title || $slots.actions" class="flex flex-wrap items-center justify-between gap-3 px-4.5 pt-4.5 print:px-3 print:pt-2.5"
      :class="flush ? 'border-b border-ash pb-4.5' : ''">
      <div v-if="title" class="min-w-0">
        <component :is="`h${level}`" :id="id" class="min-w-0 font-display text-title font-bold wrap-anywhere">{{ title }}</component>
        <p v-if="description" class="mt-1 text-small text-fog wrap-anywhere">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="flex min-w-0 max-w-full flex-wrap items-center gap-2"><slot name="actions" /></div>
    </header>
    <div class="wrap-anywhere" :class="flush ? '' : 'p-4.5 print:p-3'"><slot /></div>
    <footer v-if="$slots.footer" class="flex flex-wrap items-center justify-between gap-2 border-t border-ash px-4.5 py-3.5 print:hidden">
      <slot name="footer" />
    </footer>
  </section>
</template>
