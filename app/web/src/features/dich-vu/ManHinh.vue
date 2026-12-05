<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The hall screen (spec 2026-12-05 dich-vu-cong-khai, section 18): numbers and counters, read-only. -->
<script setup lang="ts">
import { NEN, TRANG, TIEU_DE } from './lop.ts'
</script>

<template>
  <div :class="NEN">
    <main :class="TRANG">
      <h1 :class="TIEU_DE">Màn hình gọi số</h1>
    </main>
  </div>
</template>
