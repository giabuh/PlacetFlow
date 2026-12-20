<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Right-hand detail panel for KenhKhachHang: read-only conversation preview or post monitor/details. -->
<script setup lang="ts">
import { ref, computed, watch, nextTick, onBeforeUnmount, type PropType } from 'vue'
import { api, kc, type ApiOptions } from '../../core/api.ts'
import { dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { initials } from '../../layout/nav.ts'
import { card } from '../../ui/classes.ts'
import { toast } from '../../ui/toast.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import MediaAlbumGrid from './MediaAlbumGrid.vue'
import VideoAutoZoomPlayer from './VideoAutoZoomPlayer.vue'
import {
  choBaoLau,
  kiemSoatLabel,
  kiemSoatTone,
  nextRovingIndex,
  posterSourceCaption,
  postStatusBadge,
  type BaiTruyenThongItem,
  type BaiTruyenThongRow,
  type ChamSocBuocRow,
  type ChiTietBaiResponse,
  type ChiTietHoiThoai,
  type HoiThoaiListRow,
  type KhachTuKenhRow,
  type PhuongAnKey,
  type ThongKeFb,
  type TuongTacFbRow,
  type TuVanOption,
} from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({
  mode: { type: String as PropType<'hoi-thoai' | 'bai-dang'>, required: true },
  senderId: { type: String, default: '' },
  previewRow: { type: Object as PropType<HoiThoaiListRow | null>, default: null },
  post: { type: Object as PropType<BaiTruyenThongItem | null>, default: null },
  pageName: { type: String, default: 'Fanpage chính thức' },
  laQuanLy: { type: Boolean, default: false },
  toi: { type: String, default: '' },
  consultants: { type: Array as PropType<TuVanOption[]>, default: () => [] },
  claiming: { type: Boolean, default: false },
  reassigning: { type: Boolean, default: false },
  refreshTick: { type: Number, default: 0 },
  callApi: { type: Function as PropType<CallApi>, default: api },
})

const emit = defineEmits<{
  close: []
  claim: [row: HoiThoaiListRow]
  'open-task': [taskId: string]
  reassign: [payload: { senderId: string; toUser: string }]
  'open-conversation': [senderId: string]
  'edit-in-studio': [post: BaiTruyenThongItem]
  track: [pid: string]
  'post-updated': []
  'nurture-updated': []
}>()

// Conversation mode state
const convDetail = ref<ChiTietHoiThoai | null>(null)
const convLoading = ref(false)
const convError = ref('')
const convChatRef = ref<HTMLElement | null>(null)
const nurtureOpen = ref(false)
const nurtureAction = ref<{ sid: string; kind: 'run' | 'stop'; id: number } | null>(null)
let nurtureActionSeq = 0
let convSeq = 0

const NURTURE_STATUS: Record<string, { label: string; tone: 'good' | 'current' | 'wait' | 'neutral' | 'bad' }> = {
  'da-gui': { label: 'Đã gửi', tone: 'good' },
  cho: { label: 'Đang chờ', tone: 'current' },
  'tam-dung': { label: 'Tạm dừng', tone: 'wait' },
  'bo-qua': { label: 'Đã dừng', tone: 'neutral' },
  loi: { label: 'Lỗi', tone: 'bad' },
  viec: { label: 'Đã chuyển việc', tone: 'wait' },
}

// Post mode state
const freshPost = ref<BaiTruyenThongRow | null>(null)
const thongKe = ref<ThongKeFb>({ luotThich: 0, luotBinhLuan: 0, luotChiaSe: 0, nguon: 'sandbox' })
const tuongTac = ref<TuongTacFbRow[]>([])
const postKhach = ref<KhachTuKenhRow[]>([])
const postTab = ref<'comments' | 'messages'>('comments')
const draftVariant = ref<PhuongAnKey>('A')
const posterUrl = ref('')
const postLoading = ref(false)
const postError = ref('')
const togglingBot = ref(false)
const postBodyRef = ref<HTMLElement | null>(null)
let postSeq = 0
let unmounted = false

function scrollConvToBottom() {
  void nextTick(() => {
    const el = convChatRef.value
    if (el && 'scrollTop' in el) el.scrollTop = el.scrollHeight
  })
}

function resetPostScroll() {
  void nextTick(() => {
    const el = postBodyRef.value
    if (el && 'scrollTop' in el) el.scrollTop = 0
  })
}

const consultantMap = computed(() => {
  const m = new Map<string, string>()
  for (const c of props.consultants) m.set(c.username, c.label)
  return m
})

const displayHolder = (u: string): string => consultantMap.value.get(u.trim()) || u.trim()

// Conversation computed
const convRow = computed<HoiThoaiListRow | null>(() => convDetail.value?.row ?? props.previewRow ?? null)
const effectiveLaQuanLy = computed(() => Boolean(props.laQuanLy || convDetail.value?.laQuanLy))
const effectiveToi = computed(() => {
  const tokenUser = (kc as { tokenParsed?: { preferred_username?: string } } | null)?.tokenParsed?.preferred_username
  return (props.toi || convDetail.value?.toi || tokenUser || '').trim()
})
const heldByOther = computed(() => {
  const holder = (convRow.value?.nguoiGiu ?? '').trim()
  if (!holder || effectiveLaQuanLy.value) return false
  return !effectiveToi.value || holder !== effectiveToi.value
})
const currentSid = computed(() => (props.senderId || convRow.value?.senderId || '').trim())
const isNurtureRunning = computed(() =>
  Boolean(currentSid.value && nurtureAction.value?.sid === currentSid.value && nurtureAction.value.kind === 'run'),
)
const isNurtureStopping = computed(() =>
  Boolean(currentSid.value && nurtureAction.value?.sid === currentSid.value && nurtureAction.value.kind === 'stop'),
)
const isNurtureBusy = computed(() => isNurtureRunning.value || isNurtureStopping.value)
const convMessages = computed(() => convDetail.value?.messages ?? [])
const convLich = computed(() => convDetail.value?.lich ?? [])
const pendingNurtureCount = computed(() =>
  convLich.value.filter((s) => s.trang_thai === 'cho' || s.trang_thai === 'tam-dung').length,
)
const showWhyBanner = computed(() => {
  const reason = convRow.value?.lyDo ?? ''
  return Boolean(reason) && !reason.startsWith('Bước tiếp:') && !reason.startsWith('Tạm dừng:')
})
const convSubtitle = computed(() => {
  const r = convRow.value
  if (!r) return ''
  const parts = [
    r.sanPham,
    r.chiNhanh && r.chiNhanh !== 'Chưa rõ' ? r.chiNhanh : '',
    convDetail.value?.khach?.che_do === 'facebook' ? 'Facebook' : 'Messenger',
  ].filter(Boolean)
  return parts.join(' · ')
})
const whyBlocked = computed(() => /quy chế|chặn|vượt/i.test(convRow.value?.lyDo || ''))

function isBlockedMessage(m: TuongTacFbRow): boolean {
  return m.chieu === 'ra' && (!m.kiem_soat_ok || Boolean(m.canh_bao?.length))
}

function isStaffMessage(m: TuongTacFbRow): boolean {
  return m.chieu === 'ra' && !isBlockedMessage(m) && /Tư vấn viên|Nhân viên/i.test(m.sender_name || '')
}

function autoReplySender(m: TuongTacFbRow): string {
  return /Chăm sóc tự động/i.test(m.sender_name || '') ? 'Chăm sóc tự động' : 'Trả lời tự động'
}

// Post computed
const currentPost = computed<BaiTruyenThongRow | null>(() => freshPost.value ?? props.post ?? null)
const isPublished = computed(() => currentPost.value?.trang_thai === 'da-dang')
const postBotOn = computed(() => currentPost.value?.bot_hoat_dong !== false)
const shownVariant = computed<PhuongAnKey>(() => {
  if (isPublished.value) return currentPost.value?.phuong_an_chon === 'B' ? 'B' : 'A'
  return draftVariant.value
})
const postCaptionText = computed(() => (
  shownVariant.value === 'B' ? currentPost.value?.ban_b ?? '' : currentPost.value?.ban_a ?? ''
))
const postCheck = computed(() => (
  shownVariant.value === 'B' ? currentPost.value?.kiem_soat?.B : currentPost.value?.kiem_soat?.A
))
const realFbLink = computed(() => {
  const link = currentPost.value?.fb_permalink || ''
  return /^https?:\/\//i.test(link) ? link : ''
})
const commentsList = computed(() => tuongTac.value.filter((t) => t.loai === 'binh-luan'))
const messengerSenders = computed(() => {
  const map = new Map<string, { senderId: string; name: string; count: number; lastText: string; lastAt: string }>()
  for (const row of tuongTac.value) {
    if (row.loai !== 'messenger') continue
    const sid = row.sender_id || ''
    if (!sid || sid.startsWith('manual_')) continue
    const cur = map.get(sid) ?? {
      senderId: sid,
      name: row.chieu === 'vao' && row.sender_name ? row.sender_name : (row.sender_name || 'Khách Messenger'),
      count: 0,
      lastText: row.noi_dung,
      lastAt: row.tao_luc,
    }
    if (row.chieu === 'vao' && row.sender_name) cur.name = row.sender_name
    cur.count++
    if (Date.parse(row.tao_luc) >= Date.parse(cur.lastAt)) {
      cur.lastText = row.noi_dung
      cur.lastAt = row.tao_luc
    }
    map.set(sid, cur)
  }
  return [...map.values()].sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt))
})

function revokePoster() {
  if (posterUrl.value && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(posterUrl.value)
  }
  posterUrl.value = ''
}

async function loadConversation(sid: string, silent = false) {
  if (!sid) {
    convDetail.value = null
    return
  }
  const ticket = ++convSeq
  if (!silent) {
    convLoading.value = true
    convError.value = ''
  }
  try {
    const res = await props.callApi<ChiTietHoiThoai>(`/truyen-thong/hoi-thoai/${encodeURIComponent(sid)}`)
    if (ticket !== convSeq || props.senderId !== sid || unmounted) return
    convDetail.value = res
    if (!silent) {
      convError.value = ''
      const pending = (res?.lich ?? []).filter((s) => s.trang_thai === 'cho' || s.trang_thai === 'tam-dung').length
      nurtureOpen.value = pending > 0 && !res?.row?.taskId
    }
  } catch (e) {
    if (ticket === convSeq && props.senderId === sid && !unmounted && !silent) {
      convError.value = (e as Error)?.message || 'Chưa tải được nội dung cuộc hội thoại.'
    }
  } finally {
    if (ticket === convSeq && !unmounted && !silent) convLoading.value = false
  }
}

async function runNextNurtureStep() {
  const sid = currentSid.value
  if (!sid || isNurtureBusy.value || convRow.value?.nguoiGiu) return
  const actionId = ++nurtureActionSeq
  nurtureAction.value = { sid, kind: 'run', id: actionId }
  convError.value = ''
  try {
    const res = await props.callApi<{
      ok?: boolean
      buoc?: number
      tieuDe?: string
      quyetDinh?: string
      ketQua?: string
      lich?: ChamSocBuocRow[]
    }>(`/truyen-thong/hoi-thoai/${encodeURIComponent(sid)}/cham-soc/chay-ngay`, {
      method: 'POST',
      body: {},
    })
    const stepLabel = res?.tieuDe ? ` (${res.tieuDe})` : ''
    const qd = res?.quyetDinh
    if (qd === 'loi') {
      const errMsg = res?.ketQua || `Lỗi khi chạy bước chăm sóc${stepLabel}`
      if (props.senderId === sid) convError.value = errMsg
      toast({ title: `Chạy bước chăm sóc thất bại${stepLabel}`, message: res?.ketQua || undefined, tone: 'bad' })
    } else if (qd === 'hoan') {
      toast({ title: `Tạm hoãn bước chăm sóc${stepLabel}`, message: res?.ketQua || undefined, tone: 'info' })
    } else if (qd === 'tam-dung') {
      toast({ title: `Đã tạm dừng bước chăm sóc${stepLabel}`, message: res?.ketQua || undefined, tone: 'info' })
    } else if (qd === 'lap-ho-so-goi' || qd === 'goi-dien') {
      toast({
        title: `Đã chuyển bước gọi điện cho tư vấn viên${stepLabel}`,
        message: res?.ketQua && res.ketQua !== 'lap-ho-so' ? res.ketQua : undefined,
        tone: 'good',
      })
    } else if (qd === 'bo-qua') {
      toast({ title: `Bước chăm sóc đã bỏ qua${stepLabel}`, message: res?.ketQua || undefined, tone: 'info' })
    } else {
      toast({
        title: `Đã chạy bước chăm sóc${stepLabel}`,
        message: res?.ketQua && res.ketQua !== 'lap-ho-so' ? res.ketQua : undefined,
        tone: 'good',
      })
    }
    if (props.senderId === sid) {
      if (Array.isArray(res?.lich) && convDetail.value) {
        convDetail.value = { ...convDetail.value, lich: res.lich }
      }
      await loadConversation(sid, true)
      if (qd === 'loi' && props.senderId === sid) {
        convError.value = res?.ketQua || `Lỗi khi chạy bước chăm sóc${stepLabel}`
      }
    }
    emit('nurture-updated')
  } catch (e) {
    const msg = (e as Error)?.message || 'Chưa chạy được bước chăm sóc này.'
    if (props.senderId === sid) convError.value = msg
    toast({ title: msg, tone: 'bad' })
  } finally {
    if (nurtureAction.value?.id === actionId) nurtureAction.value = null
  }
}

async function stopNurture() {
  const sid = currentSid.value
  if (!sid || isNurtureBusy.value || heldByOther.value) return
  const actionId = ++nurtureActionSeq
  nurtureAction.value = { sid, kind: 'stop', id: actionId }
  convError.value = ''
  try {
    const res = await props.callApi<{ ok?: boolean; lich?: ChamSocBuocRow[] }>(
      `/truyen-thong/hoi-thoai/${encodeURIComponent(sid)}/cham-soc/dung`,
      { method: 'POST', body: {} },
    )
    toast({ title: 'Đã dừng lịch chăm sóc tự động' })
    if (props.senderId === sid) {
      if (Array.isArray(res?.lich) && convDetail.value) {
        convDetail.value = { ...convDetail.value, lich: res.lich }
      }
      await loadConversation(sid, true)
    }
    emit('nurture-updated')
  } catch (e) {
    const msg = (e as Error)?.message || 'Chưa dừng được lịch chăm sóc.'
    if (props.senderId === sid) convError.value = msg
    toast({ title: msg, tone: 'bad' })
  } finally {
    if (nurtureAction.value?.id === actionId) nurtureAction.value = null
  }
}

async function loadPostDetail(post: BaiTruyenThongItem | null) {
  revokePoster()
  freshPost.value = null
  tuongTac.value = []
  postKhach.value = []
  postError.value = ''
  if (!post) return
  const ticket = ++postSeq
  draftVariant.value = post.phuong_an_chon === 'B' ? 'B' : 'A'
  postTab.value = 'comments'
  postLoading.value = true
  try {
    const [detailRes, blob] = await Promise.all([
      props.callApi<ChiTietBaiResponse>(`/truyen-thong/bai/${encodeURIComponent(post.id)}/tuong-tac`),
      post.poster_key
        ? props.callApi<Blob>(`/truyen-thong/bai/${encodeURIComponent(post.id)}/anh?v=${encodeURIComponent(post.poster_key)}`, { raw: true }).catch(() => null)
        : Promise.resolve(null),
    ])
    if (ticket !== postSeq || unmounted) return
    freshPost.value = detailRes?.bai ?? null
    thongKe.value = detailRes?.thongKeFb ?? { luotThich: 0, luotBinhLuan: 0, luotChiaSe: 0, nguon: 'sandbox' }
    tuongTac.value = Array.isArray(detailRes?.tuongTac) ? detailRes.tuongTac : []
    postKhach.value = Array.isArray(detailRes?.khach) ? detailRes.khach : []
    if (!unmounted && blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      posterUrl.value = URL.createObjectURL(blob)
    }
  } catch (e) {
    if (ticket === postSeq) {
      postError.value = (e as Error)?.message || 'Chưa tải được chi tiết bài đăng.'
    }
  } finally {
    if (ticket === postSeq) postLoading.value = false
  }
}

async function togglePostAutoReply() {
  if (!currentPost.value || togglingBot.value) return
  togglingBot.value = true
  const next = !postBotOn.value
  try {
    const res = await props.callApi<{ bai: BaiTruyenThongRow }>(
      `/truyen-thong/bai/${encodeURIComponent(currentPost.value.id)}/bot`,
      { method: 'PATCH', body: { botHoatDong: next } },
    )
    freshPost.value = res.bai
    toast({ title: next ? 'Đã bật trả lời tự động cho bài đăng này' : 'Đã tạm dừng trả lời tự động trên bài đăng này' })
    emit('post-updated')
  } catch (e) {
    postError.value = (e as Error)?.message || 'Chưa đổi được trạng thái trả lời tự động.'
  } finally {
    togglingBot.value = false
  }
}

function onReassignChange(ev: Event) {
  const row = convRow.value
  const sel = ev.target as HTMLSelectElement | null
  const toUser = String(sel?.value ?? '').trim()
  if (sel && row) sel.value = row.nguoiGiu
  if (!row || !toUser || toUser === row.nguoiGiu) return
  emit('reassign', { senderId: row.senderId, toUser })
}

const DRAFT_VARIANTS: readonly PhuongAnKey[] = ['A', 'B']
function onDraftVariantKeydown(ev: KeyboardEvent) {
  const nextIdx = nextRovingIndex(ev.key, DRAFT_VARIANTS.indexOf(draftVariant.value), DRAFT_VARIANTS.length, true)
  if (nextIdx === null) return
  ev.preventDefault()
  const next = DRAFT_VARIANTS[nextIdx]
  draftVariant.value = next
  void nextTick(() => {
    globalThis.document?.getElementById?.(`kct-draft-variant-${next}`)?.focus?.()
  })
}

const POST_TABS = ['comments', 'messages'] as const
function onPostTabKeydown(ev: KeyboardEvent) {
  const nextIdx = nextRovingIndex(ev.key, POST_TABS.indexOf(postTab.value), POST_TABS.length)
  if (nextIdx === null) return
  ev.preventDefault()
  const next = POST_TABS[nextIdx]
  postTab.value = next
  void nextTick(() => {
    globalThis.document?.getElementById?.(`kct-post-tab-${next}`)?.focus?.()
  })
}

watch(
  () => [props.mode, props.senderId] as const,
  ([mode, sid]) => {
    convError.value = ''
    if (mode === 'hoi-thoai' && sid) {
      convDetail.value = null
      nurtureOpen.value = false
      void loadConversation(sid, false)
    } else if (mode === 'hoi-thoai') {
      convDetail.value = null
      nurtureOpen.value = false
    }
  },
  { immediate: true },
)

watch(
  () => props.refreshTick,
  () => {
    if (props.mode === 'hoi-thoai' && props.senderId) {
      void loadConversation(props.senderId, true)
    }
  },
)

watch(
  () => [props.mode, props.senderId, convMessages.value.length] as const,
  ([mode]) => {
    if (mode === 'hoi-thoai') scrollConvToBottom()
  },
  { immediate: true },
)

watch(
  () => [props.mode, props.post?.id] as const,
  ([mode]) => {
    if (mode === 'bai-dang') {
      void loadPostDetail(props.post)
      resetPostScroll()
    } else {
      revokePoster()
    }
  },
  { immediate: true },
)

onBeforeUnmount(() => {
  unmounted = true
  revokePoster()
})
</script>

<template>
  <aside id="kct-panel" tabindex="-1" class="flex flex-col gap-3.5 overflow-hidden p-4 lg:h-full lg:min-h-0 lg:flex-1 lg:max-h-side" :class="card" aria-label="Chi tiết mục đang chọn">
    <div class="flex shrink-0 items-center lg:hidden">
      <button id="kct-back-list" type="button"
        class="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-button px-2 py-1 text-small font-semibold text-blue hover:bg-blue-tint"
        @click="emit('close')">
        <TruyenThongIcon name="arrow-left" size="xs" />
        <span>Quay lại danh sách</span>
      </button>
    </div>
    <!-- ============ MODE A: CONVERSATION DETAIL ============ -->
    <template v-if="mode === 'hoi-thoai'">
      <header class="flex shrink-0 flex-wrap items-start justify-between gap-2.5 border-b border-ash pb-3">
        <div class="flex min-w-0 items-center gap-2.5">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-pill bg-blue-tint text-small font-bold text-blue-deep" aria-hidden="true">
            {{ initials(convRow?.hoTen || senderId || '?') }}
          </span>
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <h3 class="truncate text-title font-bold text-charcoal">{{ convRow?.hoTen || senderId || 'Chi tiết hội thoại' }}</h3>
              <span v-if="convRow?.sdt" class="rounded-pill bg-blue-tint px-2 py-0.5 text-micro font-semibold tabular-nums text-blue-deep">
                {{ convRow.sdt }}
              </span>
            </div>
            <p v-if="convSubtitle" class="truncate text-micro text-fog">{{ convSubtitle }}</p>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <template v-if="convRow">
            <select v-if="effectiveLaQuanLy" id="kct-reassign"
              :value="convRow.nguoiGiu"
              :disabled="reassigning"
              :aria-label="`Giao khách ${convRow.hoTen}`"
              class="h-8 rounded-input border border-smoke bg-canvas px-2 text-micro text-charcoal focus:border-brand-500 focus:shadow-focus disabled:opacity-50"
              @change="onReassignChange">
              <option value="">Giao cho…</option>
              <option v-for="c in consultants" :key="c.username" :value="c.username">{{ c.label }}</option>
            </select>

            <UiButton v-if="convRow.taskId && convRow.nguoiGiu && convRow.nguoiGiu === effectiveToi"
              id="kct-open-task" size="sm" variant="primary"
              @click="emit('open-task', convRow.taskId)">
              Mở việc
            </UiButton>
            <UiButton v-else-if="!convRow.nguoiGiu"
              id="kct-claim" size="sm" variant="primary" :disabled="claiming"
              @click="emit('claim', convRow)">
              <span class="inline-flex items-center gap-1">
                <TruyenThongIcon name="user" size="xs" />
                <span>{{ claiming ? 'Đang nhận…' : 'Nhận khách' }}</span>
              </span>
            </UiButton>
            <UiBadge v-else tone="current">{{ displayHolder(convRow.nguoiGiu) }} đang giữ</UiBadge>
          </template>

          <button id="kct-close" type="button" title="Đóng (Esc)" aria-label="Đóng chi tiết"
            class="inline-flex size-8 cursor-pointer items-center justify-center rounded-button text-steel transition hover:bg-paper hover:text-charcoal"
            @click="emit('close')">
            <TruyenThongIcon name="x" size="sm" />
          </button>
        </div>
      </header>

      <UiAlert v-if="convError" tone="error" class="shrink-0">{{ convError }}</UiAlert>

      <p v-if="!convRow && convLoading" class="py-8 text-center text-small text-fog">
        Đang tải chi tiết hội thoại…
      </p>
      <p v-else-if="!convRow && !convError" class="py-8 text-center text-small text-fog">
        Chưa có dữ liệu cuộc trò chuyện này.
      </p>

      <template v-else-if="convRow">
        <!-- Reason banner -->
        <section v-if="showWhyBanner"
          class="shrink-0 rounded-card border p-3 text-small"
          :class="whyBlocked ? 'border-red-tint bg-red-tint' : 'border-amber-tint bg-amber-tint'">
          <p class="font-semibold" :class="whyBlocked ? 'text-red-deep' : 'text-amber'">Vì sao cần người</p>
          <p class="mt-1 text-charcoal wrap-anywhere">{{ convRow.lyDo }}</p>
        </section>

        <!-- Read-only chat transcript -->
        <div ref="convChatRef" class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto rounded-card border border-ash bg-paper-soft p-3">
          <p v-if="convLoading && !convMessages.length" class="py-6 text-center text-small text-fog">
            Đang tải hội thoại…
          </p>
          <p v-else-if="!convMessages.length" class="py-6 text-center text-small text-fog">
            Chưa có tin nhắn trong cuộc trò chuyện này.
          </p>

          <template v-else>
            <div v-for="m in convMessages" :key="m.id" class="flex flex-col gap-1"
              :class="m.chieu === 'vao' ? 'items-start' : 'items-end'">
              <div class="max-w-md rounded-card px-3 py-2 text-small"
                :class="m.chieu === 'vao'
                  ? 'border border-ash bg-canvas text-charcoal'
                  : (isBlockedMessage(m)
                    ? 'border border-dashed border-red bg-canvas text-steel'
                    : (isStaffMessage(m) ? 'bg-blue text-canvas' : 'border border-blue-tint bg-blue-tint text-charcoal'))">
                <p v-if="isBlockedMessage(m)" class="mb-1 inline-flex items-center gap-1 text-micro font-semibold text-red-deep">
                  <TruyenThongIcon name="shield-alert" size="xs" />
                  <span>Quy chế chặn</span>
                </p>
                <p class="whitespace-pre-line wrap-anywhere">{{ m.noi_dung }}</p>
                <p v-if="isBlockedMessage(m) && m.canh_bao?.[0]?.lyDo" class="mt-1 text-micro text-red-deep">
                  {{ m.canh_bao[0].lyDo }}
                </p>
              </div>
              <span class="text-micro text-fog">
                {{ m.chieu === 'vao' ? 'Khách' : (isStaffMessage(m) ? m.sender_name : autoReplySender(m)) }}
                <template v-if="m.tao_luc"> · {{ dateTime(m.tao_luc) }}</template>
              </span>
            </div>

            <div v-if="!convRow.nguoiGiu && convRow.choTu" class="flex justify-center pt-1">
              <span class="inline-flex items-center gap-1.5 rounded-pill border border-red-tint bg-red-tint px-3 py-1 text-micro font-semibold text-red-deep">
                <TruyenThongIcon name="clock" size="xs" />
                <span>Khách đã chờ {{ choBaoLau(convRow.choTu) || 'mới' }}</span>
              </span>
            </div>
          </template>
        </div>

        <!-- Lịch chăm sóc tự động -->
        <section v-if="convLich.length" id="kct-nurture-box"
          class="shrink-0 rounded-card border border-ash bg-paper-soft p-3"
          aria-label="Lịch chăm sóc tự động">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <button id="kct-nurture-toggle" type="button" :aria-expanded="nurtureOpen"
              :aria-controls="nurtureOpen ? 'kct-nurture-body' : undefined"
              class="inline-flex min-w-0 flex-1 cursor-pointer items-center justify-between gap-2 text-left"
              @click="nurtureOpen = !nurtureOpen">
              <span class="inline-flex min-w-0 items-center gap-1.5 text-small font-semibold text-charcoal">
                <TruyenThongIcon name="repeat" size="xs" class="text-blue" />
                <span class="truncate">Lịch chăm sóc tự động</span>
              </span>
              <UiBadge :tone="pendingNurtureCount ? 'current' : 'neutral'">
                {{ pendingNurtureCount ? `${pendingNurtureCount} bước chờ` : 'Đã kết thúc' }}
              </UiBadge>
            </button>
          </div>

          <div v-if="nurtureOpen" id="kct-nurture-body">
            <ol class="mt-2.5 flex max-h-44 flex-col gap-1.5 overflow-y-auto">
              <li v-for="step in convLich" :key="step.id"
                class="rounded-button border border-ash bg-canvas px-2.5 py-2 text-micro">
                <div class="flex flex-wrap items-center justify-between gap-1.5">
                  <span class="font-semibold text-charcoal">
                    Bước {{ step.buoc }} · {{ step.tieu_de }}
                  </span>
                  <UiBadge :tone="NURTURE_STATUS[step.trang_thai]?.tone ?? 'neutral'">
                    {{ NURTURE_STATUS[step.trang_thai]?.label ?? step.trang_thai }}
                  </UiBadge>
                </div>
                <p class="mt-0.5 tabular-nums text-fog">{{ dateTime(step.gui_luc) }}</p>
                <p v-if="step.noi_dung" class="mt-0.5 text-micro text-steel line-clamp-2">{{ step.noi_dung }}</p>
                <p v-if="step.ket_qua" class="mt-0.5 text-micro text-fog">{{ step.ket_qua }}</p>
              </li>
            </ol>

            <div v-if="pendingNurtureCount > 0"
              class="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-ash pt-2">
              <UiButton id="kct-nurture-run" size="sm"
                :disabled="isNurtureBusy || Boolean(convRow?.nguoiGiu)"
                :title="convRow?.nguoiGiu ? `${displayHolder(convRow.nguoiGiu)} đang giữ khách, tạm dừng gửi chăm sóc tự động` : undefined"
                @click="runNextNurtureStep">
                {{ isNurtureRunning ? 'Đang chạy…' : 'Chạy thử bước tới ngay' }}
              </UiButton>
              <UiButton id="kct-nurture-stop" size="sm" variant="link-danger"
                :disabled="isNurtureBusy || heldByOther"
                :title="heldByOther ? `${displayHolder(convRow?.nguoiGiu || '')} đang phụ trách khách này, bạn không thể dừng lịch chăm sóc` : undefined"
                @click="stopNurture">
                {{ isNurtureStopping ? 'Đang dừng…' : 'Dừng chăm sóc' }}
              </UiButton>
            </div>
          </div>
        </section>

        <footer class="mt-auto shrink-0 border-t border-ash pt-2.5 text-micro text-fog">
          <template v-if="convRow.taskId && convRow.nguoiGiu === effectiveToi">
            Chỉ xem tại đây. Bấm <strong class="text-charcoal">Mở việc</strong> để vào khung tư vấn và trả lời khách.
          </template>
          <template v-else>
            Chỉ xem. Bấm <strong class="text-charcoal">Nhận khách</strong> để mở việc và trả lời.
          </template>
        </footer>
      </template>
    </template>

    <!-- ============ MODE B: POST DETAIL ============ -->
    <template v-else-if="mode === 'bai-dang' && currentPost">
      <header class="flex shrink-0 flex-wrap items-start justify-between gap-2.5 border-b border-ash pb-3">
        <div class="min-w-0 flex-1">
          <h3 class="text-title font-bold text-charcoal wrap-anywhere">{{ currentPost.brief }}</h3>
          <div class="mt-1 flex flex-wrap items-center gap-2 text-micro text-fog">
            <UiBadge :tone="postStatusBadge(currentPost.trang_thai).tone">
              {{ postStatusBadge(currentPost.trang_thai).label }}
            </UiBadge>
            <span class="tabular-nums">{{ dateTime(currentPost.dang_luc || currentPost.tao_luc) }}</span>
            <a v-if="currentPost.hop_den_seq" :href="routeOf('hopDenChiTiet', { seq: currentPost.hop_den_seq })"
              class="inline-flex items-center gap-1 font-semibold text-blue hover:underline">
              <TruyenThongIcon name="shield-check" size="xs" />
              <span>Hộp đen #{{ currentPost.hop_den_seq }}</span>
            </a>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-1.5">
          <button v-if="isPublished" id="kct-post-bot-toggle" type="button" role="switch" :aria-checked="postBotOn"
            :disabled="togglingBot"
            class="inline-flex cursor-pointer items-center gap-1.5 rounded-pill border px-2.5 py-1 text-micro font-semibold transition disabled:opacity-50"
            :class="postBotOn ? 'border-green-tint bg-green-tint text-green' : 'border-amber-tint bg-amber-tint text-amber'"
            @click="togglePostAutoReply">
            <span>Trả lời tự động: {{ postBotOn ? 'Bật' : 'Tạm dừng' }}</span>
          </button>

          <a v-if="realFbLink" :href="realFbLink" target="_blank" rel="noopener noreferrer"
            class="inline-flex h-8 items-center gap-1 rounded-button border border-ash bg-canvas px-2.5 text-micro font-semibold text-charcoal transition hover:bg-paper">
            <TruyenThongIcon name="external-link" size="xs" />
            <span>Facebook</span>
          </a>

          <UiButton v-if="!isPublished && post" id="kct-edit-studio" size="sm" variant="primary"
            @click="emit('edit-in-studio', post)">
            Mở soạn lại
          </UiButton>

          <UiButton v-if="currentPost.process_instance_id && !isPublished" size="sm" variant="link"
            @click="emit('track', currentPost.process_instance_id)">
            Tiến độ
          </UiButton>

          <button id="kct-close" type="button" title="Đóng (Esc)" aria-label="Đóng chi tiết"
            class="inline-flex size-8 cursor-pointer items-center justify-center rounded-button text-steel transition hover:bg-paper hover:text-charcoal"
            @click="emit('close')">
            <TruyenThongIcon name="x" size="sm" />
          </button>
        </div>
      </header>

      <div ref="postBodyRef" class="flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto pr-1">
        <UiAlert v-if="currentPost.loi_dang" tone="error">Lỗi đăng tải: {{ currentPost.loi_dang }}</UiAlert>
        <UiAlert v-if="postError" tone="error">{{ postError }}</UiAlert>

        <!-- Variant toggle ONLY for unpublished drafts (published posts show ONLY the published variant) -->
        <div v-if="!isPublished" class="flex flex-wrap items-center justify-between gap-2">
          <div role="radiogroup" aria-label="Chọn bản nháp" class="inline-flex rounded-button border border-ash bg-paper p-0.5">
            <button v-for="v in DRAFT_VARIANTS" :key="v" :id="`kct-draft-variant-${v}`" type="button"
              role="radio" :aria-checked="draftVariant === v" :tabindex="draftVariant === v ? 0 : -1"
              class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
              :class="draftVariant === v ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
              @click="draftVariant = v"
              @keydown="onDraftVariantKeydown">
              Bản {{ v }}
            </button>
          </div>
          <UiBadge v-if="postCheck" :tone="kiemSoatTone(postCheck.trangThai)">
            {{ kiemSoatLabel(postCheck.trangThai) }}
          </UiBadge>
        </div>

        <!-- Vertical Facebook Post preview card -->
        <article class="shrink-0 overflow-hidden rounded-card border border-ash bg-canvas">
          <div class="flex items-center gap-2.5 px-4 pt-3.5 pb-2">
            <span class="flex size-9 shrink-0 items-center justify-center rounded-pill bg-blue text-small font-bold text-canvas" aria-hidden="true">
              {{ initials(pageName) }}
            </span>
            <div class="min-w-0 flex-1">
              <p class="truncate text-small font-bold text-charcoal">{{ pageName }}</p>
              <p class="text-micro text-fog">
                {{ isPublished ? 'Nội dung đã đăng' : `Bản ${shownVariant}` }}
              </p>
            </div>
          </div>

          <p class="px-4 pb-3 whitespace-pre-line text-small leading-relaxed text-charcoal wrap-anywhere">{{ postCaptionText }}</p>

          <template v-if="currentPost.video_meta?.mediaKey || currentPost.media_items?.length || currentPost.poster_key">
            <VideoAutoZoomPlayer v-if="currentPost.video_meta?.mediaKey" :video-meta="currentPost.video_meta" />
            <template v-else>
              <MediaAlbumGrid
                :items="currentPost.media_items ?? []"
                :fallback-poster-url="posterUrl"
                :poster-caption="posterSourceCaption(currentPost)"
                :poster-sha="currentPost.poster_sha256 || ''"
                :call-api="callApi" />
              <div v-if="currentPost.poster_key && !posterUrl && !(currentPost.media_items?.length)"
                class="border-t border-ash bg-paper-soft px-4 py-2 text-micro text-fog">
                {{ posterSourceCaption(currentPost) }}
              </div>
            </template>
          </template>
        </article>

        <!-- Live engagement stats for published posts -->
        <div v-if="isPublished" class="flex shrink-0 flex-wrap items-center gap-4 border-y border-ash py-2.5 text-small tabular-nums text-steel">
          <span class="inline-flex items-center gap-1.5">
            <TruyenThongIcon name="thumbs-up" size="xs" class="text-blue" />
            <span>{{ thongKe.luotThich }} lượt thích</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <TruyenThongIcon name="message-circle" size="xs" class="text-blue" />
            <span>{{ thongKe.luotBinhLuan }} bình luận</span>
          </span>
          <span class="inline-flex items-center gap-1.5">
            <TruyenThongIcon name="user-plus" size="xs" class="text-green" />
            <span>{{ postKhach.length }} khách mới</span>
          </span>
        </div>

        <!-- Separated Bình luận / Tin nhắn tabs -->
        <div v-if="isPublished" class="flex flex-col gap-2.5">
          <div role="tablist" aria-label="Tương tác bài đăng" class="inline-flex w-fit gap-1 rounded-button border border-ash bg-paper p-0.5">
            <button id="kct-post-tab-comments" type="button" role="tab"
              :aria-selected="postTab === 'comments'"
              aria-controls="kct-post-panel-comments"
              :tabindex="postTab === 'comments' ? 0 : -1"
              class="cursor-pointer rounded-input px-3 py-1 text-micro font-semibold transition"
              :class="postTab === 'comments' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
              @click="postTab = 'comments'"
              @keydown="onPostTabKeydown">
              Bình luận ({{ commentsList.length }})
            </button>
            <button id="kct-post-tab-messages" type="button" role="tab"
              :aria-selected="postTab === 'messages'"
              aria-controls="kct-post-panel-messages"
              :tabindex="postTab === 'messages' ? 0 : -1"
              class="cursor-pointer rounded-input px-3 py-1 text-micro font-semibold transition"
              :class="postTab === 'messages' ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
              @click="postTab = 'messages'"
              @keydown="onPostTabKeydown">
              Tin nhắn ({{ messengerSenders.length }})
            </button>
          </div>

          <!-- Bình luận list -->
          <div v-if="postTab === 'comments'" id="kct-post-panel-comments" role="tabpanel" aria-labelledby="kct-post-tab-comments"
            class="flex flex-col gap-2">
            <p v-if="postLoading" class="py-4 text-center text-small text-fog">Đang tải tương tác…</p>
            <p v-else-if="!commentsList.length" class="py-4 text-center text-small text-fog">
              Chưa có bình luận nào trên bài này.
            </p>
            <template v-else>
              <article v-for="cmt in commentsList" :key="cmt.id"
                class="flex flex-col gap-1.5 rounded-card border border-ash bg-canvas p-2.5 text-small">
                <div class="flex items-center justify-between gap-2">
                  <button v-if="cmt.sender_id && !cmt.sender_id.startsWith('manual_')" type="button"
                    class="cursor-pointer font-semibold text-charcoal hover:text-blue hover:underline"
                    @click="emit('open-conversation', cmt.sender_id)">
                    {{ cmt.sender_name || 'Khách Facebook' }}
                  </button>
                  <span v-else class="font-semibold text-charcoal">{{ cmt.sender_name || 'Khách Facebook' }}</span>
                  <span class="text-micro tabular-nums text-fog">{{ dateTime(cmt.tao_luc) }}</span>
                </div>
                <p class="whitespace-pre-line text-charcoal wrap-anywhere">{{ cmt.noi_dung }}</p>
                <div v-if="cmt.phan_hoi" class="rounded-button bg-blue-tint px-2.5 py-1.5 text-micro text-charcoal">
                  <strong class="text-blue-deep">Trả lời tự động:</strong> {{ cmt.phan_hoi }}
                </div>
              </article>
            </template>
          </div>

          <!-- Tin nhắn list (clicking a customer opens their conversation) -->
          <div v-else id="kct-post-panel-messages" role="tabpanel" aria-labelledby="kct-post-tab-messages"
            class="flex flex-col gap-2">
            <p v-if="postLoading" class="py-4 text-center text-small text-fog">Đang tải tương tác…</p>
            <p v-else-if="!messengerSenders.length" class="py-4 text-center text-small text-fog">
              Chưa có tin nhắn Messenger từ bài này.
            </p>
            <template v-else>
              <button v-for="s in messengerSenders" :key="s.senderId" :id="`kct-post-msg-${s.senderId}`" type="button"
                class="flex cursor-pointer items-center justify-between gap-2.5 rounded-card border border-ash bg-canvas p-2.5 text-left transition hover:border-blue hover:bg-blue-tint"
                @click="emit('open-conversation', s.senderId)">
                <div class="flex min-w-0 items-center gap-2.5">
                  <span class="flex size-7 shrink-0 items-center justify-center rounded-pill bg-blue-tint text-micro font-bold text-blue-deep" aria-hidden="true">
                    {{ initials(s.name) }}
                  </span>
                  <div class="min-w-0">
                    <p class="truncate text-small font-semibold text-charcoal">{{ s.name }}</p>
                    <p class="truncate text-micro text-steel">{{ s.lastText }}</p>
                  </div>
                </div>
                <div class="shrink-0 text-right">
                  <span class="block text-micro font-semibold text-blue">{{ s.count }} tin</span>
                  <span class="block text-micro tabular-nums text-fog">{{ dateTime(s.lastAt) }}</span>
                </div>
              </button>
            </template>
          </div>
        </div>
      </div>
    </template>
  </aside>
</template>
