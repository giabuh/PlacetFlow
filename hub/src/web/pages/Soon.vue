<!-- SPDX-License-Identifier: Apache-2.0 -->
<script setup>
defineProps({ missing: Boolean })
</script>

<template>
  <section class="mx-auto max-w-page px-4 py-12 text-center">
    <h1 class="font-display text-page font-bold">{{ missing ? 'Không tìm thấy trang' : 'Trang này sắp có' }}</h1>
    <p class="mt-2 text-fog">{{ missing ? 'Địa chỉ này không có trên kho.' : 'Chức năng đang được hoàn thiện.' }}</p>
    <RouterLink to="/" class="mt-4 inline-block text-blue hover:underline">Về trang Khám phá</RouterLink>
  </section>
</template>
