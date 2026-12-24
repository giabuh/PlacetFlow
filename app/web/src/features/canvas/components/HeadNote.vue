<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What the organization still lacks for "Trưởng đơn vị của người gửi". -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { headGaps } from '../model/head.ts'
import type { CanvasCatalog } from '../model/types.ts'

const props = defineProps({ catalog: { type: Object as PropType<CanvasCatalog>, required: true }, chosen: Boolean })
// Before it is chosen only what stops it matters.
const gaps = computed(() => headGaps(props.catalog).filter((g) => props.chosen || g.stop))
</script>

<template>
  <ul v-if="gaps.length" class="flex flex-col gap-1 pl-6 text-small text-amber">
    <li v-for="g in gaps" :key="g.text" class="wrap-anywhere">{{ g.text }}</li>
  </ul>
</template>
