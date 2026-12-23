<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The hall screen (spec section 18.3): number and counter only. The latest call large, the four before it small.
     A chime, then the number read aloud where the device has a Vietnamese voice. Signed out and read-only. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { cuaCongKhai } from './cua.ts'
import { dvTuDiaChi, goiMoi } from './man-hinh-goi.ts'
import { gioPhut, theoDoi } from './trang-thai.ts'
import { cauGoi, taoTieng } from './tieng.ts'
import { NUT, CHON } from './lop.ts'
import type { DichVuTomTat, ManHinh } from '../../../../server/dich-vu/types.ts'

const dv = dvTuDiaChi(location.search)
const cua = cuaCongKhai()
const tieng = taoTieng()
const goi = ref<ManHinh['goi']>([])
const toChuc = ref('')
const gio = ref(gioPhut(new Date().toISOString()))
// Opened without saying which services: the person setting the screen up ticks them here, and the address then holds the choice.
const dichVu = ref<DichVuTomTat[] | null>(null)
const chon = ref<string[]>([])
const loiTai = ref(false)
const taiDichVu = (): void => { loiTai.value = false; cua.danhSach().then((ds) => { dichVu.value = ds; if (ds.length === 1) chon.value = [ds[0].ma] }, () => { loiTai.value = true }) }
const moManHinh = (): void => { if (chon.value.length) location.assign(`/man-hinh?dv=${chon.value.map(encodeURIComponent).join(',')}`) }
const coAm = ref(false)
const matMang = ref(false)
let truoc: ManHinh['goi'] | null = null
let theo: { dung(): void } | null = null
let dongHo: ReturnType<typeof setInterval> | null = null

onMounted(() => {
  dongHo = setInterval(() => { gio.value = gioPhut(new Date().toISOString()) }, 10_000)
  cua.toChuc().then((o) => { toChuc.value = o.orgName }, () => {})
  if (!dv.length) return taiDichVu()
  // One screen asks every 3 s (20 a minute); a failure slows it to at most every 15 s and keeps the last calls on screen.
  theo = theoDoi(() => cua.manHinh(dv), (kq) => {
    if ('loi' in kq) { matMang.value = true; return }
    matMang.value = false
    const moi = goiMoi(truoc, kq.duLieu.goi)
    truoc = kq.duLieu.goi
    goi.value = kq.duLieu.goi
    // A voice that fails must not read as a lost network, nor repeat these calls on the next answer.
    try { for (const g of moi) { tieng.chuong(); tieng.doc(cauGoi(g.so, g.quay)) } } catch { /* the screen still shows the call */ }
  }, { ms: 3_000, toiDa: 15_000 })
})
onBeforeUnmount(() => { theo?.dung(); if (dongHo) clearInterval(dongHo) })

// Browsers keep sound off until someone touches the page: one tap when the screen is set up.
function batAm(): void {
  coAm.value = tieng.bat()
  if (coAm.value) { tieng.chuong(); tieng.doc('Đã bật âm thanh') }
}
</script>

<template>
  <div class="flex min-h-screen flex-col bg-canvas font-sans text-ink">
    <header class="flex items-center justify-between gap-vw2 px-vw3 py-vh2 text-hall-text font-semibold">
      <p class="min-w-0 truncate leading-normal">{{ toChuc }}</p>
      <div class="flex shrink-0 items-center gap-vw2">
        <button v-if="dv.length && !coAm" type="button" class="min-h-14 cursor-pointer rounded-card border-2 border-blue bg-blue px-6 text-cd-body font-semibold text-canvas" @click="batAm">Bật âm thanh</button>
        <p class="tabular-nums">{{ gio }}</p>
      </div>
    </header>
    <main v-if="!dv.length" class="mx-auto flex w-full max-w-cd-page flex-col gap-5 px-4 py-6 text-cd-body">
      <h1 class="font-display text-cd-title leading-tight font-bold">Màn hình này gọi số của dịch vụ nào?</h1>
      <template v-if="loiTai">
        <p role="alert">Chưa tải được danh sách dịch vụ.</p>
        <button type="button" :class="NUT" @click="taiDichVu">Thử lại</button>
      </template>
      <p v-else-if="!dichVu" role="status">Đang tải…</p>
      <p v-else-if="!dichVu.length">Chưa có dịch vụ nào nhận số.</p>
      <form v-else class="flex flex-col gap-3" @submit.prevent="moManHinh">
        <label v-for="d in dichVu" :key="d.ma" :class="CHON"><input v-model="chon" type="checkbox" :value="d.ma" class="size-6 shrink-0" /><span>{{ d.ten }}</span></label>
        <p v-if="!chon.length" class="text-cd-small text-fog">Chọn ít nhất một dịch vụ.</p>
        <button type="submit" :class="NUT">Mở màn hình</button>
      </form>
    </main>
    <main v-else class="flex flex-1 flex-col gap-vh3 px-vw3 pb-vh3">
      <section v-if="goi[0]" class="flex flex-1 flex-col items-center justify-center gap-vh1 rounded-card border-2 border-ash bg-blue-tint">
        <p class="text-hall-label font-semibold">Mời số</p>
        <p class="font-display text-hall-number leading-none font-extrabold tabular-nums whitespace-nowrap" data-so>{{ goi[0].so }}</p>
        <p class="text-hall-dest font-bold">đến {{ goi[0].quay }}</p>
      </section>
      <section v-else class="flex flex-1 items-center justify-center text-hall-empty text-fog">Chưa gọi số nào</section>
      <ul v-if="goi.length > 1" class="grid grid-cols-4 gap-vw15">
        <li v-for="g in goi.slice(1, 5)" :key="g.so + g.luc" class="rounded-card border-2 border-ash p-vh15 text-center">
          <p class="font-display text-hall-turn leading-tight font-bold tabular-nums whitespace-nowrap">{{ g.so }}</p>
          <p class="truncate leading-normal text-hall-text">{{ g.quay }}</p>
        </li>
      </ul>
      <p v-if="matMang" role="status" class="text-center text-hall-note font-semibold text-red-deep">Mất mạng, đang thử lại</p>
    </main>
  </div>
</template>
