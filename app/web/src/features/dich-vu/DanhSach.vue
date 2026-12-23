<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The services that give numbers (spec section 18.1, screen 1): one large row each with one state, the ones to use now first. -->
<script setup lang="ts">
import { computed, type PropType } from 'vue'
import { PHU, THE } from './lop.ts'
import { duongLaySo } from './duong.ts'
import { bayGio, tinhTrang } from './bieu-mau.ts'
import type { DichVuTomTat } from '../../../../server/dich-vu/types.ts'

const props = defineProps({ dichVu: { type: Array as PropType<DichVuTomTat[]>, required: true }, luc: { type: String, default: () => bayGio() } })
const THU_TU = { mo: 0, het: 1, dong: 2 }
const hang = computed(() => props.dichVu.map((d) => ({ ...d, ...tinhTrang(d, props.luc) })).sort((a, b) => THU_TU[a.loai] - THU_TU[b.loai]))
</script>

<template>
  <p v-if="!dichVu.length">Hiện chưa có dịch vụ nào nhận số qua mạng. Mời bạn đến trực tiếp để lấy số tại quầy.</p>
  <ul v-else class="flex flex-col gap-3">
    <li v-for="d in hang" :key="d.ma">
      <a :href="duongLaySo(d.ma)" :class="[THE, d.loai === 'dong' ? 'bg-paper-soft text-fog' : 'text-ink']" class="min-h-14 no-underline hover:border-blue">
        <span class="text-cd-lead font-semibold">{{ d.ten }}</span>
        <span :class="d.loai === 'mo' ? 'text-cd-small font-semibold text-green' : PHU">{{ d.cau }}</span>
      </a>
    </li>
  </ul>
</template>
