<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Posts table for the AI Customer Channel screen; hides wide metric columns when the detail drawer opens. -->
<script setup lang="ts">
import { ref, computed, type PropType } from 'vue'
import { dateTime } from '../../core/format.ts'
import { card } from '../../ui/classes.ts'
import UiAlert from '../../ui/UiAlert.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import { postStatusBadge, type BaiTruyenThongItem } from './truyen-thong.ts'

type PostFilter = 'all' | 'cho-duyet' | 'da-dang' | 'nhap'

const props = defineProps({
  posts: { type: Array as PropType<BaiTruyenThongItem[]>, default: () => [] },
  thumbUrls: { type: Object as PropType<Record<string, string>>, default: () => ({}) },
  selectedPostId: { type: String, default: '' },
  compact: { type: Boolean, default: false },
  filter: { type: String as PropType<PostFilter | undefined>, default: undefined },
  hideToolbar: { type: Boolean, default: false },
  isLiveFb: { type: Boolean, default: false },
  coQuyenCauHinh: { type: Boolean, default: false },
  syncing: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  error: { type: String, default: '' },
})

const emit = defineEmits<{
  select: [post: BaiTruyenThongItem]
  sync: []
  'open-settings': []
  'update:filter': [filter: PostFilter]
}>()

const localFilter = ref<PostFilter>('all')

const effectiveFilter = computed<PostFilter>({
  get: () => props.filter ?? localFilter.value,
  set: (v) => {
    localFilter.value = v
    emit('update:filter', v)
  },
})

const counts = computed(() => ({
  all: props.posts.length,
  'cho-duyet': props.posts.filter((p) => p.trang_thai === 'cho-duyet').length,
  'da-dang': props.posts.filter((p) => p.trang_thai === 'da-dang').length,
  nhap: props.posts.filter((p) => p.trang_thai === 'nhap').length,
}))

const filteredPosts = computed(() => (
  effectiveFilter.value === 'all' ? props.posts : props.posts.filter((p) => p.trang_thai === effectiveFilter.value)
))

const FILTERS: ReadonlyArray<{ id: PostFilter; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'cho-duyet', label: 'Chờ duyệt' },
  { id: 'da-dang', label: 'Đã đăng' },
  { id: 'nhap', label: 'Nháp' },
]

function postMeta(post: BaiTruyenThongItem): string {
  const parts: string[] = []
  const dt = dateTime(post.dang_luc || post.tao_luc)
  if (dt) parts.push(dt)
  if (post.hop_den_seq) parts.push(`Hộp đen #${post.hop_den_seq}`)
  return parts.join(' · ')
}

function onRowKeydown(post: BaiTruyenThongItem, ev: KeyboardEvent) {
  if (ev.target !== ev.currentTarget) return
  if (ev.key === 'Enter' || ev.key === ' ') {
    ev.preventDefault()
    emit('select', post)
  }
}
</script>

<template>
  <div class="flex flex-col gap-3" :class="compact ? 'lg:min-h-0 lg:flex-1' : ''">
    <div v-if="!hideToolbar" class="flex flex-wrap items-center justify-between gap-2.5">
      <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc trạng thái bài đăng">
        <button v-for="f in FILTERS" :key="f.id" :id="`bbd-filter-${f.id}`" type="button"
          :aria-pressed="effectiveFilter === f.id"
          class="cursor-pointer rounded-pill border px-3 py-1 text-micro font-semibold transition"
          :class="effectiveFilter === f.id ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:bg-paper-soft'"
          @click="effectiveFilter = f.id">
          <span>{{ f.label }}</span>
          <span v-if="f.id !== 'all' && counts[f.id]" class="ml-1 tabular-nums opacity-80">{{ counts[f.id] }}</span>
        </button>
      </div>

      <div class="flex shrink-0 items-center gap-2">
        <UiButton v-if="isLiveFb" id="bbd-sync-fb" size="sm" :disabled="syncing" @click="emit('sync')">
          <span class="inline-flex items-center gap-1.5 whitespace-nowrap">
            <TruyenThongIcon name="refresh-cw" size="xs" :class="syncing ? 'animate-spin' : ''" />
            <span>{{ syncing ? 'Đang đồng bộ…' : 'Đồng bộ Facebook' }}</span>
          </span>
        </UiButton>
        <UiButton v-else-if="coQuyenCauHinh" size="sm" variant="link" @click="emit('open-settings')">
          Kết nối Facebook thật
        </UiButton>
      </div>
    </div>

    <UiAlert v-if="error" tone="error" class="shrink-0">{{ error }}</UiAlert>

    <div v-if="!error || filteredPosts.length"
      :class="[card, compact ? 'flex min-h-0 flex-1 flex-col overflow-hidden lg:h-full lg:max-h-side' : 'overflow-hidden']">
      <p v-if="loading && !filteredPosts.length" class="py-10 text-center text-small text-fog">
        Đang tải danh sách bài đăng…
      </p>
      <p v-else-if="!filteredPosts.length" class="py-10 text-center text-small text-fog">
        Chưa có bài đăng nào trong mục này.
      </p>

      <div v-else :class="compact ? 'min-h-0 flex-1 overflow-y-auto' : 'overflow-x-auto'">
        <table class="w-full border-collapse text-left text-small">
          <thead :class="compact ? 'sticky top-0 z-10 bg-paper' : ''">
            <tr class="border-b border-ash bg-paper text-micro font-semibold tracking-wide text-steel uppercase">
              <th scope="col" class="px-3 py-2.5 whitespace-nowrap">Bài</th>
              <th scope="col" class="px-3 py-2.5 whitespace-nowrap" :class="compact ? 'text-right' : ''">Trạng thái</th>
              <th v-if="!compact" id="bbd-th-binh-luan" scope="col" data-col="wide" class="px-3 py-2.5 whitespace-nowrap">Bình luận</th>
              <th v-if="!compact" id="bbd-th-tin-nhan" scope="col" data-col="wide" class="px-3 py-2.5 whitespace-nowrap">Tin nhắn</th>
              <th v-if="!compact" id="bbd-th-khach-moi" scope="col" data-col="wide" class="px-3 py-2.5 whitespace-nowrap">Khách mới</th>
              <th v-if="!compact" id="bbd-th-tu-dong" scope="col" data-col="wide" class="px-3 py-2.5 whitespace-nowrap">Trả lời tự động</th>
            </tr>
          </thead>

          <tbody>
            <tr v-for="post in filteredPosts" :key="post.id"
              :id="`bbd-row-${post.id}`"
              :data-post-id="post.id"
              :aria-current="selectedPostId === post.id ? 'true' : undefined"
              tabindex="0"
              class="cursor-pointer border-b border-ash transition last:border-b-0 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
              :class="selectedPostId === post.id ? 'bg-blue-tint' : 'bg-canvas hover:bg-row-hover'"
              @click="emit('select', post)"
              @keydown="onRowKeydown(post, $event)">
              <!-- Bài -->
              <td class="px-3 py-2.5 align-middle" :class="selectedPostId === post.id ? 'border-l-4 border-l-blue' : ''">
                <div class="flex items-center gap-2.5">
                  <img v-if="thumbUrls[post.id]" :src="thumbUrls[post.id]" :alt="post.brief"
                    class="size-10 shrink-0 rounded-button border border-ash object-cover" />
                  <span v-else class="flex size-10 shrink-0 items-center justify-center rounded-button border border-ash bg-paper-soft text-fog">
                    <TruyenThongIcon :name="post.video_meta?.mediaKey ? 'video' : (post.poster_key ? 'image' : 'file-check')" size="sm" />
                  </span>
                  <div class="min-w-0" :class="compact ? 'max-w-52' : 'max-w-72'">
                    <p class="truncate font-semibold text-charcoal" :title="post.brief">{{ post.brief }}</p>
                    <p v-if="postMeta(post)" class="truncate text-micro tabular-nums text-fog">{{ postMeta(post) }}</p>
                  </div>
                </div>
              </td>

              <!-- Trạng thái -->
              <td class="px-3 py-2.5 align-middle whitespace-nowrap" :class="compact ? 'text-right' : ''">
                <div class="flex items-center" :class="compact ? 'justify-end' : ''">
                  <UiBadge :tone="postStatusBadge(post.trang_thai).tone">
                    {{ postStatusBadge(post.trang_thai).label }}
                  </UiBadge>
                </div>
              </td>

              <!-- Bình luận (wide) -->
              <td v-if="!compact" data-col="wide" class="px-3 py-2.5 align-middle tabular-nums text-charcoal">
                {{ post.trang_thai === 'da-dang' ? post.soBinhLuan : '—' }}
              </td>

              <!-- Tin nhắn (wide) -->
              <td v-if="!compact" data-col="wide" class="px-3 py-2.5 align-middle tabular-nums text-charcoal">
                {{ post.trang_thai === 'da-dang' ? post.soTinNhan : '—' }}
              </td>

              <!-- Khách mới (wide) -->
              <td v-if="!compact" data-col="wide" class="px-3 py-2.5 align-middle tabular-nums">
                <strong v-if="post.trang_thai === 'da-dang'" class="font-bold text-charcoal">{{ post.soKhach }}</strong>
                <span v-else class="text-fog">—</span>
              </td>

              <!-- Trả lời tự động (wide) -->
              <td v-if="!compact" data-col="wide" class="px-3 py-2.5 align-middle whitespace-nowrap">
                <UiBadge v-if="post.trang_thai === 'da-dang'" :tone="post.bot_hoat_dong !== false ? 'good' : 'wait'">
                  {{ post.bot_hoat_dong !== false ? 'Bật' : 'Tạm dừng' }}
                </UiBadge>
                <span v-else class="text-fog">—</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
