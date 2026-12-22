<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The other pages of the application the viewer may open from anywhere. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { routeOf } from '../../../core/router.ts'
import { usePage } from '../context.ts'
import BlockCard from './BlockCard.vue'

defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const links = computed(() => page.value.app.pages.filter((p) => p.id !== page.value.page.id
  && (p.kind === 'home' || p.kind === 'custom' || (p.kind === 'create' && page.value.app.canStart))))
</script>

<template>
  <BlockCard v-if="links.length || page.designing" :block="block" title="Trang liên quan" flush>
    <ul class="divide-y divide-ash">
      <li v-for="p in links" :key="p.id">
        <a :href="routeOf('appPage', { key: page.app.key, page: p.id })" class="flex min-h-11 items-center px-4.5 py-2.5 text-body font-semibold text-blue-deep wrap-anywhere hover:bg-paper hover:underline">{{ p.title }}</a>
      </li>
      <li v-if="!links.length" class="px-4.5 py-3 text-body text-steel">Chưa có trang nào khác.</li>
    </ul>
  </BlockCard>
</template>
