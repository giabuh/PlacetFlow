<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Consultant side-panel helper: why this task exists, concise summary, and EKG-grounded suggested reply. -->
<script setup lang="ts">
import { ref, computed, watch, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import type { TuongTacFbRow } from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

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

const suggestion = ref('')
const loading = ref(false)
const err = ref('')
let seq = 0

const whyText = computed(() => props.lyDo.trim() || 'Khách cần tư vấn viên hỗ trợ trực tiếp.')

const summaryText = computed(() => {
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
  if (!parts.length && props.tinCuoi.trim()) {
    parts.push(`Tin gần nhất: "${props.tinCuoi.trim()}".`)
  }
  return parts.join(' ')
})

async function fetchSuggestion() {
  const sid = props.senderId.trim()
  if (!sid) {
    suggestion.value = ''
    err.value = ''
    return
  }
  const ticket = ++seq
  loading.value = true
  err.value = ''
  try {
    const res = await props.callApi<{ goiY?: string }>(
      `/truyen-thong/hoi-thoai/${encodeURIComponent(sid)}/goi-y`,
      { method: 'POST', body: {} },
    )
    if (ticket !== seq) return
    suggestion.value = String(res?.goiY ?? '').trim()
  } catch (e) {
    if (ticket !== seq) return
    err.value = (e as Error)?.message || 'Chưa tải được câu trả lời gợi ý.'
  } finally {
    if (ticket === seq) loading.value = false
  }
}

function useReply() {
  if (!suggestion.value || !props.canUseReply) return
  emit('use-reply', suggestion.value)
}

watch(() => [props.senderId, props.taskId], () => {
  suggestion.value = ''
  void fetchSuggestion()
}, { immediate: true })
</script>

<template>
  <div id="tt-tro-ly-ho-tro" class="flex flex-col gap-3.5">
    <section class="rounded-card border border-red-tint bg-red-tint p-3 text-small">
      <p class="font-semibold text-red-deep">Vì sao có việc này</p>
      <p class="mt-1 text-charcoal wrap-anywhere">{{ whyText }}</p>
    </section>

    <section class="flex flex-col gap-1.5">
      <h4 class="inline-flex items-center gap-1.5 text-micro font-bold tracking-wide text-steel uppercase">
        <TruyenThongIcon name="text" size="xs" />
        <span>Tóm tắt</span>
      </h4>
      <div class="rounded-card border border-ash bg-paper-soft p-3 text-small text-charcoal wrap-anywhere">
        <p>{{ summaryText }}</p>
        <p v-if="tinCuoi.trim()" class="mt-1.5 text-micro text-steel">Tin mới nhất: “{{ tinCuoi.trim() }}”</p>
      </div>
    </section>

    <section class="flex flex-col gap-1.5">
      <h4 class="inline-flex items-center gap-1.5 text-micro font-bold tracking-wide text-steel uppercase">
        <TruyenThongIcon name="message-circle" size="xs" />
        <span>Câu trả lời gợi ý</span>
      </h4>
      <div class="flex flex-col gap-2.5 rounded-card border border-blue-tint bg-blue-tint p-3 text-small text-charcoal">
        <div v-if="loading && !suggestion" class="inline-flex items-center gap-2 text-micro text-steel">
          <TruyenThongIcon name="loader" size="xs" class="animate-spin text-blue" />
          <span>Đang soạn gợi ý theo dữ liệu EKG…</span>
        </div>
        <UiAlert v-else-if="err" tone="error">{{ err }}</UiAlert>
        <p v-else-if="suggestion" id="tt-goi-y-text" class="whitespace-pre-line wrap-anywhere">{{ suggestion }}</p>
        <p v-else class="text-micro text-fog">Bấm “Câu khác” để lấy gợi ý theo dữ liệu EKG.</p>

        <div class="flex flex-wrap items-center gap-1.5">
          <UiButton id="tt-dung-goi-y" size="sm" :disabled="!suggestion || loading || !canUseReply"
            :title="canUseReply ? 'Chép vào ô trả lời để chỉnh rồi gửi' : 'Nhận khách để đưa vào ô trả lời'"
            @click="useReply">
            <span class="inline-flex items-center gap-1">
              <TruyenThongIcon name="edit" size="xs" />
              <span>Đưa vào ô trả lời</span>
            </span>
          </UiButton>
          <UiButton id="tt-goi-y-khac" size="sm" variant="link" :disabled="loading || !senderId"
            @click="fetchSuggestion">
            <span class="inline-flex items-center gap-1">
              <TruyenThongIcon :name="loading ? 'loader' : 'refresh-cw'" size="xs" :class="loading ? 'animate-spin' : ''" />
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
