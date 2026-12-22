<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { usePage } from '../context.ts'

defineProps<{ block: ResolvedBlock }>()
const page = usePage()
</script>

<template>
  <div v-if="block.title || block.text || page.designing" :data-accent="block.tone === 'accent' ? page.app.palette : undefined"
    :class="[block.tone === 'accent' && 'rounded-card px-4 py-3', block.tone === 'quiet' && 'text-steel']">
    <h3 v-if="block.title" class="text-title font-semibold wrap-anywhere">{{ block.title }}</h3>
    <p class="max-w-prose text-body whitespace-pre-line wrap-anywhere">{{ block.text || (block.title ? '' : 'Nội dung') }}</p>
  </div>
</template>
