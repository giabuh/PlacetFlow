<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- One real number with its label. No trend line: the app has no earlier period to compare with. -->
<script setup>
defineProps({ label: { type: String, required: true }, value: { type: [String, Number], required: true }, note: String })
</script>

<template>
  <article class="rounded-card border border-ash bg-canvas p-4">
    <p class="text-body text-fog">{{ label }}</p>
    <p class="mt-4 text-stat font-semibold tracking-stat">{{ value }}</p>
    <p v-if="note" class="mt-2 text-micro text-fog">{{ note }}</p>
  </article>
</template>
