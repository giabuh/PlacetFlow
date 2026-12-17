<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Cohesive Facebook Post Live Preview & inline AI revision panel inside TaskDetail for duyet-truyen-thong
     (supports both Trưởng phòng Marketing review and staff supplement rounds). -->
<script setup lang="ts">
import { ref, computed, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import { initials } from '../../layout/nav.ts'
import { dateTime } from '../../core/format.ts'
import { toast } from '../../ui/toast.ts'
import { card, textarea } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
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
  mode: { type: String as PropType<'review' | 'supplement'>, default: 'review' },
  busy: String,
  callApi: { type: Function as PropType<CallApi>, default: api },
})
const emit = defineEmits<{
  'update:variant': [value: PhuongAnKey]
  'compliance': [value: { blocked: boolean; count: number; variant: PhuongAnKey }]
  'loaded': [value: { bai: BaiTruyenThongRow; cauHinh: TruyenThongCauHinh } | null]
}>()

const loading = ref(true)
const loadError = ref('')
const bai = ref<BaiTruyenThongRow | null>(null)
const cauHinh = ref<TruyenThongCauHinh | null>(null)
const posterUrl = ref('')
const gopY = ref('')
const revisingMode = ref<'' | 'caption' | 'anh' | 'ca-hai'>('')
const revising = computed(() => Boolean(revisingMode.value))
const reviseError = ref('')

const activeVariant = computed<PhuongAnKey>(() => {
  if (props.variant === 'A' || props.variant === 'B') return props.variant
  return bai.value?.phuong_an_chon === 'B' ? 'B' : 'A'
})

const activeText = computed(() => (activeVariant.value === 'B' ? bai.value?.ban_b ?? '' : bai.value?.ban_a ?? ''))
const activeCheck = computed(() => (activeVariant.value === 'B' ? bai.value?.kiem_soat?.B : bai.value?.kiem_soat?.A))
const pageName = computed(() => cauHinh.value?.page_name || 'Fanpage chính thức')

const variantOk = (v: PhuongAnKey): boolean => {
  const check = v === 'B' ? bai.value?.kiem_soat?.B : bai.value?.kiem_soat?.A
  return !check || check.loi.length === 0
}

const workflowStages = computed(() => {
  const published = bai.value?.trang_thai === 'da-dang'
  const isSup = props.mode === 'supplement'
  return [
    { key: 'ai', label: 'Soạn AI', icon: 'sparkles', state: 'done' as const },
    { key: 'dmn', label: 'Tiền kiểm DMN', icon: 'shield-check', state: isSup ? 'active' as const : 'done' as const },
    { key: 'review', label: isSup ? 'Chỉnh sửa lại' : 'TP duyệt bài', icon: 'pen-line', state: published ? 'done' as const : 'active' as const },
    { key: 'publish', label: 'Đăng & Hộp đen', icon: 'globe', state: published ? 'done' as const : 'pending' as const },
  ]
})

watch([activeCheck, activeVariant], () => {
  const count = activeCheck.value?.loi.length ?? 0
  emit('compliance', { blocked: count > 0, count, variant: activeVariant.value })
}, { immediate: true })

function revokePoster() {
  if (posterUrl.value && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(posterUrl.value)
  }
  posterUrl.value = ''
}

async function loadPoster(baiId: string, version?: string | null) {
  revokePoster()
  try {
    const q = version ? `?v=${encodeURIComponent(version)}` : `?v=${Date.now()}`
    const blob = await props.callApi<Blob>(`/truyen-thong/bai/${encodeURIComponent(baiId)}/anh${q}`, { raw: true })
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
    emit('loaded', res)
    if (props.variant !== 'A' && props.variant !== 'B') {
      emit('update:variant', res.bai.phuong_an_chon === 'B' ? 'B' : 'A')
    }
    if (res.bai.poster_key) await loadPoster(res.bai.id, res.bai.poster_key)
  } catch (e) {
    if (props.processInstanceId === pid) loadError.value = (e as Error)?.message || 'Không tải được bản xem trước bài đăng.'
  } finally {
    if (props.processInstanceId === pid) loading.value = false
  }
}

function pickVariant(v: PhuongAnKey) {
  emit('update:variant', v)
}

async function suaTheoGopY(mode: 'caption' | 'anh' | 'ca-hai') {
  if (!bai.value || revising.value) return
  revisingMode.value = mode
  reviseError.value = ''
  try {
    const res = await props.callApi<{ bai: BaiTruyenThongRow }>(
      `/truyen-thong/bai/${encodeURIComponent(bai.value.id)}/sua-ai`,
      { method: 'POST', body: { mucTieu: mode, gopY: gopY.value.trim() || undefined } },
    )
    bai.value = res.bai
    if (cauHinh.value) emit('loaded', { bai: res.bai, cauHinh: cauHinh.value })
    if (mode !== 'caption' && res.bai.poster_key) await loadPoster(res.bai.id, res.bai.poster_key)
    gopY.value = ''
    const title = mode === 'caption'
      ? 'AI đã tạo lại caption A/B và đối chiếu quy chế EKG'
      : mode === 'anh'
        ? 'AI đã tạo lại poster mới'
        : 'AI đã tạo lại cả caption A/B và poster mới'
    toast({ title })
  } catch (e) {
    reviseError.value = (e as Error)?.message || 'Chưa tạo lại được bằng AI, vui lòng thử lại.'
  } finally {
    revisingMode.value = ''
  }
}

onMounted(loadPost)
watch(() => props.processInstanceId, loadPost)
onBeforeUnmount(revokePoster)
</script>

<template>
  <section id="fb-live-preview" class="flex flex-col gap-3.5 p-4" :class="card" aria-label="Xem trước bài đăng Facebook">
    <!-- Compact header + channel mode -->
    <header class="flex flex-wrap items-center justify-between gap-2">
      <div class="flex items-center gap-2">
        <span class="flex size-8 items-center justify-center rounded-button bg-blue-tint text-blue">
          <TruyenThongIcon name="eye" size="sm" />
        </span>
        <h3 class="text-title font-semibold text-charcoal">
          {{ mode === 'supplement' ? 'Chỉnh sửa bài đăng trước khi gửi lại' : 'Xem trước bài đăng Facebook' }}
        </h3>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <span v-if="bai" class="inline-flex items-center gap-1 rounded-pill border px-2.5 py-0.5 text-micro font-semibold"
          :class="cauHinh?.che_do === 'facebook' ? 'border-green-tint bg-green-tint text-green' : 'border-amber-tint bg-amber-tint text-amber'">
          <TruyenThongIcon :name="cauHinh?.che_do === 'facebook' ? 'globe' : 'flask'" size="xs" />
          <span>{{ cauHinh?.che_do === 'facebook' ? 'Đăng Facebook thật' : 'Sandbox' }}</span>
        </span>
      </div>
    </header>

    <!-- 4-stage workflow progression strip -->
    <ol class="grid grid-cols-2 gap-1.5 rounded-button border border-ash bg-paper-soft p-2 sm:grid-cols-4">
      <li v-for="st in workflowStages" :key="st.key"
        class="flex items-center gap-1.5 rounded-input px-2 py-1 text-micro font-medium"
        :class="st.state === 'done' ? 'text-green' : st.state === 'active' ? 'bg-canvas text-blue-deep shadow-subtle font-semibold' : 'text-fog'">
        <TruyenThongIcon :name="st.state === 'done' ? 'check-circle' : st.icon" size="xs" />
        <span class="truncate">{{ st.label }}</span>
      </li>
    </ol>

    <p v-if="loading" class="py-4 text-center text-small text-fog">Đang tải bản xem trước…</p>
    <UiAlert v-else-if="loadError" tone="wait">{{ loadError }}</UiAlert>

    <template v-else-if="bai">
      <!-- Variant switcher + compliance badge -->
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div role="radiogroup" aria-label="Chọn phương án đăng bài"
          class="inline-flex rounded-button border border-ash bg-paper p-0.5">
          <button id="fb-pick-a" type="button"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-input px-3 py-1 text-small font-semibold transition"
            :class="activeVariant === 'A' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
            @click="pickVariant('A')">
            <span class="size-2 rounded-pill" :class="variantOk('A') ? 'bg-green' : 'bg-red'" aria-hidden="true" />
            <span>Phương án A</span>
          </button>
          <button id="fb-pick-b" type="button"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-input px-3 py-1 text-small font-semibold transition"
            :class="activeVariant === 'B' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
            @click="pickVariant('B')">
            <span class="size-2 rounded-pill" :class="variantOk('B') ? 'bg-green' : 'bg-red'" aria-hidden="true" />
            <span>Phương án B</span>
          </button>
        </div>
        <UiBadge v-if="activeCheck" :tone="kiemSoatTone(activeCheck.trangThai)">
          {{ kiemSoatLabel(activeCheck.trangThai) }}
        </UiBadge>
      </div>

      <!-- Compliance violations alert (only shown when errors exist) -->
      <UiAlert v-if="activeCheck && activeCheck.loi.length" tone="error">
        <div class="flex items-start gap-2">
          <TruyenThongIcon name="shield-alert" size="sm" class="mt-0.5 text-red" />
          <div class="min-w-0 flex-1">
            <p class="font-semibold">Phương án {{ activeVariant }} còn {{ activeCheck.loi.length }} lỗi quy chế:</p>
            <ul class="mt-1 list-disc pl-4 text-small">
              <li v-for="(err, idx) in activeCheck.loi" :key="idx">{{ err.lyDo }}</li>
            </ul>
          </div>
        </div>
      </UiAlert>

      <!-- Authentic Facebook Post Preview -->
      <article class="overflow-hidden rounded-card border border-ash bg-canvas" aria-label="Bản xem trước bài đăng mạng xã hội">
        <header class="flex items-center gap-3 px-4 pt-3.5">
          <div class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-blue text-body font-bold text-canvas" aria-hidden="true">
            {{ initials(pageName) }}
          </div>
          <div class="min-w-0 flex-1">
            <p class="truncate text-body font-semibold text-charcoal">{{ pageName }}</p>
            <p class="inline-flex items-center gap-1 text-micro text-fog">
              <span>{{ dateTime(bai.cap_nhat_luc) || 'Vừa xong' }}</span>
              <span aria-hidden="true">·</span>
              <TruyenThongIcon name="globe" size="xs" />
              <span>Phương án {{ activeVariant }}</span>
            </p>
          </div>
        </header>

        <p class="px-4 py-3 whitespace-pre-line text-body text-charcoal wrap-anywhere">{{ activeText }}</p>

        <figure v-if="posterUrl" class="border-y border-ash bg-paper-soft">
          <img :src="posterUrl" :alt="`Poster cho ${bai.brief}`" class="mx-auto max-h-80 w-full object-contain" />
          <figcaption class="flex items-center justify-between border-t border-ash px-4 py-1.5 text-micro text-fog">
            <span class="inline-flex items-center gap-1.5">
              <TruyenThongIcon name="image" size="xs" />
              <span>{{ bai.poster_nguon === 'ai' ? 'Image AI' : 'Banner thương hiệu (SVG → PNG)' }}</span>
            </span>
            <span v-if="bai.poster_sha256" class="font-mono">SHA {{ bai.poster_sha256.slice(0, 8) }}</span>
          </figcaption>
        </figure>

        <footer class="grid grid-cols-3 border-t border-ash px-2 py-2 text-small font-medium text-fog">
          <span class="inline-flex items-center justify-center gap-1.5 py-1"><TruyenThongIcon name="thumbs-up" size="sm" />Thích</span>
          <span class="inline-flex items-center justify-center gap-1.5 py-1"><TruyenThongIcon name="message-circle" size="sm" />Bình luận</span>
          <span class="inline-flex items-center justify-center gap-1.5 py-1"><TruyenThongIcon name="share-2" size="sm" />Chia sẻ</span>
        </footer>
      </article>

      <!-- Compact Inline AI Revision / Regenerate Bar -->
      <section v-if="bai.trang_thai !== 'da-dang'"
        class="flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-3"
        aria-label="Tạo lại caption hoặc ảnh theo góp ý">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-1.5 text-small font-semibold text-charcoal">
            <TruyenThongIcon name="wand" size="sm" class="text-blue" />
            <label :for="`fb-gopy-${taskId}`">AI tạo lại nhanh / sửa theo góp ý</label>
          </div>
          <div class="flex flex-wrap items-center gap-1.5">
            <UiButton id="fb-sua-ai" size="sm" :disabled="revising || !!busy" @click="suaTheoGopY('caption')">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon :name="revisingMode === 'caption' ? 'loader' : 'pen-line'" size="xs"
                  :class="revisingMode === 'caption' ? 'animate-spin' : ''" />
                <span>{{ revisingMode === 'caption' ? 'Đang viết…' : 'Tạo lại caption' }}</span>
              </span>
            </UiButton>
            <UiButton id="fb-ve-lai-anh" size="sm" :disabled="revising || !!busy" @click="suaTheoGopY('anh')">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon :name="revisingMode === 'anh' ? 'loader' : 'image'" size="xs"
                  :class="revisingMode === 'anh' ? 'animate-spin' : ''" />
                <span>{{ revisingMode === 'anh' ? 'Đang vẽ…' : 'Tạo lại ảnh' }}</span>
              </span>
            </UiButton>
            <UiButton id="fb-tao-lai-ca-hai" size="sm" :disabled="revising || !!busy" @click="suaTheoGopY('ca-hai')">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon :name="revisingMode === 'ca-hai' ? 'loader' : 'refresh-cw'" size="xs"
                  :class="revisingMode === 'ca-hai' ? 'animate-spin' : ''" />
                <span>{{ revisingMode === 'ca-hai' ? 'Đang làm mới…' : 'Tạo lại cả 2' }}</span>
              </span>
            </UiButton>
          </div>
        </div>
        <textarea :id="`fb-gopy-${taskId}`" v-model="gopY" rows="2" maxlength="500" :class="textarea" :disabled="revising || !!busy"
          placeholder="Ghi chú tùy chọn (sửa giọng văn, rút gọn, đổi tông màu poster…) — bỏ trống để AI tự tạo bản mới" />
        <UiAlert v-if="reviseError" tone="error">{{ reviseError }}</UiAlert>
      </section>
    </template>
  </section>
</template>
