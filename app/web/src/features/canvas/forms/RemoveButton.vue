<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A large ✕ icon button for removing a row, rule or output; the caller passes id, title and aria-label. -->
<script setup lang="ts">
// @ts-nocheck
defineOptions({ name: "RemoveButton" })
</script>

<template>
  <button type="button" class="inline-flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-input text-fog hover:bg-red-tint hover:text-red focus-visible:text-red focus-visible:shadow-ring disabled:cursor-not-allowed disabled:opacity-55">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" aria-hidden="true" class="size-5"><path d="M6 6l12 12M18 6 6 18" /></svg>
  </button>
</template>
