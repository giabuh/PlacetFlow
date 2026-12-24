<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Inline message: errors are announced at once (role=alert), information politely (role=status). #action holds what to do about it,
     such as Thử lại. -->
<script lang="ts">
const TONE: Record<string, string> = {
  error: 'border-red/40 bg-red-tint text-red-deep',
  wait: 'border-amber/40 bg-amber-tint text-charcoal',
  good: 'border-green/40 bg-green-tint text-charcoal',
  info: 'border-ash bg-paper text-charcoal',
}
const ICON: Record<string, [string, string]> = { error: ['circle-alert', 'text-red'], wait: ['triangle-alert', 'text-amber'], good: ['circle-check', 'text-green'], info: ['info', 'text-steel'] }
</script>

<script setup lang="ts">
import UiIcon from './UiIcon.vue'

defineProps({ tone: { type: String, default: 'info' } })
</script>

<template>
  <div :role="tone === 'error' ? 'alert' : 'status'" class="flex flex-wrap items-start gap-x-2.5 gap-y-2 rounded-md border px-3.5 py-2.5 text-body" :class="TONE[tone] ?? TONE.info">
    <UiIcon :name="(ICON[tone] ?? ICON.info)[0]" class="mt-0.5" :class="(ICON[tone] ?? ICON.info)[1]" />
    <div class="min-w-0 flex-1 wrap-anywhere" :class="$slots.action && 'basis-60'"><slot /></div>
    <div v-if="$slots.action" class="flex shrink-0 flex-wrap items-center gap-2"><slot name="action" /></div>
  </div>
</template>
