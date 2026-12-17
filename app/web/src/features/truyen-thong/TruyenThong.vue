<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- AI Marketing Studio: 3 focused tabs (Soạn bài AI 2-col studio, Bài đăng & Khách, Thử chat Bot EKG)
     matching PlacetFlow's Cobalt Slate visual language with Lucide SVG icons and concise copy. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { api, stream } from '../../core/api.ts'
import { RUN, RELOAD, NAVIGATE } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { initials } from '../../layout/nav.ts'
import { toast } from '../../ui/toast.ts'
import { card, input } from '../../ui/classes.ts'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiStatCard from '../../ui/UiStatCard.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import {
  buildTimelineSteps,
  kiemSoatLabel,
  kiemSoatTone,
  postStatusBadge,
  readAgentStream,
  type BaiTruyenThongItem,
  type BaiTruyenThongRow,
  type BuocAgentMa,
  type CauHinhResponse,
  type KhachTuKenhRow,
  type KiemSoatResult,
  type PhuongAnKey,
  type SseBuocEvent,
} from './truyen-thong.ts'

defineProps({
  busy: String,
  roles: { type: Array as PropType<string[]>, default: () => [] },
})

const run = inject(RUN)!
const reload = inject(RELOAD, null)
const navigate = inject(NAVIGATE)!

type StudioTab = 'studio' | 'posts' | 'bot'
const activeTab = ref<StudioTab>('studio')

const cfgData = ref<CauHinhResponse | null>(null)
const posts = ref<BaiTruyenThongItem[]>([])
const brief = ref('')
const selectedIds = ref<string[]>([])
const running = ref(false)
const streamEvents = ref<SseBuocEvent[]>([])
const streamError = ref('')
const draftPost = ref<BaiTruyenThongRow | null>(null)
const selectedVariant = ref<PhuongAnKey>('A')
const draftPosterUrl = ref('')
const submitting = ref(false)
const syncing = ref(false)
const simBusyId = ref('')
const simResult = ref<{ baiBrief: string; message: string; traLoiCongKhai: string; tinRieng: string; kiemSoatOk: boolean } | null>(null)

type ChatTurn = {
  role: 'khach' | 'bot'
  text: string
  kiemSoat?: KiemSoatResult
}
const chatPostId = ref('')
const chatInput = ref('')
const chatSending = ref(false)
const chatError = ref('')
const chatHistory = ref<ChatTurn[]>([])
const latestLead = ref<{ lead: KhachTuKenhRow; daTaoMoiLead: boolean } | null>(null)
let streamCtrl: AbortController | null = null

const STEP_ICON: Record<BuocAgentMa, string> = {
  'ekg': 'database',
  'quy-che': 'shield-check',
  'viet-bai': 'pen-line',
  've-anh': 'image',
  'kiem-soat': 'check-circle',
  'trinh-duyet': 'send',
}

const timeline = computed(() => buildTimelineSteps(streamEvents.value))
const activeCheck = computed(() => (selectedVariant.value === 'B' ? draftPost.value?.kiem_soat?.B : draftPost.value?.kiem_soat?.A))
const activeText = computed(() => (selectedVariant.value === 'B' ? draftPost.value?.ban_b ?? '' : draftPost.value?.ban_a ?? ''))
const pageName = computed(() => cfgData.value?.cauHinh.page_name || 'Fanpage chính thức')
const chatSampleTen = computed(() => cfgData.value?.nguon.items[0]?.ten || 'dịch vụ nổi bật')

const shortPresetLabel = (text: string, idx: number): string => {
  const clean = text.replace(/^Viết bài\s+/i, '').trim()
  return clean.length > 34 ? `${clean.slice(0, 32).trim()}…` : clean || `Mẫu ${idx + 1}`
}

const chatScenarios = computed(() => [
  {
    icon: 'message-circle',
    title: 'Hỏi giá & ưu đãi',
    sub: 'Kiểm tra bot trả đúng giá EKG',
    prompt: `Cho mình hỏi giá ${chatSampleTen.value} và ưu đãi hiện tại?`,
  },
  {
    icon: 'user-plus',
    title: 'Để lại SĐT đăng ký',
    sub: `Tự tạo ${t('hoSo')} khách mới`,
    prompt: `Mình là Minh Anh, SĐT 0912 345 678, muốn đăng ký ${chatSampleTen.value}`,
  },
])

const publishedCount = computed(() => posts.value.filter((p) => p.trang_thai === 'da-dang').length)
const totalInteractions = computed(() => posts.value.reduce((s, p) => s + p.soBinhLuan + p.soTinNhan, 0))
const totalLeads = computed(() => posts.value.reduce((s, p) => s + p.soKhach, 0))

const variantOk = (v: PhuongAnKey): boolean => {
  const check = v === 'B' ? draftPost.value?.kiem_soat?.B : draftPost.value?.kiem_soat?.A
  return !check || check.loi.length === 0
}

function revokePoster() {
  if (draftPosterUrl.value && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(draftPosterUrl.value)
  }
  draftPosterUrl.value = ''
}

async function loadDraftPoster(baiId: string) {
  revokePoster()
  try {
    const blob = await api<Blob>(`/truyen-thong/bai/${encodeURIComponent(baiId)}/anh`, { raw: true })
    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      draftPosterUrl.value = URL.createObjectURL(blob)
    }
  } catch {
    draftPosterUrl.value = ''
  }
}

async function loadAll() {
  const [cfg, list] = await Promise.all([
    api<CauHinhResponse>('/truyen-thong/cau-hinh'),
    api<BaiTruyenThongItem[]>('/truyen-thong/bai'),
  ])
  cfgData.value = cfg
  posts.value = list
  if (!selectedIds.value.length && cfg.nguon.items.length) {
    selectedIds.value = [cfg.nguon.items[0].id]
  }
  if (!chatPostId.value && list.length) {
    const published = list.find((p) => p.trang_thai === 'da-dang')
    chatPostId.value = published?.id ?? list[0].id
  }
  if (!draftPost.value && list.length) {
    draftPost.value = list[0]
    selectedVariant.value = list[0].phuong_an_chon === 'B' ? 'B' : 'A'
    if (list[0].poster_key) void loadDraftPoster(list[0].id)
  }
}

const refreshData = () => run('Đang tải dữ liệu truyền thông…', loadAll)

function toggleItem(id: string) {
  if (selectedIds.value.includes(id)) {
    selectedIds.value = selectedIds.value.filter((x) => x !== id)
  } else {
    selectedIds.value = [...selectedIds.value, id]
  }
}

function usePreset(text: string) {
  brief.value = text
}

async function quickStartDemo() {
  const first = cfgData.value?.cauHinh.brief_mau?.[0]
  if (first) brief.value = first
  else if (!brief.value.trim()) brief.value = `Giới thiệu ${chatSampleTen.value} kèm ưu đãi tháng này`
  await generatePost()
}

async function generatePost() {
  if (!brief.value.trim() || running.value) return
  streamCtrl?.abort()
  streamCtrl = new AbortController()
  running.value = true
  streamEvents.value = []
  streamError.value = ''
  draftPost.value = null
  revokePoster()

  try {
    const { phienId } = await api<{ phienId: string; baiId: string }>('/truyen-thong/tao', {
      method: 'POST',
      body: {
        brief: brief.value.trim(),
        sanPhamIds: selectedIds.value,
        nguonSlug: cfgData.value?.nguon.slug || cfgData.value?.cauHinh.nguon_slug,
      },
    })
    const body = await stream(`/truyen-thong/phien/${encodeURIComponent(phienId)}/stream`, { signal: streamCtrl.signal })
    await readAgentStream(body, (ev) => {
      if (ev.event === 'buoc' && ev.data && typeof ev.data === 'object') {
        streamEvents.value = [...streamEvents.value, ev.data as SseBuocEvent]
      } else if (ev.event === 'hoan-tat' && ev.data && typeof ev.data === 'object') {
        const created = (ev.data as { bai?: BaiTruyenThongRow }).bai
        if (created) {
          draftPost.value = created
          selectedVariant.value = created.phuong_an_chon === 'B' ? 'B' : 'A'
          if (created.poster_key) void loadDraftPoster(created.id)
        }
      } else if (ev.event === 'loi-phien') {
        streamError.value = String((ev.data as { message?: string })?.message || 'Phiên tạo bài gặp sự cố.')
      }
    }, streamCtrl.signal)
    await loadAll()
  } catch (e) {
    if (!streamCtrl.signal.aborted) {
      streamError.value = (e as Error)?.message || 'Không thể chạy AI Agent tạo bài.'
    }
  } finally {
    running.value = false
  }
}

async function submitForApproval(baiId: string, variant: PhuongAnKey) {
  if (submitting.value) return
  submitting.value = true
  try {
    const res = await api<{ baiId: string; processInstanceId: string }>(
      `/truyen-thong/bai/${encodeURIComponent(baiId)}/trinh-duyet`,
      { method: 'POST', body: { phuongAnChon: variant } },
    )
    toast({ title: `Đã gửi ${t('hoSo')} qua tiền kiểm DMN tới Trưởng phòng phụ trách` })
    await loadAll()
    if (draftPost.value?.id === baiId) {
      draftPost.value = { ...draftPost.value, trang_thai: 'cho-duyet', process_instance_id: res.processInstanceId, phuong_an_chon: variant }
    }
  } catch (e) {
    streamError.value = (e as Error)?.message || `Không tạo được ${t('hoSo')} duyệt bài.`
  } finally {
    submitting.value = false
  }
}

async function openDraft(post: BaiTruyenThongItem) {
  draftPost.value = post
  selectedVariant.value = post.phuong_an_chon === 'B' ? 'B' : 'A'
  activeTab.value = 'studio'
  if (post.poster_key) await loadDraftPoster(post.id)
  else revokePoster()
}

async function syncNow() {
  if (syncing.value) return
  syncing.value = true
  try {
    const res = await api<{ thongBao: string }>('/truyen-thong/dong-bo', { method: 'POST', body: {} })
    toast({ title: res.thongBao || 'Đã đồng bộ tương tác mới nhất' })
    await loadAll()
  } catch (e) {
    streamError.value = (e as Error)?.message || 'Không thể đồng bộ bình luận lúc này.'
  } finally {
    syncing.value = false
  }
}

async function simulateComment(post: BaiTruyenThongItem) {
  if (simBusyId.value) return
  simBusyId.value = post.id
  const sampleMsg = `Cho mình hỏi chi tiết giá ${post.san_pham_snapshot?.[0]?.ten || 'dịch vụ này'} với shop?`
  try {
    const res = await api<{ traLoiCongKhai: string; tinRieng: string; kiemSoatOk: boolean }>(
      '/truyen-thong/sandbox/binh-luan',
      { method: 'POST', body: { baiId: post.id, message: sampleMsg, senderName: 'Khách bình luận' } },
    )
    simResult.value = {
      baiBrief: post.brief,
      message: sampleMsg,
      traLoiCongKhai: res.traLoiCongKhai,
      tinRieng: res.tinRieng,
      kiemSoatOk: res.kiemSoatOk,
    }
    toast({ title: 'Đã trả lời công khai (ẩn giá) & nhắn riêng Messenger đúng giá EKG' })
    await loadAll()
  } catch (e) {
    streamError.value = (e as Error)?.message || 'Không giả lập được bình luận.'
  } finally {
    simBusyId.value = ''
  }
}

async function sendTestChat(preset?: string) {
  const text = (preset ?? chatInput.value).trim()
  if (!text || chatSending.value) return
  chatSending.value = true
  chatError.value = ''
  if (!preset) chatInput.value = ''
  chatHistory.value = [...chatHistory.value, { role: 'khach', text }]
  try {
    const res = await api<{
      traLoi: string
      kiemSoat: KiemSoatResult
      lead: KhachTuKenhRow | null
      daTaoMoiLead: boolean
    }>('/truyen-thong/chat-thu', {
      method: 'POST',
      body: { baiId: chatPostId.value || undefined, message: text },
    })
    chatHistory.value = [...chatHistory.value, { role: 'bot', text: res.traLoi, kiemSoat: res.kiemSoat }]
    if (res.lead) {
      latestLead.value = { lead: res.lead, daTaoMoiLead: res.daTaoMoiLead }
      if (res.daTaoMoiLead) {
        toast({ title: `Bot đã mở ${t('hoSo')} khách mới cho SĐT ${res.lead.sdt}` })
      }
    }
    await loadAll()
  } catch (e) {
    chatError.value = (e as Error)?.message || 'Không gửi được tin nhắn thử.'
  } finally {
    chatSending.value = false
  }
}

onMounted(refreshData)
if (reload) watch(reload, refreshData)
onBeforeUnmount(() => {
  streamCtrl?.abort()
  revokePoster()
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- Top Studio Bar: Segmented Tabs + Channel Status -->
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div role="tablist" aria-label="Không gian Truyền thông AI"
        class="inline-flex flex-wrap items-center gap-1 rounded-card border border-ash bg-paper p-1">
        <button id="tt-tab-studio" type="button" role="tab" :aria-selected="activeTab === 'studio'"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-button px-3 py-1.5 text-small font-semibold transition"
          :class="activeTab === 'studio' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
          @click="activeTab = 'studio'">
          <TruyenThongIcon name="sparkles" size="sm" />
          <span>Soạn bài AI</span>
        </button>
        <button id="tt-tab-posts" type="button" role="tab" :aria-selected="activeTab === 'posts'"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-button px-3 py-1.5 text-small font-semibold transition"
          :class="activeTab === 'posts' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
          @click="activeTab = 'posts'">
          <TruyenThongIcon name="layers" size="sm" />
          <span>Bài đăng &amp; Khách</span>
          <span v-if="posts.length" class="rounded-pill bg-paper px-1.5 py-0.5 text-micro tabular-nums text-fog">{{ posts.length }}</span>
        </button>
        <button id="tt-tab-bot" type="button" role="tab" :aria-selected="activeTab === 'bot'"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-button px-3 py-1.5 text-small font-semibold transition"
          :class="activeTab === 'bot' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
          @click="activeTab = 'bot'">
          <TruyenThongIcon name="bot" size="sm" />
          <span>Thử chat Bot</span>
          <span v-if="latestLead?.daTaoMoiLead" class="size-2 rounded-pill bg-green" aria-hidden="true" />
        </button>
      </div>

      <div v-if="cfgData" class="flex flex-wrap items-center gap-2">
        <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-canvas px-2.5 py-1 text-micro font-medium text-steel">
          <TruyenThongIcon name="database" size="xs" class="text-blue" />
          <span class="tabular-nums">{{ cfgData.nguon.items.length }} mục EKG</span>
        </span>
        <span class="inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-1 text-micro font-semibold"
          :class="cfgData.cauHinh.che_do === 'facebook' ? 'border-green-tint bg-green-tint text-green' : 'border-amber-tint bg-amber-tint text-amber'">
          <TruyenThongIcon :name="cfgData.cauHinh.che_do === 'facebook' ? 'globe' : 'flask'" size="xs" />
          <span>{{ cfgData.cauHinh.che_do === 'facebook' ? 'Facebook thật' : 'Sandbox' }}</span>
        </span>
      </div>
    </div>

    <UiAlert v-if="streamError" tone="error">{{ streamError }}</UiAlert>

    <!-- TAB 1: 2-Column AI Studio Workbench -->
    <div v-show="activeTab === 'studio'" class="grid items-start gap-4 lg:grid-cols-12">
      <!-- Left column: Brief composer + EKG picker + Compact 6-step Agent Stepper -->
      <div class="flex flex-col gap-4 lg:col-span-5">
        <section class="flex flex-col gap-3.5 p-4" :class="card">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              <span class="flex size-8 items-center justify-center rounded-button bg-blue-tint text-blue">
                <TruyenThongIcon name="wand" size="sm" />
              </span>
              <h2 class="text-title font-semibold text-charcoal">Yêu cầu bài viết</h2>
            </div>
            <span class="text-micro text-fog">EKG + Quy chế</span>
          </div>

          <div class="flex gap-2">
            <input id="tt-brief" v-model="brief" :class="input" class="min-w-0 flex-1" maxlength="600" :disabled="running || !!busy"
              placeholder="Nhập 1 dòng ý tưởng bài đăng…" @keyup.enter="generatePost" />
            <UiButton id="tt-run-agent" variant="primary" :disabled="!brief.trim() || running || !!busy" @click="generatePost">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon :name="running ? 'loader' : 'sparkles'" size="sm" :class="running ? 'animate-spin' : ''" />
                <span>{{ running ? 'Đang chạy' : 'Chạy AI' }}</span>
              </span>
            </UiButton>
          </div>

          <div v-if="cfgData?.cauHinh.brief_mau?.length" class="flex flex-wrap gap-1.5">
            <button v-for="(preset, i) in cfgData.cauHinh.brief_mau" :key="i" type="button" :title="preset"
              :disabled="running || !!busy"
              class="inline-flex cursor-pointer items-center gap-1 rounded-pill border border-ash bg-paper-soft px-2.5 py-1 text-micro text-steel transition hover:border-blue hover:bg-blue-tint hover:text-blue-deep disabled:opacity-50"
              @click="usePreset(preset)">
              <TruyenThongIcon name="sparkles" size="xs" class="text-blue" />
              <span>{{ shortPresetLabel(preset, i) }}</span>
            </button>
          </div>

          <div v-if="cfgData?.nguon.items.length" class="flex flex-col gap-2 border-t border-ash pt-3">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-micro font-semibold text-steel">
                <TruyenThongIcon name="database" size="xs" class="text-blue" />
                <span>Đối chiếu giá từ EKG</span>
              </span>
              <span class="text-micro text-fog tabular-nums">Đã chọn {{ selectedIds.length }}</span>
            </div>
            <div class="grid gap-1.5 sm:grid-cols-2">
              <button v-for="item in cfgData.nguon.items" :key="item.id" type="button" :disabled="running || !!busy"
                class="flex cursor-pointer items-center justify-between gap-2 rounded-button border px-2.5 py-2 text-left transition"
                :class="selectedIds.includes(item.id) ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-charcoal hover:bg-paper-soft'"
                @click="toggleItem(item.id)">
                <span class="truncate text-small font-medium">{{ item.ten }}</span>
                <span v-if="item.giaHienThi" class="shrink-0 text-micro font-semibold tabular-nums"
                  :class="selectedIds.includes(item.id) ? 'text-blue-deep' : 'text-fog'">{{ item.giaHienThi }}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Compact 6-step Agent Stepper -->
        <section id="tt-agent-timeline" class="flex flex-col gap-2.5 p-4" :class="card">
          <div class="flex items-center justify-between gap-2">
            <h3 class="text-small font-semibold text-charcoal">Tiến trình Agent (6 bước)</h3>
            <UiBadge v-if="running" tone="current">Đang xử lý</UiBadge>
            <UiBadge v-else-if="streamEvents.length" tone="good">Hoàn tất</UiBadge>
            <span v-else class="text-micro text-fog">Sẵn sàng</span>
          </div>
          <ol class="flex flex-col gap-1.5">
            <li v-for="step in timeline" :key="step.ma"
              class="flex items-center gap-2.5 rounded-button px-2.5 py-2 transition"
              :class="step.trangThai === 'dang-chay' ? 'bg-blue-tint' : 'bg-paper-soft'">
              <span class="flex size-7 shrink-0 items-center justify-center rounded-pill"
                :class="step.trangThai === 'xong' ? 'bg-green-tint text-green'
                  : step.trangThai === 'dang-chay' ? 'bg-blue text-canvas'
                  : step.trangThai === 'loi' ? 'bg-red-tint text-red'
                  : 'bg-paper text-fog'">
                <TruyenThongIcon :name="step.trangThai === 'dang-chay' ? 'loader' : STEP_ICON[step.ma]" size="xs"
                  :class="step.trangThai === 'dang-chay' ? 'animate-spin' : ''" />
              </span>
              <div class="min-w-0 flex-1">
                <p class="truncate text-small font-medium text-charcoal">{{ step.nhan }}</p>
                <p v-if="step.tomTat" class="truncate text-micro text-fog">{{ step.tomTat }}</p>
              </div>
              <TruyenThongIcon v-if="step.trangThai === 'xong'" name="check" size="xs" class="text-green" />
              <TruyenThongIcon v-else-if="step.trangThai === 'loi'" name="x-circle" size="xs" class="text-red" />
            </li>
          </ol>
        </section>
      </div>

      <!-- Right column: Live Facebook Post Card Studio -->
      <section id="tt-draft-preview" class="flex flex-col gap-3 p-4 lg:col-span-7" :class="card">
        <template v-if="draftPost">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-3">
            <div role="radiogroup" aria-label="Chọn phương án A/B"
              class="inline-flex rounded-button border border-ash bg-paper p-0.5">
              <button v-for="v in (['A', 'B'] as const)" :key="v" type="button"
                class="inline-flex cursor-pointer items-center gap-1.5 rounded-input px-3 py-1 text-small font-semibold transition"
                :class="selectedVariant === v ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
                @click="selectedVariant = v">
                <span class="size-2 rounded-pill" :class="variantOk(v) ? 'bg-green' : 'bg-red'" aria-hidden="true" />
                <span>Phương án {{ v }}</span>
              </button>
            </div>
            <div class="flex flex-wrap items-center gap-1.5">
              <UiBadge v-if="activeCheck" :tone="kiemSoatTone(activeCheck.trangThai)">
                {{ kiemSoatLabel(activeCheck.trangThai) }}
              </UiBadge>
              <UiBadge :tone="postStatusBadge(draftPost.trang_thai).tone">
                {{ postStatusBadge(draftPost.trang_thai).label }}
              </UiBadge>
            </div>
          </div>

          <UiAlert v-if="activeCheck && activeCheck.loi.length" tone="error">
            <div class="flex items-start gap-2">
              <TruyenThongIcon name="shield-alert" size="sm" class="mt-0.5 text-red" />
              <div class="min-w-0 flex-1">
                <p class="font-semibold">Phát hiện {{ activeCheck.loi.length }} lỗi trên Phương án {{ selectedVariant }}</p>
                <ul class="mt-1 list-disc pl-4 text-small">
                  <li v-for="(err, idx) in activeCheck.loi" :key="idx">{{ err.lyDo }}</li>
                </ul>
              </div>
            </div>
          </UiAlert>

          <!-- Authentic Facebook Card -->
          <article class="overflow-hidden rounded-card border border-ash bg-canvas">
            <header class="flex items-center gap-3 px-4 pt-3.5">
              <div class="flex size-10 shrink-0 items-center justify-center rounded-pill bg-blue text-body font-bold text-canvas" aria-hidden="true">
                {{ initials(pageName) }}
              </div>
              <div class="min-w-0 flex-1">
                <p class="truncate text-body font-semibold text-charcoal">{{ pageName }}</p>
                <p class="inline-flex items-center gap-1 text-micro text-fog">
                  <span>{{ dateTime(draftPost.dang_luc || draftPost.tao_luc) || 'Vừa xong' }}</span>
                  <span aria-hidden="true">·</span>
                  <TruyenThongIcon name="globe" size="xs" />
                  <span>Phương án {{ selectedVariant }}</span>
                </p>
              </div>
            </header>

            <p class="px-4 py-3 whitespace-pre-line text-body text-charcoal wrap-anywhere">{{ activeText }}</p>

            <figure v-if="draftPosterUrl" class="border-y border-ash bg-paper-soft">
              <img :src="draftPosterUrl" :alt="`Poster ${draftPost.brief}`" class="mx-auto max-h-80 w-full object-contain" />
              <figcaption class="flex items-center justify-between border-t border-ash px-4 py-1.5 text-micro text-fog">
                <span class="inline-flex items-center gap-1.5">
                  <TruyenThongIcon name="image" size="xs" />
                  <span>{{ draftPost.poster_nguon === 'ai' ? 'Image AI' : 'Banner thương hiệu (SVG → PNG)' }}</span>
                </span>
                <span v-if="draftPost.poster_sha256" class="font-mono">SHA {{ draftPost.poster_sha256.slice(0, 8) }}</span>
              </figcaption>
            </figure>

            <footer class="grid grid-cols-3 border-t border-ash px-2 py-2 text-small font-medium text-fog">
              <span class="inline-flex items-center justify-center gap-1.5 py-1"><TruyenThongIcon name="thumbs-up" size="sm" />Thích</span>
              <span class="inline-flex items-center justify-center gap-1.5 py-1"><TruyenThongIcon name="message-circle" size="sm" />Bình luận</span>
              <span class="inline-flex items-center justify-center gap-1.5 py-1"><TruyenThongIcon name="share-2" size="sm" />Chia sẻ</span>
            </footer>
          </article>

          <!-- Studio Footer Actions -->
          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div class="flex flex-wrap items-center gap-3">
              <a v-if="draftPost.hop_den_seq" :href="routeOf('hopDenChiTiet', { seq: draftPost.hop_den_seq })"
                class="inline-flex items-center gap-1 text-small font-medium text-blue hover:underline">
                <TruyenThongIcon name="shield-check" size="sm" />
                <span>Hộp đen #{{ draftPost.hop_den_seq }}</span>
              </a>
              <UiButton v-if="draftPost.process_instance_id" size="sm" variant="link"
                @click="navigate('track', { id: draftPost.process_instance_id })">
                <span class="inline-flex items-center gap-1">
                  <span>Theo dõi {{ t('hoSo') }}</span>
                  <TruyenThongIcon name="arrow-right" size="xs" />
                </span>
              </UiButton>
            </div>
            <UiButton v-if="draftPost.trang_thai === 'nhap'" id="tt-submit-approval" variant="primary"
              :disabled="submitting || !!busy" @click="submitForApproval(draftPost.id, selectedVariant)">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon name="send" size="sm" />
                <span>{{ submitting ? 'Đang gửi…' : `Gửi duyệt (Phương án ${selectedVariant})` }}</span>
              </span>
            </UiButton>
          </div>
        </template>

        <!-- Clean empty canvas -->
        <div v-else class="flex min-h-72 flex-col items-center justify-center gap-3 rounded-card border border-dashed border-smoke bg-paper-soft px-6 py-10 text-center">
          <span class="flex size-12 items-center justify-center rounded-pill bg-blue-tint text-blue">
            <TruyenThongIcon name="sparkles" size="lg" />
          </span>
          <div class="flex flex-col gap-1">
            <p class="text-title font-semibold text-charcoal">Bản xem trước Facebook trực tiếp</p>
            <p class="text-small text-fog">Nhập 1 dòng yêu cầu bên trái để AI viết 2 phương án A/B và vẽ poster.</p>
          </div>
          <UiButton v-if="cfgData?.cauHinh.brief_mau?.length" size="sm" variant="primary" :disabled="running || !!busy"
            @click="quickStartDemo">
            <span class="inline-flex items-center gap-1.5">
              <TruyenThongIcon name="wand" size="sm" />
              <span>Chạy thử mẫu nhanh</span>
            </span>
          </UiButton>
        </div>
      </section>
    </div>

    <!-- TAB 2: Published Posts, Interactions & Lead Tracking -->
    <div v-show="activeTab === 'posts'" class="flex flex-col gap-4">
      <div class="grid gap-3 sm:grid-cols-3">
        <UiStatCard label="Bài đã duyệt đăng" :value="publishedCount" tone="green" icon="check" />
        <UiStatCard label="Tương tác Facebook" :value="totalInteractions" tone="blue" icon="activity" />
        <UiStatCard label="Khách từ kênh" :value="totalLeads" tone="amber" icon="inbox" />
      </div>

      <section class="flex flex-col gap-3.5 p-4" :class="card">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-title font-semibold text-charcoal">Danh sách bài &amp; Tương tác</h2>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton id="tt-sync-now" size="sm" variant="primary" :disabled="syncing || !!busy" @click="syncNow">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon name="refresh-cw" size="sm" :class="syncing ? 'animate-spin' : ''" />
                <span>{{ syncing ? 'Đang đồng bộ…' : 'Đồng bộ ngay' }}</span>
              </span>
            </UiButton>
            <UiButton size="sm" :disabled="!!busy" @click="refreshData">Làm mới</UiButton>
          </div>
        </div>

        <!-- Side-by-side Comment Simulation Comparison -->
        <div v-if="simResult" class="grid gap-3 rounded-card border border-ash bg-paper-soft p-3.5 md:grid-cols-2">
          <div class="flex flex-col gap-1.5 rounded-button border border-ash bg-canvas p-3">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-micro font-semibold text-steel">
                <TruyenThongIcon name="lock" size="xs" class="text-amber" />
                <span>Trả lời công khai (ẩn giá)</span>
              </span>
              <span class="text-micro text-fog">Bình luận</span>
            </div>
            <p class="text-micro text-fog">“{{ simResult.message }}”</p>
            <p class="text-small text-charcoal">{{ simResult.traLoiCongKhai }}</p>
          </div>
          <div class="flex flex-col gap-1.5 rounded-button border border-blue bg-blue-tint p-3">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-micro font-semibold text-blue-deep">
                <TruyenThongIcon name="shield-check" size="xs" class="text-green" />
                <span>Tin nhắn riêng Messenger</span>
              </span>
              <UiBadge :tone="simResult.kiemSoatOk ? 'good' : 'wait'">
                {{ simResult.kiemSoatOk ? 'Đúng giá EKG' : 'Mẫu an toàn' }}
              </UiBadge>
            </div>
            <p class="whitespace-pre-line text-small text-charcoal">{{ simResult.tinRieng }}</p>
          </div>
        </div>

        <p v-if="!posts.length" class="py-8 text-center text-small text-fog">
          Chưa có bài truyền thông nào. Chuyển sang tab Soạn bài AI để tạo bài đầu tiên.
        </p>
        <div v-else class="overflow-x-auto">
          <table class="w-full border-collapse text-small">
            <thead>
              <tr class="border-b border-ash text-left text-micro font-semibold text-fog">
                <th scope="col" class="pb-2 pr-3">Bài đăng</th>
                <th scope="col" class="px-2.5 pb-2 whitespace-nowrap">Trạng thái</th>
                <th scope="col" class="px-2.5 pb-2 whitespace-nowrap">Tương tác</th>
                <th scope="col" class="px-2.5 pb-2 whitespace-nowrap">Thời điểm</th>
                <th scope="col" class="pb-2 pl-2.5 text-right whitespace-nowrap">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="post in posts" :key="post.id" class="border-b border-ash transition hover:bg-row-hover last:border-b-0">
                <td class="py-2.5 pr-3">
                  <div class="flex items-center gap-2.5">
                    <span class="flex size-9 shrink-0 items-center justify-center rounded-button bg-paper text-fog">
                      <TruyenThongIcon :name="post.poster_key ? 'image' : 'file-check'" size="sm" />
                    </span>
                    <div class="min-w-0">
                      <p class="max-w-md truncate font-medium text-charcoal" :title="post.brief">{{ post.brief }}</p>
                      <div class="mt-0.5 flex flex-wrap items-center gap-2 text-micro text-fog">
                        <span>Bản {{ post.phuong_an_chon }}</span>
                        <a v-if="post.hop_den_seq" :href="routeOf('hopDenChiTiet', { seq: post.hop_den_seq })"
                          class="inline-flex items-center gap-1 font-medium text-blue hover:underline">
                          <TruyenThongIcon name="shield-check" size="xs" />
                          <span>Hộp đen #{{ post.hop_den_seq }}</span>
                        </a>
                      </div>
                    </div>
                  </div>
                </td>
                <td class="px-2.5 py-2.5 whitespace-nowrap">
                  <UiBadge :tone="postStatusBadge(post.trang_thai).tone">{{ postStatusBadge(post.trang_thai).label }}</UiBadge>
                </td>
                <td class="px-2.5 py-2.5 whitespace-nowrap tabular-nums">
                  <div class="inline-flex items-center gap-3 text-small text-steel">
                    <span class="inline-flex items-center gap-1" title="Bình luận">
                      <TruyenThongIcon name="message-circle" size="xs" class="text-fog" />{{ post.soBinhLuan }}
                    </span>
                    <span class="inline-flex items-center gap-1" title="Tin nhắn">
                      <TruyenThongIcon name="messages-square" size="xs" class="text-fog" />{{ post.soTinNhan }}
                    </span>
                    <span class="inline-flex items-center gap-1 font-semibold text-blue-deep" title="Khách tạo mới">
                      <TruyenThongIcon name="user-plus" size="xs" />{{ post.soKhach }}
                    </span>
                  </div>
                </td>
                <td class="px-2.5 py-2.5 whitespace-nowrap text-micro text-fog tabular-nums">
                  {{ dateTime(post.dang_luc || post.tao_luc) }}
                </td>
                <td class="py-2.5 pl-2.5 whitespace-nowrap">
                  <div class="flex items-center justify-end gap-1.5">
                    <UiButton size="sm" variant="link" @click="openDraft(post)">
                      <span class="inline-flex items-center gap-1"><TruyenThongIcon name="eye" size="xs" />Xem</span>
                    </UiButton>
                    <UiButton v-if="post.trang_thai === 'nhap'" size="sm" :disabled="submitting || !!busy"
                      @click="submitForApproval(post.id, post.phuong_an_chon)">
                      <span class="inline-flex items-center gap-1"><TruyenThongIcon name="send" size="xs" />Gửi duyệt</span>
                    </UiButton>
                    <UiButton v-if="post.trang_thai === 'da-dang'" size="sm" :disabled="simBusyId === post.id || !!busy"
                      @click="simulateComment(post)">
                      <span class="inline-flex items-center gap-1">
                        <TruyenThongIcon name="message-circle" size="xs" />
                        <span>{{ simBusyId === post.id ? 'Đang chạy…' : 'Giả lập bình luận' }}</span>
                      </span>
                    </UiButton>
                    <UiButton v-if="post.process_instance_id" size="sm" variant="link"
                      @click="navigate('track', { id: post.process_instance_id })">{{ T('hoSo') }}</UiButton>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>

    <!-- TAB 3: 2-Column Messenger Bot Sandbox -->
    <div v-show="activeTab === 'bot'" id="tt-bot-sandbox" class="grid items-start gap-4 lg:grid-cols-12">
      <!-- Left controls & Lead card -->
      <div class="flex flex-col gap-3.5 lg:col-span-4">
        <section class="flex flex-col gap-3 p-4" :class="card">
          <div class="flex items-center gap-2">
            <span class="flex size-8 items-center justify-center rounded-button bg-blue-tint text-blue">
              <TruyenThongIcon name="bot" size="sm" />
            </span>
            <h2 class="text-title font-semibold text-charcoal">Kịch bản thử Bot</h2>
          </div>

          <div v-if="posts.length" class="flex flex-col gap-1">
            <label for="tt-chat-post" class="text-micro font-medium text-fog">Ngữ cảnh bài đăng</label>
            <select id="tt-chat-post" v-model="chatPostId" :class="input" class="w-full">
              <option value="">Toàn bộ danh mục EKG</option>
              <option v-for="p in posts" :key="p.id" :value="p.id">{{ p.brief }}</option>
            </select>
          </div>

          <div class="flex flex-col gap-2">
            <button v-for="(sc, idx) in chatScenarios" :key="idx" type="button" :disabled="chatSending || !!busy"
              class="flex cursor-pointer items-center gap-2.5 rounded-button border border-ash bg-paper-soft p-2.5 text-left transition hover:border-blue hover:bg-blue-tint disabled:opacity-50"
              @click="sendTestChat(sc.prompt)">
              <span class="flex size-8 shrink-0 items-center justify-center rounded-button bg-canvas text-blue">
                <TruyenThongIcon :name="sc.icon" size="sm" />
              </span>
              <span class="min-w-0 flex-1">
                <span class="block text-small font-semibold text-charcoal">{{ sc.title }}</span>
                <span class="block truncate text-micro text-fog">{{ sc.sub }}</span>
              </span>
              <TruyenThongIcon name="arrow-right" size="xs" class="text-fog" />
            </button>
          </div>
        </section>

        <!-- Auto-created Lead Card -->
        <section v-if="latestLead" id="tt-lead-created" class="flex flex-col gap-2.5 rounded-card border border-blue bg-blue-tint p-4">
          <div class="flex items-center gap-2 text-blue-deep">
            <TruyenThongIcon name="check-circle" size="sm" class="text-green" />
            <p class="text-small font-semibold">
              {{ latestLead.daTaoMoiLead ? `Đã mở ${t('hoSo')} khách mới` : `Đã ghi nhận trong 24h (chống trùng)` }}
            </p>
          </div>
          <p class="text-small text-charcoal">
            <strong>{{ latestLead.lead.ho_ten }}</strong> · <span class="tabular-nums">{{ latestLead.lead.sdt }}</span>
          </p>
          <p class="text-micro text-steel">{{ latestLead.lead.san_pham }}</p>
          <div class="flex flex-wrap gap-2 pt-1">
            <UiButton size="sm" variant="primary" @click="navigate('tasks')">Mở {{ T('hopViec') }}</UiButton>
            <UiButton v-if="latestLead.lead.process_instance_id" size="sm"
              @click="navigate('track', { id: latestLead.lead.process_instance_id })">
              Xem {{ t('hoSo') }}
            </UiButton>
          </div>
        </section>
      </div>

      <!-- Right Messenger Conversation -->
      <section class="flex flex-col overflow-hidden lg:col-span-8" :class="card">
        <header class="flex items-center justify-between gap-2 border-b border-ash px-4 py-3">
          <div class="flex items-center gap-2.5">
            <span class="flex size-9 items-center justify-center rounded-pill bg-blue text-canvas">
              <TruyenThongIcon name="bot" size="sm" />
            </span>
            <div>
              <p class="text-body font-semibold text-charcoal">{{ pageName }}</p>
              <p class="text-micro text-fog">Tư vấn tự động · Chống bịa số EKG</p>
            </div>
          </div>
          <UiBadge tone="good">EKG Verified</UiBadge>
        </header>

        <div class="flex min-h-72 max-h-80 flex-col gap-3 overflow-y-auto bg-paper-soft p-4">
          <div v-if="!chatHistory.length" class="my-auto flex flex-col items-center gap-2 py-8 text-center text-fog">
            <TruyenThongIcon name="messages-square" size="lg" class="text-silver" />
            <p class="text-small">Bấm 1 kịch bản bên trái hoặc gõ câu hỏi để kiểm thử Bot tư vấn.</p>
          </div>
          <div v-for="(turn, idx) in chatHistory" :key="idx" class="flex flex-col gap-1"
            :class="turn.role === 'khach' ? 'items-end' : 'items-start'">
            <div class="max-w-lg rounded-card px-3.5 py-2.5 text-small"
              :class="turn.role === 'khach' ? 'bg-blue text-canvas' : 'border border-ash bg-canvas text-charcoal'">
              <p class="whitespace-pre-line wrap-anywhere">{{ turn.text }}</p>
            </div>
            <span v-if="turn.role === 'bot' && turn.kiemSoat" class="inline-flex items-center gap-1 text-micro"
              :class="turn.kiemSoat.trangThai === 'hop-le' ? 'text-green' : 'text-amber'">
              <TruyenThongIcon :name="turn.kiemSoat.trangThai === 'hop-le' ? 'shield-check' : 'shield-alert'" size="xs" />
              <span>{{ turn.kiemSoat.trangThai === 'hop-le' ? 'Khớp số liệu EKG' : 'Dùng mẫu an toàn EKG' }}</span>
            </span>
          </div>
        </div>

        <div class="flex gap-2 border-t border-ash bg-canvas p-3">
          <input id="tt-chat-input" v-model="chatInput" :class="input" class="min-w-0 flex-1" maxlength="800"
            :disabled="chatSending || !!busy" placeholder="Nhập câu hỏi giá hoặc SĐT khách hàng…"
            @keyup.enter="sendTestChat()" />
          <UiButton id="tt-chat-send" variant="primary" :disabled="!chatInput.trim() || chatSending || !!busy"
            @click="sendTestChat()">
            <span class="inline-flex items-center gap-1.5">
              <TruyenThongIcon :name="chatSending ? 'loader' : 'send'" size="sm" :class="chatSending ? 'animate-spin' : ''" />
              <span>Gửi</span>
            </span>
          </UiButton>
        </div>
        <div v-if="chatError" class="px-3 pb-3">
          <UiAlert tone="error">{{ chatError }}</UiAlert>
        </div>
      </section>
    </div>
  </div>
</template>
