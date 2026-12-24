<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Whom a person without an account can call: wherever a public page says to ask the organization. Nothing when no number is set. -->
<script setup lang="ts">
defineProps<{ org: string; phone?: string }>()
</script>

<template>
  <p v-if="phone" data-phone class="text-body text-charcoal wrap-anywhere">Điện thoại {{ org }}: <a :href="`tel:${phone.replace(/[^+0-9]/g, '')}`" class="inline-block py-1 font-semibold whitespace-nowrap text-blue underline hover:text-blue-deep">{{ phone }}</a></p>
</template>
