<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The daily places at the bottom of a phone's screen. The last row of the content column, so it covers nothing. It leaves when the page has
     an action bar of its own (theme.css bottom-nav) and while the keyboard is open. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, type PropType } from 'vue'
import type { NavItem } from './nav.ts'
import UiCount from '../ui/UiCount.vue'
import UiIcon from '../ui/UiIcon.vue'

defineProps({ items: { type: Array as PropType<NavItem[]>, required: true }, current: String })
const emit = defineEmits(['navigate'])

// The keyboard takes a part of the window away; zooming in does not count.
const typing = ref(false)
const measure = () => { const v = globalThis.visualViewport; typing.value = !!v && innerHeight - v.height * v.scale > 100 }
onMounted(() => globalThis.visualViewport?.addEventListener('resize', measure))
onBeforeUnmount(() => globalThis.visualViewport?.removeEventListener('resize', measure))
</script>

<template>
  <nav v-if="!typing" id="bottom-nav" aria-label="Lối đi hằng ngày" class="bottom-nav flex border-t border-ash bg-canvas pt-1.5 md:hidden print:hidden">
    <a v-for="i in items" :key="i.id" :href="i.href" :aria-current="i.id === current ? 'page' : undefined"
      class="relative flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-button px-1 text-label font-semibold"
      :class="i.id === current ? 'text-blue-deep' : 'text-steel'" @click.exact.prevent="emit('navigate', i.id)">
      <span class="relative grid h-7 w-12 place-items-center rounded-pill" :class="i.id === current && 'bg-blue-tint'">
        <UiIcon :name="i.icon" class="size-5" />
        <UiCount v-if="i.count" :value="i.count" tone="strong" label="đang chờ" class="absolute -top-1 left-7" />
      </span>
      <span class="max-w-full truncate">{{ i.title }}</span>
    </a>
  </nav>
</template>
