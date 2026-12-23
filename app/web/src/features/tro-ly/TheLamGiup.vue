<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The card of a prepared action in the assistant's answer (hanhDong from POST /api/tro-ly/suy-luan): the rows it would act on with
     why, the rows it left out with why, and one button that says what it does. Nothing happens before that press; the server
     checks everything again. The outcome (ketQua) is kept by the talk, so a reopened window shows the card as done. -->
<script setup lang="ts">
import { computed, inject, nextTick, ref, type PropType } from 'vue'
import type { BanTinNhacResponse } from '../../../../server/ekg/types.ts'
import type { TaskBatchResponse } from '../../../../server/requests/types.ts'
import { api, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE, REFRESH } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { dien, sapXep, daChon, nhanXacNhan, yeuCau, ketQuaDuyetNhanh, ketQuaText, KET_QUA_CHUA_RO, type ActionCardLike, type ActionOutcome, type ActionRowLike, type NhacFeedbackItem } from './lam-giup.ts'
import type { PageContextRef } from './ngu-canh.ts'
import { nhacFeedback } from '../ekg/nhac.ts'
import UiButton from '../../ui/UiButton.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiIcon from '../../ui/UiIcon.vue'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({
  h: { type: Object as PropType<ActionCardLike>, required: true },
  ketQua: { type: Object as PropType<ActionOutcome | null>, default: null },
  // The page being viewed (ngu-canh.ts trang), to fill a decision in place or go to its task first.
  trang: { type: Object as PropType<PageContextRef | null>, default: null },
  callApi: { type: Function as PropType<CallApi>, default: api },
})
const emit = defineEmits(['xong', 'hoi', 'trang']) // trang: the page takes over from here
const navigate = inject(NAVIGATE, null)
const refresh = inject(REFRESH, null)

const DAU: Record<string, string> = { 'duyet-nhanh': 'check', 'soan-y-kien': 'undo-2', 'xep-viec': 'arrow-up-down', nhac: 'mail', 'giao-tam': 'repeat' }
const GUI_TONE: Record<string, string> = {
  ok: 'border-green/30 bg-green-tint text-green',
  wait: 'border-amber/35 bg-amber-tint text-charcoal',
  neutral: 'border-ash bg-paper-soft text-steel',
}
const guiInfo = (entry: string | NhacFeedbackItem | undefined): NhacFeedbackItem | null => {
  if (!entry) return null
  if (typeof entry === 'string') return { trangThai: 'da-xep-hang', tone: 'neutral', text: 'Đã ghi nhận lời nhắc.', detail: '' }
  return entry
}
const chon = ref<Record<string, boolean>>(Object.fromEntries((props.h.muc ?? []).filter((m) => m.chon === false).map((m) => [m.id, false])))
const lyDo = ref('')
const dang = ref(false)
const loi = ref('')
const cach = computed(() => props.h.xacNhan?.cach)
const coChon = computed(() => cach.value === 'mot-lan' && (props.h.muc?.length ?? 0) > 1)
const xong = computed(() => Boolean(props.ketQua?.text || props.ketQua?.boQua || props.ketQua?.trangThai))
const gui = computed(() => props.ketQua?.gui ?? {})
const nhan = computed(() => nhanXacNhan(props.h, chon.value))
const toggle = (id: string) => { chon.value = { ...chon.value, [id]: chon.value[id] === false } }

// Structured status: 'het' | 'xong' (green ✓), 'mot-phan' (amber !), 'khong' (red ×), 'chua-ro' (amber !),
// 'bo-qua' or legacy text-only cards without `trangThai` -> neutral (never green ✓).
const trangThaiKq = computed(() => {
  const k = props.ketQua
  if (!k) return null
  if (k.trangThai) return k.trangThai
  if (k.boQua) return 'bo-qua'
  return 'trung-tinh'
})

// Hide stale "Mở ↗" links for tasks confirmed completed, confirmed closed, or unconfirmed until inbox refresh.
const anLienKetIds = computed(() => {
  const ids = new Set(props.ketQua?.doneIds ?? [])
  for (const id of props.ketQua?.chuaRoIds ?? []) ids.add(id)
  for (const b of props.ketQua?.boQuaChiTiet ?? []) {
    if (b?.daXuLy && b.id) ids.add(b.id)
  }
  return ids
})

const lamMoiHopViec = () => { refresh?.()?.catch?.(() => {}) }

async function xacNhan() {
  loi.value = ''
  const h = props.h
  if (cach.value === 'dien' || cach.value === 'sap-xep') { emit('trang'); await nextTick() }
  if (cach.value === 'dien') {
    const taskId = h.muc![0].id
    dien.value = { taskId, ...h.xacNhan!.dien!, troLy: h.troLy, at: Date.now() }
    if (!(props.trang?.loai === 'ho-so' && props.trang.id === taskId)) navigate?.('task', { id: taskId })
    emit('xong', { trangThai: 'xong', text: 'Đã điền sẵn quyết định. Bạn xem lại rồi tự gửi.' })
    return
  }
  if (cach.value === 'sap-xep') {
    sapXep.value = { ids: h.xacNhan!.sapXep!, at: Date.now() }
    if (props.trang?.loai !== 'hop-viec') navigate?.('tasks')
    emit('xong', { trangThai: 'xong', text: `Đã sắp ${T('hopViec')} theo thứ tự gợi ý. Bấm "Bỏ sắp xếp" trên ${T('hopViec')} để về thứ tự cũ.` })
    return
  }
  const selectedRows = daChon(h, chon.value)
  const r = yeuCau(h, chon.value, lyDo.value)
  if (r.loi) { loi.value = r.loi; return }
  dang.value = true
  try {
    const res = await props.callApi<TaskBatchResponse>(r.path!, { method: 'POST', body: r.body })
    if (h.viec === 'duyet-nhanh') {
      emit('xong', ketQuaDuyetNhanh(h, selectedRows, res))
    } else {
      emit('xong', { trangThai: 'xong', text: ketQuaText(h, res, selectedRows) })
    }
    refresh?.()?.catch?.(() => {})
  } catch (e) {
    if (h.viec === 'duyet-nhanh') {
      // Explicit 4xx refusal (e.g. 403 unauthorized batch) happens before any task completes; show alert directly.
      // Lost response / network drop / 5xx means server outcome is unknown -> guide user to refresh inbox.
      const refusedBeforeWrite = Number.isInteger((e as { status?: number })?.status) && [400, 401, 403, 422].includes((e as { status: number }).status)
      if (refusedBeforeWrite) {
        loi.value = (e as Error)?.message || 'Chưa làm được, hãy thử lại.'
      } else {
        emit('xong', {
          loai: 'duyet-nhanh',
          trangThai: 'chua-ro',
          daDuyet: 0,
          daChon: selectedRows.length,
          doneIds: [],
          chuaRoIds: selectedRows.map((x) => x.id),
          chuaRoChiTiet: [],
          boQuaChiTiet: [],
          canLamMoi: true,
          text: KET_QUA_CHUA_RO,
        })
        refresh?.()?.catch?.(() => {})
      }
    } else {
      loi.value = (e as Error)?.message || 'Chưa làm được, hãy thử lại.'
    }
  } finally {
    dang.value = false
  }
}

// One reminder per row, each sent by its own press.
async function guiDong(m: ActionRowLike) {
  loi.value = ''
  dang.value = true
  try {
    const res = await props.callApi<BanTinNhacResponse>(props.h.xacNhan!.url!.replace(/^\/api/, ''), { method: 'POST', body: m.body })
    const fb = props.h.viec === 'nhac' ? nhacFeedback(res) : { trangThai: 'da-xep-hang', tone: 'ok', text: 'Đã xong.', detail: '' }
    emit('xong', { gui: { ...gui.value, [m.id]: fb } })
  } catch (e) {
    loi.value = (e as Error)?.message || 'Chưa gửi được, hãy thử lại.'
  } finally {
    dang.value = false
  }
}
const boQua = () => emit('xong', { boQua: true, trangThai: 'bo-qua', text: 'Đã bỏ qua, không có gì được làm.' })
</script>

<template>
  <section class="overflow-hidden rounded-input border border-ash bg-canvas" :aria-label="h.tieuDe">
    <header class="flex items-center gap-2 bg-blue-tint px-3 py-2 text-small font-semibold text-charcoal">
      <UiIcon :name="DAU[h.viec] ?? 'sparkles'" class="text-blue" />
      <span class="min-w-0 flex-1 wrap-anywhere">{{ h.tieuDe }}</span>
      <span v-if="h.viec === 'soan-y-kien' && !h.mau" class="shrink-0 rounded-pill bg-paper px-2 text-micro font-semibold text-violet">AI soạn</span>
      <span v-if="h.mau" class="shrink-0 rounded-pill bg-amber-tint px-2 text-micro font-semibold text-amber">câu mẫu</span>
    </header>

    <ul class="flex flex-col">
      <li v-for="m in h.muc" :key="m.id" class="flex flex-col gap-1.5 border-t border-ash px-3 py-2">
        <div class="flex items-start gap-2">
          <input v-if="coChon && !xong" :id="`chon-${m.id}`" type="checkbox" class="mt-1 size-4 shrink-0 cursor-pointer accent-blue"
            :checked="chon[m.id] !== false" :aria-label="`Chọn ${m.dong}`" @change="toggle(m.id)" />
          <div class="min-w-0 flex-1">
            <p class="text-small font-semibold text-charcoal wrap-anywhere" :class="{ 'text-fog line-through': coChon && chon[m.id] === false }">{{ m.dong }}</p>
            <p class="text-micro text-fog wrap-anywhere">{{ m.lyDo }}</p>
          </div>
          <a v-if="m.href && !anLienKetIds.has(m.id)" :href="m.href" class="shrink-0 text-micro font-medium text-blue hover:underline">Mở</a>
          <UiButton v-if="cach === 'tung-dong' && !guiInfo(gui[m.id])" :id="`gui-${m.id}`" size="sm" :disabled="dang" @click="guiDong(m)">Gửi nhắc</UiButton>
        </div>
        <div v-if="cach === 'tung-dong' && guiInfo(gui[m.id])" :id="`gui-kq-${m.id}`" role="status"
          class="flex flex-col gap-0.5 rounded-input border px-2.5 py-1.5 text-micro"
          :class="GUI_TONE[(guiInfo(gui[m.id]) as NhacFeedbackItem).tone] ?? GUI_TONE.neutral">
          <p class="font-semibold wrap-anywhere">
            <UiIcon v-if="(guiInfo(gui[m.id]) as NhacFeedbackItem).tone === 'ok'" name="check" class="inline size-4" /> {{ (guiInfo(gui[m.id]) as NhacFeedbackItem).text }}
          </p>
          <p v-if="(guiInfo(gui[m.id]) as NhacFeedbackItem).detail" class="opacity-85 wrap-anywhere">{{ (guiInfo(gui[m.id]) as NhacFeedbackItem).detail }}</p>
        </div>
      </li>
    </ul>

    <UiDisclosure v-if="h.boQua?.length" class="border-t border-ash px-3 py-1">
      <template #summary><span class="text-small">Để lại {{ h.boQua.length }} {{ t('hoSo') }}, bạn xem riêng</span></template>
      <ul class="flex list-disc flex-col gap-0.5 pl-4 text-small text-steel">
        <li v-for="b in h.boQua" :key="b.id">{{ b.dong }}: {{ b.lyDo }}</li>
      </ul>
    </UiDisclosure>

    <div v-if="xong" class="border-t border-ash px-3 py-2 text-small"
      :class="trangThaiKq === 'het' || trangThaiKq === 'xong' ? 'bg-green-tint text-green'
        : trangThaiKq === 'mot-phan' || trangThaiKq === 'chua-ro' ? 'bg-amber-tint text-charcoal'
          : trangThaiKq === 'khong' ? 'bg-red-tint text-charcoal'
            : 'bg-paper-soft text-steel'"
      :role="trangThaiKq === 'khong' || trangThaiKq === 'chua-ro' ? 'alert' : 'status'">
      <p v-if="trangThaiKq === 'het' || trangThaiKq === 'xong'" class="flex items-start gap-1.5 font-medium"><UiIcon name="check" class="mt-0.5" /><span class="min-w-0 wrap-anywhere">{{ (ketQua as ActionOutcome).text }}</span></p>
      <template v-else-if="trangThaiKq === 'mot-phan' || trangThaiKq === 'khong'">
        <p class="font-semibold wrap-anywhere" :class="trangThaiKq === 'khong' ? 'text-red-deep' : 'text-amber'">
          <UiIcon :name="trangThaiKq === 'khong' ? 'x' : 'circle-alert'" class="inline size-4" /> {{ (ketQua as ActionOutcome).text }}
        </p>
        <ul v-if="(ketQua as ActionOutcome).boQuaChiTiet?.length" class="mt-1.5 flex flex-col gap-1 text-micro text-charcoal">
          <li v-for="b in (ketQua as ActionOutcome).boQuaChiTiet" :key="b.id" class="flex items-start justify-between gap-2">
            <span class="min-w-0 flex-1 wrap-anywhere"><span class="font-semibold">{{ b.ten }}</span>: {{ b.lyDo }}</span>
            <a v-if="b.href && !b.daXuLy" :href="b.href" class="shrink-0 font-medium text-blue hover:underline">Mở</a>
          </li>
        </ul>
        <p v-if="(ketQua as ActionOutcome).canLamMoi" class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-micro text-steel">
          <span v-if="refresh">Danh sách việc có thể đã thay đổi.</span>
          <span v-else>Làm mới {{ T('hopViec') }} để xem danh sách mới nhất.</span>
          <UiButton v-if="refresh" variant="quiet" @click="lamMoiHopViec">Làm mới {{ T('hopViec') }}</UiButton>
        </p>
      </template>
      <template v-else-if="trangThaiKq === 'chua-ro'">
        <p class="font-semibold text-amber wrap-anywhere"><span aria-hidden="true">!</span> {{ (ketQua as ActionOutcome).text }}</p>
        <ul v-if="(ketQua as ActionOutcome).chuaRoChiTiet?.length || (ketQua as ActionOutcome).boQuaChiTiet?.length" class="mt-1.5 flex flex-col gap-1 text-micro text-charcoal">
          <li v-for="u in (ketQua as ActionOutcome).chuaRoChiTiet ?? []" :key="`u-${u.id}`" class="flex items-start justify-between gap-2">
            <span class="min-w-0 flex-1 wrap-anywhere"><span class="font-semibold">{{ u.ten }}</span>: {{ u.lyDo }}</span>
          </li>
          <li v-for="b in (ketQua as ActionOutcome).boQuaChiTiet ?? []" :key="`b-${b.id}`" class="flex items-start justify-between gap-2">
            <span class="min-w-0 flex-1 wrap-anywhere"><span class="font-semibold">{{ b.ten }}</span>: {{ b.lyDo }}</span>
            <a v-if="b.href && !b.daXuLy" :href="b.href" class="shrink-0 font-medium text-blue hover:underline">Mở</a>
          </li>
        </ul>
        <UiButton v-if="refresh" variant="quiet" size="sm" class="mt-1.5" @click="lamMoiHopViec">Làm mới {{ T('hopViec') }}</UiButton>
      </template>
      <p v-else class="wrap-anywhere">{{ (ketQua as ActionOutcome).text }}</p>
    </div>
    <div v-else-if="cach !== 'tung-dong'" class="flex flex-col gap-2 border-t border-ash px-3 py-2">
      <label v-if="h.xacNhan?.canLyDo" class="flex flex-col gap-1 text-micro text-amber">
        Lý do giao tạm (bắt buộc, 3–500 ký tự)
        <textarea id="ly-do-giao-tam" :value="lyDo" rows="2" maxlength="500" placeholder="Ví dụ: trưởng phòng đi công tác" @input="lyDo = ($event.target as HTMLTextAreaElement).value"
          class="rounded-input border border-amber bg-canvas px-2 py-1 text-small text-charcoal focus:outline-none"></textarea>
      </label>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton id="xac-nhan-lam-giup" size="sm" variant="primary" wrap :disabled="dang" @click="xacNhan">{{ nhan }}</UiButton>
        <UiButton v-if="h.phu" size="sm" wrap :disabled="dang" @click="emit('hoi', h.phu.cau)">{{ h.phu.nhan }}</UiButton>
        <UiButton id="bo-qua-lam-giup" size="sm" :disabled="dang" @click="boQua">Bỏ qua</UiButton>
      </div>
      <p class="text-micro text-fog">
        <template v-if="cach === 'dien'">Chỉ điền sẵn, chưa gửi. Bạn sửa được rồi tự gửi.</template>
        <template v-else-if="cach === 'sap-xep'">Chỉ đổi thứ tự trên màn hình, không gửi gì.</template>
        <template v-else-if="h.viec === 'duyet-nhanh'">Máy chủ kiểm lại từng {{ t('hoSo') }} khi duyệt; nhật ký quyết định ghi "trợ lý chuẩn bị".</template>
        <template v-else>Chưa có gì được làm cho tới khi bạn bấm.</template>
      </p>
    </div>
    <p v-if="cach === 'tung-dong' && !xong" class="border-t border-ash px-3 py-2 text-micro text-fog">Mỗi dòng một nút; lời nhắc được gửi qua tin nhắn Chat, mỗi người nhiều nhất một lần mỗi ngày.</p>
    <p v-if="loi" class="border-t border-ash bg-red-tint px-3 py-2 text-micro text-red-deep" role="alert">{{ loi }}</p>
  </section>
</template>
