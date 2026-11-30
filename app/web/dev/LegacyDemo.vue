<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Gallery only: renders its slot the way the process canvas does (old look), next to the new one. -->
<script setup lang="ts">
import { provide } from 'vue'

provide('legacyTheme', true)
</script>

<template>
  <div data-theme-legacy><slot /></div>
</template>
