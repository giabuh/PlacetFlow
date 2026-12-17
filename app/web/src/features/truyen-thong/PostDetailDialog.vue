<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Rich Post Detail Modal: Facebook post preview (A/B + full poster + real FB permalink),
     locked EKG snapshot, compliance result, comments/Messenger interactions & leads from this post. -->
<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, type PropType } from 'vue'
import { api } from '../../core/api.ts'
import { dateTime } from '../../core/format.ts'
import { routeOf } from '../../core/router.ts'
import { initials } from '../../layout/nav.ts'
import UiDialog from '../../ui/UiDialog.vue'
import UiButton from '../../ui/UiButton.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import {
  giaiDoanBadge,
  kiemSoatLabel,
  kiemSoatTone,
  postStatusBadge,
  type BaiTruyenThongItem,
  type KhachTuKenhRow,
  type PhuongAnKey,
  type TuongTacFbRow,
} from './truyen-thong.ts'

const props = defineProps({
  post: { type: Object as PropType<BaiTruyenThongItem | null>, default: null },
  pageName: { type: String, default: 'Fanpage chính thức' },
})
const emit = defineEmits<{
  close: []
  'edit-in-studio': [post: BaiTruyenThongItem]
  track: [pid: string]
}>()

const variant = ref<PhuongAnKey>('A')
const posterUrl = ref('')
const loading = ref(false)
const loadErr = ref('')
const tuongTac = ref<TuongTacFbRow[]>([])
const khach = ref<KhachTuKenhRow[]>([])

const activeText = computed(() => (variant.value === 'B' ? props.post?.ban_b ?? '' : props.post?.ban_a ?? ''))
const activeCheck = computed(() => (variant.value === 'B' ? props.post?.kiem_soat?.B : props.post?.kiem_soat?.A))
const realFbLink = computed(() => {
  const link = props.post?.fb_permalink || ''
  return /^https?:\/\//i.test(link) ? link : ''
})
const dialogDesc = computed(() => {
  if (!props.post) return ''
  const parts = [
    postStatusBadge(props.post.trang_thai).label,
    `Bản chọn: ${props.post.phuong_an_chon}`,
    dateTime(props.post.dang_luc || props.post.tao_luc),
  ].filter(Boolean)
  return parts.join(' · ')
})

function revokePoster() {
  if (posterUrl.value && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(posterUrl.value)
  }
  posterUrl.value = ''
}

async function loadDetails(post: BaiTruyenThongItem | null) {
  revokePoster()
  tuongTac.value = []
  khach.value = []
  loadErr.value = ''
  if (!post) return
  variant.value = post.phuong_an_chon === 'B' ? 'B' : 'A'
  loading.value = true
  const id = post.id
  try {
    const [detailRes, blob] = await Promise.all([
      api<{ tuongTac: TuongTacFbRow[]; khach: KhachTuKenhRow[] }>(`/truyen-thong/bai/${encodeURIComponent(id)}/tuong-tac`),
      post.poster_key
        ? api<Blob>(`/truyen-thong/bai/${encodeURIComponent(id)}/anh?v=${encodeURIComponent(post.poster_key)}`, { raw: true }).catch(() => null)
        : Promise.resolve(null),
    ])
    if (props.post?.id !== id) return
    tuongTac.value = detailRes.tuongTac ?? []
    khach.value = detailRes.khach ?? []
    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      posterUrl.value = URL.createObjectURL(blob)
    }
  } catch (e) {
    if (props.post?.id === id) loadErr.value = (e as Error)?.message || 'Không tải được chi tiết tương tác.'
  } finally {
    if (props.post?.id === id) loading.value = false
  }
}

watch(() => props.post, loadDetails, { immediate: true })
onBeforeUnmount(revokePoster)
</script>

<template>
  <UiDialog :open="Boolean(post)" wide info :title="post?.brief || 'Chi tiết bài đăng'" :description="dialogDesc"
    close-label="Đóng" @close="emit('close')">
    <template v-if="post">
      <!-- Quick Links & Variant Switcher -->
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash pb-3">
        <div class="flex flex-wrap items-center gap-2">
          <div role="radiogroup" aria-label="Xem phương án A/B"
            class="inline-flex rounded-button border border-ash bg-paper p-0.5">
            <button v-for="v in (['A', 'B'] as const)" :key="v" type="button"
              class="cursor-pointer rounded-input px-2.5 py-1 text-micro font-semibold transition"
              :class="variant === v ? 'bg-canvas text-blue-deep shadow-subtle' : 'text-steel hover:text-charcoal'"
              @click="variant = v">
              Phương án {{ v }}
            </button>
          </div>
          <UiBadge v-if="activeCheck" :tone="kiemSoatTone(activeCheck.trangThai)">
            {{ kiemSoatLabel(activeCheck.trangThai) }}
          </UiBadge>
          <UiBadge :tone="post.che_do === 'facebook' ? 'good' : 'wait'">
            {{ post.che_do === 'facebook' ? 'Facebook thật' : 'Sandbox' }}
          </UiBadge>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <a v-if="realFbLink" :href="realFbLink" target="_blank" rel="noopener noreferrer"
            class="inline-flex items-center gap-1 rounded-button border border-blue bg-blue-tint px-2.5 py-1 text-micro font-semibold text-blue-deep hover:opacity-85">
            <TruyenThongIcon name="globe" size="xs" />
            <span>Mở trên Facebook</span>
          </a>
          <a v-if="post.hop_den_seq" :href="routeOf('hopDenChiTiet', { seq: post.hop_den_seq })"
            class="inline-flex items-center gap-1 text-small font-medium text-blue hover:underline"
            @click="emit('close')">
            <TruyenThongIcon name="shield-check" size="xs" />
            <span>Hộp đen #{{ post.hop_den_seq }}</span>
          </a>
          <UiButton v-if="post.process_instance_id" size="sm" variant="link"
            @click="emit('close'); emit('track', post.process_instance_id)">
            Tiến độ
          </UiButton>
          <UiButton v-if="post.trang_thai !== 'da-dang'" size="sm" variant="primary"
            @click="emit('close'); emit('edit-in-studio', post)">
            <span class="inline-flex items-center gap-1">
              <TruyenThongIcon name="pen-line" size="xs" />
              <span>Mở trong Studio</span>
            </span>
          </UiButton>
        </div>
      </div>

      <UiAlert v-if="post.loi_dang" tone="error">Lỗi đăng tải: {{ post.loi_dang }}</UiAlert>
      <UiAlert v-if="loadErr" tone="wait">{{ loadErr }}</UiAlert>

      <div class="grid items-start gap-4 lg:grid-cols-12">
        <!-- Left: Full Facebook Post Preview -->
        <article class="overflow-hidden rounded-card border border-ash bg-canvas lg:col-span-7">
          <header class="flex items-center gap-2.5 px-4 pt-3">
            <div class="flex size-9 shrink-0 items-center justify-center rounded-pill bg-blue text-small font-bold text-canvas" aria-hidden="true">
              {{ initials(pageName) }}
            </div>
            <div class="min-w-0 flex-1">
              <p class="truncate text-small font-semibold text-charcoal">{{ pageName }}</p>
              <p class="text-micro text-fog">
                {{ dateTime(post.dang_luc || post.tao_luc) }} · Phương án {{ variant }} · Tạo bởi {{ post.tao_boi }}
              </p>
            </div>
          </header>

          <p class="whitespace-pre-line px-4 py-3 text-small text-charcoal wrap-anywhere">{{ activeText }}</p>

          <figure v-if="posterUrl" class="border-t border-ash bg-paper-soft">
            <img :src="posterUrl" :alt="post.brief" class="mx-auto max-h-80 w-full object-contain" />
            <figcaption class="flex items-center justify-between border-t border-ash px-4 py-1.5 text-micro text-fog">
              <span>{{ post.poster_nguon === 'ai' ? 'Poster AI' : 'Banner thương hiệu (SVG → PNG)' }}</span>
              <span v-if="post.poster_sha256" class="font-mono">SHA {{ post.poster_sha256.slice(0, 10) }}</span>
            </figcaption>
          </figure>
        </article>

        <!-- Right: EKG Truth Snapshot + Interactions + Leads -->
        <div class="flex flex-col gap-3 lg:col-span-5">
          <section class="flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-3">
            <p class="inline-flex items-center gap-1.5 text-small font-semibold text-charcoal">
              <TruyenThongIcon name="database" size="xs" class="text-blue" />
              <span>Dữ liệu EKG đối chiếu ({{ post.san_pham_snapshot?.length || 0 }})</span>
            </p>
            <div v-if="post.san_pham_snapshot?.length" class="flex flex-col gap-1.5">
              <div v-for="sp in post.san_pham_snapshot" :key="sp.id"
                class="rounded-button border border-ash bg-canvas p-2 text-micro">
                <p class="font-semibold text-charcoal">{{ sp.ten }}</p>
                <p class="mt-0.5 text-steel">
                  <strong v-if="sp.giaHienThi" class="text-blue-deep">{{ sp.giaHienThi }}</strong>
                  <span v-if="sp.uuDai"> · {{ sp.uuDai }}</span>
                </p>
                <p v-if="sp.chiNhanh || sp.hotline" class="text-fog">
                  <span v-if="sp.chiNhanh">{{ sp.chiNhanh }}</span>
                  <span v-if="sp.hotline"> · Hotline {{ sp.hotline }}</span>
                </p>
              </div>
            </div>
            <p v-else class="text-micro text-fog">Bài viết theo yêu cầu tổng quát.</p>
          </section>

          <section class="flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-3">
            <p class="inline-flex items-center gap-1.5 text-small font-semibold text-charcoal">
              <TruyenThongIcon name="user-plus" size="xs" class="text-blue" />
              <span>Khách hàng từ bài này ({{ khach.length }})</span>
            </p>
            <p v-if="loading" class="text-micro text-fog">Đang tải…</p>
            <p v-else-if="!khach.length" class="text-micro text-fog">Chưa có khách để lại thông tin từ bài này.</p>
            <ul v-else class="flex flex-col gap-1.5">
              <li v-for="k in khach" :key="k.id"
                class="flex flex-wrap items-center justify-between gap-2 rounded-button border border-ash bg-canvas p-2 text-micro">
                <div class="min-w-0 flex-1">
                  <p class="font-semibold text-charcoal">
                    {{ k.ho_ten || 'Khách quan tâm' }}
                    <span v-if="k.sdt" class="font-normal tabular-nums text-blue-deep"> · {{ k.sdt }}</span>
                  </p>
                  <p class="truncate text-fog">{{ k.san_pham }}<span v-if="k.nguoi_phu_trach"> · PT: {{ k.nguoi_phu_trach }}</span></p>
                </div>
                <UiBadge :tone="giaiDoanBadge(k.giai_doan).tone">{{ giaiDoanBadge(k.giai_doan).label }}</UiBadge>
              </li>
            </ul>
          </section>

          <section class="flex flex-col gap-2 rounded-card border border-ash bg-paper-soft p-3">
            <p class="inline-flex items-center gap-1.5 text-small font-semibold text-charcoal">
              <TruyenThongIcon name="messages-square" size="xs" class="text-blue" />
              <span>Bình luận &amp; Messenger ({{ tuongTac.length }})</span>
            </p>
            <p v-if="loading" class="text-micro text-fog">Đang tải…</p>
            <p v-else-if="!tuongTac.length" class="text-micro text-fog">Chưa ghi nhận bình luận hoặc tin nhắn nào.</p>
            <ul v-else class="flex max-h-60 flex-col gap-1.5 overflow-y-auto">
              <li v-for="tt in tuongTac" :key="tt.id"
                class="rounded-button border border-ash bg-canvas p-2 text-micro">
                <div class="flex items-center justify-between gap-2 text-fog">
                  <span class="font-semibold text-charcoal">
                    {{ tt.chieu === 'vao' ? (tt.sender_name || 'Khách') : 'Bot trả lời' }}
                    · {{ tt.loai === 'binh-luan' ? 'Bình luận' : 'Messenger' }}
                  </span>
                  <span class="tabular-nums">{{ dateTime(tt.tao_luc) }}</span>
                </div>
                <p class="mt-0.5 whitespace-pre-line text-steel wrap-anywhere">{{ tt.noi_dung }}</p>
                <p v-if="tt.phan_hoi" class="mt-1 rounded-input bg-paper-soft px-2 py-1 text-charcoal">
                  → {{ tt.phan_hoi }}
                </p>
              </li>
            </ul>
          </section>
        </div>
      </div>
    </template>
  </UiDialog>
</template>
