<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Published Post Live Monitor & Bot Control Center:
     - Published posts: live FB engagement stats (likes/comments/shares), per-post Bot kill switch,
       grouped Messenger threads by customer, Human Takeover pause toggle, and direct manual replies.
     - Unpublished drafts: A/B comparison preview + jump back to Studio. -->
<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, type PropType } from 'vue'
import { api } from '../../core/api.ts'
import { dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { initials } from '../../layout/nav.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiDialog from '../../ui/UiDialog.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import VideoAutoZoomPlayer from './VideoAutoZoomPlayer.vue'
import MediaAlbumGrid from './MediaAlbumGrid.vue'
import {
  giaiDoanBadge,
  kiemSoatLabel,
  kiemSoatTone,
  postStatusBadge,
  type BaiTruyenThongItem,
  type BaiTruyenThongRow,
  type KhachTuKenhRow,
  type PhuongAnKey,
  type TuongTacFbRow,
} from './truyen-thong.ts'

type ThongKeFb = {
  luotThich: number
  luotBinhLuan: number
  luotChiaSe: number
  nguon: 'facebook' | 'sandbox'
}

const props = defineProps({
  post: { type: Object as PropType<BaiTruyenThongItem | null>, default: null },
  pageName: { type: String, default: 'Fanpage chính thức' },
})
const emit = defineEmits<{
  close: []
  'edit-in-studio': [post: BaiTruyenThongItem]
  track: [pid: string]
  updated: []
}>()

const draftVariant = ref<PhuongAnKey>('A')
const activeTab = ref<'comments' | 'messages' | 'leads'>('comments')
const posterUrl = ref('')
const loading = ref(false)
const loadErr = ref('')

const freshPost = ref<BaiTruyenThongRow | null>(null)
const thongKe = ref<ThongKeFb>({ luotThich: 0, luotBinhLuan: 0, luotChiaSe: 0, nguon: 'sandbox' })
const tuongTac = ref<TuongTacFbRow[]>([])
const khach = ref<KhachTuKenhRow[]>([])
const pausedSenders = ref<string[]>([])

// Per-post & per-sender Bot control + manual reply states
const togglingPostBot = ref(false)
const togglingSenderBot = ref('')
const activeSenderId = ref('')
const replyCommentId = ref('')
const manualCommentText = ref('')
const manualMsgText = ref('')
const autoPauseOnReply = ref(true)
const sendingManual = ref(false)

const currentPost = computed(() => freshPost.value ?? props.post)
const isPublished = computed(() => currentPost.value?.trang_thai === 'da-dang')
const botActive = computed(() => currentPost.value?.bot_hoat_dong !== false)

const shownVariant = computed<PhuongAnKey>(() => {
  if (isPublished.value) return currentPost.value?.phuong_an_chon === 'B' ? 'B' : 'A'
  return draftVariant.value
})
const activeText = computed(() => (shownVariant.value === 'B' ? currentPost.value?.ban_b ?? '' : currentPost.value?.ban_a ?? ''))
const activeCheck = computed(() => (shownVariant.value === 'B' ? currentPost.value?.kiem_soat?.B : currentPost.value?.kiem_soat?.A))
const realFbLink = computed(() => {
  const link = currentPost.value?.fb_permalink || ''
  return /^https?:\/\//i.test(link) ? link : ''
})

const commentsList = computed(() => tuongTac.value.filter((t) => t.loai === 'binh-luan'))

const messengerSenders = computed(() => {
  const map = new Map<string, { senderId: string; name: string; count: number; lastAt: string; messages: TuongTacFbRow[] }>()
  for (const row of tuongTac.value) {
    if (row.loai !== 'messenger') continue
    const sid = row.sender_id || 'unknown'
    const cur = map.get(sid) ?? {
      senderId: sid,
      name: row.chieu === 'vao' && row.sender_name ? row.sender_name : (row.sender_name || 'Khách Messenger'),
      count: 0,
      lastAt: row.tao_luc,
      messages: [],
    }
    if (row.chieu === 'vao' && row.sender_name) cur.name = row.sender_name
    cur.count++
    cur.lastAt = row.tao_luc
    cur.messages.push(row)
    map.set(sid, cur)
  }
  return [...map.values()].sort((a, b) => Date.parse(b.lastAt) - Date.parse(a.lastAt))
})

const selectedThread = computed(() =>
  messengerSenders.value.find((s) => s.senderId === activeSenderId.value) ?? messengerSenders.value[0] ?? null,
)

const isSenderPaused = (sid: string): boolean => pausedSenders.value.includes(sid)

const dialogDesc = computed(() => {
  const p = currentPost.value
  if (!p) return ''
  return [
    postStatusBadge(p.trang_thai).label,
    p.che_do === 'facebook' ? 'Facebook thật' : 'Sandbox',
    dateTime(p.dang_luc || p.tao_luc),
  ].filter(Boolean).join(' · ')
})

function revokePoster() {
  if (posterUrl.value && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(posterUrl.value)
  }
  posterUrl.value = ''
}

async function loadDetails(post: BaiTruyenThongItem | null) {
  revokePoster()
  freshPost.value = null
  tuongTac.value = []
  khach.value = []
  pausedSenders.value = []
  loadErr.value = ''
  replyCommentId.value = ''
  manualCommentText.value = ''
  manualMsgText.value = ''
  if (!post) return
  draftVariant.value = post.phuong_an_chon === 'B' ? 'B' : 'A'
  activeTab.value = 'comments'
  loading.value = true
  const id = post.id
  try {
    const [detailRes, blob] = await Promise.all([
      api<{
        bai: BaiTruyenThongRow | null
        thongKeFb: ThongKeFb
        tuongTac: TuongTacFbRow[]
        khach: KhachTuKenhRow[]
        pausedSenders?: string[]
      }>(`/truyen-thong/bai/${encodeURIComponent(id)}/tuong-tac`),
      post.poster_key
        ? api<Blob>(`/truyen-thong/bai/${encodeURIComponent(id)}/anh?v=${encodeURIComponent(post.poster_key)}`, { raw: true }).catch(() => null)
        : Promise.resolve(null),
    ])
    if (props.post?.id !== id) return
    freshPost.value = detailRes.bai
    thongKe.value = detailRes.thongKeFb
    tuongTac.value = detailRes.tuongTac ?? []
    khach.value = detailRes.khach ?? []
    pausedSenders.value = detailRes.pausedSenders ?? []
    if (messengerSenders.value.length && !activeSenderId.value) {
      activeSenderId.value = messengerSenders.value[0].senderId
    }
    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      posterUrl.value = URL.createObjectURL(blob)
    }
  } catch (e) {
    if (props.post?.id === id) loadErr.value = (e as Error)?.message || 'Không tải được chi tiết tương tác.'
  } finally {
    if (props.post?.id === id) loading.value = false
  }
}

async function togglePostBot() {
  if (!currentPost.value || togglingPostBot.value) return
  togglingPostBot.value = true
  const next = !botActive.value
  try {
    const res = await api<{ bai: BaiTruyenThongRow }>(
      `/truyen-thong/bai/${encodeURIComponent(currentPost.value.id)}/bot`,
      { method: 'PATCH', body: { botHoatDong: next } },
    )
    freshPost.value = res.bai
    toast({ title: next ? 'Đã bật lại Bot tự trả lời cho bài này' : 'Đã tạm dừng Bot trên bài này — nhân viên chủ động trả lời' })
    emit('updated')
  } catch (e) {
    loadErr.value = (e as Error)?.message || 'Không đổi được trạng thái Bot.'
  } finally {
    togglingPostBot.value = false
  }
}

async function toggleSenderBot(senderId: string, senderName: string) {
  if (!currentPost.value || togglingSenderBot.value) return
  togglingSenderBot.value = senderId
  const nextPaused = !isSenderPaused(senderId)
  try {
    await api(`/truyen-thong/khach/theo-sender/${encodeURIComponent(senderId)}/bot`, {
      method: 'PATCH',
      body: { botTamDung: nextPaused, baiId: currentPost.value.id, senderName },
    })
    pausedSenders.value = nextPaused
      ? [...new Set([...pausedSenders.value, senderId])]
      : pausedSenders.value.filter((x) => x !== senderId)
    toast({ title: nextPaused ? `Đã tạm dừng Bot với ${senderName} (Nhân viên tiếp quản)` : `Đã bật lại Bot tự động cho ${senderName}` })
  } catch (e) {
    loadErr.value = (e as Error)?.message || 'Không đổi được quyền tiếp quản.'
  } finally {
    togglingSenderBot.value = ''
  }
}

async function sendManualCommentReply(row: TuongTacFbRow) {
  if (!currentPost.value || !manualCommentText.value.trim() || sendingManual.value) return
  sendingManual.value = true
  loadErr.value = ''
  try {
    const res = await api<{ thongBao: string }>(
      `/truyen-thong/bai/${encodeURIComponent(currentPost.value.id)}/phan-hoi-thu-cong`,
      {
        method: 'POST',
        body: {
          loai: 'binh-luan',
          commentId: row.external_id || '',
          senderId: row.sender_id,
          senderName: row.sender_name,
          noiDung: manualCommentText.value.trim(),
        },
      },
    )
    manualCommentText.value = ''
    replyCommentId.value = ''
    toast({ title: res.thongBao })
    if (props.post) await loadDetails(props.post)
  } catch (e) {
    loadErr.value = (e as Error)?.message || 'Chưa gửi được bình luận thủ công.'
  } finally {
    sendingManual.value = false
  }
}

async function sendManualMessengerReply() {
  const thread = selectedThread.value
  if (!currentPost.value || !thread || !manualMsgText.value.trim() || sendingManual.value) return
  sendingManual.value = true
  loadErr.value = ''
  try {
    const res = await api<{ thongBao: string }>(
      `/truyen-thong/bai/${encodeURIComponent(currentPost.value.id)}/phan-hoi-thu-cong`,
      {
        method: 'POST',
        body: {
          loai: 'messenger',
          senderId: thread.senderId,
          senderName: thread.name,
          noiDung: manualMsgText.value.trim(),
          tamDungBot: autoPauseOnReply.value,
        },
      },
    )
    manualMsgText.value = ''
    toast({ title: res.thongBao })
    if (props.post) await loadDetails(props.post)
  } catch (e) {
    loadErr.value = (e as Error)?.message || 'Chưa gửi được tin nhắn thủ công.'
  } finally {
    sendingManual.value = false
  }
}

watch(() => props.post, loadDetails, { immediate: true })
onBeforeUnmount(revokePoster)
</script>

<template>
  <UiDialog :open="Boolean(post)" wide info :title="currentPost?.brief || 'Chi tiết bài đăng'" :description="dialogDesc"
    close-label="Đóng" @close="emit('close')">
    <template v-if="currentPost">
      <!-- Top Bar: Published Monitor & Bot Kill Switch vs Draft Switcher -->
      <div v-if="isPublished" class="flex flex-col gap-3 border-b border-ash pb-3">
        <!-- Engagement Stats + Per-Post Bot Control -->
        <div class="flex flex-wrap items-center justify-between gap-2.5">
          <div class="flex flex-wrap items-center gap-2 text-small tabular-nums">
            <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-paper-soft px-3 py-1 font-semibold text-charcoal">
              <TruyenThongIcon name="thumbs-up" size="xs" class="text-blue" />
              <span>{{ thongKe.luotThich }} Thích</span>
            </span>
            <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-paper-soft px-3 py-1 font-semibold text-charcoal">
              <TruyenThongIcon name="message-circle" size="xs" class="text-blue" />
              <span>{{ thongKe.luotBinhLuan }} Bình luận</span>
            </span>
            <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-paper-soft px-3 py-1 font-semibold text-charcoal">
              <TruyenThongIcon name="share-2" size="xs" class="text-blue" />
              <span>{{ thongKe.luotChiaSe }} Chia sẻ</span>
            </span>
            <span class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-paper-soft px-3 py-1 font-semibold text-charcoal">
              <TruyenThongIcon name="messages-square" size="xs" class="text-green" />
              <span>{{ messengerSenders.length }} người nhắn</span>
            </span>
            <span class="inline-flex items-center gap-1.5 rounded-pill border border-blue bg-blue-tint px-3 py-1 font-semibold text-blue-deep">
              <TruyenThongIcon name="user-plus" size="xs" />
              <span>{{ khach.length }} Khách</span>
            </span>
          </div>

          <div class="flex flex-wrap items-center gap-2">
            <!-- Per-post AI Bot Switch -->
            <button id="tt-post-bot-toggle" type="button" role="switch" :aria-checked="botActive"
              :disabled="togglingPostBot"
              class="inline-flex cursor-pointer items-center gap-2 rounded-pill border px-3 py-1 text-micro font-semibold transition disabled:opacity-50"
              :class="botActive ? 'border-green-tint bg-green-tint text-green' : 'border-amber-tint bg-amber-tint text-amber'"
              @click="togglePostBot">
              <TruyenThongIcon name="bot" size="xs" />
              <span>{{ botActive ? 'Bot đang bật trên bài này' : 'Bot đang tạm dừng' }}</span>
            </button>

            <a v-if="realFbLink" :href="realFbLink" target="_blank" rel="noopener noreferrer"
              class="inline-flex items-center gap-1 rounded-button border border-blue bg-blue-tint px-2.5 py-1 text-micro font-semibold text-blue-deep hover:opacity-85">
              <TruyenThongIcon name="globe" size="xs" />
              <span>Mở Facebook</span>
            </a>
            <a v-if="currentPost.hop_den_seq" :href="routeOf('hopDenChiTiet', { seq: currentPost.hop_den_seq })"
              class="inline-flex items-center gap-1 text-micro font-semibold text-blue hover:underline"
              @click="emit('close')">
              <TruyenThongIcon name="shield-check" size="xs" />
              <span>Hộp đen #{{ currentPost.hop_den_seq }}</span>
            </a>
            <UiButton size="sm" :disabled="loading" @click="props.post && loadDetails(props.post)">
              <TruyenThongIcon name="refresh-cw" size="xs" :class="loading ? 'animate-spin' : ''" />
            </UiButton>
          </div>
        </div>
      </div>

      <!-- Draft / Pending Header (only shown for UNPUBLISHED posts) -->
      <div v-else class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-3">
        <div class="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Xem phương án A/B"
            class="inline-flex rounded-button border border-ash bg-paper p-0.5">
            <button v-for="v in (['A', 'B'] as const)" :key="v" type="button"
              class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
              :class="draftVariant === v ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
              @click="draftVariant = v">
              Phương án {{ v }}
            </button>
          </div>
          <UiBadge v-if="activeCheck" :tone="kiemSoatTone(activeCheck.trangThai)">
            {{ kiemSoatLabel(activeCheck.trangThai) }}
          </UiBadge>
        </div>
        <div class="flex items-center gap-2">
          <UiButton v-if="currentPost.process_instance_id" size="sm" variant="link"
            @click="emit('close'); emit('track', currentPost.process_instance_id)">
            Tiến độ
          </UiButton>
          <UiButton v-if="props.post" size="sm" variant="primary"
            @click="emit('close'); emit('edit-in-studio', props.post)">
            <span class="inline-flex items-center gap-1">
              <TruyenThongIcon name="pen-line" size="xs" />
              <span>Mở trong Studio</span>
            </span>
          </UiButton>
        </div>
      </div>

      <UiAlert v-if="currentPost.loi_dang" tone="error">Lỗi đăng tải: {{ currentPost.loi_dang }}</UiAlert>
      <UiAlert v-if="loadErr" tone="wait">{{ loadErr }}</UiAlert>

      <!-- PUBLISHED POST WORKSPACE: Compact Published Post (Left 5) + Live Interaction & Bot Control Center (Right 7) -->
      <div v-if="isPublished" class="grid items-start gap-4 lg:grid-cols-12">
        <!-- Left 5 cols: Published Post Snapshot & EKG -->
        <div class="flex flex-col gap-3 lg:col-span-5">
          <article class="overflow-hidden rounded-card border border-ash bg-canvas">
            <header class="flex items-center gap-2.5 px-3.5 pt-3">
              <div class="flex size-8 shrink-0 items-center justify-center rounded-pill bg-blue text-micro font-bold text-canvas" aria-hidden="true">
                {{ initials(pageName) }}
              </div>
              <div class="min-w-0 flex-1">
                <p class="truncate text-small font-semibold text-charcoal">{{ pageName }}</p>
                <p class="text-micro text-fog">{{ dateTime(currentPost.dang_luc || currentPost.tao_luc) }} · Đã phát hành</p>
              </div>
            </header>
            <p class="max-h-56 overflow-y-auto whitespace-pre-line px-3.5 py-2.5 text-small text-charcoal wrap-anywhere">{{ activeText }}</p>
            <VideoAutoZoomPlayer v-if="currentPost.video_meta?.mediaKey" :video-meta="currentPost.video_meta" />
            <MediaAlbumGrid v-else
              :items="currentPost.media_items ?? []"
              :fallback-poster-url="posterUrl"
              :poster-sha="currentPost.poster_sha256 || ''" />
          </article>

          <section v-if="currentPost.san_pham_snapshot?.length" class="flex flex-col gap-1.5 rounded-card border border-ash bg-paper-soft p-3">
            <p class="inline-flex items-center gap-1.5 text-micro font-semibold text-steel">
              <TruyenThongIcon name="database" size="xs" class="text-blue" />
              <span>Số liệu EKG đã khóa trên bài</span>
            </p>
            <div v-for="sp in currentPost.san_pham_snapshot" :key="sp.id"
              class="rounded-button border border-ash bg-canvas px-2.5 py-1.5 text-micro">
              <span class="font-semibold text-charcoal">{{ sp.ten }}</span>
              <span v-if="sp.giaHienThi" class="font-semibold text-blue-deep"> · {{ sp.giaHienThi }}</span>
              <span v-if="sp.uuDai" class="text-fog"> · {{ sp.uuDai }}</span>
            </div>
          </section>
        </div>

        <!-- Right 7 cols: Live Comments, Messenger Threads & Human Takeover Control -->
        <section class="flex flex-col gap-3 rounded-card border border-ash bg-paper-soft p-3.5 lg:col-span-7">
          <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-2.5">
            <div role="tablist" class="inline-flex flex-wrap gap-1 rounded-button border border-ash bg-canvas p-0.5">
              <button type="button" role="tab" :aria-selected="activeTab === 'comments'"
                class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
                :class="activeTab === 'comments' ? 'bg-blue-tint text-blue-deep' : 'text-steel hover:text-charcoal'"
                @click="activeTab = 'comments'">
                Bình luận ({{ commentsList.length }})
              </button>
              <button type="button" role="tab" :aria-selected="activeTab === 'messages'"
                class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
                :class="activeTab === 'messages' ? 'bg-blue-tint text-blue-deep' : 'text-steel hover:text-charcoal'"
                @click="activeTab = 'messages'">
                Người nhắn Messenger ({{ messengerSenders.length }})
              </button>
              <button type="button" role="tab" :aria-selected="activeTab === 'leads'"
                class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
                :class="activeTab === 'leads' ? 'bg-blue-tint text-blue-deep' : 'text-steel hover:text-charcoal'"
                @click="activeTab = 'leads'">
                Khách hàng ({{ khach.length }})
              </button>
            </div>
            <span class="text-micro text-fog">Kiểm soát phản hồi AI &amp; tiếp quản thủ công</span>
          </div>

          <p v-if="loading" class="py-6 text-center text-small text-fog">Đang tải tương tác mới nhất…</p>

          <!-- Sub-tab 1: Comments & AI Public Replies + Manual Comment Override -->
          <div v-else-if="activeTab === 'comments'" class="flex max-h-80 flex-col gap-2.5 overflow-y-auto">
            <p v-if="!commentsList.length" class="py-8 text-center text-small text-fog">
              Chưa có bình luận nào trên bài đăng này.
            </p>
            <article v-for="cmt in commentsList" :key="cmt.id"
              class="flex flex-col gap-2 rounded-card border border-ash bg-canvas p-3 text-small">
              <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="flex items-center gap-2">
                  <span class="font-semibold text-charcoal">{{ cmt.sender_name || 'Khách Facebook' }}</span>
                  <UiBadge :tone="cmt.chieu === 'ra' ? 'current' : (cmt.da_xu_ly ? 'good' : 'wait')">
                    {{ cmt.chieu === 'ra' ? 'Nhân viên trả lời' : (cmt.da_xu_ly ? 'Bot đã phản hồi' : 'Chờ nhân viên trả lời') }}
                  </UiBadge>
                </div>
                <span class="text-micro tabular-nums text-fog">{{ dateTime(cmt.tao_luc) }}</span>
              </div>

              <p class="whitespace-pre-line text-charcoal wrap-anywhere">{{ cmt.noi_dung }}</p>

              <div v-if="cmt.phan_hoi" class="rounded-button border border-ash bg-paper-soft px-3 py-2 text-micro">
                <div class="flex items-center justify-between gap-2 text-fog">
                  <span class="inline-flex items-center gap-1 font-semibold text-blue-deep">
                    <TruyenThongIcon name="bot" size="xs" />
                    <span>Bot trả lời công khai (ẩn giá)</span>
                  </span>
                  <span class="text-green">Đạt chuẩn EKG</span>
                </div>
                <p class="mt-1 text-steel">{{ cmt.phan_hoi }}</p>
              </div>

              <div v-if="cmt.chieu === 'vao'" class="flex flex-wrap items-center justify-end gap-2 pt-0.5">
                <UiButton size="sm" variant="link"
                  @click="replyCommentId = replyCommentId === cmt.id ? '' : cmt.id; manualCommentText = ''">
                  {{ replyCommentId === cmt.id ? 'Đóng' : 'Trả lời thủ công' }}
                </UiButton>
              </div>

              <div v-if="replyCommentId === cmt.id" class="flex gap-2 pt-1">
                <input v-model="manualCommentText" :class="input" class="min-w-0 flex-1"
                  placeholder="Nhập câu trả lời công khai thay Bot…" @keyup.enter="sendManualCommentReply(cmt)" />
                <UiButton size="sm" variant="primary" :disabled="!manualCommentText.trim() || sendingManual"
                  @click="sendManualCommentReply(cmt)">
                  Gửi
                </UiButton>
              </div>
            </article>
          </div>

          <!-- Sub-tab 2: Messenger Threads Grouped by Customer + Human Takeover -->
          <div v-else-if="activeTab === 'messages'" class="flex flex-col gap-3">
            <p v-if="!messengerSenders.length" class="py-8 text-center text-small text-fog">
              Chưa có ai nhắn tin Messenger từ bài đăng này.
            </p>
            <template v-else>
              <!-- Customer Picker Pills -->
              <div class="flex flex-wrap gap-1.5">
                <button v-for="s in messengerSenders" :key="s.senderId" type="button"
                  class="inline-flex cursor-pointer items-center gap-1.5 rounded-pill border px-3 py-1 text-micro font-semibold transition"
                  :class="selectedThread?.senderId === s.senderId ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper'"
                  @click="activeSenderId = s.senderId">
                  <span>{{ s.name }}</span>
                  <span class="opacity-70">({{ s.count }})</span>
                  <span v-if="isSenderPaused(s.senderId)" class="size-2 rounded-pill bg-amber" title="Nhân viên đang tiếp quản" />
                </button>
              </div>

              <!-- Selected Customer Conversation & Human Takeover Control -->
              <div v-if="selectedThread" class="flex flex-col overflow-hidden rounded-card border border-ash bg-canvas">
                <header class="flex flex-wrap items-center justify-between gap-2 border-b border-ash bg-paper-soft px-3.5 py-2.5">
                  <div>
                    <p class="text-small font-semibold text-charcoal">{{ selectedThread.name }}</p>
                    <p class="text-micro text-fog">
                      {{ isSenderPaused(selectedThread.senderId) ? 'Bot đã tạm dừng — nhân viên trực tiếp tư vấn' : 'Bot AI đang tự động phản hồi khách này' }}
                    </p>
                  </div>
                  <button type="button" role="switch" :aria-checked="!isSenderPaused(selectedThread.senderId)"
                    :disabled="togglingSenderBot === selectedThread.senderId"
                    class="inline-flex cursor-pointer items-center gap-1.5 rounded-pill border px-2.5 py-1 text-micro font-semibold transition disabled:opacity-50"
                    :class="isSenderPaused(selectedThread.senderId) ? 'border-amber-tint bg-amber-tint text-amber' : 'border-green-tint bg-green-tint text-green'"
                    @click="toggleSenderBot(selectedThread.senderId, selectedThread.name)">
                    <TruyenThongIcon name="bot" size="xs" />
                    <span>{{ isSenderPaused(selectedThread.senderId) ? 'Nhân viên tiếp quản · Bật lại Bot' : 'Bot tự động · Tạm dừng để tiếp quản' }}</span>
                  </button>
                </header>

                <div class="flex max-h-64 flex-col gap-2 overflow-y-auto p-3">
                  <div v-for="m in selectedThread.messages" :key="m.id" class="flex flex-col gap-0.5"
                    :class="m.chieu === 'vao' ? 'items-start' : 'items-end'">
                    <div class="max-w-md rounded-card px-3 py-2 text-micro"
                      :class="m.chieu === 'vao' ? 'border border-ash bg-paper-soft text-charcoal' : 'bg-blue text-canvas'">
                      <p class="whitespace-pre-line wrap-anywhere">{{ m.noi_dung }}</p>
                    </div>
                    <span class="text-micro text-fog">
                      {{ m.chieu === 'vao' ? selectedThread.name : (m.sender_name?.includes('(Nhân viên)') ? m.sender_name : 'Bot AI') }} · {{ dateTime(m.tao_luc) }}
                      <template v-if="m.chieu === 'ra'"> · {{ m.kiem_soat_ok ? 'Khớp EKG' : 'Mẫu an toàn' }}</template>
                    </span>
                  </div>
                </div>

                <!-- Human Staff Direct Messenger Reply -->
                <div class="flex flex-col gap-2 border-t border-ash bg-paper-soft p-3">
                  <div class="flex gap-2">
                    <input v-model="manualMsgText" :class="input" class="min-w-0 flex-1"
                      placeholder="Nhắn trực tiếp cho khách qua Messenger (nhân viên tiếp quản)…"
                      @keyup.enter="sendManualMessengerReply" />
                    <UiButton size="sm" variant="primary" :disabled="!manualMsgText.trim() || sendingManual"
                      @click="sendManualMessengerReply">
                      {{ sendingManual ? 'Đang gửi…' : 'Gửi Messenger' }}
                    </UiButton>
                  </div>
                  <label class="inline-flex cursor-pointer items-center gap-1.5 text-micro text-steel">
                    <input v-model="autoPauseOnReply" type="checkbox" />
                    <span>Tự động tạm dừng Bot với khách này khi nhân viên nhắn thủ công</span>
                  </label>
                </div>
              </div>
            </template>
          </div>

          <!-- Sub-tab 3: Leads from this Post -->
          <div v-else class="flex max-h-80 flex-col gap-2 overflow-y-auto">
            <p v-if="!khach.length" class="py-8 text-center text-small text-fog">
              Chưa có khách để lại thông tin từ bài viết này.
            </p>
            <article v-for="k in khach" :key="k.id"
              class="flex flex-wrap items-center justify-between gap-2 rounded-card border border-ash bg-canvas p-3 text-small">
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="font-semibold text-charcoal">{{ k.ho_ten || 'Khách quan tâm' }}</span>
                  <span v-if="k.sdt" class="rounded-pill bg-blue-tint px-2 py-0.5 text-micro font-semibold tabular-nums text-blue-deep">{{ k.sdt }}</span>
                  <UiBadge :tone="giaiDoanBadge(k.giai_doan).tone">{{ giaiDoanBadge(k.giai_doan).label }}</UiBadge>
                  <UiBadge v-if="k.bot_tam_dung" tone="wait">Nhân viên tiếp quản</UiBadge>
                </div>
                <p class="mt-0.5 text-micro text-fog">
                  {{ k.san_pham }}<span v-if="k.nguoi_phu_trach"> · Phụ trách: {{ k.nguoi_phu_trach }}</span>
                </p>
              </div>
              <UiButton v-if="k.process_instance_id" size="sm" variant="link"
                @click="emit('close'); emit('track', k.process_instance_id)">
                Tiến độ
              </UiButton>
            </article>
          </div>
        </section>
      </div>

      <!-- UNPUBLISHED DRAFT VIEW (A/B Comparison) -->
      <div v-else class="grid items-start gap-4 lg:grid-cols-12">
        <article class="overflow-hidden rounded-card border border-ash bg-canvas lg:col-span-7">
          <header class="flex items-center gap-2.5 px-4 pt-3">
            <div class="flex size-9 shrink-0 items-center justify-center rounded-pill bg-blue text-small font-bold text-canvas" aria-hidden="true">
              {{ initials(pageName) }}
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-small font-semibold text-charcoal">{{ pageName }}</p>
              <p class="text-micro text-fog">Phương án {{ draftVariant }} · Tạo bởi {{ currentPost.tao_boi }}</p>
            </div>
          </header>
          <p class="whitespace-pre-line px-4 py-3 text-small text-charcoal wrap-anywhere">{{ activeText }}</p>
          <VideoAutoZoomPlayer v-if="currentPost.video_meta?.mediaKey" :video-meta="currentPost.video_meta" />
          <MediaAlbumGrid v-else
            :items="currentPost.media_items ?? []"
            :fallback-poster-url="posterUrl"
            :poster-sha="currentPost.poster_sha256 || ''" />
        </article>

        <section class="flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-3.5 lg:col-span-5">
          <p class="text-small font-semibold text-charcoal">Dữ liệu EKG đối chiếu</p>
          <div v-for="sp in currentPost.san_pham_snapshot ?? []" :key="sp.id"
            class="rounded-button border border-ash bg-canvas p-2.5 text-micro">
            <p class="font-semibold text-charcoal">{{ sp.ten }}</p>
            <p class="mt-0.5 text-steel">
              <strong v-if="sp.giaHienThi" class="text-blue-deep">{{ sp.giaHienThi }}</strong>
              <span v-if="sp.uuDai"> · {{ sp.uuDai }}</span>
            </p>
          </div>
        </section>
      </div>
    </template>
  </UiDialog>
</template>
