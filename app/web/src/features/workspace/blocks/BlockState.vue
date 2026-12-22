<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- What a block shows before, instead of or beside its rows: loading, a failure with a way to try again, nothing to show. -->
<script setup lang="ts">
import UiAlert from '../../../ui/UiAlert.vue'
import UiButton from '../../../ui/UiButton.vue'

defineProps<{ error?: string; loading?: boolean; ready: boolean; empty?: boolean; emptyText?: string }>()
const emit = defineEmits<{ retry: [] }>()
</script>

<template>
  <UiAlert v-if="error" tone="error" class="m-4">
    <p>Chưa tải được phần này: {{ error }}</p>
    <UiButton size="sm" class="mt-2" :disabled="loading" @click="emit('retry')">Thử lại</UiButton>
  </UiAlert>
  <p v-else-if="!ready" role="status" class="p-4.5 text-body text-fog">Đang tải…</p>
  <div v-else-if="empty" class="p-4.5 text-body text-steel"><p>{{ emptyText }}</p><slot name="empty" /></div>
  <slot v-if="ready && !empty" />
</template>
