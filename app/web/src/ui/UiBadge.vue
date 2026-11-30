<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Pill for a state; the tone comes from ui/status.ts so a state has the same colour everywhere. -->
<script setup lang="ts">
defineProps({ tone: { type: String, default: 'neutral' } })
// Every tone has a border so `system` can differ by its dashed line, not by colour alone.
const TONE: Record<string, string> = {
  current: 'border-blue-tint bg-blue-tint text-blue-deep',
  system: 'border-dashed border-smoke bg-paper-soft text-steel',
  good: 'border-green-tint bg-green-tint text-green',
  wait: 'border-amber-tint bg-amber-tint text-amber',
  bad: 'border-red-tint bg-red-tint text-red-deep',
  neutral: 'border-paper bg-paper text-steel',
}
TONE.info = TONE.current // older name of the blue tone
</script>

<template>
  <span class="inline-flex w-fit max-w-full items-center gap-1.5 rounded-pill border px-2 py-0.75 text-micro font-semibold" :class="TONE[tone]">
    <span class="size-1.25 shrink-0 rounded-pill bg-current" aria-hidden="true"></span>
    <span class="min-w-0 wrap-anywhere"><slot /></span>
  </span>
</template>
