<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import UiButton from '@core-ui/UiButton.vue'
import UiEmpty from '@core-ui/UiEmpty.vue'

defineProps<{ why: string }>()
</script>

<template>
  <UiEmpty icon="user" :title="why" text="Tìm, xem và tải mẫu thì không cần đăng nhập.">
    <template #action><UiButton variant="primary" href="/auth/login">Đăng nhập bằng GitHub</UiButton></template>
  </UiEmpty>
</template>
