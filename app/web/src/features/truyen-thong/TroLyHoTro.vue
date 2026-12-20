<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Consultant side-panel helper (Spec 4.7): why this task exists, grounded summary, Quy chế guidance with source, and EKG suggested reply. -->
<script setup lang="ts">
import { ref, computed, watch, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import type { TuongTacFbRow } from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type TinhHuong = 'xin-giam-gia' | 'ngoai-ekg' | 'phan-nan' | 'hoi-lich' | 'khac'
type CachXuLy = { buoc: string[]; nguon: string }
type HoTroResponse = {
  viSao?: string
  tomTat?: string
  cachXuLy?: CachXuLy | null
  goiY?: string
  tinhHuong?: TinhHuong
}

const NHAN_TINH_HUONG: Record<TinhHuong, string> = {
  'xin-giam-gia': 'Xin giảm ngoài ưu đãi',
  'ngoai-ekg': 'Ngoài dữ liệu EKG',
  'phan-nan': 'Khách phàn nàn',
  'hoi-lich': 'Hỏi lịch',
  khac: '',
}

const props = defineProps({
  senderId: { type: String, required: true },
  taskId: { type: String, default: '' },
  lyDo: { type: String, default: '' },
  hoTen: { type: String, default: '' },
  sanPham: { type: String, default: '' },
  chiNhanh: { type: String, default: '' },
  sdt: { type: String, default: '' },
  tinCuoi: { type: String, default: '' },
  messages: { type: Array as PropType<TuongTacFbRow[]>, default: () => [] },
  canUseReply: { type: Boolean, default: true },
  callApi: { type: Function as PropType<CallApi>, default: api },
})

const emit = defineEmits<{ 'use-reply': [text: string] }>()

const viSaoApi = ref('')
const tomTatApi = ref('')
const cachXuLy = ref<CachXuLy | null>(null)
const tinhHuong = ref<TinhHuong>('khac')
const suggestion = ref('')
const loading = ref(false)
const replyLoading = ref(false)
const err = ref('')
let seq = 0
let replySeq = 0

const whyText = computed(() => viSaoApi.value.trim() || props.lyDo.trim() || 'Khách cần tư vấn viên hỗ trợ trực tiếp.')

const fallbackSummary = computed(() => {
  const parts: string[] = []
  if (props.sanPham.trim()) {
    const branch = props.chiNhanh.trim() && props.chiNhanh.trim() !== 'Chưa rõ' ? ` (${props.chiNhanh.trim()})` : ''
    parts.push(`Quan tâm ${props.sanPham.trim()}${branch}.`)
  }
  const autoQuoted = [...props.messages]
    .reverse()
    .find((m) => m.chieu === 'ra' && m.kiem_soat_ok && /\d[\d.,]*\s*(?:đ|vnđ|tr|triệu|%)/i.test(m.noi_dung))
  if (autoQuoted) {
    parts.push('Trả lời tự động đã báo thông tin theo dữ liệu EKG.')
  }
  const blocked = props.messages.find((m) => m.chieu === 'ra' && (!m.kiem_soat_ok || m.canh_bao?.length))
  if (blocked?.canh_bao?.[0]?.lyDo) {
    parts.push(`Quy chế đã giữ lại 1 câu (${blocked.canh_bao[0].lyDo}).`)
  }
  parts.push(props.sdt.trim() ? `SĐT: ${props.sdt.trim()}.` : 'Chưa có SĐT.')
  return parts.join(' ')
})

const summaryText = computed(() => tomTatApi.value.trim() || fallbackSummary.value)
const tinhHuongLabel = computed(() => NHAN_TINH_HUONG[tinhHuong.value] || '')
const busyReply = computed(() => loading.value || replyLoading.value)

async function fetchAnotherReply() {
  const sid = props.senderId.trim()
  if (!sid) {
    ++replySeq
    replyLoading.value = false
    suggestion.value = ''
    err.value = ''
    return
  }
  const ticket = ++replySeq
  replyLoading.value = true
  err.value = ''
  try {
    const res = await props.callApi<{ goiY?: string }>(
      `/truyen-thong/hoi-thoai/${encodeURIComponent(sid)}/goi-y`,
      { method: 'POST', body: {} },
    )
    if (ticket !== replySeq) return
    suggestion.value = String(res?.goiY ?? '').trim()
  } catch (e) {
    if (ticket !== replySeq) return
    err.value = (e as Error)?.message || 'Chưa tải được câu trả lời gợi ý.'
  } finally {
    if (ticket === replySeq) replyLoading.value = false
  }
}

async function fetchSupport() {
  const sid = props.senderId.trim()
  if (!sid) {
    ++seq
    ++replySeq
    loading.value = false
    replyLoading.value = false
    viSaoApi.value = ''
    tomTatApi.value = ''
    cachXuLy.value = null
    tinhHuong.value = 'khac'
    suggestion.value = ''
    err.value = ''
    return
  }
  const ticket = ++seq
  loading.value = true
  err.value = ''
  try {
    const res = await props.callApi<HoTroResponse>(
      `/truyen-thong/hoi-thoai/${encodeURIComponent(sid)}/ho-tro`,
    )
    if (ticket !== seq) return
    const hasSupportData = Boolean(res && (res.viSao || res.tomTat || res.goiY || res.cachXuLy))
    if (hasSupportData) {
      ++replySeq
      replyLoading.value = false
      viSaoApi.value = String(res.viSao ?? '').trim()
      tomTatApi.value = String(res.tomTat ?? '').trim()
      cachXuLy.value = res.cachXuLy && Array.isArray(res.cachXuLy.buoc) && res.cachXuLy.buoc.length
        ? { buoc: res.cachXuLy.buoc, nguon: String(res.cachXuLy.nguon ?? '').trim() }
        : null
      tinhHuong.value = res.tinhHuong ?? 'khac'
      suggestion.value = String(res.goiY ?? '').trim()
    } else {
      await fetchAnotherReply()
    }
  } catch (e) {
    if (ticket !== seq) return
    const status = (e as { status?: number } | null)?.status
    if (status === 404) {
      await fetchAnotherReply()
    } else {
      err.value = (e as Error)?.message || 'Chưa tải được thông tin hỗ trợ.'
    }
  } finally {
    if (ticket === seq) loading.value = false
  }
}

function useReply() {
  if (!suggestion.value || !props.canUseReply) return
  emit('use-reply', suggestion.value)
}

watch(() => [props.senderId, props.taskId], () => {
  ++seq
  ++replySeq
  loading.value = false
  replyLoading.value = false
  viSaoApi.value = ''
  tomTatApi.value = ''
  cachXuLy.value = null
  tinhHuong.value = 'khac'
  suggestion.value = ''
  err.value = ''
  void fetchSupport()
}, { immediate: true })
</script>

<template>
  <div id="tt-tro-ly-ho-tro" class="flex flex-col gap-3.5">
    <!-- 1. Vì sao có việc này -->
    <section id="tt-ho-tro-vi-sao" class="rounded-card border border-red-tint bg-red-tint p-3 text-small">
      <p class="font-semibold text-red-deep">Vì sao có việc này</p>
      <p class="mt-1 text-charcoal wrap-anywhere">{{ whyText }}</p>
    </section>

    <!-- 2. Tóm tắt -->
    <section id="tt-ho-tro-tom-tat" class="flex flex-col gap-1.5">
      <h3 class="inline-flex items-center gap-1.5 text-micro font-bold tracking-wide text-steel uppercase">
        <TruyenThongIcon name="text" size="xs" />
        <span>Tóm tắt</span>
      </h3>
      <div class="rounded-card border border-ash bg-paper-soft p-3 text-small text-charcoal wrap-anywhere">
        <p>{{ summaryText }}</p>
        <p v-if="!tomTatApi && tinCuoi.trim()" class="mt-1.5 text-micro text-steel">Tin mới nhất: “{{ tinCuoi.trim() }}”</p>
      </div>
    </section>

    <!-- 3. Cách xử lý theo Quy chế -->
    <section v-if="cachXuLy?.buoc?.length" id="tt-ho-tro-quy-che"
      class="overflow-hidden rounded-card border border-ash bg-canvas">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash bg-paper-soft px-3 py-2">
        <h3 class="inline-flex items-center gap-1.5 text-micro font-bold text-steel">
          <TruyenThongIcon name="book" size="xs" />
          <span>Cách xử lý theo Quy chế</span>
        </h3>
        <span v-if="tinhHuongLabel" class="text-micro text-fog">{{ tinhHuongLabel }}</span>
      </div>
      <ol class="flex list-decimal flex-col gap-1 px-3 py-2.5 pl-7 text-small text-charcoal">
        <li v-for="(step, idx) in cachXuLy.buoc" :key="idx" class="wrap-anywhere">{{ step }}</li>
      </ol>
      <p v-if="cachXuLy.nguon" class="px-3 pb-2.5 text-micro text-fog wrap-anywhere">
        Nguồn: {{ cachXuLy.nguon }}
      </p>
    </section>

    <!-- 4. Câu trả lời gợi ý -->
    <section class="flex flex-col gap-1.5">
      <h3 class="inline-flex items-center gap-1.5 text-micro font-bold tracking-wide text-steel uppercase">
        <TruyenThongIcon name="message-circle" size="xs" />
        <span>Câu trả lời gợi ý</span>
      </h3>
      <div aria-live="polite" class="flex flex-col gap-2.5 rounded-card border border-blue-tint bg-blue-tint p-3 text-small text-charcoal">
        <UiAlert v-if="err" tone="error">{{ err }}</UiAlert>
        <div v-if="busyReply && !suggestion" class="inline-flex items-center gap-2 text-micro text-steel">
          <TruyenThongIcon name="loader" size="xs" class="animate-spin text-blue" />
          <span>Đang soạn gợi ý theo dữ liệu EKG…</span>
        </div>
        <p v-else-if="suggestion" id="tt-goi-y-text" class="whitespace-pre-line wrap-anywhere">{{ suggestion }}</p>
        <p v-else-if="!err" class="text-micro text-fog">Bấm “Câu khác” để lấy gợi ý theo dữ liệu EKG.</p>

        <div class="flex flex-wrap items-center gap-1.5">
          <UiButton id="tt-dung-goi-y" size="sm" :disabled="!suggestion || busyReply || !canUseReply"
            :title="canUseReply ? 'Chép vào ô trả lời để chỉnh rồi gửi' : 'Nhận khách để đưa vào ô trả lời'"
            @click="useReply">
            <span class="inline-flex items-center gap-1">
              <TruyenThongIcon name="edit" size="xs" />
              <span>Đưa vào ô trả lời</span>
            </span>
          </UiButton>
          <UiButton id="tt-goi-y-khac" size="sm" variant="link" :disabled="busyReply || !senderId"
            @click="fetchAnotherReply">
            <span class="inline-flex items-center gap-1">
              <TruyenThongIcon :name="replyLoading ? 'loader' : 'refresh-cw'" size="xs" :class="replyLoading ? 'animate-spin' : ''" />
              <span>Câu khác</span>
            </span>
          </UiButton>
        </div>
      </div>
      <p class="inline-flex items-center gap-1 text-micro text-fog">
        <TruyenThongIcon name="database" size="xs" />
        <span>Chỉ dùng số liệu EKG · bạn sửa được trước khi gửi</span>
      </p>
    </section>
  </div>
</template>
