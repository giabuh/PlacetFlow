<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Pill for a state; the tone comes from ui/status.js so a state has the same colour everywhere. -->
<script setup>
defineProps({ tone: { type: String, default: 'neutral' } })
const TONE = {
  good: 'bg-green-tint text-green',
  wait: 'bg-amber-tint text-amber',
  bad: 'bg-red-tint text-red-deep',
  neutral: 'bg-paper text-steel',
  info: 'bg-blue-tint text-blue-deep',
}
</script>

<template>
  <span class="inline-flex w-fit max-w-full items-center gap-1.5 rounded-pill px-2 py-1 text-micro font-medium" :class="TONE[tone]">
    <span class="size-1.25 shrink-0 rounded-pill bg-current" aria-hidden="true"></span>
    <span class="min-w-0 wrap-anywhere"><slot /></span>
  </span>
</template>
