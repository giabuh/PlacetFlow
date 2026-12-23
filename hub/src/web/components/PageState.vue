<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What stands in for a page that is not there yet: still loading, not loaded, or not on the hub at all. -->
<script lang="ts">
import { ApiError } from '../lib/api.ts'
export type Loading = { state: 'loading' | 'missing' | 'error' | 'ok'; message: string }
export const LOADING: Loading = { state: 'loading', message: '' }
export const OK: Loading = { state: 'ok', message: '' }
export const failed = (e: unknown): Loading => ({ state: e instanceof ApiError && e.status === 404 ? 'missing' : 'error', message: (e as Error).message })
</script>

<script setup lang="ts">
import UiAlert from '@core-ui/UiAlert.vue'
import UiButton from '@core-ui/UiButton.vue'
import UiEmpty from '@core-ui/UiEmpty.vue'

defineProps<{ at: Loading }>()
defineEmits<{ retry: [] }>()
</script>

<template>
  <p v-if="at.state === 'loading'" class="py-10 text-center text-fog" role="status">Đang tải…</p>
  <UiAlert v-else-if="at.state === 'error'" tone="error">{{ at.message }}<template #action><UiButton size="sm" @click="$emit('retry')">Thử lại</UiButton></template></UiAlert>
  <UiEmpty v-else-if="at.state === 'missing'" icon="search" title="Kho không có mẫu này" text="Mẫu có thể đã được gỡ, hoặc địa chỉ bị gõ sai.">
    <template #action><UiButton href="/">Xem các mẫu đang có</UiButton></template>
  </UiEmpty>
</template>
