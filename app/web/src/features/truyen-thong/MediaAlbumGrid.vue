<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Authentic Facebook Multi-Photo Album Grid (1, 2, 3, 4+ layout) with authenticated blob loading & optional draft editing. -->
<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import TruyenThongIcon from './TruyenThongIcon.vue'
import type { MediaAttachmentItem } from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({
  items: { type: Array as PropType<MediaAttachmentItem[]>, default: () => [] },
  fallbackPosterUrl: { type: String, default: '' },
  posterCaption: { type: String, default: '' },
  posterSha: { type: String, default: '' },
  editable: { type: Boolean, default: false },
  callApi: { type: Function as PropType<CallApi>, default: api },
})
const emit = defineEmits<{
  remove: [key: string]
  promote: [key: string]
}>()

const urlMap = ref<Record<string, string>>({})
const activeKey = ref('')

const photoItems = computed(() => props.items.filter((m) => m.loai === 'anh'))
const visibleTiles = computed(() => photoItems.value.slice(0, 4))
const extraCount = computed(() => Math.max(0, photoItems.value.length - 4))
const realPhotoCount = computed(() => photoItems.value.filter((m) => m.nguon === 'upload').length)
const lightboxUrl = computed(() => (activeKey.value ? urlMap.value[activeKey.value] ?? '' : ''))

function revokeAll() {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    for (const u of Object.values(urlMap.value)) URL.revokeObjectURL(u)
  }
  urlMap.value = {}
}

async function syncBlobs(list: MediaAttachmentItem[]) {
  const wanted = new Set(list.filter((m) => m.loai === 'anh').map((m) => m.key))
  // Revoke removed items
  const next: Record<string, string> = { ...urlMap.value }
  for (const k of Object.keys(next)) {
    if (!wanted.has(k)) {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(next[k])
      delete next[k]
    }
  }
  urlMap.value = next

  const missing = [...wanted].filter((k) => !urlMap.value[k])
  if (!missing.length) return
  await Promise.all(missing.map(async (key) => {
    try {
      const blob = await props.callApi<Blob>(`/truyen-thong/media?key=${encodeURIComponent(key)}`, { raw: true })
      if (!wanted.has(key)) return
      if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
        urlMap.value = { ...urlMap.value, [key]: URL.createObjectURL(blob) }
      }
    } catch { /* ignore individual load failure */ }
  }))
}

watch(() => props.items, (list) => { void syncBlobs(list) }, { immediate: true, deep: true })
onBeforeUnmount(revokeAll)
</script>

<template>
  <figure v-if="photoItems.length || fallbackPosterUrl" class="border-y border-ash bg-paper-soft">
    <!-- Multi-photo Facebook Album Grid (>= 2 photos) -->
    <div v-if="photoItems.length >= 2" class="grid grid-cols-2 gap-1 bg-ash">
      <div v-for="(item, idx) in visibleTiles" :key="item.key"
        class="relative overflow-hidden bg-paper-soft"
        :class="photoItems.length === 3 && idx === 0 ? 'row-span-2 h-72' : (photoItems.length === 3 ? 'h-36' : 'h-56')">
        <button type="button" class="block size-full cursor-pointer" :title="item.ten" @click="activeKey = item.key">
          <img v-if="urlMap[item.key]" :src="urlMap[item.key]" :alt="item.ten" class="size-full object-cover transition hover:opacity-95" />
          <span v-else class="flex size-full items-center justify-center text-fog">
            <TruyenThongIcon name="loader" size="sm" class="animate-spin" />
          </span>
        </button>

        <!-- Source badge on corner -->
        <span class="pointer-events-none absolute top-2 left-2 rounded-pill px-2 py-0.5 text-label font-semibold shadow-subtle"
          :class="item.nguon === 'upload' ? 'bg-ink/75 text-canvas' : 'bg-blue/90 text-canvas'">
          {{ item.nguon === 'upload' ? 'Ảnh thật' : 'Banner EKG' }}
        </span>

        <!-- +N overlay on 4th tile -->
        <div v-if="idx === 3 && extraCount > 0"
          class="pointer-events-none absolute inset-0 flex items-center justify-center bg-ink/55 font-display text-heading font-extrabold text-canvas">
          +{{ extraCount }}
        </div>
      </div>
    </div>

    <!-- Single Photo (either single item in media_items or legacy fallbackPosterUrl) -->
    <div v-else class="bg-paper-soft">
      <img v-if="photoItems[0] && urlMap[photoItems[0].key]" :src="urlMap[photoItems[0].key]" :alt="photoItems[0].ten"
        class="mx-auto max-h-80 w-full object-contain" />
      <img v-else-if="fallbackPosterUrl" :src="fallbackPosterUrl" alt="Poster bài đăng"
        class="mx-auto max-h-80 w-full object-contain" />
    </div>

    <!-- Inline Lightbox Preview when user clicks an album photo -->
    <div v-if="lightboxUrl" class="flex flex-col gap-2 border-t border-ash bg-ink p-3">
      <div class="flex items-center justify-between gap-2 text-micro text-canvas">
        <span>Xem ảnh phóng lớn ({{ photoItems.findIndex((p) => p.key === activeKey) + 1 }}/{{ photoItems.length }})</span>
        <button type="button" class="cursor-pointer rounded-pill border border-smoke px-2.5 py-0.5 text-micro text-canvas hover:bg-canvas/10"
          @click="activeKey = ''">
          Đóng ảnh
        </button>
      </div>
      <img :src="lightboxUrl" alt="Ảnh phóng lớn" class="mx-auto max-h-80 w-full rounded-button object-contain" />
    </div>

    <!-- Editable Album Strip (reorder cover / remove photos on draft) -->
    <div v-if="editable && photoItems.length > 0" class="flex flex-wrap items-center gap-2 border-t border-ash bg-canvas px-3 py-2">
      <span class="text-micro font-semibold text-steel">Album ({{ photoItems.length }} ảnh):</span>
      <div v-for="(item, idx) in photoItems" :key="item.key"
        class="inline-flex items-center gap-1.5 rounded-pill border border-ash bg-paper-soft py-0.5 pr-1.5 pl-1 text-micro">
        <img v-if="urlMap[item.key]" :src="urlMap[item.key]" :alt="item.ten" class="size-5 rounded-pill object-cover" />
        <span class="max-w-28 truncate text-charcoal">{{ item.nguon === 'ai' ? 'Banner EKG' : item.ten }}</span>
        <button v-if="idx > 0" type="button" class="cursor-pointer text-blue hover:underline" title="Đặt làm ảnh đầu tiên"
          @click="emit('promote', item.key)">
          Bìa
        </button>
        <button type="button" class="cursor-pointer text-fog hover:text-red" title="Gỡ ảnh khỏi bài"
          @click="emit('remove', item.key)">
          ×
        </button>
      </div>
    </div>

    <!-- Footer Caption Bar -->
    <figcaption class="flex flex-wrap items-center justify-between gap-2 border-t border-ash px-4 py-1.5 text-micro text-fog">
      <span class="inline-flex items-center gap-1.5">
        <TruyenThongIcon name="image" size="xs" />
        <span v-if="photoItems.length >= 2">
          Album {{ photoItems.length }} ảnh ({{ realPhotoCount }} ảnh thật{{ photoItems.length - realPhotoCount > 0 ? ' + Banner EKG' : '' }}) · Đăng nhiều ảnh thật lên Facebook
        </span>
        <span v-else-if="photoItems[0]?.nguon === 'upload'">Ảnh thật tải lên ({{ photoItems[0].ten }})</span>
        <span v-else>{{ posterCaption || 'Poster thương hiệu' }}</span>
      </span>
      <span v-if="posterSha" class="font-mono">SHA {{ posterSha.slice(0, 8) }}</span>
    </figcaption>
  </figure>
</template>
