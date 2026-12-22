<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { usePage } from '../context.ts'

defineProps<{ block: ResolvedBlock }>()
const page = usePage()
</script>

<template>
  <div v-if="block.title || block.text || page.designing" :data-accent="block.tone === 'accent' ? page.app.palette : undefined" :class="block.tone === 'accent' && 'rounded-card px-4 py-3'">
    <h2 class="font-display text-heading font-bold wrap-anywhere" :class="block.tone === 'quiet' && 'text-steel'">{{ block.title || (block.text ? '' : 'Tiêu đề') }}</h2>
    <p v-if="block.text" class="mt-1 max-w-prose text-body whitespace-pre-line wrap-anywhere">{{ block.text }}</p>
  </div>
</template>
