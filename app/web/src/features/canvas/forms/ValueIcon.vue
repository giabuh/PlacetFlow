<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The small icon beside a value: a person group, or a database for a value read from data. Size and colour come from the caller's class. -->
<script setup lang="ts">
// @ts-nocheck
defineProps({ kind: { type: String, required: true, validator: (k) => ['group', 'data'].includes(k) } })
</script>

<template>
  <svg v-if="kind === 'data'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Theo dữ liệu"><ellipse cx="12" cy="5" rx="9" ry="3" /><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" /><path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3" /></svg>
  <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="Nhóm"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M22 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" /></svg>
</template>
