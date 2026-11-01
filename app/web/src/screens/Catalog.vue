<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Catalog of the processes the user may start, grouped by department. Stub until its content lands; a process opens with
     NAVIGATE('start', { key }). -->
<script setup>
import UiPanel from '../ui/UiPanel.vue'

defineProps({ processes: { type: Array, required: true }, busy: String })
</script>

<template>
  <UiPanel title="Đang làm" />
</template>
