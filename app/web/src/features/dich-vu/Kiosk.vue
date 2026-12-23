<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Issuing a number on site: a kiosk tablet or a staff member typing for someone without a phone (spec section 6).
     The same form and number as the citizen's phone, through the signed-in door. Nothing is written to the browser's
     storage, and the screen empties itself for the next person. -->
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, type PropType } from 'vue'
import LaySoForm from './LaySoForm.vue'
import SoLon from './SoLon.vue'
import { BAO, NEN, NUT, NUT_PHU, TIEU_DE, TRANG } from './lop.ts'
import { cuaDangNhap } from './cua.ts'
import { chanLaySo, tuChoi } from './bieu-mau.ts'
import { nhanRoi, ROI_BIEU_MAU, ROI_SO } from './kiosk.ts'
import { api, kc } from '../../core/api.ts'
import { routeOf } from '../../core/router.ts'
import { t } from '../../core/terms.ts'
import UiDialog from '../../ui/UiDialog.vue'
import type { ApiError } from '../../core/api-error.ts'
import type { DichVuChiTiet, PhieuMoi } from '../../../../server/dich-vu/types.ts'

type CallApi = <T>(path: string, o?: { method?: string; body?: unknown }) => Promise<T>
const props = defineProps({ ma: { type: String, required: true }, callApi: { type: Function as PropType<CallApi>, default: api } })
const cua = cuaDangNhap(props.callApi)

const chiTiet = ref<DichVuChiTiet | null>(null)
const loi = ref('')
const coThuLai = ref(false)
const hoiThoat = ref(false)
const dangGui = ref(false)
const loiMayChu = ref<Record<string, string>>({})
const cauTuChoi = ref('')
const so = ref<PhieuMoi | null>(null)
const bieuMau = ref<InstanceType<typeof LaySoForm> | null>(null)
const tu = computed(() => ({ phieu: chiTiet.value?.tu.phieu ?? t('phieu'), quay: chiTiet.value?.tu.quay ?? t('quay') }))
const chan = computed(() => (chiTiet.value ? chanLaySo(chiTiet.value, tu.value, { tuXa: false }) : null))
const ngay = (): string => new Intl.DateTimeFormat('vi-VN', { dateStyle: 'full', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
let roi: { cham(): void; dung(): void } | null = null
let xong = false
// Re-arms the reset timer; never after unmount, when an answer that was in flight lands late.
const hen = (ms: number): void => { roi?.dung(); roi = xong ? null : nhanRoi(ms, lamMoi) }

// Back to an empty form: after a number was shown, and when a half-filled form was left alone.
function lamMoi(): void {
  hoiThoat.value = false
  so.value = null
  cauTuChoi.value = ''
  loiMayChu.value = {}
  bieuMau.value?.xoa()
  hen(ROI_BIEU_MAU)
  // Closed when it was read: a tablet left on overnight opens by itself in the morning.
  if (chan.value) cua.chiTiet(props.ma).then((d) => { chiTiet.value = d }, () => {})
}

async function tai(): Promise<void> {
  loi.value = ''
  try {
    chiTiet.value = await cua.chiTiet(props.ma)
    hen(ROI_BIEU_MAU)
  } catch (e) {
    const s = (e as ApiError).status
    coThuLai.value = s !== 403 && s !== 404
    loi.value = s === 403 ? `Tài khoản này không được cấp ${t('phieu')} cho dịch vụ này.` : s === 404 ? 'Không tìm thấy dịch vụ này.' : 'Chưa tải được dịch vụ.'
  }
}
onMounted(tai)
onBeforeUnmount(() => { xong = true; roi?.dung() })

async function gui(values: Record<string, string>): Promise<void> {
  if (!chiTiet.value || dangGui.value) return
  dangGui.value = true
  cauTuChoi.value = ''
  loiMayChu.value = {}
  try {
    so.value = await cua.laySo(props.ma, values)
    bieuMau.value?.xoa()
    hen(ROI_SO)
  } catch (e) {
    const r = tuChoi(e, chiTiet.value, tu.value)
    if (r.truong && chiTiet.value.truong.some((f) => f.id === r.truong)) loiMayChu.value = { [r.truong]: r.cau }
    else cauTuChoi.value = r.cau
  } finally { dangGui.value = false }
}
// Behind this screen is the account of whoever set the tablet up, and anybody can touch it: leaving asks for that account's password on
// the sign-in page, which then opens the app.
const thoat = (): void => { void kc.login({ prompt: 'login', redirectUri: `${globalThis.location.origin}/${routeOf('home')}` }) }
const cham = (): void => { roi?.cham() }
const inSo = (): void => { cham(); window.print() }
</script>

<template>
  <div :class="NEN" @pointerdown="cham" @keydown="cham">
    <header class="flex items-center justify-between gap-3 border-b-2 border-ash px-4 print:hidden">
      <p class="min-w-0 truncate text-cd-small font-semibold">{{ chiTiet?.ten ?? '' }}</p>
      <button type="button" class="min-h-14 shrink-0 cursor-pointer border-0 bg-transparent px-3 text-cd-small text-fog underline" @click="hoiThoat = true">Thoát</button>
    </header>
    <main :class="TRANG">
      <template v-if="loi">
        <p :class="BAO" role="alert">{{ loi }}</p>
        <button v-if="coThuLai" type="button" :class="NUT" @click="tai">Thử lại</button>
        <a v-else :href="routeOf('home')" :class="NUT">Về trang chính</a>
      </template>
      <template v-else-if="so && chiTiet">
        <h1 class="sr-only" role="status">{{ tu.phieu }} {{ so.so }}</h1>
        <SoLon :so="so.so" :nhan="so.daCo ? `Bạn đã có ${tu.phieu} hôm nay` : `${chiTiet.ten}`" :uu-tien="so.uuTien" />
        <p class="text-center">{{ ngay() }}</p>
        <p class="text-center print:hidden">Ghi nhớ số này hoặc in số. Mời bạn chờ đến khi màn hình gọi số.</p>
        <button type="button" :class="NUT" class="print:hidden" @click="lamMoi">Xong, mời người tiếp theo</button>
        <button type="button" :class="NUT_PHU" class="print:hidden" @click="inSo">In số</button>
      </template>
      <template v-else-if="chiTiet">
        <h1 :class="TIEU_DE">Lấy {{ tu.phieu }}</h1>
        <p v-if="chan" :class="BAO" role="alert">{{ chan }}</p>
        <LaySoForm v-else ref="bieuMau" :truong="chiTiet.truong" :nhan-nut="`Lấy ${tu.phieu}`" :nhan-dang-gui="`Đang lấy ${tu.phieu}…`" :dang-gui="dangGui" :loi-may-chu="loiMayChu" @gui="gui">
          <p v-if="cauTuChoi" :class="BAO" role="alert">{{ cauTuChoi }}</p>
        </LaySoForm>
      </template>
      <p v-else role="status">Đang tải…</p>
    </main>
    <UiDialog :open="hoiThoat" title="Thoát khỏi màn hình lấy số?" description="Trang đăng nhập sẽ hỏi mật khẩu của tài khoản đang mở máy này." confirm-label="Nhập mật khẩu để thoát" cancel-label="Ở lại"
      @close="hoiThoat = false" @confirm="thoat" />
  </div>
</template>
