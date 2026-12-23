<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The tabs of a hub page (nav.ts hubs()): plain links, so each tab keeps its own address and Back works. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { routeOf } from '../core/router.ts'
import UiTabs from '../ui/UiTabs.vue'
import type { TabItem } from './nav.ts'

const props = defineProps({ tabs: { type: Array as PropType<TabItem[]>, required: true }, current: { type: String, default: '' } })
const items = computed(() => props.tabs.map((x) => ({ id: x.id, label: x.title, href: routeOf(x.id) })))
</script>

<template>
  <UiTabs id="page-tabs" :items="items" :model-value="current" label="Các thẻ của trang" class="mb-5" />
</template>
