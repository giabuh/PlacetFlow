<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Topbar notification bell & light dropdown panel for customer-channel alerts (unclaimed > 3 min or silent-holder hand-back). -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE, RELOAD } from '../../core/run.ts'
import UiButton from '../../ui/UiButton.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import type { ThongBaoKenhKhachItem } from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({
  callApi: { type: Function as PropType<CallApi>, default: api },
})

const navigate = inject(NAVIGATE)!
const reloads = inject(RELOAD, null)
const rootRef = ref<HTMLElement | null>(null)
const open = ref(false)
const loading = ref(false)
const items = ref<ThongBaoKenhKhachItem[]>([])
const dismissed = ref<Set<string>>(new Set())
let timer: ReturnType<typeof setInterval> | null = null

const visible = computed(() => items.value.filter((i) => !dismissed.value.has(i.id)))
const unreadCount = computed(() => visible.value.length)
const badgeLabel = computed(() => (unreadCount.value > 9 ? '9+' : String(unreadCount.value)))
const liveText = computed(() => (unreadCount.value ? `Có ${unreadCount.value} thông báo kênh khách hàng` : ''))

const TITLE: Record<ThongBaoKenhKhachItem['loai'], string> = {
  'cho-lau': 'Khách chờ quá 3 phút',
  'tra-ve': 'Việc tư vấn đã trả về nhóm',
}
const ICON: Record<ThongBaoKenhKhachItem['loai'], string> = {
  'cho-lau': 'clock',
  'tra-ve': 'undo',
}

async function load() {
  loading.value = true
  try {
    const res = await props.callApi<{ items?: ThongBaoKenhKhachItem[] }>('/truyen-thong/thong-bao')
    items.value = Array.isArray(res?.items) ? res.items : []
  } catch { /* alerts are best effort */ } finally {
    loading.value = false
  }
}

if (reloads) {
  watch(reloads, () => { void load() })
}

function dismiss(id: string) {
  dismissed.value = new Set([...dismissed.value, id])
}

function openItem(item: ThongBaoKenhKhachItem) {
  open.value = false
  dismiss(item.id)
  if (item.taskId) {
    navigate('task', { id: item.taskId })
  } else {
    navigate('truyenThong', {}, { tab: 'hoi-thoai', khach: item.senderId })
  }
}

function openAll() {
  open.value = false
  navigate('truyenThong', {}, { tab: 'hoi-thoai' })
}

function onPointerDown(event: Event) {
  if (!open.value) return
  const target = event.target as Node | null
  if (target && rootRef.value?.contains?.(target)) return
  open.value = false
}

function onKeyDown(event: KeyboardEvent) {
  if (event.key === 'Escape' && open.value) open.value = false
}

onMounted(() => {
  void load()
  timer = setInterval(() => { void load() }, 20_000)
  timer.unref?.()
  globalThis.document?.addEventListener?.('pointerdown', onPointerDown)
  globalThis.document?.addEventListener?.('keydown', onKeyDown)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
  globalThis.document?.removeEventListener?.('pointerdown', onPointerDown)
  globalThis.document?.removeEventListener?.('keydown', onKeyDown)
})
</script>

<template>
  <div ref="rootRef" class="relative">
    <div id="tb-kenh-khach" aria-live="polite" aria-atomic="true" class="sr-only">{{ liveText }}</div>

    <button id="tb-kenh-khach-btn" type="button" aria-haspopup="true" :aria-expanded="open"
      aria-controls="tb-kenh-khach-panel"
      :aria-label="unreadCount ? `Thông báo kênh khách hàng (${unreadCount})` : 'Thông báo kênh khách hàng'"
      :title="unreadCount ? `Thông báo kênh khách hàng (${unreadCount})` : 'Thông báo kênh khách hàng'"
      class="relative grid size-9 shrink-0 cursor-pointer place-items-center rounded-input border border-smoke bg-paper-soft text-slate shadow-subtle transition hover:border-blue hover:bg-blue-tint hover:text-blue-deep"
      :class="open ? 'border-blue bg-blue-tint text-blue-deep' : ''"
      @click="open = !open">
      <TruyenThongIcon name="bell" size="sm" />
      <span v-if="unreadCount > 0" id="tb-kenh-khach-badge"
        class="absolute -top-1 -right-1 flex min-w-4.5 h-4.5 items-center justify-center rounded-pill bg-red px-1 text-label font-bold tabular-nums text-canvas">
        {{ badgeLabel }}
      </span>
    </button>

    <div v-if="open" id="tb-kenh-khach-panel" role="region" aria-label="Danh sách thông báo"
      class="fixed top-16 right-4 z-40 w-80 overflow-hidden rounded-card border border-card-border bg-canvas text-charcoal shadow-pop sm:absolute sm:top-11 sm:right-0 sm:w-chat">
      <div class="flex items-center justify-between gap-2 border-b border-ash bg-paper-soft px-3.5 py-2.5">
        <div class="flex items-center gap-2">
          <span class="text-small font-semibold text-charcoal">Thông báo</span>
          <span v-if="unreadCount > 0"
            class="rounded-pill border border-ash bg-canvas px-1.5 py-0.5 text-label font-semibold tabular-nums text-steel">
            {{ unreadCount }}
          </span>
        </div>
        <div class="flex items-center gap-1">
          <button id="tb-kenh-khach-refresh" type="button" :disabled="loading"
            class="inline-flex h-6 cursor-pointer items-center gap-1 rounded-input px-1.5 text-micro font-medium text-steel transition hover:bg-paper hover:text-charcoal disabled:cursor-not-allowed disabled:opacity-55"
            @click="load">
            <TruyenThongIcon name="refresh-cw" size="xs" :class="loading ? 'animate-spin' : ''" />
            <span>Làm mới</span>
          </button>
          <button id="tb-kenh-khach-close" type="button"
            class="inline-flex size-6 cursor-pointer items-center justify-center rounded-input text-small text-fog transition hover:bg-paper hover:text-charcoal"
            aria-label="Đóng thông báo" @click="open = false">×</button>
        </div>
      </div>

      <div class="max-h-80 overflow-y-auto divide-y divide-ash">
        <p v-if="!visible.length" class="px-4 py-8 text-center text-small text-fog">Không có thông báo mới.</p>
        <div v-for="item in visible" :key="item.id"
          class="flex items-start gap-3 px-3.5 py-3 transition hover:bg-row-hover">
          <span class="flex size-8 shrink-0 items-center justify-center rounded-pill"
            :class="item.loai === 'cho-lau' ? 'bg-amber-tint text-amber' : 'bg-blue-tint text-blue-deep'">
            <TruyenThongIcon :name="ICON[item.loai] || 'bell'" size="sm" />
          </span>
          <div class="min-w-0 flex-1">
            <div class="flex items-start justify-between gap-2">
              <p class="text-small font-semibold text-charcoal">{{ TITLE[item.loai] || 'Thông báo kênh khách' }}</p>
              <button :id="`tb-dismiss-${item.id}`" type="button"
                class="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-input text-small text-fog transition hover:bg-paper hover:text-charcoal"
                aria-label="Ẩn thông báo" @click="dismiss(item.id)">×</button>
            </div>
            <p class="mt-0.5 text-micro text-steel wrap-anywhere">
              <strong class="font-semibold text-charcoal">{{ item.hoTen }}</strong> · {{ item.moTa }}
            </p>
            <div class="mt-2">
              <UiButton :id="`tb-open-${item.id}`" size="sm" @click="openItem(item)">
                {{ item.taskId ? 'Mở việc' : 'Xem hội thoại' }}
              </UiButton>
            </div>
          </div>
        </div>
      </div>

      <div class="border-t border-ash bg-paper-soft px-3.5 py-2">
        <button id="tb-kenh-khach-all" type="button"
          class="cursor-pointer text-micro font-semibold text-blue hover:underline" @click="openAll">
          Xem tất cả hội thoại
        </button>
      </div>
    </div>
  </div>
</template>
