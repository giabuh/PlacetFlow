<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup lang="ts">
import UiButton from '@core-ui/UiButton.vue'
import UiPageHeader from '@core-ui/UiPageHeader.vue'
</script>

<template>
  <UiPageHeader title="Không tìm thấy trang" description="Địa chỉ này không có trên kho. Có thể nó bị gõ sai hoặc trang đã được bỏ.">
    <template #actions><UiButton variant="primary" href="/">Xem các mẫu</UiButton></template>
  </UiPageHeader>
</template>
