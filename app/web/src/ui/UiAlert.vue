<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Inline message: errors are announced at once (role=alert), information politely (role=status). -->
<script lang="ts">
// @ts-nocheck
const TONE = {
  error: 'border-red bg-red-tint text-red-deep',
  wait: 'border-amber bg-amber-tint text-charcoal',
  info: 'border-smoke bg-paper text-charcoal',
}
</script>

<script setup lang="ts">
// @ts-nocheck
import { inject } from 'vue'

defineProps({ tone: { type: String, default: 'info' } })
const legacy = inject('legacyTheme', false)
</script>

<template>
  <div :role="tone === 'error' ? 'alert' : 'status'"
    :class="[legacy ? 'rounded-button border-l-3 px-3.5 py-2.5 text-body' : 'rounded-md border px-3.5 py-2.5 text-body', TONE[tone] ?? TONE.info]">
    <slot />
  </div>
</template>
