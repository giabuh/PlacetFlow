<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The number page (spec section 18.1), top to bottom: the number, the state as a word, one sentence, what else is
     known, when it was read. The only dialog of the citizen side is the cancel confirmation. -->
<script setup lang="ts">
import { computed, ref, type PropType } from 'vue'
import SoLon from './SoLon.vue'
import { LIEN_KET, NUT, NUT_NGUY, NUT_PHU, PHU } from './lop.ts'
import { duongLaySo } from './duong.ts'
import { canhCua } from './trang-thai.ts'
import type { PhieuTrangThai } from '../../../../server/dich-vu/types.ts'

const props = defineProps({
  phieu: { type: Object as PropType<PhieuTrangThai>, required: true },
  capNhatLuc: { type: String, required: true },
  matMang: Boolean,
  dangHuy: Boolean,
})
const emit = defineEmits<{ huy: [] }>()

const canh = computed(() => canhCua(props.phieu))
// The ground changes with the state, and a word with a sign says the same: never colour alone.
const NEN_CANH = { cho: 'bg-canvas', goi: 'bg-green-tint', 'xu-ly': 'bg-blue-tint', het: 'bg-paper' }
const DAU = { cho: '● Đang chờ', goi: '➜ Đến lượt bạn', 'xu-ly': '● Đang xử lý', het: '■ Đã kết thúc' }
const hop = ref<HTMLDialogElement | null>(null)
const dongY = (): void => { hop.value?.close(); emit('huy') }
</script>

<template>
  <section class="flex flex-col gap-5 rounded-card p-4" :class="NEN_CANH[canh.nen]" :data-trang-thai="phieu.trangThai">
    <h1 class="sr-only">Số thứ tự của bạn</h1>
    <SoLon :so="phieu.so" :nhan="phieu.dichVu" :uu-tien="phieu.uuTien" />
    <p class="text-center text-[1rem] font-semibold">{{ DAU[canh.nen] }}</p>
    <p class="text-center text-[1.5rem] leading-snug font-bold" role="status" aria-live="polite">{{ canh.cau }}</p>
    <p v-for="d in canh.phu" :key="d" class="text-center">{{ d }}</p>
    <p :class="PHU" class="text-center">{{ matMang ? 'Mất mạng, đang thử lại' : `Cập nhật lúc ${capNhatLuc}` }}</p>
    <a v-if="!canh.conHieuLuc" :href="duongLaySo(phieu.ma)" :class="NUT">Lấy số mới</a>
    <template v-if="canh.huyDuoc">
      <button type="button" :class="LIEN_KET" @click="hop?.showModal()">{{ dangHuy ? 'Đang hủy…' : 'Hủy số này' }}</button>
      <dialog ref="hop" class="m-auto w-[min(92vw,26rem)] rounded-card border-2 border-card-border bg-canvas p-5 text-ink backdrop:bg-ink/50" aria-labelledby="cd-huy-tieu-de">
        <h2 id="cd-huy-tieu-de" class="text-[1.25rem] font-bold">Hủy số {{ phieu.so }}?</h2>
        <p class="mt-2">Nếu hủy, bạn phải lấy số mới và chờ lại từ đầu.</p>
        <div class="mt-5 flex flex-col gap-3">
          <button type="button" :class="NUT_NGUY" @click="dongY">Hủy số này</button>
          <button type="button" :class="NUT_PHU" @click="hop?.close()">Giữ số</button>
        </div>
      </dialog>
    </template>
  </section>
</template>
