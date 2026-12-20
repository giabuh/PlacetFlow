<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Floating customer-channel alerts (unclaimed > 3 min or silent-holder hand-back); opens the consult task directly. -->
<script setup lang="ts">
import { ref, computed, inject, onMounted, onBeforeUnmount, type PropType } from 'vue'
import { api, type ApiOptions } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import UiButton from '../../ui/UiButton.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import type { ThongBaoKenhKhachItem } from './truyen-thong.ts'

type CallApi = <T = unknown>(path: string, opts?: ApiOptions) => Promise<T>

const props = defineProps({
  callApi: { type: Function as PropType<CallApi>, default: api },
})

const navigate = inject(NAVIGATE)!
const items = ref<ThongBaoKenhKhachItem[]>([])
const dismissed = ref<Set<string>>(new Set())
let timer: ReturnType<typeof setInterval> | null = null

const visible = computed(() => items.value.filter((i) => !dismissed.value.has(i.id)).slice(0, 3))

const TITLE: Record<ThongBaoKenhKhachItem['loai'], string> = {
  'cho-lau': 'Khách chờ quá 3 phút',
  'tra-ve': 'Việc tư vấn đã trả về nhóm',
}
const ICON: Record<ThongBaoKenhKhachItem['loai'], string> = {
  'cho-lau': 'clock',
  'tra-ve': 'undo',
}

async function load() {
  try {
    const res = await props.callApi<{ items?: ThongBaoKenhKhachItem[] }>('/truyen-thong/thong-bao')
    items.value = Array.isArray(res?.items) ? res.items : []
  } catch { /* alerts are best effort */ }
}

function dismiss(id: string) {
  dismissed.value = new Set([...dismissed.value, id])
}

function open(item: ThongBaoKenhKhachItem) {
  dismiss(item.id)
  if (item.taskId) {
    navigate('task', { id: item.taskId })
  } else {
    navigate('truyenThong', {}, { tab: 'hoi-thoai', khach: item.senderId })
  }
}

onMounted(() => {
  void load()
  timer = setInterval(() => { void load() }, 20_000)
})
onBeforeUnmount(() => { if (timer) clearInterval(timer) })
</script>

<template>
  <div id="tb-kenh-khach" aria-live="polite" aria-atomic="false"
    class="pointer-events-none fixed top-18 inset-x-3.5 z-40 flex flex-col items-end gap-2 sm:left-auto sm:right-4 sm:w-80">
    <div v-for="item in visible" :key="item.id"
      class="pointer-events-auto flex w-full gap-3 rounded-card bg-ink p-3 text-canvas shadow-pop">
      <span class="flex size-8 shrink-0 items-center justify-center rounded-pill bg-slate">
        <TruyenThongIcon :name="ICON[item.loai] || 'bell'" size="sm" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-2">
          <p class="text-small font-semibold">{{ TITLE[item.loai] || 'Thông báo kênh khách' }}</p>
          <button type="button"
            class="inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-input text-small text-silver hover:text-canvas"
            aria-label="Ẩn thông báo" @click="dismiss(item.id)">×</button>
        </div>
        <p class="mt-0.5 text-micro text-silver">
          <strong class="text-canvas">{{ item.hoTen }}</strong> · {{ item.moTa }}
        </p>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <UiButton :id="`tb-open-${item.id}`" size="sm" variant="primary" @click="open(item)">
            {{ item.taskId ? 'Mở việc' : 'Xem hội thoại' }}
          </UiButton>
        </div>
      </div>
    </div>
  </div>
</template>
