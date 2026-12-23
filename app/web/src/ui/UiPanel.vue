<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Bordered card: the container of every screen. `flush` drops the body padding so a table can fill it. `stickyFooter`
     pins the footer to the bottom of a phone screen (below 760px), for a decision bar; the page leaves room for it. -->
<script setup lang="ts">
import { inject, useId } from 'vue'
import { card } from './classes.ts'

defineProps({ title: String, description: String, flush: Boolean, stickyFooter: Boolean })
const id = useId()
const legacy = inject('legacyTheme', false)
const CARD = legacy ? 'min-w-0 rounded-card border border-ash bg-canvas' : `min-w-0 ${card}`
const TITLE = legacy ? 'min-w-0 text-title font-semibold wrap-anywhere' : 'min-w-0 font-display text-title font-bold wrap-anywhere'
</script>

<template>
  <section :class="[CARD, flush && 'overflow-hidden']" :aria-labelledby="title ? id : undefined">
    <header v-if="title || $slots.actions" class="flex flex-wrap items-center justify-between gap-3 px-4.5 pt-4.5 print:px-3 print:pt-2.5"
      :class="flush ? 'border-b border-ash pb-4.5' : ''">
      <div v-if="title" class="min-w-0">
        <h3 :id="id" :class="TITLE">{{ title }}</h3>
        <p v-if="description" class="mt-1 text-small text-fog wrap-anywhere">{{ description }}</p>
      </div>
      <div v-if="$slots.actions" class="flex min-w-0 max-w-full flex-wrap items-center gap-2"><slot name="actions" /></div>
    </header>
    <div class="wrap-anywhere" :class="flush ? '' : 'p-4.5 print:p-3'"><slot /></div>
    <footer v-if="$slots.footer" class="flex flex-wrap items-center justify-between gap-2 border-t border-ash px-4.5 py-3.5 print:hidden"
      :class="stickyFooter && 'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:min-h-20 sm:max-md:pr-20 max-md:z-10 max-md:bg-canvas max-md:shadow-pop'">
      <slot name="footer" />
    </footer>
  </section>
</template>
