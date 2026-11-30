<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The tabs of a hub page (nav.ts hubs()): plain links, so each tab keeps its own address and Back works. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import { routeOf } from '../core/router.ts'
import type { TabItem } from './nav.ts'

defineProps({ tabs: { type: Array as PropType<TabItem[]>, required: true }, current: String })
</script>

<template>
  <nav aria-label="Các thẻ của trang" class="mb-4 flex flex-wrap gap-2">
    <a v-for="x in tabs" :key="x.id" :href="routeOf(x.id)" :aria-current="current === x.id ? 'page' : undefined"
      class="inline-flex h-10 items-center rounded-button border px-4 text-body font-semibold"
      :class="current === x.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper'">
      {{ x.title }}
    </a>
  </nav>
</template>
