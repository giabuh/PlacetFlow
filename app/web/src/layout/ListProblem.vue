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
    <p class="wrap-anywhere">Chưa {{ stale ? 'cập nhật' : 'tải' }} được {{ what }}: {{ failed }}</p>
    <UiButton size="sm" class="mt-2" :disabled="!!busy" @click="refresh?.()">Thử lại</UiButton>
  </UiAlert>
</template>
