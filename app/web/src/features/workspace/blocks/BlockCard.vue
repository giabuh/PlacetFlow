<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The card of a block with data. accent colours its title with the application's palette, quiet sets it back. -->
<script setup lang="ts">
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import UiPanel from '../../../ui/UiPanel.vue'
import { usePage } from '../context.ts'

defineProps<{ block: ResolvedBlock; title?: string; flush?: boolean }>()
const page = usePage()
</script>

<template>
  <UiPanel :title="block.title || title" :description="block.text" :flush="flush" :data-palette="block.tone === 'accent' ? page.app.palette : undefined"
    :class="block.tone === 'quiet' && 'border! border-ash! bg-paper-soft! shadow-none!'">
    <template v-if="$slots.actions" #actions><slot name="actions" /></template>
    <slot />
  </UiPanel>
</template>
