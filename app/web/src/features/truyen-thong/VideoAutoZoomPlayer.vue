<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Real-time Auto-Zoom Video Director Player: plays authenticated video with smooth CSS focus-zoom on AI highlight timestamps. -->
<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import UiBadge from '../../ui/UiBadge.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import type { VideoAiMeta, VideoZoomCue } from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({
  videoMeta: { type: Object as PropType<VideoAiMeta>, required: true },
  editable: { type: Boolean, default: false },
  callApi: { type: Function as PropType<CallApi>, default: api },
})
const emit = defineEmits<{
  'toggle-zoom': [enabled: boolean]
}>()

const videoEl = ref<HTMLVideoElement | null>(null)
const videoUrl = ref('')
const loading = ref(false)
const loadError = ref('')
const currentTime = ref(0)
const duration = ref(0)
const autoZoomOn = ref(props.videoMeta.batAutoZoom !== false)

watch(() => props.videoMeta.batAutoZoom, (v) => {
  autoZoomOn.value = v !== false
})

const activeCue = computed<VideoZoomCue | null>(() => {
  if (!autoZoomOn.value) return null
  const t = currentTime.value
  return props.videoMeta.cues.find((c) => t >= c.startSec && t <= c.endSec) ?? null
})

const zoomStyle = computed(() => {
  const cue = activeCue.value
  if (!cue) {
    return {
      transform: 'scale(1)',
      transformOrigin: '50% 50%',
    }
  }
  return {
    transform: `scale(${cue.zoom})`,
    transformOrigin: `${cue.focusX}% ${cue.focusY}%`,
  }
})

function fmtSec(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`
}

function revokeUrl() {
  if (videoUrl.value && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(videoUrl.value)
  }
  videoUrl.value = ''
}

async function loadVideo(key: string) {
  revokeUrl()
  loadError.value = ''
  if (!key) return
  loading.value = true
  try {
    const blob = await props.callApi<Blob>(`/truyen-thong/media?key=${encodeURIComponent(key)}`, { raw: true })
    if (props.videoMeta.mediaKey !== key) return
    if (blob && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      videoUrl.value = URL.createObjectURL(blob)
    }
  } catch (e) {
    if (props.videoMeta.mediaKey === key) {
      loadError.value = (e as Error)?.message || 'Chưa tải được video xem trước.'
    }
  } finally {
    if (props.videoMeta.mediaKey === key) loading.value = false
  }
}

function onTimeUpdate() {
  if (videoEl.value) currentTime.value = videoEl.value.currentTime
}

function onLoadedMetadata() {
  if (videoEl.value && Number.isFinite(videoEl.value.duration)) {
    duration.value = videoEl.value.duration
  }
}

function jumpToCue(cue: VideoZoomCue) {
  const el = videoEl.value
  if (!el) return
  if (!autoZoomOn.value) {
    autoZoomOn.value = true
    if (props.editable) emit('toggle-zoom', true)
  }
  el.currentTime = cue.startSec + 0.05
  currentTime.value = cue.startSec + 0.05
  void el.play().catch(() => {})
}

function toggleAutoZoom() {
  const next = !autoZoomOn.value
  autoZoomOn.value = next
  if (props.editable) emit('toggle-zoom', next)
}

watch(() => props.videoMeta.mediaKey, loadVideo, { immediate: true })
onBeforeUnmount(revokeUrl)
</script>

<template>
  <div class="flex flex-col border-y border-ash bg-paper-soft">
    <!-- Cinema Viewport with Live CSS Focus-Zoom -->
    <div class="relative overflow-hidden bg-ink">
      <div v-if="loading" class="flex h-56 items-center justify-center gap-2 text-small text-canvas">
        <TruyenThongIcon name="loader" size="sm" class="animate-spin" />
        <span>Đang tải video…</span>
      </div>
      <div v-else-if="loadError" class="flex h-44 items-center justify-center px-4 text-center text-small text-amber-tint">
        {{ loadError }}
      </div>
      <div v-else class="relative overflow-hidden">
        <video ref="videoEl" :src="videoUrl" controls playsinline
          class="mx-auto block max-h-80 w-full object-contain transition-transform duration-700 ease-out"
          :style="zoomStyle"
          @timeupdate="onTimeUpdate"
          @loadedmetadata="onLoadedMetadata" />

        <!-- Real-time Auto-Zoom HUD Pill -->
        <div v-if="activeCue"
          class="pointer-events-none absolute top-3 left-3 inline-flex items-center gap-1.5 rounded-pill border border-blue bg-ink/80 px-3 py-1 text-micro font-semibold text-canvas shadow-subtle">
          <span class="size-2 animate-pulse rounded-pill bg-green" aria-hidden="true" />
          <TruyenThongIcon name="zoom-in" size="xs" />
          <span>Auto-Zoom {{ activeCue.zoom }}x · {{ activeCue.nhan }}</span>
        </div>
      </div>
    </div>

    <!-- AI Video Director Bar: Summary + Auto-Zoom Toggle + Clickable Highlight Timeline -->
    <div class="flex flex-col gap-2.5 border-t border-ash bg-paper-soft px-3.5 py-3">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap items-center gap-1.5">
          <span class="inline-flex items-center gap-1 text-micro font-semibold text-charcoal">
            <TruyenThongIcon name="video" size="xs" class="text-blue" />
            <span>Video AI Director</span>
          </span>
          <UiBadge :tone="videoMeta.nguonPhanTich === 'gemini' ? 'good' : 'current'">
            {{ videoMeta.nguonPhanTich === 'gemini' ? 'Gemini đã xem video' : 'Mốc Auto-Zoom gợi ý' }}
          </UiBadge>
          <span v-if="duration > 0" class="text-micro tabular-nums text-fog">{{ fmtSec(currentTime) }} / {{ fmtSec(duration) }}</span>
        </div>

        <button type="button" role="switch" :aria-checked="autoZoomOn"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-pill border px-2.5 py-0.5 text-micro font-semibold transition"
          :class="autoZoomOn ? 'border-blue bg-blue-tint text-blue-deep' : 'border-ash bg-canvas text-steel hover:text-charcoal'"
          @click="toggleAutoZoom">
          <TruyenThongIcon name="zoom-in" size="xs" />
          <span>{{ autoZoomOn ? 'Auto-Zoom: Bật' : 'Auto-Zoom: Tắt' }}</span>
        </button>
      </div>

      <p v-if="videoMeta.tomTatNoiDung" class="text-micro text-steel">
        <strong class="text-charcoal">AI tóm tắt clip:</strong> {{ videoMeta.tomTatNoiDung }}
      </p>

      <!-- Clickable Highlight Jump Chips -->
      <div v-if="videoMeta.cues.length" class="flex flex-wrap gap-1.5">
        <button v-for="(cue, idx) in videoMeta.cues" :key="idx" type="button"
          class="inline-flex cursor-pointer items-center gap-1.5 rounded-pill border px-2.5 py-1 text-micro transition"
          :class="activeCue === cue
            ? 'border-blue bg-blue text-canvas font-semibold shadow-subtle'
            : 'border-ash bg-canvas text-steel hover:border-blue hover:bg-blue-tint hover:text-blue-deep'"
          :title="cue.lyDo || `Nhảy tới ${fmtSec(cue.startSec)} và zoom ${cue.zoom}x`"
          @click="jumpToCue(cue)">
          <TruyenThongIcon name="play" size="xs" />
          <span class="tabular-nums font-semibold">{{ fmtSec(cue.startSec) }}–{{ fmtSec(cue.endSec) }}</span>
          <span>{{ cue.nhan }}</span>
          <span class="opacity-75">{{ cue.zoom }}x</span>
        </button>
      </div>
    </div>
  </div>
</template>
