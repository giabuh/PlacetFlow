<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The services that give numbers (spec section 18.1, screen 1): one large row each. -->
<script setup lang="ts">
import type { PropType } from 'vue'
import { PHU, THE } from './lop.ts'
import { duongLaySo } from './duong.ts'
import type { DichVuTomTat } from '../../../../server/dich-vu/types.ts'

defineProps({ dichVu: { type: Array as PropType<DichVuTomTat[]>, required: true } })
const gio = (d: DichVuTomTat): string => (d.moCua ? 'Đang nhận số' : `Ngoài giờ nhận số (${d.gioMo} đến ${d.gioDong})`)
const con = (d: DichVuTomTat): string => (d.conTuXa > 0 ? `Còn ${d.conTuXa} số lấy từ xa` : 'Đã hết số lấy từ xa hôm nay')
</script>

<template>
  <p v-if="!dichVu.length">Hiện chưa có dịch vụ nào nhận số qua mạng. Mời bạn đến trực tiếp để lấy số tại quầy.</p>
  <ul v-else class="flex flex-col gap-3">
    <li v-for="d in dichVu" :key="d.ma">
      <a :href="duongLaySo(d.ma)" :class="THE" class="min-h-14 text-ink no-underline hover:border-blue">
        <span class="text-[1.25rem] font-semibold">{{ d.ten }}</span>
        <span :class="PHU">{{ gio(d) }} · {{ con(d) }}</span>
      </a>
    </li>
  </ul>
</template>
