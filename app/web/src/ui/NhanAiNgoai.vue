<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Shown right after the AI source or verdict badge whenever a call fell back to Claude (LLM_FALLBACK=anthropic). -->
<script setup lang="ts">
// @ts-nocheck
import UiBadge from './UiBadge.vue'

const CHU_THICH = 'Lần này AI trên máy chủ không làm được nên đã dùng AI ngoài (Claude). Nội dung của lần này đã được gửi ra ngoài máy chủ.'
</script>

<template>
  <UiBadge tone="system" :title="CHU_THICH" :aria-label="CHU_THICH">Dùng AI ngoài</UiBadge>
</template>
