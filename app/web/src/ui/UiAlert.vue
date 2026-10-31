<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Inline message: errors are announced at once (role=alert), information politely (role=status). -->
<script setup>
defineProps({ tone: { type: String, default: 'info' } })
</script>

<template>
  <div :role="tone === 'error' ? 'alert' : 'status'" class="rounded-button border-l-3 px-3.5 py-2.5 text-body"
    :class="tone === 'error' ? 'border-red bg-red-tint text-red-deep' : 'border-smoke bg-paper text-charcoal'">
    <slot />
  </div>
</template>
