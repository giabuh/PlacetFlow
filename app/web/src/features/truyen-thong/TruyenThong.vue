<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- AI Marketing & Facebook Agent workspace: 1-line brief, live SSE 6-step timeline, A/B preview,
     approval submission, and published posts tracking. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { api, stream } from '../../core/api.ts'
import { RUN, RELOAD, NAVIGATE } from '../../core/run.ts'
import { t, T } from '../../core/terms.ts'
import { dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { toast } from '../../ui/toast.ts'
import { input } from '../../ui/classes.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import DauAi from '../../ui/DauAi.vue'
import {
  buildTimelineSteps,
  kiemSoatLabel,
  kiemSoatTone,
  postStatusBadge,
  readAgentStream,
  stepStatusLabel,
  stepTone,
  type BaiTruyenThongItem,
  type BaiTruyenThongRow,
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

const timeline = computed(() => buildTimelineSteps(streamEvents.value))
const activeCheck = computed(() => (selectedVariant.value === 'B' ? draftPost.value?.kiem_soat?.B : draftPost.value?.kiem_soat?.A))
const activeText = computed(() => (selectedVariant.value === 'B' ? draftPost.value?.ban_b ?? '' : draftPost.value?.ban_a ?? ''))
const chatSampleTen = computed(() => cfgData.value?.nguon.items[0]?.ten || 'gói dịch vụ nổi bật')
const chatQuickPrompts = computed(() => [
  `Cho mình hỏi giá ${chatSampleTen.value} và ưu đãi hiện tại?`,
  `Mình là Minh Anh, SĐT 0912 345 678, muốn đăng ký ${chatSampleTen.value}`,
])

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
    toast({ title: `Đã tạo ${t('hoSo')} duyệt bài truyền thông và gửi lên cấp duyệt` })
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
    toast({ title: 'Đã trả lời công khai (ẩn giá) và nhắn riêng Messenger đúng giá EKG' })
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
        toast({ title: `Bot đã tự mở ${t('hoSo')} khách mới cho SĐT ${res.lead.sdt}` })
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
    <!-- 1. Composer panel -->
    <UiPanel title="Soạn bài truyền thông bằng AI Agent"
      description="Nhập yêu cầu 1 dòng, chọn mục từ dữ liệu EKG để AI soạn 2 phương án A/B, vẽ poster và soi lỗi quy chế tự động.">
      <template #actions>
        <DauAi nhan="Agent 6 bước" />
        <UiBadge v-if="cfgData" :tone="cfgData.cauHinh.che_do === 'facebook' ? 'good' : 'wait'">
          {{ cfgData.cauHinh.che_do === 'facebook' ? 'Facebook thật' : 'Mô phỏng (Sandbox)' }}
        </UiBadge>
      </template>

      <div class="flex flex-col gap-4">
        <div class="flex flex-col gap-2">
          <label for="tt-brief" class="text-small font-semibold text-charcoal">Yêu cầu truyền thông (1 dòng)</label>
          <div class="flex flex-col gap-2 sm:flex-row">
            <input id="tt-brief" v-model="brief" :class="input" class="flex-1" maxlength="600" :disabled="running || !!busy"
              placeholder="Ví dụ: Viết bài giới thiệu ưu đãi tháng này, giọng gần gũi, kêu gọi bình luận nhận báo giá"
              @keyup.enter="generatePost" />
            <UiButton id="tt-run-agent" variant="primary" :disabled="!brief.trim() || running || !!busy" @click="generatePost">
              {{ running ? 'AI đang chạy…' : 'Chạy AI Agent' }}
            </UiButton>
          </div>
          <div v-if="cfgData?.cauHinh.brief_mau?.length" class="flex flex-wrap items-center gap-2">
            <span class="text-micro font-medium text-fog">Mẫu nhanh:</span>
            <UiButton v-for="(preset, i) in cfgData.cauHinh.brief_mau" :key="i" size="sm" wrap :disabled="running || !!busy" @click="usePreset(preset)">
              {{ preset }}
            </UiButton>
          </div>
        </div>

        <!-- EKG catalog items -->
        <div v-if="cfgData?.nguon.items.length" class="flex flex-col gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-small font-semibold text-charcoal">Dữ liệu EKG đối chiếu ({{ cfgData.nguon.items.length }} mục)</span>
            <UiBadge :tone="cfgData.nguon.daXacNhanEkg ? 'good' : 'neutral'">
              {{ cfgData.nguon.daXacNhanEkg ? 'Đã xác nhận EKG' : 'Dữ liệu gói ngành' }}
            </UiBadge>
          </div>
          <div class="flex flex-wrap gap-2">
            <button v-for="item in cfgData.nguon.items" :key="item.id" type="button" :disabled="running || !!busy"
              class="cursor-pointer rounded-card border px-3 py-1.5 text-left text-small transition"
              :class="selectedIds.includes(item.id) ? 'border-blue bg-blue-tint text-blue-deep font-semibold' : 'border-ash bg-canvas text-charcoal hover:bg-paper'"
              @click="toggleItem(item.id)">
              <span>{{ item.ten }}</span>
              <span v-if="item.giaHienThi" class="ml-1.5 text-micro text-fog">· {{ item.giaHienThi }}</span>
              <span v-if="item.chiNhanh" class="ml-1 text-micro text-fog">({{ item.chiNhanh }})</span>
            </button>
          </div>
        </div>
        <UiAlert v-else-if="cfgData" tone="info">
          Chưa có bảng danh mục CSV riêng; AI sẽ soạn theo yêu cầu và đối chiếu quy chế mặc định.
        </UiAlert>

        <UiAlert v-if="streamError" tone="error">{{ streamError }}</UiAlert>
      </div>
    </UiPanel>

    <!-- 2. Live 6-step SSE Agent Timeline -->
    <UiPanel v-if="running || streamEvents.length" id="tt-agent-timeline" title="Tiến trình AI Agent trực tiếp">
      <ol class="grid gap-2.5 md:grid-cols-2 lg:grid-cols-3">
        <li v-for="(step, idx) in timeline" :key="step.ma"
          class="flex flex-col gap-1 rounded-card border border-ash bg-paper-soft p-3">
          <div class="flex items-center justify-between gap-2">
            <span class="text-small font-semibold text-charcoal">{{ idx + 1 }}. {{ step.nhan }}</span>
            <UiBadge :tone="stepTone(step.trangThai)">{{ stepStatusLabel(step.trangThai) }}</UiBadge>
          </div>
          <p class="text-micro text-fog wrap-anywhere">{{ step.tomTat || 'Đang chờ bước trước…' }}</p>
        </li>
      </ol>
    </UiPanel>

    <!-- 3. Draft A/B Preview & Submit -->
    <UiPanel v-if="draftPost" id="tt-draft-preview" title="Bản thảo A/B & Ảnh Poster"
      :description="draftPost.brief">
      <template #actions>
        <UiBadge :tone="postStatusBadge(draftPost.trang_thai).tone">{{ postStatusBadge(draftPost.trang_thai).label }}</UiBadge>
        <UiBadge v-if="activeCheck" :tone="kiemSoatTone(activeCheck.trangThai)">{{ kiemSoatLabel(activeCheck.trangThai) }}</UiBadge>
      </template>

      <div class="grid gap-4 lg:grid-cols-5">
        <div class="flex flex-col gap-3 lg:col-span-3">
          <div class="flex flex-wrap gap-2">
            <UiButton size="sm" :variant="selectedVariant === 'A' ? 'primary' : 'secondary'" @click="selectedVariant = 'A'">Phương án A</UiButton>
            <UiButton size="sm" :variant="selectedVariant === 'B' ? 'primary' : 'secondary'" @click="selectedVariant = 'B'">Phương án B</UiButton>
          </div>
          <div class="rounded-card border border-ash bg-paper-soft p-4 whitespace-pre-line text-body text-charcoal wrap-anywhere">
            {{ activeText }}
          </div>
          <UiAlert v-if="activeCheck && activeCheck.loi.length" tone="error">
            <p class="font-semibold">Phát hiện {{ activeCheck.loi.length }} lỗi quy chế trên Phương án {{ selectedVariant }}:</p>
            <ul class="mt-1 list-disc pl-5 text-small">
              <li v-for="(err, idx) in activeCheck.loi" :key="idx">{{ err.lyDo }}</li>
            </ul>
          </UiAlert>
        </div>

        <div class="flex flex-col gap-2 lg:col-span-2">
          <figure v-if="draftPosterUrl" class="overflow-hidden rounded-card border border-ash bg-paper-soft">
            <img :src="draftPosterUrl" :alt="`Poster ${draftPost.brief}`" class="mx-auto max-h-80 w-full object-contain" />
            <figcaption class="border-t border-ash px-3 py-1.5 text-micro text-fog">
              {{ draftPost.poster_nguon === 'ai' ? 'Poster vẽ bởi Image AI' : 'Banner thương hiệu (SVG → PNG)' }}
            </figcaption>
          </figure>
          <p v-else class="rounded-card border border-ash bg-paper-soft p-4 text-small text-fog">Chưa có ảnh poster.</p>
        </div>
      </div>

      <template #footer>
        <UiButton v-if="draftPost.process_instance_id" variant="link" @click="navigate('track', { id: draftPost.process_instance_id })">
          Theo dõi {{ t('hoSo') }} đã gửi
        </UiButton>
        <span v-else class="text-micro text-fog">Chọn phương án đề xuất rồi gửi cấp duyệt xem trước và đăng bài.</span>
        <UiButton v-if="draftPost.trang_thai === 'nhap'" id="tt-submit-approval" variant="primary" :disabled="submitting || !!busy"
          @click="submitForApproval(draftPost.id, selectedVariant)">
          {{ submitting ? 'Đang gửi…' : `Gửi duyệt (Phương án ${selectedVariant})` }}
        </UiButton>
      </template>
    </UiPanel>

    <!-- 4. Published & Draft Posts Tracking -->
    <UiPanel title="Danh sách bài truyền thông & Khách hàng từ kênh"
      :description="`Theo dõi trạng thái duyệt, chứng từ Hộp đen và lượng tương tác tạo ${t('hoSo')} mới.`">
      <template #actions>
        <UiButton id="tt-sync-now" size="sm" variant="primary" :disabled="syncing || !!busy" @click="syncNow">
          {{ syncing ? 'Đang đồng bộ…' : 'Đồng bộ bình luận ngay' }}
        </UiButton>
        <UiButton size="sm" :disabled="!!busy" @click="refreshData">Làm mới</UiButton>
      </template>

      <div v-if="simResult" class="mb-4 flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span class="text-small font-semibold text-charcoal">Kết quả phản hồi bình luận: {{ simResult.baiBrief }}</span>
          <UiBadge :tone="simResult.kiemSoatOk ? 'good' : 'wait'">
            {{ simResult.kiemSoatOk ? 'Đạt chuẩn EKG' : 'Dùng mẫu an toàn EKG' }}
          </UiBadge>
        </div>
        <p class="text-small text-fog"><strong>Khách bình luận:</strong> {{ simResult.message }}</p>
        <p class="text-small text-charcoal"><strong>Trả lời công khai (không lộ giá):</strong> {{ simResult.traLoiCongKhai }}</p>
        <p class="whitespace-pre-line text-small text-charcoal"><strong>Tin nhắn riêng Messenger (đúng giá EKG):</strong> {{ simResult.tinRieng }}</p>
      </div>

      <p v-if="!posts.length" class="py-6 text-center text-body text-fog">
        Chưa có bài truyền thông nào. Hãy nhập yêu cầu ở khung trên và bấm Chạy AI Agent.
      </p>
      <div v-else class="overflow-x-auto">
        <table class="w-full border-collapse text-small">
          <thead>
            <tr class="border-b border-ash text-left text-micro font-semibold text-fog">
              <th scope="col" class="pb-2 pr-3">Nội dung yêu cầu</th>
              <th scope="col" class="px-2.5 pb-2 whitespace-nowrap">Trạng thái</th>
              <th scope="col" class="px-2.5 pb-2 whitespace-nowrap">Tương tác & Khách</th>
              <th scope="col" class="px-2.5 pb-2 whitespace-nowrap">Thời điểm</th>
              <th scope="col" class="pb-2 pl-2.5 whitespace-nowrap">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="post in posts" :key="post.id" class="border-b border-ash last:border-b-0">
              <td class="py-2.5 pr-3">
                <p class="font-medium text-charcoal wrap-anywhere">{{ post.brief }}</p>
                <p class="text-micro text-fog">
                  Phương án {{ post.phuong_an_chon }} · {{ post.che_do === 'facebook' ? 'Facebook thật' : 'Sandbox' }}
                  <template v-if="post.hop_den_seq">
                    · <a class="text-blue underline" :href="routeOf('hopDenChiTiet', { seq: post.hop_den_seq })">Hộp đen #{{ post.hop_den_seq }}</a>
                  </template>
                </p>
              </td>
              <td class="px-2.5 py-2.5 whitespace-nowrap">
                <UiBadge :tone="postStatusBadge(post.trang_thai).tone">{{ postStatusBadge(post.trang_thai).label }}</UiBadge>
              </td>
              <td class="px-2.5 py-2.5 whitespace-nowrap tabular-nums text-charcoal">
                {{ post.soBinhLuan }} bình luận · {{ post.soTinNhan }} tin nhắn · <strong>{{ post.soKhach }} khách</strong>
              </td>
              <td class="px-2.5 py-2.5 whitespace-nowrap text-fog tabular-nums">
                {{ dateTime(post.dang_luc || post.tao_luc) }}
              </td>
              <td class="py-2.5 pl-2.5 whitespace-nowrap">
                <div class="flex flex-wrap items-center gap-2">
                  <UiButton size="sm" variant="link" @click="openDraft(post)">Xem</UiButton>
                  <UiButton v-if="post.trang_thai === 'nhap'" size="sm" :disabled="submitting || !!busy"
                    @click="submitForApproval(post.id, post.phuong_an_chon)">Gửi duyệt</UiButton>
                  <UiButton v-if="post.trang_thai === 'da-dang'" size="sm" :disabled="simBusyId === post.id || !!busy"
                    @click="simulateComment(post)">
                    {{ simBusyId === post.id ? 'Đang chạy…' : 'Giả lập bình luận' }}
                  </UiButton>
                  <UiButton v-if="post.process_instance_id" size="sm" variant="link"
                    @click="navigate('track', { id: post.process_instance_id })">{{ T('hoSo') }}</UiButton>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </UiPanel>

    <!-- 5. Interactive Messenger Chatbot Sandbox Tester -->
    <UiPanel id="tt-bot-sandbox" title="Thử chat với bot tư vấn EKG"
      :description="`Gõ câu hỏi về giá hoặc để lại SĐT ngay tại đây để kiểm thử bot báo đúng số liệu EKG và tự mở ${t('hoSo')} mới.`">
      <template #actions>
        <DauAi nhan="Bot bám sát EKG" />
      </template>

      <div class="flex flex-col gap-3">
        <div v-if="posts.length" class="flex flex-wrap items-center gap-2">
          <label for="tt-chat-post" class="text-small font-medium text-fog">Ngữ cảnh bài viết:</label>
          <select id="tt-chat-post" v-model="chatPostId" :class="input" class="max-w-md flex-1">
            <option value="">Toàn bộ danh mục EKG hiện tại</option>
            <option v-for="p in posts" :key="p.id" :value="p.id">{{ p.brief }}</option>
          </select>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <span class="text-micro font-medium text-fog">Câu hỏi thử nhanh:</span>
          <UiButton v-for="(q, idx) in chatQuickPrompts" :key="idx" size="sm" wrap :disabled="chatSending || !!busy"
            @click="sendTestChat(q)">
            {{ q }}
          </UiButton>
        </div>

        <div v-if="chatHistory.length" class="flex max-h-80 flex-col gap-2.5 overflow-y-auto rounded-card border border-ash bg-paper-soft p-3.5">
          <div v-for="(turn, idx) in chatHistory" :key="idx"
            class="flex flex-col gap-1 rounded-card border p-3"
            :class="turn.role === 'khach' ? 'border-ash bg-canvas self-end max-w-xl' : 'border-blue bg-blue-tint self-start max-w-xl'">
            <div class="flex items-center justify-between gap-2">
              <span class="text-micro font-semibold text-fog">{{ turn.role === 'khach' ? 'Khách hàng' : 'Bot tư vấn AI' }}</span>
              <UiBadge v-if="turn.kiemSoat" :tone="kiemSoatTone(turn.kiemSoat.trangThai)">
                {{ turn.kiemSoat.trangThai === 'hop-le' ? 'Đạt chuẩn EKG' : 'Đã chặn & dùng mẫu an toàn' }}
              </UiBadge>
            </div>
            <p class="whitespace-pre-line text-small text-charcoal wrap-anywhere">{{ turn.text }}</p>
          </div>
        </div>

        <div v-if="latestLead" id="tt-lead-created" class="flex flex-wrap items-center justify-between gap-3 rounded-card border border-blue bg-blue-tint p-3.5">
          <div class="flex flex-col gap-0.5">
            <p class="text-small font-semibold text-blue-deep">
              {{ latestLead.daTaoMoiLead ? `Bot đã tự mở ${t('hoSo')} khách hàng mới!` : `Khách đã có ${t('hoSo')} trong 24 giờ qua (chống trùng lặp)` }}
            </p>
            <p class="text-micro text-charcoal">
              {{ latestLead.lead.ho_ten }} · SĐT {{ latestLead.lead.sdt }} · {{ latestLead.lead.san_pham }}
            </p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <UiButton size="sm" variant="primary" @click="navigate('tasks')">Mở {{ T('hopViec') }}</UiButton>
            <UiButton v-if="latestLead.lead.process_instance_id" size="sm"
              @click="navigate('track', { id: latestLead.lead.process_instance_id })">
              Xem {{ t('hoSo') }}
            </UiButton>
          </div>
        </div>

        <div class="flex flex-col gap-2 sm:flex-row">
          <input id="tt-chat-input" v-model="chatInput" :class="input" class="flex-1" maxlength="800" :disabled="chatSending || !!busy"
            placeholder="Nhập câu hỏi về giá hoặc để lại tên + SĐT để thử tạo khách hàng mới…"
            @keyup.enter="sendTestChat()" />
          <UiButton id="tt-chat-send" variant="primary" :disabled="!chatInput.trim() || chatSending || !!busy" @click="sendTestChat()">
            {{ chatSending ? 'Bot đang trả lời…' : 'Gửi tin' }}
          </UiButton>
        </div>

        <UiAlert v-if="chatError" tone="error">{{ chatError }}</UiAlert>
      </div>
    </UiPanel>
  </div>
</template>
