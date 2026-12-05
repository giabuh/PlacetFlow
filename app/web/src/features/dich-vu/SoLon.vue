<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The number, the largest thing on its screen (spec section 18.2). Priority is a word beside it, never a second prefix. -->
<script setup lang="ts">
import { PHU, SO } from './lop.ts'

defineProps({ so: { type: String, required: true }, nhan: { type: String, required: true }, uuTien: Boolean })
</script>

<template>
  <div class="flex flex-col items-center gap-2">
    <p :class="PHU">{{ nhan }}</p>
    <p :class="SO" data-so>{{ so }}</p>
    <p v-if="uuTien" class="rounded-pill border-2 border-amber bg-amber-tint px-4 py-1 text-cd-small font-semibold text-accent-text">Ưu tiên</p>
  </div>
</template>
