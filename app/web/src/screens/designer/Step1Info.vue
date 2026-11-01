<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
import UiPanel from '../../ui/UiPanel.vue'
import { stepProps } from './step-props.js'

defineProps(stepProps)
defineEmits(['update', 'preview'])
</script>

<template>
  <UiPanel title="Thông tin chung" />
</template>
