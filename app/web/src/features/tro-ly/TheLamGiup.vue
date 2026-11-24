<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- The card of a prepared action in the assistant's answer (hanhDong from GET /api/tro-ly/suy-luan): the rows it would act on with
     why, the rows it left out with why, and one button that says what it does. Nothing happens before that press; the server
     checks everything again. The outcome (ketQua) is kept by the talk, so a reopened window shows the card as done. -->
<script setup>
import { computed, inject, ref } from 'vue'
import { api } from '../../core/api.js'
import { NAVIGATE, REFRESH } from '../../core/run.js'
import { t, T } from '../../core/terms.js'
import { dien, sapXep, daChon, nhanXacNhan, yeuCau, ketQuaText } from './lam-giup.js'
import { nhacFeedback } from '../ekg/nhac.js'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps({
  h: { type: Object, required: true },
  ketQua: { type: Object, default: null },
  // The page being viewed (ngu-canh.js trang), to fill a decision in place or go to its task first.
  trang: { type: Object, default: null },
  callApi: { type: Function, default: api },
})
const emit = defineEmits(['xong', 'hoi'])
const navigate = inject(NAVIGATE, null)
const refresh = inject(REFRESH, null)

const DAU = { 'duyet-nhanh': '✓', 'soan-y-kien': '↩', 'xep-viec': '⇅', nhac: '✉', 'giao-tam': '⇄' }
const GUI_TONE = {
  ok: 'border-green/30 bg-green-tint text-green',
  wait: 'border-amber/35 bg-amber-tint text-charcoal',
  neutral: 'border-ash bg-paper-soft text-steel',
}
const guiInfo = (entry) => {
  if (!entry) return null
  if (typeof entry === 'string') return { trangThai: 'da-xep-hang', tone: 'neutral', text: 'Đã ghi nhận lời nhắc.', detail: '' }
  return entry
}
const chon = ref(Object.fromEntries((props.h.muc ?? []).filter((m) => m.chon === false).map((m) => [m.id, false])))
const lyDo = ref('')
const dang = ref(false)
const loi = ref('')
const cach = computed(() => props.h.xacNhan?.cach)
const coChon = computed(() => cach.value === 'mot-lan' && (props.h.muc?.length ?? 0) > 1)
const xong = computed(() => Boolean(props.ketQua?.text || props.ketQua?.boQua))
const gui = computed(() => props.ketQua?.gui ?? {})
const nhan = computed(() => nhanXacNhan(props.h, chon.value))
const toggle = (id) => { chon.value = { ...chon.value, [id]: chon.value[id] === false } }

async function xacNhan() {
  loi.value = ''
  const h = props.h
  if (cach.value === 'dien') {
    const taskId = h.muc[0].id
    dien.value = { taskId, ...h.xacNhan.dien, troLy: h.troLy, at: Date.now() }
    if (!(props.trang?.loai === 'ho-so' && props.trang.id === taskId)) navigate?.('task', { id: taskId })
    emit('xong', { text: 'Đã điền vào ô quyết định. Anh/chị xem lại rồi tự bấm Xác nhận.' })
    return
  }
  if (cach.value === 'sap-xep') {
    sapXep.value = { ids: h.xacNhan.sapXep, at: Date.now() }
    if (props.trang?.loai !== 'hop-viec') navigate?.('tasks')
    emit('xong', { text: `Đã sắp ${T('hopViec')} theo thứ tự gợi ý. Bấm "Bỏ sắp xếp" trên ${T('hopViec')} để về thứ tự cũ.` })
    return
  }
  const r = yeuCau(h, chon.value, lyDo.value)
  if (r.loi) { loi.value = r.loi; return }
  dang.value = true
  try {
    const res = await props.callApi(r.path, { method: 'POST', body: r.body })
    emit('xong', { text: ketQuaText(h, res) })
    refresh?.()?.catch?.(() => {})
  } catch (e) {
    loi.value = e?.message || 'Chưa làm được, hãy thử lại.'
  } finally {
    dang.value = false
  }
}

// One reminder per row, each sent by its own press.
async function guiDong(m) {
  loi.value = ''
  dang.value = true
  try {
    const res = await props.callApi(props.h.xacNhan.url.replace(/^\/api/, ''), { method: 'POST', body: m.body })
    const fb = props.h.viec === 'nhac' ? nhacFeedback(res) : { trangThai: 'da-xep-hang', tone: 'ok', text: 'Đã xong.', detail: '' }
    emit('xong', { gui: { ...gui.value, [m.id]: fb } })
  } catch (e) {
    loi.value = e?.message || 'Chưa gửi được, hãy thử lại.'
  } finally {
    dang.value = false
  }
}
const boQua = () => emit('xong', { boQua: true, text: 'Đã bỏ qua, không có gì được làm.' })
</script>

<template>
  <section class="overflow-hidden rounded-input border border-ash bg-canvas" :aria-label="h.tieuDe">
    <header class="flex items-center gap-2 bg-blue-tint px-3 py-2 text-small font-semibold text-charcoal">
      <span aria-hidden="true" class="text-blue">{{ DAU[h.viec] ?? '✦' }}</span>
      <span class="min-w-0 flex-1 wrap-anywhere">{{ h.tieuDe }}</span>
      <span v-if="h.viec === 'soan-y-kien' && !h.mau" class="shrink-0 rounded-pill bg-paper px-2 text-micro font-semibold text-violet">✦ AI soạn</span>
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
          <a v-if="m.href" :href="m.href" class="shrink-0 text-micro font-medium text-blue hover:underline">Mở ↗</a>
          <UiButton v-if="cach === 'tung-dong' && !guiInfo(gui[m.id])" :id="`gui-${m.id}`" size="sm" :disabled="dang" @click="guiDong(m)">Gửi nhắc</UiButton>
        </div>
        <div v-if="cach === 'tung-dong' && guiInfo(gui[m.id])" :id="`gui-kq-${m.id}`" role="status"
          class="flex flex-col gap-0.5 rounded-input border px-2.5 py-1.5 text-micro"
          :class="GUI_TONE[guiInfo(gui[m.id]).tone] ?? GUI_TONE.neutral">
          <p class="font-semibold wrap-anywhere">
            <span v-if="guiInfo(gui[m.id]).tone === 'ok'" aria-hidden="true">✓ </span>{{ guiInfo(gui[m.id]).text }}
          </p>
          <p v-if="guiInfo(gui[m.id]).detail" class="opacity-85 wrap-anywhere">{{ guiInfo(gui[m.id]).detail }}</p>
        </div>
      </li>
    </ul>

    <details v-if="h.boQua?.length" class="border-t border-dashed border-ash bg-paper-soft px-3 py-2 text-micro text-steel">
      <summary class="cursor-pointer">Để lại {{ h.boQua.length }} {{ t('hoSo') }}, anh/chị xem riêng</summary>
      <ul class="mt-1 flex list-disc flex-col gap-0.5 pl-4">
        <li v-for="b in h.boQua" :key="b.id">{{ b.dong }}: {{ b.lyDo }}</li>
      </ul>
    </details>

    <p v-if="xong" class="border-t border-ash px-3 py-2 text-small" :class="ketQua.boQua ? 'text-fog' : 'bg-green-tint text-green'" role="status">
      {{ ketQua.boQua ? ketQua.text : `✓ ${ketQua.text}` }}
    </p>
    <div v-else-if="cach !== 'tung-dong'" class="flex flex-col gap-2 border-t border-ash px-3 py-2">
      <label v-if="h.xacNhan?.canLyDo" class="flex flex-col gap-1 text-micro text-amber">
        Lý do giao tạm (bắt buộc, 3–500 ký tự)
        <textarea id="ly-do-giao-tam" :value="lyDo" rows="2" maxlength="500" placeholder="Ví dụ: trưởng phòng đi công tác" @input="lyDo = $event.target.value"
          class="rounded-input border border-amber bg-canvas px-2 py-1 text-small text-charcoal focus:outline-none"></textarea>
      </label>
      <div class="flex flex-wrap items-center gap-2">
        <UiButton id="xac-nhan-lam-giup" size="sm" variant="primary" :disabled="dang" @click="xacNhan">{{ nhan }}</UiButton>
        <UiButton v-if="h.phu" size="sm" :disabled="dang" @click="emit('hoi', h.phu.cau)">{{ h.phu.nhan }}</UiButton>
        <UiButton id="bo-qua-lam-giup" size="sm" :disabled="dang" @click="boQua">Bỏ qua</UiButton>
      </div>
      <p class="text-micro text-fog">
        <template v-if="cach === 'dien'">Chỉ điền sẵn, chưa gửi; anh/chị sửa được rồi tự bấm Xác nhận.</template>
        <template v-else-if="cach === 'sap-xep'">Chỉ đổi thứ tự trên màn hình, không gửi gì.</template>
        <template v-else-if="h.viec === 'duyet-nhanh'">Máy chủ kiểm lại từng {{ t('hoSo') }} khi duyệt; hộp đen ghi "trợ lý chuẩn bị".</template>
        <template v-else>Chưa có gì được làm cho tới khi anh/chị bấm.</template>
      </p>
    </div>
    <p v-if="cach === 'tung-dong' && !xong" class="border-t border-ash px-3 py-2 text-micro text-fog">Mỗi dòng một nút; lời nhắc được xếp hàng gửi qua tin nhắn riêng Mattermost (tối đa một lần mỗi ngày cho mỗi người).</p>
    <p v-if="loi" class="border-t border-ash bg-red-tint px-3 py-2 text-micro text-red-deep" role="alert">{{ loi }}</p>
  </section>
</template>
