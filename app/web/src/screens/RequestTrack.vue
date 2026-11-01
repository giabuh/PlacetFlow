<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Tracking of one request (`id` is its processInstanceId): steps done, the current one and those left. Stub until its
     content lands; it opens other pages through NAVIGATE. -->
<script setup>
import UiPanel from '../ui/UiPanel.vue'

defineProps({ id: { type: String, required: true }, busy: String })
</script>

<template>
  <UiPanel title="Đang làm" />
</template>
