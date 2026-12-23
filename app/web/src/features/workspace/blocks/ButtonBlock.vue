<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A button whose target the viewer was not given (no right to start, a page left out by the server) is not drawn. -->
<script setup lang="ts">
import { computed } from 'vue'
import type { ResolvedBlock } from '../../../../../server/studio/app.ts'
import UiButton from '../../../ui/UiButton.vue'
import { usePage } from '../context.ts'

const props = defineProps<{ block: ResolvedBlock }>()
const page = usePage()
const target = computed(() => { const a = props.block.action; return a?.kind === 'page' ? page.value.app.pages.find((p) => p.id === a.page) : undefined })
const usable = computed(() => {
  const a = props.block.action
  if (a?.kind === 'create') return page.value.app.canStart
  if (a?.kind === 'start') return !!page.value.data.mayStart?.(a.workflow)
  return !!target.value
})
const label = computed(() => props.block.title || (props.block.action?.kind === 'create' ? page.value.app.create : target.value?.title) || 'Mở')
</script>

<template>
  <div v-if="usable || page.designing">
    <UiButton wrap :variant="block.tone === 'quiet' ? 'quiet' : block.tone === 'accent' ? 'primary' : 'secondary'" @click="block.action && page.data.act(block.action)">{{ label }}</UiButton>
    <p v-if="block.text" class="mt-1.5 max-w-prose text-small text-steel wrap-anywhere">{{ block.text }}</p>
  </div>
</template>
