<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Facebook Post Live Preview & inline AI revision panel inside TaskDetail for duyet-truyen-thong tasks. -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import { initials } from '../../layout/nav.ts'
import { dateTime } from '../../core/format.ts'
import { toast } from '../../ui/toast.ts'
import { textarea } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import DauAi from '../../ui/DauAi.vue'
import {
  kiemSoatLabel,
  kiemSoatTone,
  type BaiTruyenThongRow,
  type PhuongAnKey,
  type TruyenThongCauHinh,
} from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({
  taskId: { type: String, required: true },
  processInstanceId: { type: String, required: true },
  variant: { type: String, default: '' },
  busy: String,
  callApi: { type: Function as PropType<CallApi>, default: api },
})
const emit = defineEmits<{ 'update:variant': [value: PhuongAnKey] }>()

const loading = ref(true)
const loadError = ref('')
const bai = ref<BaiTruyenThongRow | null>(null)
const cauHinh = ref<TruyenThongCauHinh | null>(null)
const posterUrl = ref('')
const gopY = ref('')
const veLaiAnh = ref(false)
const revising = ref(false)
const reviseError = ref('')

const activeVariant = computed<PhuongAnKey>(() => {
  if (props.variant === 'A' || props.variant === 'B') return props.variant
  return bai.value?.phuong_an_chon === 'B' ? 'B' : 'A'
})

const activeText = computed(() => (activeVariant.value === 'B' ? bai.value?.ban_b ?? '' : bai.value?.ban_a ?? ''))
const activeCheck = computed(() => (activeVariant.value === 'B' ? bai.value?.kiem_soat?.B : bai.value?.kiem_soat?.A))
const pageName = computed(() => cauHinh.value?.page_name || 'Fanpage chính thức')

function revokePoster() {
  if (posterUrl.value && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(posterUrl.value)
  }
  posterUrl.value = ''
}

async function loadPoster(baiId: string) {
  revokePoster()
  try {
    const blob = await props.callApi<Blob>(`/truyen-thong/bai/${encodeURIComponent(baiId)}/anh`, { raw: true })
    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      posterUrl.value = URL.createObjectURL(blob)
    }
  } catch {
    posterUrl.value = ''
  }
}

async function loadPost() {
  loading.value = true
  loadError.value = ''
  bai.value = null
  revokePoster()
  const pid = props.processInstanceId
  try {
    const res = await props.callApi<{ bai: BaiTruyenThongRow; cauHinh: TruyenThongCauHinh }>(
      `/truyen-thong/theo-ho-so/${encodeURIComponent(pid)}`,
    )
    if (props.processInstanceId !== pid) return
    bai.value = res.bai
    cauHinh.value = res.cauHinh
    if (props.variant !== 'A' && props.variant !== 'B') {
      emit('update:variant', res.bai.phuong_an_chon === 'B' ? 'B' : 'A')
    }
    if (res.bai.poster_key) await loadPoster(res.bai.id)
  } catch (e) {
    if (props.processInstanceId === pid) loadError.value = (e as Error)?.message || 'Không tải được bản xem trước bài đăng.'
  } finally {
    if (props.processInstanceId === pid) loading.value = false
  }
}

function pickVariant(v: PhuongAnKey) {
  emit('update:variant', v)
}

async function suaTheoGopY() {
  if (!bai.value || !gopY.value.trim() || revising.value) return
  revising.value = true
  reviseError.value = ''
  try {
    const res = await props.callApi<{ bai: BaiTruyenThongRow }>(
      `/truyen-thong/bai/${encodeURIComponent(bai.value.id)}/sua-ai`,
      { method: 'POST', body: { gopY: gopY.value.trim(), veLaiAnh: veLaiAnh.value } },
    )
    bai.value = res.bai
    if (veLaiAnh.value && res.bai.poster_key) await loadPoster(res.bai.id)
    gopY.value = ''
    veLaiAnh.value = false
    toast({ title: 'AI đã chỉnh sửa phương án A/B và đối chiếu lại quy chế' })
  } catch (e) {
    reviseError.value = (e as Error)?.message || 'Chưa sửa được bài bằng AI, vui lòng thử lại.'
  } finally {
    revising.value = false
  }
}

onMounted(loadPost)
watch(() => props.processInstanceId, loadPost)
onBeforeUnmount(revokePoster)
</script>

<template>
  <UiPanel id="fb-live-preview" title="Xem trước bài đăng Facebook"
    description="Chọn phương án A hoặc B (tự động đồng bộ vào khung Quyết định bên dưới) hoặc góp ý để AI chỉnh sửa ngay trước khi duyệt.">
    <template #actions>
      <DauAi nhan="AI soạn bài" />
      <UiBadge v-if="bai" :tone="cauHinh?.che_do === 'facebook' ? 'good' : 'wait'">
        {{ cauHinh?.che_do === 'facebook' ? 'Đăng thật Facebook' : 'Chế độ Sandbox' }}
      </UiBadge>
    </template>

    <p v-if="loading" class="text-small text-fog">Đang tải bản xem trước bài đăng…</p>
    <UiAlert v-else-if="loadError" tone="wait">{{ loadError }}</UiAlert>

    <div v-else-if="bai" class="flex flex-col gap-4">
      <!-- Variant switcher + compliance status -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Chọn phương án đăng bài" class="flex flex-wrap gap-2">
          <UiButton id="fb-pick-a" size="sm" :variant="activeVariant === 'A' ? 'primary' : 'secondary'" @click="pickVariant('A')">
            Phương án A
          </UiButton>
          <UiButton id="fb-pick-b" size="sm" :variant="activeVariant === 'B' ? 'primary' : 'secondary'" @click="pickVariant('B')">
            Phương án B
          </UiButton>
        </div>
        <UiBadge v-if="activeCheck" :tone="kiemSoatTone(activeCheck.trangThai)">
          {{ kiemSoatLabel(activeCheck.trangThai) }}
        </UiBadge>
      </div>

      <!-- Compliance alert when violations exist -->
      <UiAlert v-if="activeCheck && activeCheck.loi.length" tone="error">
        <p class="font-semibold">Cổng kiểm soát phát hiện {{ activeCheck.loi.length }} lỗi trên Phương án {{ activeVariant }}:</p>
        <ul class="mt-1 list-disc pl-5 text-small">
          <li v-for="(err, idx) in activeCheck.loi" :key="idx">{{ err.moTa }}</li>
        </ul>
      </UiAlert>
      <UiAlert v-else-if="activeCheck" tone="info">
        Mọi con số giá, tỷ lệ ưu đãi, số điện thoại và từ ngữ của Phương án {{ activeVariant }} đều khớp dữ liệu EKG & Quy chế.
      </UiAlert>

      <!-- Facebook Post Live Preview surface -->
      <article class="rounded-card border border-ash bg-canvas p-4 shadow-subtle" aria-label="Bản xem trước bài đăng mạng xã hội">
        <header class="flex items-center gap-3">
          <div class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-blue text-body font-bold text-canvas" aria-hidden="true">
            {{ initials(pageName) }}
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-body font-semibold text-charcoal">{{ pageName }}</p>
            <p class="text-micro text-fog">
              {{ dateTime(bai.cap_nhat_luc) || 'Vừa xong' }} · Công khai · Phương án {{ activeVariant }}
            </p>
          </div>
        </header>

        <p class="mt-3 whitespace-pre-line text-body text-charcoal wrap-anywhere">{{ activeText }}</p>

        <figure v-if="posterUrl" class="mt-3 overflow-hidden rounded-input border border-ash bg-paper-soft">
          <img :src="posterUrl" :alt="`Poster cho ${bai.brief}`" class="mx-auto max-h-80 w-full object-contain" />
          <figcaption class="border-t border-ash px-3 py-1.5 text-micro text-fog">
            {{ bai.poster_nguon === 'ai' ? 'Ảnh poster vẽ bởi Image AI' : 'Banner thương hiệu tự dựng (SVG → PNG)' }}
          </figcaption>
        </figure>

        <footer class="mt-3 flex items-center justify-around border-t border-ash pt-2.5 text-small font-medium text-fog">
          <span>Thích</span>
          <span>Bình luận</span>
          <span>Chia sẻ</span>
        </footer>
      </article>

      <!-- Inline AI revision box -->
      <section class="flex flex-col gap-2.5 rounded-card border border-ash bg-paper-soft p-3.5" aria-label="Góp ý để AI sửa nhanh">
        <label :for="`fb-gopy-${taskId}`" class="text-small font-semibold text-charcoal">
          Góp ý để AI sửa lại ngay (trước khi duyệt)
        </label>
        <textarea :id="`fb-gopy-${taskId}`" v-model="gopY" rows="2" maxlength="500" :class="textarea" :disabled="revising || !!busy"
          placeholder="Ví dụ: Viết giọng chuyên nghiệp hơn, nhấn mạnh ưu đãi hiện có và rút gọn xuống 4 dòng..." />
        <div class="flex flex-wrap items-center justify-between gap-2">
          <label class="flex items-center gap-2 text-small text-charcoal">
            <input v-model="veLaiAnh" type="checkbox" :disabled="revising || !!busy" />
            <span>Vẽ lại poster mới theo góp ý</span>
          </label>
          <UiButton id="fb-sua-ai" size="sm" :disabled="!gopY.trim() || revising || !!busy" @click="suaTheoGopY">
            {{ revising ? 'AI đang sửa…' : 'AI sửa ngay' }}
          </UiButton>
        </div>
        <UiAlert v-if="reviseError" tone="error">{{ reviseError }}</UiAlert>
      </section>
    </div>
  </UiPanel>
</template>
