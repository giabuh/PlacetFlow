<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The citizen's pages (spec 2026-12-05 dich-vu-cong-khai, section 18.1): one screen per path, one action per screen. -->
<script setup lang="ts">
import { NEN, TRANG, TIEU_DE } from './lop.ts'
import { trangOf } from './duong.ts'

const trang = trangOf(location.pathname)
</script>

<template>
  <div :class="NEN">
    <main :class="TRANG">
      <h1 :class="TIEU_DE">{{ trang.ten === 'khong-co' ? 'Không tìm thấy trang' : 'Lấy số thứ tự' }}</h1>
    </main>
  </div>
</template>
