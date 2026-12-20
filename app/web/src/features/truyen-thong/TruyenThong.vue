<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Host for AI Customer Channel (KenhKhachHang), 3-step Studio 2B (StudioSoanBai), and Sandbox chat dialog. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { api, stream, type ApiOptions } from '../../core/api.ts'
import { routeOf } from '../../core/router.ts'
import { RUN, RELOAD, NAVIGATE, ROUTE } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import UiDialog from '../../ui/UiDialog.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import KenhKhachHang from './KenhKhachHang.vue'
import StudioSoanBai from './StudioSoanBai.vue'
import type { SseStreamLike } from '../ban-sao/stream.ts'
import {
  normalizeChannelTab,
  type BaiTruyenThongItem,
  type CauHinhResponse,
  type KhachTuKenhRow,
  type KiemSoatResult,
  type QuickReplyOption,
} from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>
type StreamApi = (path: string, opts?: { signal?: AbortSignal }) => Promise<SseStreamLike | null>

const props = defineProps({
  busy: String,
  roles: { type: Array as PropType<string[]>, default: () => [] },
  callApi: { type: Function as PropType<CallApi>, default: api },
  streamApi: { type: Function as PropType<StreamApi>, default: stream },
})

const run = inject(RUN, null)
const reload = inject(RELOAD, null)
const navigate = inject(NAVIGATE, null)
const route = inject(ROUTE, null)

const mode = ref<'channel' | 'studio'>('channel')
const channelTab = ref<'hoi-thoai' | 'bai-dang'>('hoi-thoai')
const initialSenderId = ref('')
const studioInitialPost = ref<BaiTruyenThongItem | null>(null)
const sandboxOpen = ref(false)
const refreshSignal = ref(0)

const cfgData = ref<CauHinhResponse | null>(null)
const posts = ref<BaiTruyenThongItem[]>([])
const postsError = ref('')

type ChatTurn = {
  role: 'khach' | 'bot'
  text: string
  kiemSoat?: KiemSoatResult
  quickReplies?: QuickReplyOption[]
  imageUrl?: string
}
const DEFAULT_CHAT_PLACEHOLDER = 'Nhập câu hỏi giá hoặc SĐT khách hàng…'
const chatPostId = ref('')
const chatInput = ref('')
const chatPlaceholder = ref(DEFAULT_CHAT_PLACEHOLDER)
const chatSending = ref(false)
const chatError = ref('')
const chatHistory = ref<ChatTurn[]>([])
const chatMemory = ref<{ sanPham: string; chiNhanh: string; hoTen: string; sdt: string; soLuot: number } | null>(null)
const latestLead = ref<{ lead: KhachTuKenhRow; daTaoMoiLead: boolean } | null>(null)

const pageName = computed(() => cfgData.value?.cauHinh.page_name || 'Fanpage chính thức')
const chatSampleTen = computed(() => cfgData.value?.nguon.items[0]?.ten || 'dịch vụ nổi bật')

const chatScenarios = computed(() => [
  {
    icon: 'message-circle',
    title: 'Hỏi giá & ưu đãi',
    sub: 'Kiểm tra trả lời tự động đúng giá EKG',
    prompt: `Cho mình hỏi giá ${chatSampleTen.value} và ưu đãi hiện tại?`,
  },
  {
    icon: 'user-plus',
    title: 'Để lại SĐT đăng ký',
    sub: `Tự tạo ${t('hoSo')} khách mới`,
    prompt: `Mình là Minh Anh, SĐT 0912 345 678, muốn đăng ký ${chatSampleTen.value}`,
  },
])

function syncQuery(query: Record<string, string>) {
  if (!navigate || route?.value.name !== 'truyenThong') return
  navigate('truyenThong', {}, query)
}

watch(
  () => route?.value.query,
  (q) => {
    const rawTab = q?.tab
    const khach = q?.khach ? String(q.khach).trim() : ''
    if (rawTab === 'hub') {
      initialSenderId.value = ''
      sandboxOpen.value = true
      mode.value = 'channel'
      channelTab.value = 'hoi-thoai'
      return
    }
    if (khach) {
      initialSenderId.value = khach
      mode.value = 'channel'
      channelTab.value = 'hoi-thoai'
      return
    }
    initialSenderId.value = ''
    const normalized = normalizeChannelTab(rawTab)
    if (normalized === 'soan') {
      mode.value = 'studio'
    } else {
      mode.value = 'channel'
      channelTab.value = normalized
    }
    if (rawTab === 'posts' || rawTab === 'hop-thu' || rawTab === 'studio') {
      globalThis.location?.replace?.(routeOf('truyenThong', {}, { tab: normalized }))
    }
  },
  { immediate: true },
)

function onTabChange(tab: 'hoi-thoai' | 'bai-dang') {
  channelTab.value = tab
  initialSenderId.value = ''
  syncQuery({ tab })
}

function onDetailClosed() {
  if (!initialSenderId.value) return
  initialSenderId.value = ''
  syncQuery({ tab: channelTab.value })
}

function openStudio(post?: BaiTruyenThongItem) {
  initialSenderId.value = ''
  studioInitialPost.value = post ?? null
  mode.value = 'studio'
  syncQuery({ tab: 'soan' })
}

function closeStudio() {
  initialSenderId.value = ''
  studioInitialPost.value = null
  mode.value = 'channel'
  syncQuery({ tab: channelTab.value })
  void loadAll(true)
}

async function loadAll(notifyChild = false) {
  const [cfgSettled, listSettled] = await Promise.allSettled([
    props.callApi<CauHinhResponse>('/truyen-thong/cau-hinh'),
    props.callApi<BaiTruyenThongItem[]>('/truyen-thong/bai'),
  ])
  if (cfgSettled.status === 'fulfilled' && cfgSettled.value) {
    cfgData.value = cfgSettled.value
  }
  if (listSettled.status === 'fulfilled' && Array.isArray(listSettled.value)) {
    posts.value = listSettled.value
    postsError.value = ''
    if (!chatPostId.value && listSettled.value.length) {
      const published = listSettled.value.find((p) => p.trang_thai === 'da-dang')
      chatPostId.value = published?.id ?? listSettled.value[0].id
    }
  } else if (listSettled.status === 'rejected') {
    postsError.value = (listSettled.reason as Error)?.message || 'Chưa tải được danh sách bài đăng.'
  }
  if (notifyChild) refreshSignal.value++
}

const refreshData = (notifyChild = false) =>
  (run ? run('Đang tải dữ liệu kênh khách hàng…', () => loadAll(notifyChild)) : loadAll(notifyChild))

function revokeChatImages() {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const turn of chatHistory.value) {
      if (turn.imageUrl) URL.revokeObjectURL(turn.imageUrl)
    }
  }
}

async function handleQuickReply(qr: QuickReplyOption) {
  if (qr.payload === 'QR_FILL_FORM' || qr.contentType === 'user_phone_number') {
    chatPlaceholder.value = 'Nhập Họ tên - SĐT (vd: Minh Anh - 0912345678)'
    globalThis.document?.getElementById?.('tt-chat-input')?.focus?.()
    return
  }
  await sendTestChat(qr.prompt || qr.title, qr.payload)
}

async function sendTestChat(preset?: string, payload?: string) {
  const text = (preset ?? chatInput.value).trim()
  if (!text || chatSending.value) return
  chatSending.value = true
  chatError.value = ''
  if (!preset) chatInput.value = ''
  chatPlaceholder.value = DEFAULT_CHAT_PLACEHOLDER
  chatHistory.value = [...chatHistory.value, { role: 'khach', text }]
  try {
    const res = await props.callApi<{
      traLoi: string
      kiemSoat: KiemSoatResult
      lead: KhachTuKenhRow | null
      daTaoMoiLead: boolean
      quickReplies?: QuickReplyOption[]
      boNho?: { sanPham: string; chiNhanh: string; hoTen: string; sdt: string; soLuot: number }
      anhBaiId?: string | null
      imLang?: boolean
      lyDoImLang?: string
    }>('/truyen-thong/chat-thu', {
      method: 'POST',
      body: {
        baiId: chatPostId.value || undefined,
        message: text,
        ...(payload ? { payload } : {}),
      },
    })
    let imageUrl: string | undefined
    if (res.anhBaiId && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        const blob = await props.callApi<Blob>(`/truyen-thong/bai/${encodeURIComponent(res.anhBaiId)}/anh`, { raw: true })
        if (blob) imageUrl = URL.createObjectURL(blob)
      } catch { /* poster preview optional */ }
    }
    chatHistory.value = [...chatHistory.value, {
      role: 'bot',
      text: res.imLang
        ? `(Trả lời tự động đang dừng: ${res.lyDoImLang || 'nhân viên đang giữ cuộc trò chuyện'}. Tin của bạn đã vào danh sách Hội thoại.)`
        : res.traLoi,
      kiemSoat: res.kiemSoat,
      quickReplies: res.quickReplies ?? [],
      imageUrl,
    }]
    if (res.boNho) chatMemory.value = res.boNho
    if (res.lead) {
      latestLead.value = { lead: res.lead, daTaoMoiLead: res.daTaoMoiLead }
      if (res.daTaoMoiLead) {
        toast({ title: `Trả lời tự động đã mở ${t('hoSo')} khách mới cho SĐT ${res.lead.sdt}` })
      }
    }
    refreshSignal.value++
  } catch (e) {
    chatError.value = (e as Error)?.message || 'Không gửi được tin nhắn thử.'
  } finally {
    chatSending.value = false
  }
}

onMounted(() => { void refreshData(false) })
if (reload) watch(reload, () => { void refreshData(true) })
onBeforeUnmount(revokeChatImages)
</script>

<template>
  <div class="flex flex-col gap-4">
    <StudioSoanBai v-if="mode === 'studio'"
      :cfg-data="cfgData"
      :initial-post="studioInitialPost"
      :busy="busy"
      :call-api="callApi"
      :stream-api="streamApi"
      @back="closeStudio"
      @saved="loadAll(true)" />

    <KenhKhachHang v-else
      :cfg-data="cfgData"
      :posts="posts"
      :posts-error="postsError"
      :managed="true"
      :active-tab="channelTab"
      :initial-sender-id="initialSenderId"
      :refresh-signal="refreshSignal"
      :busy="busy"
      :call-api="callApi"
      @update:active-tab="onTabChange"
      @open-sandbox="sandboxOpen = true"
      @open-studio="openStudio"
      @detail-closed="onDetailClosed"
      @posts-updated="(list) => { posts = list; postsError = '' }" />

    <!-- Sandbox Test Chat Modal -->
    <UiDialog :open="sandboxOpen" wide info :title="`Thử chat · ${pageName}`"
      description="Kiểm thử trả lời tự động bám sát EKG và Quy chế (khách thử không gửi ra Facebook thật)."
      close-label="Đóng" @close="sandboxOpen = false">
      <div id="tt-bot-sandbox" class="flex flex-col gap-3">
        <div v-if="posts.length" class="flex flex-col gap-1">
          <label for="tt-chat-post" class="text-micro font-medium text-fog">Ngữ cảnh bài đăng</label>
          <select id="tt-chat-post" :value="chatPostId" :class="input" class="w-full"
            @change="chatPostId = ($event.target as HTMLSelectElement).value">
            <option value="">Toàn bộ danh mục EKG</option>
            <option v-for="p in posts" :key="p.id" :value="p.id">{{ p.brief }}</option>
          </select>
        </div>

        <div class="grid gap-2 sm:grid-cols-2">
          <button v-for="(sc, idx) in chatScenarios" :key="idx" type="button" :disabled="chatSending || !!busy"
            class="flex cursor-pointer items-center gap-2 rounded-button border border-ash bg-paper-soft px-2.5 py-2 text-left transition hover:border-blue hover:bg-blue-tint disabled:opacity-50"
            @click="sendTestChat(sc.prompt)">
            <span class="flex size-7 shrink-0 items-center justify-center rounded-button bg-canvas text-blue">
              <TruyenThongIcon :name="sc.icon" size="xs" />
            </span>
            <span class="min-w-0 flex-1">
              <span class="block truncate text-small font-semibold text-charcoal">{{ sc.title }}</span>
              <span class="block truncate text-micro text-fog">{{ sc.sub }}</span>
            </span>
          </button>
        </div>

        <div v-if="chatMemory" class="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-button border border-ash bg-paper-soft px-2.5 py-1.5 text-micro text-steel">
          <span class="inline-flex items-center gap-1 font-semibold text-charcoal">
            <TruyenThongIcon name="database" size="xs" class="text-blue" />
            <span>Bộ nhớ ({{ chatMemory.soLuot }} lượt):</span>
          </span>
          <span v-if="chatMemory.sanPham"><strong>{{ chatMemory.sanPham }}</strong></span>
          <span v-if="chatMemory.chiNhanh">· {{ chatMemory.chiNhanh }}</span>
          <span v-if="chatMemory.sdt" class="font-semibold tabular-nums text-blue-deep">· {{ chatMemory.sdt }}</span>
        </div>

        <div class="flex min-h-60 max-h-80 flex-col gap-3 overflow-y-auto rounded-card border border-ash bg-paper-soft p-3.5">
          <div v-if="!chatHistory.length" class="my-auto flex flex-col items-center gap-2 py-6 text-center text-fog">
            <TruyenThongIcon name="messages-square" size="lg" class="text-silver" />
            <p class="text-small">Bấm 1 kịch bản ở trên hoặc gõ câu hỏi giá/SĐT để thử trả lời tự động ngay tại đây.</p>
          </div>
          <div v-for="(turn, idx) in chatHistory" :key="idx" class="flex flex-col gap-1"
            :class="turn.role === 'khach' ? 'items-end' : 'items-start'">
            <div class="max-w-sm rounded-card px-3 py-2 text-small"
              :class="turn.role === 'khach' ? 'bg-blue text-canvas' : 'border border-ash bg-canvas text-charcoal'">
              <p class="whitespace-pre-line wrap-anywhere">{{ turn.text }}</p>
              <img v-if="turn.imageUrl" :src="turn.imageUrl" alt="Ảnh tư vấn đính kèm"
                class="mt-2 max-h-52 w-full rounded-button border border-ash bg-paper-soft object-contain" />
            </div>
            <span v-if="turn.role === 'bot' && turn.kiemSoat" class="inline-flex items-center gap-1 text-micro"
              :class="turn.kiemSoat.trangThai === 'hop-le' ? 'text-green' : 'text-amber'">
              <TruyenThongIcon :name="turn.kiemSoat.trangThai === 'hop-le' ? 'shield-check' : 'shield-alert'" size="xs" />
              <span>{{ turn.kiemSoat.trangThai === 'hop-le' ? 'Trả lời tự động · khớp EKG' : 'Trả lời tự động · mẫu an toàn' }}</span>
            </span>
            <div v-if="turn.role === 'bot' && idx === chatHistory.length - 1 && turn.quickReplies?.length"
              class="flex flex-wrap gap-1.5 pt-0.5">
              <button v-for="qr in turn.quickReplies" :key="qr.payload" :id="`tt-qr-${qr.payload}`" type="button" :disabled="chatSending || !!busy"
                class="cursor-pointer rounded-pill border border-blue bg-canvas px-3 py-1 text-micro font-semibold text-blue-deep transition hover:bg-blue-tint disabled:opacity-50"
                @click="handleQuickReply(qr)">
                {{ qr.title }}
              </button>
            </div>
          </div>
          <div v-if="chatSending" class="flex items-start">
            <div class="inline-flex items-center gap-2 rounded-card border border-ash bg-canvas px-3 py-2 text-micro text-fog">
              <TruyenThongIcon name="loader" size="xs" class="animate-spin text-blue" />
              <span>{{ pageName }} đang nhập…</span>
            </div>
          </div>
        </div>

        <div class="flex gap-2">
          <input id="tt-chat-input" :value="chatInput" :class="input" class="min-w-0 flex-1" maxlength="800"
            :disabled="chatSending || !!busy" :placeholder="chatPlaceholder"
            @input="chatInput = ($event.target as HTMLInputElement).value"
            @keydown.enter.prevent="sendTestChat()" />
          <UiButton id="tt-chat-send" variant="primary" :disabled="!chatInput.trim() || chatSending || !!busy"
            @click="sendTestChat()">
            <span class="inline-flex items-center gap-1.5">
              <TruyenThongIcon :name="chatSending ? 'loader' : 'send'" size="sm" :class="chatSending ? 'animate-spin' : ''" />
              <span>Gửi</span>
            </span>
          </UiButton>
        </div>

        <UiAlert v-if="chatError" tone="error">{{ chatError }}</UiAlert>

        <section v-if="latestLead" id="tt-lead-created" class="flex flex-col gap-2 rounded-card border border-blue bg-blue-tint p-3.5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2 text-blue-deep">
              <TruyenThongIcon name="check-circle" size="sm" class="text-green" />
              <p class="text-small font-semibold">
                {{ latestLead.daTaoMoiLead ? `Đã mở ${t('hoSo')} khách mới` : 'Đã ghi nhận trong 24 giờ (chống trùng)' }}
              </p>
            </div>
            <UiBadge tone="good">EKG</UiBadge>
          </div>
          <p class="text-small text-charcoal">
            <strong>{{ latestLead.lead.ho_ten }}</strong> · <span class="tabular-nums">{{ latestLead.lead.sdt }}</span>
            <template v-if="latestLead.lead.san_pham"> · {{ latestLead.lead.san_pham }}</template>
          </p>
          <div class="flex flex-wrap gap-2">
            <UiButton size="sm" variant="primary" @click="sandboxOpen = false; navigate?.('tasks')">Mở {{ T('hopViec') }}</UiButton>
            <UiButton v-if="latestLead.lead.process_instance_id" size="sm" variant="link"
              @click="sandboxOpen = false; navigate?.('track', { id: latestLead.lead.process_instance_id })">
              Tiến độ
            </UiButton>
          </div>
        </section>
      </div>
    </UiDialog>
  </div>
</template>
