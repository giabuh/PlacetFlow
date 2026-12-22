<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- bare: a tab already carries the title. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import { usePage } from '../context.ts'

const props = defineProps<{ block: ResolvedBlock; bare?: boolean }>()
const page = usePage()
const boxed = computed(() => props.block.tone === 'accent' || props.block.tone === 'quiet')
</script>

<template>
  <section :aria-label="block.title || undefined" :data-accent="block.tone === 'accent' ? page.app.palette : undefined"
    :class="[boxed && 'rounded-card p-4', block.tone === 'quiet' && 'bg-paper']">
    <h2 v-if="block.title && !bare" class="font-display text-heading font-bold wrap-anywhere">{{ block.title }}</h2>
    <p v-if="block.text" class="mt-1 max-w-prose text-body whitespace-pre-line wrap-anywhere">{{ block.text }}</p>
    <div :class="((block.title && !bare) || block.text) && 'mt-3'"><slot /></div>
  </section>
</template>
