<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- AI Marketing Studio: 3 focused tabs (Soạn bài AI 2-col studio, Bài đăng & Khách, Thử chat Bot EKG)
     matching PlacetFlow's Cobalt Slate visual language with Lucide SVG icons, clear EKG grounding, and zero horizontal overflow. -->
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
import LeadFunnelPanel from './LeadFunnelPanel.vue'
import AgentSkillHub from './AgentSkillHub.vue'
import PostDetailDialog from './PostDetailDialog.vue'
import {
  buildTimelineSteps,
  kiemSoatLabel,
  kiemSoatTone,
  nenTangLabel,
  postStatusBadge,
  readAgentStream,
  type BaiTruyenThongItem,
  type BaiTruyenThongRow,
  type BuocAgentMa,
  type CauHinhResponse,
  type KhachFunnelResponse,
  type KhachTuKenhRow,
  type KiemSoatResult,
  type PhuongAnKey,
  type QuickReplyOption,
  type SseBuocEvent,
} from './truyen-thong.ts'

defineProps({
  busy: String,
  roles: { type: Array as PropType<string[]>, default: () => [] },
})

const run = inject(RUN)!
const reload = inject(RELOAD, null)
const navigate = inject(NAVIGATE)!

type StudioTab = 'studio' | 'posts' | 'bot' | 'hub'
type StatusFilter = 'all' | 'da-dang' | 'cho-duyet' | 'nhap'
const activeTab = ref<StudioTab>('studio')
const statusFilter = ref<StatusFilter>('all')

const cfgData = ref<CauHinhResponse | null>(null)
const funnelData = ref<KhachFunnelResponse | null>(null)
const posts = ref<BaiTruyenThongItem[]>([])
const brief = ref('')
const selectedSkillMa = ref('')
const selectedIds = ref<string[]>([])
const running = ref(false)
const streamEvents = ref<SseBuocEvent[]>([])
const streamError = ref('')
const draftPost = ref<BaiTruyenThongRow | null>(null)
const viewingPost = ref<BaiTruyenThongItem | null>(null)
const selectedVariant = ref<PhuongAnKey>('A')
const draftPosterUrl = ref('')
const thumbUrls = ref<Record<string, string>>({})
const submitting = ref(false)
const regenMode = ref<'' | 'caption' | 'anh' | 'ca-hai'>('')
const regenNote = ref('')
const regenError = ref('')
const syncing = ref(false)
const simBusyId = ref('')
const simResult = ref<{ baiBrief: string; message: string; traLoiCongKhai: string; tinRieng: string; kiemSoatOk: boolean } | null>(null)

type ChatTurn = {
  role: 'khach' | 'bot'
  text: string
  kiemSoat?: KiemSoatResult
  quickReplies?: QuickReplyOption[]
  imageUrl?: string
}
const chatPostId = ref('')
const chatInput = ref('')
const chatSending = ref(false)
const chatError = ref('')
const chatHistory = ref<ChatTurn[]>([])
const chatMemory = ref<{ sanPham: string; chiNhanh: string; hoTen: string; sdt: string; soLuot: number } | null>(null)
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
const canRegenerate = computed(() => Boolean(draftPost.value && draftPost.value.trang_thai !== 'da-dang'))
const pageName = computed(() => cfgData.value?.cauHinh.page_name || 'Fanpage chính thức')
const isLiveFb = computed(() => cfgData.value?.cauHinh.che_do === 'facebook')
const selectedItems = computed(() => (cfgData.value?.nguon.items ?? []).filter((it) => selectedIds.value.includes(it.id)))
const chatSampleTen = computed(() => selectedItems.value[0]?.ten || cfgData.value?.nguon.items[0]?.ten || 'dịch vụ nổi bật')

const filteredPosts = computed(() => (
  statusFilter.value === 'all' ? posts.value : posts.value.filter((p) => p.trang_thai === statusFilter.value)
))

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

function revokeThumbs() {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const url of Object.values(thumbUrls.value)) URL.revokeObjectURL(url)
  }
  thumbUrls.value = {}
}

async function loadDraftPoster(baiId: string, version?: string | null) {
  revokePoster()
  try {
    const q = version ? `?v=${encodeURIComponent(version)}` : `?v=${Date.now()}`
    const blob = await api<Blob>(`/truyen-thong/bai/${encodeURIComponent(baiId)}/anh${q}`, { raw: true })
    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      draftPosterUrl.value = URL.createObjectURL(blob)
    }
  } catch {
    draftPosterUrl.value = ''
  }
}

async function loadListThumbs(list: BaiTruyenThongItem[]) {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') return
  const targets = list.filter((p) => p.poster_key && !thumbUrls.value[p.id]).slice(0, 8)
  await Promise.all(targets.map(async (p) => {
    try {
      const blob = await api<Blob>(`/truyen-thong/bai/${encodeURIComponent(p.id)}/anh`, { raw: true })
      if (blob) thumbUrls.value = { ...thumbUrls.value, [p.id]: URL.createObjectURL(blob) }
    } catch { /* keep icon fallback */ }
  }))
}

async function loadAll() {
  const [cfg, list, funnel] = await Promise.all([
    api<CauHinhResponse>('/truyen-thong/cau-hinh'),
    api<BaiTruyenThongItem[]>('/truyen-thong/bai'),
    api<KhachFunnelResponse>('/truyen-thong/khach').catch(() => null),
  ])
  cfgData.value = cfg
  posts.value = list
  if (funnel) funnelData.value = funnel
  if (!selectedSkillMa.value && cfg.skills?.length) {
    selectedSkillMa.value = (cfg.skills.find((s) => s.mac_dinh) ?? cfg.skills[0]).ma
  }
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
  if (activeTab.value === 'posts') void loadListThumbs(list)
}

const refreshData = () => run('Đang tải dữ liệu truyền thông…', loadAll)

watch(activeTab, (tab) => {
  if (tab === 'posts' && posts.value.length) void loadListThumbs(posts.value)
})

function toggleItem(id: string) {
  if (selectedIds.value.includes(id)) {
    selectedIds.value = selectedIds.value.filter((x) => x !== id)
  } else {
    selectedIds.value = [...selectedIds.value, id]
  }
}

function fillBriefFromSelection() {
  const picked = selectedItems.value
  if (!picked.length) return
  const names = picked.map((i) => i.ten).join(' và ')
  const promo = picked[0].uuDai ? ` kèm ưu đãi ${picked[0].uuDai}` : ''
  const loc = picked[0].chiNhanh ? ` tại ${picked[0].chiNhanh}` : ''
  brief.value = `Viết bài giới thiệu ${names}${promo}${loc}, mời khách bình luận hoặc nhắn tin tư vấn`
}

function usePreset(text: string) {
  brief.value = text
}

async function quickStartDemo() {
  const first = cfgData.value?.cauHinh.brief_mau?.[0]
  if (first) brief.value = first
  else fillBriefFromSelection()
  if (!brief.value.trim()) brief.value = `Giới thiệu ${chatSampleTen.value} kèm ưu đãi tháng này`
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
        skillMa: selectedSkillMa.value || undefined,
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

async function regenerateDraft(mode: 'caption' | 'anh' | 'ca-hai') {
  if (!draftPost.value || regenMode.value || running.value) return
  regenMode.value = mode
  regenError.value = ''
  const targetId = draftPost.value.id
  try {
    const res = await api<{ bai: BaiTruyenThongRow }>(
      `/truyen-thong/bai/${encodeURIComponent(targetId)}/sua-ai`,
      { method: 'POST', body: { mucTieu: mode, gopY: regenNote.value.trim() || undefined } },
    )
    draftPost.value = res.bai
    if (mode !== 'caption' && res.bai.poster_key) {
      await loadDraftPoster(res.bai.id, res.bai.poster_key)
      if (thumbUrls.value[targetId]) {
        if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
          URL.revokeObjectURL(thumbUrls.value[targetId])
        }
        const nextThumbs = { ...thumbUrls.value }
        delete nextThumbs[targetId]
        thumbUrls.value = nextThumbs
      }
    }
    regenNote.value = ''
    const label = mode === 'caption'
      ? 'AI đã tạo lại caption A/B mới'
      : mode === 'anh'
        ? 'AI đã tạo lại poster mới'
        : 'AI đã tạo lại cả caption và poster mới'
    toast({ title: label })
    await loadAll()
  } catch (e) {
    regenError.value = (e as Error)?.message || 'Chưa tạo lại được lúc này, vui lòng thử lại.'
  } finally {
    regenMode.value = ''
  }
}

async function openDraft(post: BaiTruyenThongItem) {
  draftPost.value = post
  selectedVariant.value = post.phuong_an_chon === 'B' ? 'B' : 'A'
  regenError.value = ''
  activeTab.value = 'studio'
  if (post.poster_key) await loadDraftPoster(post.id, post.poster_key)
  else revokePoster()
  globalThis.window?.scrollTo?.({ top: 0, behavior: 'smooth' })
}

function openPostDetail(post: BaiTruyenThongItem) {
  viewingPost.value = post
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

function launchRemarketingCampaign(sanPhamTen: string) {
  const match = (cfgData.value?.nguon.items ?? []).find((it) => it.ten.toLowerCase().includes(sanPhamTen.toLowerCase()))
  if (match) selectedIds.value = [match.id]
  const promo = match?.uuDai ? ` kèm ưu đãi ${match.uuDai}` : ''
  brief.value = `Chiến dịch tái tiếp thị cho nhóm khách đang quan tâm ${sanPhamTen}${promo}, mời đăng ký giữ chỗ trong tuần này`
  activeTab.value = 'studio'
  toast({ title: `Đã điền sẵn brief chiến dịch cho ${sanPhamTen}` })
}

async function handleQuickReply(qr: QuickReplyOption) {
  if (qr.payload === 'QR_FILL_FORM') {
    chatInput.value = qr.prompt || 'Nguyễn Minh Anh - 0912345678 - Quận 1'
    globalThis.document?.getElementById?.('tt-chat-input')?.focus?.()
    return
  }
  await sendTestChat(qr.prompt || qr.title)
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
      quickReplies?: QuickReplyOption[]
      boNho?: { sanPham: string; chiNhanh: string; hoTen: string; sdt: string; soLuot: number }
      anhBaiId?: string | null
    }>('/truyen-thong/chat-thu', {
      method: 'POST',
      body: { baiId: chatPostId.value || undefined, message: text },
    })
    let imageUrl: string | undefined
    if (res.anhBaiId && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      try {
        const blob = await api<Blob>(`/truyen-thong/bai/${encodeURIComponent(res.anhBaiId)}/anh`, { raw: true })
        if (blob) imageUrl = URL.createObjectURL(blob)
      } catch { /* poster preview optional */ }
    }
    chatHistory.value = [...chatHistory.value, {
      role: 'bot',
      text: res.traLoi,
      kiemSoat: res.kiemSoat,
      quickReplies: res.quickReplies ?? [],
      imageUrl,
    }]
    if (res.boNho) chatMemory.value = res.boNho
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
  revokeThumbs()
})
</script>

<template>
  <div class="flex flex-col gap-4">
    <!-- Top Studio Bar: Segmented Tabs + Real AI/Channel Status -->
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
        <button id="tt-tab-hub" type="button" role="tab" :aria-selected="activeTab === 'hub'"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-button px-3 py-1.5 text-small font-semibold transition"
          :class="activeTab === 'hub' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
          @click="activeTab = 'hub'">
          <TruyenThongIcon name="shield-check" size="sm" />
          <span>Quản trị AI &amp; Skill</span>
        </button>
      </div>

      <div v-if="cfgData" class="flex flex-wrap items-center gap-2">
        <span class="inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-1 text-micro font-medium"
          :class="cfgData.coGeminiKey ? 'border-green-tint bg-green-tint text-green' : 'border-ash bg-canvas text-fog'"
          :title="cfgData.coGeminiKey ? 'Đang dùng Gemini AI soạn bài & vẽ ảnh poster' : 'Thêm GEMINI_API_KEY vào .env để AI viết bài & vẽ poster thật'">
          <TruyenThongIcon name="sparkles" size="xs" />
          <span>{{ cfgData.coGeminiKey ? 'Gemini AI' : 'Mẫu dự phòng' }}</span>
        </span>
        <component :is="cfgData.coQuyenCauHinh ? 'button' : 'span'" :type="cfgData.coQuyenCauHinh ? 'button' : undefined"
          class="inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-1 text-micro font-semibold transition"
          :class="[
            isLiveFb ? 'border-green-tint bg-green-tint text-green' : 'border-amber-tint bg-amber-tint text-amber',
            cfgData.coQuyenCauHinh && 'cursor-pointer hover:opacity-85',
          ]"
          :title="cfgData.coQuyenCauHinh ? 'Mở Cài đặt để chuyển chế độ Facebook / Sandbox' : undefined"
          @click="cfgData.coQuyenCauHinh && navigate('settings')">
          <TruyenThongIcon :name="isLiveFb ? 'globe' : 'flask'" size="xs" />
          <span>{{ isLiveFb ? 'Facebook thật' : 'Sandbox' }}</span>
        </component>
      </div>
    </div>

    <UiAlert v-if="streamError" tone="error">{{ streamError }}</UiAlert>

    <!-- TAB 1: 2-Column AI Studio Workbench -->
    <div v-show="activeTab === 'studio'" class="grid items-start gap-4 lg:grid-cols-12">
      <!-- Left column: Brief composer + Interactive EKG Grounding + Compact 6-step Agent Stepper -->
      <div class="flex flex-col gap-4 lg:col-span-5">
        <section class="flex flex-col gap-3.5 p-4" :class="card">
          <div class="flex items-center gap-2">
            <span class="flex size-8 items-center justify-center rounded-button bg-blue-tint text-blue">
              <TruyenThongIcon name="wand" size="sm" />
            </span>
            <div>
              <h2 class="text-title font-semibold text-charcoal">Yêu cầu bài viết</h2>
              <p class="text-micro text-fog">Chọn mục EKG bên dưới để AI bám đúng giá &amp; ưu đãi</p>
            </div>
          </div>

          <!-- Platform AI Skill selector -->
          <div v-if="cfgData?.skills?.length" class="flex flex-wrap items-center gap-1.5">
            <span class="text-micro font-medium text-fog">Skill:</span>
            <button v-for="sk in cfgData.skills" :key="sk.ma" type="button" :disabled="running || !!busy"
              class="inline-flex cursor-pointer items-center gap-1 rounded-pill border px-2.5 py-0.5 text-micro font-semibold transition"
              :class="selectedSkillMa === sk.ma ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
              :title="sk.mo_ta || sk.huong_dan_ai"
              @click="selectedSkillMa = sk.ma">
              <span>{{ nenTangLabel(sk.nen_tang) }}</span>
              <span class="font-normal opacity-80">· {{ sk.ten.split('·').pop()?.trim() || sk.ma }}</span>
            </button>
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

          <!-- Interactive EKG catalog selector with visible details & 1-click brief fill -->
          <div v-if="cfgData?.nguon.items.length" class="flex flex-col gap-2 border-t border-ash pt-3">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-micro font-semibold text-steel">
                <TruyenThongIcon name="database" size="xs" class="text-blue" />
                <span>Dữ liệu EKG bám sát ({{ selectedIds.length }}/{{ cfgData.nguon.items.length }})</span>
              </span>
              <button v-if="selectedItems.length" type="button" :disabled="running || !!busy"
                class="cursor-pointer text-micro font-semibold text-blue hover:underline disabled:opacity-50"
                @click="fillBriefFromSelection">
                Điền brief theo mục chọn
              </button>
            </div>

            <div class="flex flex-col gap-1.5">
              <button v-for="item in cfgData.nguon.items" :key="item.id" type="button" :disabled="running || !!busy"
                class="flex cursor-pointer items-start gap-2.5 rounded-button border px-3 py-2 text-left transition"
                :class="selectedIds.includes(item.id) ? 'border-blue bg-blue-tint' : 'border-ash bg-canvas hover:bg-paper-soft'"
                @click="toggleItem(item.id)">
                <span class="mt-0.5 flex size-4.5 shrink-0 items-center justify-center rounded-input border transition"
                  :class="selectedIds.includes(item.id) ? 'border-blue bg-blue text-canvas' : 'border-smoke bg-canvas text-transparent'">
                  <TruyenThongIcon name="check" size="xs" />
                </span>
                <div class="min-w-0 flex-1">
                  <div class="flex items-baseline justify-between gap-2">
                    <span class="text-small font-semibold" :class="selectedIds.includes(item.id) ? 'text-blue-deep' : 'text-charcoal'">
                      {{ item.ten }}
                    </span>
                    <span v-if="item.giaHienThi" class="shrink-0 text-small font-bold tabular-nums"
                      :class="selectedIds.includes(item.id) ? 'text-blue-deep' : 'text-steel'">
                      {{ item.giaHienThi }}
                    </span>
                  </div>
                  <p v-if="item.uuDai || item.chiNhanh" class="mt-0.5 text-micro text-fog">
                    {{ [item.uuDai, item.chiNhanh].filter(Boolean).join(' · ') }}
                  </p>
                </div>
              </button>
            </div>

            <!-- Selected EKG truth summary so user sees immediately what AI will lock onto -->
            <div v-if="selectedItems.length" class="rounded-button border border-ash bg-paper-soft px-3 py-2 text-micro text-steel">
              <p class="font-semibold text-charcoal">Số liệu đã khóa đối chiếu:</p>
              <ul class="mt-1 flex flex-col gap-0.5">
                <li v-for="it in selectedItems" :key="it.id">
                  <strong>{{ it.ten }}</strong>
                  <template v-if="it.giaHienThi"> · {{ it.giaHienThi }}</template>
                  <template v-if="it.hotline"> · Hotline {{ it.hotline }}</template>
                  <template v-if="it.moTa"> · {{ it.moTa }}</template>
                </li>
              </ul>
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
                  <span>{{ draftPost.poster_nguon === 'ai' ? 'Ảnh vẽ bởi Gemini Image AI' : 'Banner dự phòng (SVG → PNG)' }}</span>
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

          <!-- Inline AI Regenerate Bar (caption / poster / both) -->
          <section v-if="canRegenerate" id="tt-regen-bar"
            class="flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-3"
            aria-label="Tạo lại caption hoặc ảnh bằng AI">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-small font-semibold text-charcoal">
                <TruyenThongIcon name="wand" size="sm" class="text-blue" />
                <span>Chưa ưng ý? Tạo lại ngay</span>
              </span>
              <div class="flex flex-wrap items-center gap-1.5">
                <UiButton id="tt-regen-caption" size="sm" :disabled="!!regenMode || running || !!busy"
                  @click="regenerateDraft('caption')">
                  <span class="inline-flex items-center gap-1.5">
                    <TruyenThongIcon :name="regenMode === 'caption' ? 'loader' : 'pen-line'" size="xs"
                      :class="regenMode === 'caption' ? 'animate-spin' : ''" />
                    <span>{{ regenMode === 'caption' ? 'Đang viết…' : 'Tạo lại caption' }}</span>
                  </span>
                </UiButton>
                <UiButton id="tt-regen-poster" size="sm" :disabled="!!regenMode || running || !!busy"
                  @click="regenerateDraft('anh')">
                  <span class="inline-flex items-center gap-1.5">
                    <TruyenThongIcon :name="regenMode === 'anh' ? 'loader' : 'image'" size="xs"
                      :class="regenMode === 'anh' ? 'animate-spin' : ''" />
                    <span>{{ regenMode === 'anh' ? 'Đang vẽ…' : 'Tạo lại ảnh' }}</span>
                  </span>
                </UiButton>
                <UiButton id="tt-regen-both" size="sm" :disabled="!!regenMode || running || !!busy"
                  @click="regenerateDraft('ca-hai')">
                  <span class="inline-flex items-center gap-1.5">
                    <TruyenThongIcon :name="regenMode === 'ca-hai' ? 'loader' : 'refresh-cw'" size="xs"
                      :class="regenMode === 'ca-hai' ? 'animate-spin' : ''" />
                    <span>{{ regenMode === 'ca-hai' ? 'Đang làm mới…' : 'Tạo lại cả 2' }}</span>
                  </span>
                </UiButton>
              </div>
            </div>
            <input id="tt-regen-note" v-model="regenNote" type="text" maxlength="500" :class="input"
              :disabled="!!regenMode || running || !!busy"
              placeholder="Ghi chú tùy chọn (vd: ngắn gọn hơn, giọng trẻ trung, đổi tông xanh ngọc…) — bỏ trống để AI tự đổi mới" />
            <UiAlert v-if="regenError" tone="error">{{ regenError }}</UiAlert>
          </section>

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
                  <span>Xem tiến độ</span>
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
            <p class="text-small text-fog">Chọn mục EKG và nhập 1 dòng yêu cầu bên trái để AI soạn bài và vẽ poster.</p>
          </div>
          <UiButton v-if="cfgData?.cauHinh.brief_mau?.length || selectedItems.length" size="sm" variant="primary"
            :disabled="running || !!busy" @click="quickStartDemo">
            <span class="inline-flex items-center gap-1.5">
              <TruyenThongIcon name="wand" size="sm" />
              <span>Chạy thử mẫu nhanh</span>
            </span>
          </UiButton>
        </div>
      </section>
    </div>

    <!-- TAB 2: Published Posts, Interactions & Lead Tracking (Zero horizontal overflow) -->
    <div v-show="activeTab === 'posts'" class="flex flex-col gap-4">
      <div class="grid gap-3 sm:grid-cols-3">
        <UiStatCard label="Bài đã duyệt đăng" :value="publishedCount" tone="green" icon="check" />
        <UiStatCard label="Tương tác Facebook" :value="totalInteractions" tone="blue" icon="activity" />
        <UiStatCard label="Khách từ kênh" :value="totalLeads" tone="amber" icon="inbox" />
      </div>

      <section class="flex flex-col gap-3.5 p-4" :class="card">
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-1.5">
            <button v-for="f in ([
              { id: 'all', label: 'Tất cả' },
              { id: 'da-dang', label: 'Đã đăng' },
              { id: 'cho-duyet', label: 'Chờ duyệt' },
              { id: 'nhap', label: 'Bản thảo' },
            ] as const)" :key="f.id" type="button"
              class="cursor-pointer rounded-pill border px-2.5 py-1 text-micro font-semibold transition"
              :class="statusFilter === f.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
              @click="statusFilter = f.id">
              {{ f.label }}
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <UiButton v-if="isLiveFb" id="tt-sync-now" size="sm" variant="primary" :disabled="syncing || !!busy" @click="syncNow">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon name="refresh-cw" size="sm" :class="syncing ? 'animate-spin' : ''" />
                <span>{{ syncing ? 'Đang đồng bộ…' : 'Đồng bộ Facebook' }}</span>
              </span>
            </UiButton>
            <UiButton v-else-if="cfgData?.coQuyenCauHinh" size="sm" @click="navigate('settings')">
              <span class="inline-flex items-center gap-1.5">
                <TruyenThongIcon name="globe" size="xs" />
                <span>Kết nối Facebook thật</span>
              </span>
            </UiButton>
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

        <p v-if="!filteredPosts.length" class="py-8 text-center text-small text-fog">
          Chưa có bài viết nào trong mục này.
        </p>

        <!-- Responsive zero-overflow post rows with real poster thumbnails -->
        <ul v-else class="flex flex-col divide-y divide-ash">
          <li v-for="post in filteredPosts" :key="post.id"
            class="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
            <div class="flex min-w-0 flex-1 items-center gap-3">
              <button type="button" class="shrink-0 cursor-pointer" :title="`Xem chi tiết: ${post.brief}`" @click="openPostDetail(post)">
                <img v-if="thumbUrls[post.id]" :src="thumbUrls[post.id]" :alt="post.brief"
                  class="size-11 rounded-button border border-ash object-cover" />
                <span v-else class="flex size-11 items-center justify-center rounded-button border border-ash bg-paper-soft text-fog">
                  <TruyenThongIcon :name="post.poster_key ? 'image' : 'file-check'" size="sm" />
                </span>
              </button>
              <div class="min-w-0 flex-1">
                <button type="button" class="block max-w-full cursor-pointer truncate text-left text-body font-medium text-charcoal hover:text-blue hover:underline"
                  :title="post.brief" @click="openPostDetail(post)">
                  {{ post.brief }}
                </button>
                <div class="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-micro text-fog">
                  <UiBadge :tone="postStatusBadge(post.trang_thai).tone">{{ postStatusBadge(post.trang_thai).label }}</UiBadge>
                  <span>Bản {{ post.phuong_an_chon }}</span>
                  <span class="tabular-nums">{{ dateTime(post.dang_luc || post.tao_luc) }}</span>
                  <a v-if="post.hop_den_seq" :href="routeOf('hopDenChiTiet', { seq: post.hop_den_seq })"
                    class="inline-flex items-center gap-1 font-semibold text-blue hover:underline">
                    <TruyenThongIcon name="shield-check" size="xs" />
                    <span>Hộp đen #{{ post.hop_den_seq }}</span>
                  </a>
                </div>
              </div>
            </div>

            <div class="flex shrink-0 flex-wrap items-center gap-3">
              <div class="inline-flex items-center gap-2.5 text-small tabular-nums text-steel">
                <span class="inline-flex items-center gap-1" title="Bình luận">
                  <TruyenThongIcon name="message-circle" size="xs" class="text-fog" />{{ post.soBinhLuan }}
                </span>
                <span class="inline-flex items-center gap-1" title="Tin nhắn Messenger">
                  <TruyenThongIcon name="messages-square" size="xs" class="text-fog" />{{ post.soTinNhan }}
                </span>
                <span class="inline-flex items-center gap-1 font-semibold text-blue-deep" title="Khách tạo mới">
                  <TruyenThongIcon name="user-plus" size="xs" />{{ post.soKhach }}
                </span>
              </div>

              <div class="flex items-center gap-1.5">
                <UiButton size="sm" @click="openPostDetail(post)">
                  <span class="inline-flex items-center gap-1"><TruyenThongIcon name="eye" size="xs" />Xem</span>
                </UiButton>
                <UiButton v-if="post.trang_thai === 'nhap'" size="sm" variant="primary" :disabled="submitting || !!busy"
                  @click="submitForApproval(post.id, post.phuong_an_chon)">
                  <span class="inline-flex items-center gap-1"><TruyenThongIcon name="send" size="xs" />Gửi duyệt</span>
                </UiButton>
                <UiButton v-if="post.trang_thai === 'da-dang' && !isLiveFb" size="sm" :disabled="simBusyId === post.id || !!busy"
                  title="Thử kịch bản khách bình luận hỏi giá (ẩn giá công khai + nhắn riêng EKG)"
                  @click="simulateComment(post)">
                  <span class="inline-flex items-center gap-1">
                    <TruyenThongIcon name="message-circle" size="xs" />
                    <span>{{ simBusyId === post.id ? 'Đang thử…' : 'Thử bình luận' }}</span>
                  </span>
                </UiButton>
                <UiButton v-if="post.process_instance_id" size="sm" variant="link"
                  @click="navigate('track', { id: post.process_instance_id })">
                  Tiến độ
                </UiButton>
              </div>
            </div>
          </li>
        </ul>
      </section>

      <LeadFunnelPanel :funnel="funnelData" :consultants="cfgData?.cauHinh.danh_sach_tu_van ?? []" :busy="busy"
        @refresh="loadAll" @launch-campaign="launchRemarketingCampaign" @track="(pid) => navigate('track', { id: pid })" />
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
            <div>
              <h2 class="text-title font-semibold text-charcoal">Giả lập khách nhắn tin</h2>
              <p class="text-micro text-fog">Thử hỏi giá hoặc gửi SĐT để xem bot tự mở {{ t('hoSo') }}</p>
            </div>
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

        <!-- Conversation Memory Indicator -->
        <section v-if="chatMemory" class="flex flex-col gap-1.5 rounded-card border border-ash bg-paper-soft p-3.5 text-small">
          <div class="flex items-center justify-between gap-2">
            <span class="inline-flex items-center gap-1.5 font-semibold text-charcoal">
              <TruyenThongIcon name="database" size="xs" class="text-blue" />
              <span>Bộ nhớ hội thoại ({{ chatMemory.soLuot }} lượt)</span>
            </span>
            <UiBadge tone="good">Đang nhớ</UiBadge>
          </div>
          <p v-if="chatMemory.sanPham" class="text-micro text-steel">Quan tâm: <strong>{{ chatMemory.sanPham }}</strong></p>
          <p v-if="chatMemory.chiNhanh" class="text-micro text-steel">Chi nhánh: <strong>{{ chatMemory.chiNhanh }}</strong></p>
          <p v-if="chatMemory.sdt" class="text-micro text-blue-deep">SĐT đã lưu: <strong class="tabular-nums">{{ chatMemory.sdt }}</strong></p>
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
              Xem tiến độ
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
          <div v-for="(turn, idx) in chatHistory" :key="idx" class="flex flex-col gap-1.5"
            :class="turn.role === 'khach' ? 'items-end' : 'items-start'">
            <div class="max-w-lg rounded-card px-3.5 py-2.5 text-small"
              :class="turn.role === 'khach' ? 'bg-blue text-canvas' : 'border border-ash bg-canvas text-charcoal'">
              <p class="whitespace-pre-line wrap-anywhere">{{ turn.text }}</p>
              <img v-if="turn.imageUrl" :src="turn.imageUrl" alt="Poster tư vấn đính kèm"
                class="mt-2 max-h-56 w-full rounded-button border border-ash object-contain bg-paper-soft" />
            </div>
            <span v-if="turn.role === 'bot' && turn.kiemSoat" class="inline-flex items-center gap-1 text-micro"
              :class="turn.kiemSoat.trangThai === 'hop-le' ? 'text-green' : 'text-amber'">
              <TruyenThongIcon :name="turn.kiemSoat.trangThai === 'hop-le' ? 'shield-check' : 'shield-alert'" size="xs" />
              <span>{{ turn.kiemSoat.trangThai === 'hop-le' ? 'Khớp số liệu EKG' : 'Dùng mẫu an toàn EKG' }}</span>
            </span>
            <!-- Contextual Quick Reply Bubbles on latest bot turn -->
            <div v-if="turn.role === 'bot' && idx === chatHistory.length - 1 && turn.quickReplies?.length"
              class="flex flex-wrap gap-1.5 pt-0.5">
              <button v-for="qr in turn.quickReplies" :key="qr.payload" type="button" :disabled="chatSending || !!busy"
                class="cursor-pointer rounded-pill border border-blue bg-canvas px-3 py-1 text-micro font-semibold text-blue-deep transition hover:bg-blue-tint disabled:opacity-50"
                @click="handleQuickReply(qr)">
                {{ qr.title }}
              </button>
            </div>
          </div>
          <!-- Live typing indicator -->
          <div v-if="chatSending" class="flex items-start">
            <div class="inline-flex items-center gap-2 rounded-card border border-ash bg-canvas px-3.5 py-2 text-micro text-fog">
              <TruyenThongIcon name="loader" size="xs" class="animate-spin text-blue" />
              <span>{{ pageName }} đang nhập…</span>
            </div>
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

    <!-- TAB 4: AI Agent, Messenger Bot Controls & Platform Skill Library -->
    <div v-show="activeTab === 'hub'">
      <AgentSkillHub :cfg-data="cfgData" :busy="busy" @refresh="loadAll" />
    </div>

    <!-- Rich Post Detail Modal -->
    <PostDetailDialog :post="viewingPost" :page-name="pageName" @close="viewingPost = null"
      @edit-in-studio="openDraft" @track="(pid) => navigate('track', { id: pid })" @updated="loadAll" />
  </div>
</template>
