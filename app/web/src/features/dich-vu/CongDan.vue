<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The citizen's pages (spec 2026-12-05 dich-vu-cong-khai, section 18.1): one screen per path, one action per screen.
     Signed out. A move between screens is a plain page load, so the back button and a shared link both work. -->
<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import DanhSach from './DanhSach.vue'
import LaySoForm from './LaySoForm.vue'
import ThePhieu from './ThePhieu.vue'
import { BAO, LIEN_KET, NEN, NUT, NUT_PHU, TIEU_DE, TRANG } from './lop.ts'
import { DUONG_DANH_SACH, duongLaySo, duongPhieu, trangOf } from './duong.ts'
import { cuaCongKhai } from './cua.ts'
import { coThu } from './thu.ts'
import { chanLaySo, tuChoi, type Tu } from './bieu-mau.ts'
import { khoCuaTrang, nhoPhieu, phieuDaNho, quenMaXem, quenPhieu } from './phieu-nho.ts'
import { canhCua, gioPhut, theoDoi } from './trang-thai.ts'
import { taoTieng } from './tieng.ts'
import type { ApiError } from '../../core/api-error.ts'
import type { DichVuChiTiet, DichVuTomTat, PhieuTrangThai } from '../../../../server/dich-vu/types.ts'

const trang = trangOf(location.pathname)
const cua = cuaCongKhai()
const kho = khoCuaTrang()
const tieng = taoTieng()
const tu = reactive<Tu>({ phieu: 'số thứ tự', quay: 'quầy' })
const toChuc = ref('')
const dangTai = ref(true)
const baoLoi = ref('')
const dichVu = ref<DichVuTomTat[]>([])
const coThuLai = ref(false)
const taiLai = (): void => location.reload()
const nhieuDichVu = ref(false)
const chiTiet = ref<DichVuChiTiet | null>(null)
const chan = ref('')
const dangGui = ref(false)
const loiMayChu = ref<Record<string, string>>({})
const cauTuChoi = ref('')
const phieu = ref<PhieuTrangThai | null>(null)
const matMang = ref(false)
const dangHuy = ref(false)
const khongThay = ref(false)
let theo: { dung(): void } | null = null

function batDauTheoDoi(maXem: string): void {
  theo?.dung()
  theo = theoDoi(() => cua.phieu(maXem), (kq) => {
    if ('loi' in kq) {
      // A number nobody has seen yet and the server does not know: say so. Otherwise keep the last answer on screen.
      if ((kq.loi as ApiError).status === 404 && !phieu.value) { khongThay.value = true; quenMaXem(kho, maXem); return false }
      matMang.value = true
      return
    }
    const truoc = phieu.value?.trangThai
    phieu.value = kq.duLieu
    matMang.value = false
    if (kq.duLieu.trangThai === 'duoc-goi' && truoc !== 'duoc-goi') { tieng.chuong(); tieng.rung() }
    if (!canhCua(kq.duLieu).conHieuLuc) { quenPhieu(kho, kq.duLieu.ma); return false }
  })
}

onMounted(async () => {
  // Browsers keep sound off until the page is touched: the first touch anywhere turns the chime on.
  addEventListener('pointerdown', () => { tieng.bat() }, { once: true })
  cua.toChuc().then((o) => {
    toChuc.value = o.orgName
    if (o.terms.phieu) tu.phieu = o.terms.phieu
    if (o.terms.quay) tu.quay = o.terms.quay
    document.title = o.orgName ? `Lấy ${tu.phieu} · ${o.orgName}` : `Lấy ${tu.phieu}`
  }, () => {})
  // The way to the other services is shown only when there are others: with one service the list leads straight back here.
  if (trang.ten !== 'danh-sach') cua.danhSach().then((ds) => { nhieuDichVu.value = ds.length > 1 }, () => {})
  try {
    if (trang.ten === 'danh-sach') {
      dichVu.value = await cua.danhSach()
      // One service: the list is a screen nobody needs.
      if (dichVu.value.length === 1) return location.replace(duongLaySo(dichVu.value[0].ma))
    } else if (trang.ten === 'lay-so') {
      const nho = phieuDaNho(kho, trang.ma)
      if (nho) return location.replace(duongPhieu(nho))
      const d = await cua.chiTiet(trang.ma)
      chiTiet.value = d
      tu.phieu = d.tu.phieu
      tu.quay = d.tu.quay
      chan.value = chanLaySo(d, tu, { tuXa: true })
        ?? (coThu() ? '' : `Điện thoại này không lấy ${tu.phieu} từ xa được. Mời bạn đến trực tiếp để lấy ${tu.phieu} tại ${tu.quay}.`)
    } else if (trang.ten === 'phieu') batDauTheoDoi(trang.maXem)
  } catch (e) {
    coThuLai.value = (e as ApiError).status !== 404
    baoLoi.value = coThuLai.value ? 'Chưa tải được trang. Mời bạn kiểm tra mạng rồi thử lại.' : 'Không tìm thấy dịch vụ này'
  } finally { dangTai.value = false }
})
onBeforeUnmount(() => theo?.dung())

async function gui(values: Record<string, string>): Promise<void> {
  if (trang.ten !== 'lay-so' || !chiTiet.value || dangGui.value) return
  dangGui.value = true
  cauTuChoi.value = ''
  loiMayChu.value = {}
  try {
    const r = await cua.laySo(trang.ma, values)
    if (r.maXem) {
      nhoPhieu(kho, trang.ma, r.maXem)
      return location.assign(duongPhieu(r.maXem))
    }
    cauTuChoi.value = `Bạn đã có ${tu.phieu} ${r.so} hôm nay.`
  } catch (e) {
    const t = tuChoi(e, chiTiet.value, tu)
    if (t.truong && chiTiet.value.truong.some((f) => f.id === t.truong)) loiMayChu.value = { [t.truong]: t.cau }
    else cauTuChoi.value = t.cau
  } finally { dangGui.value = false }
}

async function huy(): Promise<void> {
  if (trang.ten !== 'phieu' || dangHuy.value) return
  dangHuy.value = true
  // Refused when the number was called a moment ago: the next answer shows that, so the refusal needs no words here.
  try { await cua.huy(trang.maXem) } catch { /* see above */ }
  batDauTheoDoi(trang.maXem)
  dangHuy.value = false
}
</script>

<template>
  <div :class="NEN">
    <header class="border-b-2 border-ash px-4 py-3">
      <p class="mx-auto max-w-cd-page text-cd-small font-semibold">{{ toChuc || `Lấy ${tu.phieu}` }}</p>
    </header>
    <main :class="TRANG">
      <p v-if="dangTai" role="status">Đang tải…</p>
      <template v-else-if="baoLoi || trang.ten === 'khong-co'">
        <h1 :class="TIEU_DE">{{ baoLoi || 'Không tìm thấy trang' }}</h1>
        <button v-if="coThuLai" type="button" :class="NUT" @click="taiLai">Thử lại</button>
        <a :href="DUONG_DANH_SACH" :class="coThuLai ? NUT_PHU : NUT">Xem các dịch vụ</a>
      </template>
      <template v-else-if="trang.ten === 'danh-sach'">
        <h1 :class="TIEU_DE">Bạn cần làm việc gì?</h1>
        <DanhSach :dich-vu="dichVu" />
      </template>
      <template v-else-if="trang.ten === 'lay-so' && chiTiet">
        <h1 :class="TIEU_DE">{{ chiTiet.ten }}</h1>
        <p v-if="chan" :class="BAO" role="alert">{{ chan }}</p>
        <LaySoForm v-else :truong="chiTiet.truong" :nhan-nut="`Lấy ${tu.phieu}`" :nhan-dang-gui="`Đang lấy ${tu.phieu}…`" :dang-gui="dangGui" :loi-may-chu="loiMayChu" @gui="gui">
          <p v-if="cauTuChoi" :class="BAO" role="alert">{{ cauTuChoi }}</p>
        </LaySoForm>
      </template>
      <template v-else-if="khongThay">
        <h1 :class="TIEU_DE">Không tìm thấy số này</h1>
        <p>Số có thể đã hết hạn. Mời bạn lấy số mới.</p>
        <a :href="DUONG_DANH_SACH" :class="NUT">Lấy số mới</a>
      </template>
      <ThePhieu v-else-if="phieu" :phieu="phieu" :cap-nhat-luc="gioPhut(phieu.capNhat)" :mat-mang="matMang" :dang-huy="dangHuy" @huy="huy" />
      <p v-else role="status">{{ matMang ? 'Mất mạng, đang thử lại' : 'Đang tải…' }}</p>
      <a v-if="nhieuDichVu && !dangTai && !baoLoi && (chiTiet || phieu)" :href="DUONG_DANH_SACH" :class="chan ? NUT_PHU : LIEN_KET">Xem dịch vụ khác</a>
    </main>
  </div>
</template>
