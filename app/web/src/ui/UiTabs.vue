<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The parts of one page. Items with an `href` are links (each part has its own address); otherwise it is a real tab list:
     arrows, Home and End move, and the page draws the panel as
     <div :id="`${id}-panel-${tab}`" role="tabpanel" :aria-labelledby="`${id}-tab-${tab}`">.
     To narrow a list use UiFilterTabs, to see the same thing another way UiSegment. -->
<script setup lang="ts" generic="V extends string">
import { computed, ref } from 'vue'
import UiCount from './UiCount.vue'

const props = defineProps<{ id: string; items: readonly { id: V; label: string; count?: number; href?: string }[]; label: string }>()
const current = defineModel<V>({ required: true })
const links = computed(() => props.items.some((x) => x.href !== undefined))
const strip = ref<HTMLElement | null>(null)
function move(event: KeyboardEvent) {
  const at = props.items.findIndex((x) => x.id === current.value), n = props.items.length
  const next = { ArrowRight: (at + 1) % n, ArrowLeft: (at - 1 + n) % n, Home: 0, End: n - 1 }[event.key]
  if (links.value || next === undefined || !n) return
  event.preventDefault()
  current.value = props.items[next]!.id
  strip.value?.querySelectorAll?.<HTMLElement>('[role="tab"]')[next]?.focus()
}
const look = (on: boolean) => ['-mb-px inline-flex min-h-10 shrink-0 cursor-pointer items-center gap-2 border-b-2 px-0.5 text-body font-semibold whitespace-nowrap focus-visible:-outline-offset-2',
  on ? 'border-blue text-blue-deep' : 'border-transparent text-steel hover:border-field hover:text-charcoal']
</script>

<template>
  <nav v-if="links" :aria-label="label" class="flex gap-5 overflow-x-auto border-b border-ash pt-1">
    <a v-for="x in items" :key="x.id" :href="x.href" :aria-current="x.id === current ? 'page' : undefined" :class="look(x.id === current)">{{ x.label }}<UiCount v-if="x.count !== undefined" :value="x.count" /></a>
  </nav>
  <div v-else ref="strip" role="tablist" :aria-label="label" class="flex gap-5 overflow-x-auto border-b border-ash pt-1" @keydown="move">
    <button v-for="x in items" :id="`${id}-tab-${x.id}`" :key="x.id" type="button" role="tab" :aria-selected="x.id === current" :aria-controls="x.id === current ? `${id}-panel-${x.id}` : undefined"
      :tabindex="x.id === current ? 0 : -1" :class="look(x.id === current)" @click="current = x.id">{{ x.label }}<UiCount v-if="x.count !== undefined" :value="x.count" /></button>
  </div>
</template>
