<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Where a case stands: one sentence, the words of whoever decided, what it means for the reader, and in #footer what they can do. It takes
     the focus when what the reader pressed went away with the state it belonged to (arrive). -->
<script setup lang="ts">
import { nextTick, ref } from 'vue'
import type { Tone } from '../../ui/status.ts'
import UiIcon from '../../ui/UiIcon.vue'
import UiPanel from '../../ui/UiPanel.vue'
import type { RequestState } from './state.ts'

defineProps<{ state: RequestState }>()
const ICON: Record<Tone, string> = { good: 'circle-check', bad: 'circle-alert', wait: 'undo-2', current: 'hourglass', system: 'hourglass', neutral: 'info' }
const COLOR: Partial<Record<Tone, string>> = { good: 'text-green', bad: 'text-red', wait: 'text-amber', current: 'text-blue' }
const said = ref<HTMLElement | null>(null)
defineExpose({ async arrive() {
  await nextTick()
  said.value?.focus?.({ preventScroll: true })
  said.value?.scrollIntoView?.({ block: 'nearest' })
} })
</script>

<template>
  <UiPanel id="request-state">
    <div class="flex items-start gap-3">
      <UiIcon :name="state.icon ?? ICON[state.tone]" class="mt-0.5 size-6" :class="COLOR[state.tone] ?? 'text-steel'" />
      <div ref="said" tabindex="-1" class="min-w-0 flex-1 focus:outline-none">
        <h2 class="font-display text-heading font-bold wrap-anywhere">{{ state.title }}</h2>
        <p v-if="state.quote" class="mt-1 max-w-prose whitespace-pre-line text-title wrap-anywhere">“{{ state.quote }}”</p>
        <p v-if="state.text" class="mt-1 max-w-prose text-steel wrap-anywhere">{{ state.text }}</p>
      </div>
    </div>
    <template v-if="$slots.footer" #footer><div class="flex w-full flex-wrap items-center gap-2"><slot name="footer" /></div></template>
  </UiPanel>
</template>
