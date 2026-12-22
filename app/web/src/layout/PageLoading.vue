<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import UiAlert from '../ui/UiAlert.vue'
import UiButton from '../ui/UiButton.vue'

defineOptions({ inheritAttrs: false })
defineProps<{ error?: Error }>()
const reload = () => window.location.reload()
</script>

<template>
  <UiAlert v-if="error" tone="error">
    <p class="font-semibold">Không tải được màn hình này.</p>
    <p class="my-2">Kiểm tra kết nối trước khi tải lại. Thay đổi chưa lưu có thể bị mất.</p>
    <UiButton @click="reload">Tải lại trang</UiButton>
  </UiAlert>
  <UiAlert v-else>Đang mở màn hình…</UiAlert>
</template>
