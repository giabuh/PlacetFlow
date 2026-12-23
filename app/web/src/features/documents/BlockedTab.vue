<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Under the button whose tab the browser refused (open-file.ts): pressing the link itself is always allowed. -->
<script setup lang="ts">
defineProps<{ url: string }>()
</script>

<template>
  <span role="alert" class="block text-small font-normal text-steel">Trình duyệt đã chặn thẻ mới. <a :href="url" target="_blank" rel="noopener" class="font-semibold text-blue underline">Mở tệp</a></span>
</template>
