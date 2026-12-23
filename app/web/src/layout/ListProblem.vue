<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- A shared list that did not load, said in the place of the list: what is missing, why, and a way to try again. stale: an earlier
     answer is still on screen below. -->
<script setup lang="ts">
import { inject } from 'vue'
import { REFRESH } from '../core/run.ts'
import UiAlert from '../ui/UiAlert.vue'
import UiButton from '../ui/UiButton.vue'

defineProps<{ what: string; failed: string; stale?: boolean; busy?: string }>()
const refresh = inject(REFRESH, undefined)
</script>

<template>
  <UiAlert tone="error">
    <p>Chưa {{ stale ? 'cập nhật' : 'tải' }} được {{ what }}: {{ failed }}</p>
    <template #action><UiButton size="sm" :disabled="!!busy" @click="refresh?.()">Thử lại</UiButton></template>
  </UiAlert>
</template>
