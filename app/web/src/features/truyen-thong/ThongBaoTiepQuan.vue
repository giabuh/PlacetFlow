<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Floating takeover alerts on every page: only the assigned consultant is told about their new customer and transfer
     requests; managers also see customers waiting too long or still unassigned. -->
<script setup lang="ts">
import { ref, computed, inject, onMounted, onBeforeUnmount } from 'vue'
import { api } from '../../core/api.ts'
import { NAVIGATE } from '../../core/run.ts'
import { toast } from '../../ui/toast.ts'
import UiButton from '../../ui/UiButton.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import type { ThongBaoTiepQuan } from './truyen-thong.ts'

const navigate = inject(NAVIGATE)!
const items = ref<ThongBaoTiepQuan[]>([])
const dismissed = ref<Set<string>>(new Set())
const busyId = ref('')
let timer: ReturnType<typeof setInterval> | null = null

const visible = computed(() => items.value.filter((i) => !dismissed.value.has(i.id)).slice(0, 3))

const TITLE: Record<ThongBaoTiepQuan['loai'], string> = {
  'duoc-giao': 'Bạn vừa được giao khách',
  'xin-nhan': 'Xin nhận lại khách',
  'cho-lau': 'Khách chờ quá 3 phút',
  'chua-giao': 'Khách chờ chưa ai nhận',
}
const ICON: Record<ThongBaoTiepQuan['loai'], string> = {
  'duoc-giao': 'bell', 'xin-nhan': 'hand', 'cho-lau': 'clock', 'chua-giao': 'clock',
}

async function load() {
  try {
    const res = await api<{ items: ThongBaoTiepQuan[] }>('/truyen-thong/thong-bao')
    items.value = res.items ?? []
  } catch { /* alerts are best effort */ }
}

function dismiss(id: string) {
  dismissed.value = new Set([...dismissed.value, id])
}

function open(item: ThongBaoTiepQuan) {
  dismiss(item.id)
  navigate('truyenThong', {}, { tab: 'hop-thu', khach: item.senderId })
}

async function answer(item: ThongBaoTiepQuan, dongY: boolean) {
  busyId.value = item.id
  try {
    await api(`/truyen-thong/hop-thu/${encodeURIComponent(item.senderId)}/xin-nhan/tra-loi`, { method: 'POST', body: { dongY } })
    toast({ title: dongY ? 'Đã chuyển khách' : 'Đã từ chối yêu cầu' })
    dismiss(item.id)
    await load()
  } catch (e) {
    toast({ title: (e as Error)?.message || 'Chưa trả lời được yêu cầu' })
  } finally {
    busyId.value = ''
  }
}

onMounted(() => {
  void load()
  timer = setInterval(() => { void load() }, 20_000)
})
onBeforeUnmount(() => { if (timer) clearInterval(timer) })
</script>

<template>
  <div v-if="visible.length" class="fixed right-4 bottom-4 z-40 flex w-80 flex-col gap-2" aria-live="polite">
    <div v-for="item in visible" :key="item.id" class="flex gap-3 rounded-card bg-ink p-3 text-canvas shadow-pop">
      <span class="flex size-8 shrink-0 items-center justify-center rounded-pill bg-slate">
        <TruyenThongIcon :name="ICON[item.loai]" size="sm" />
      </span>
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-2">
          <p class="text-small font-semibold">{{ TITLE[item.loai] }}</p>
          <button type="button" class="cursor-pointer text-small text-silver hover:text-canvas" aria-label="Ẩn thông báo" @click="dismiss(item.id)">×</button>
        </div>
        <p class="mt-0.5 text-micro text-silver"><strong class="text-canvas">{{ item.hoTen }}</strong> · {{ item.moTa }}</p>
        <div class="mt-2 flex flex-wrap gap-1.5">
          <template v-if="item.loai === 'xin-nhan'">
            <UiButton size="sm" variant="primary" :disabled="busyId === item.id" @click="answer(item, true)">Đồng ý</UiButton>
            <UiButton size="sm" :disabled="busyId === item.id" @click="answer(item, false)">Từ chối</UiButton>
          </template>
          <UiButton v-else size="sm" variant="primary" @click="open(item)">Mở chat</UiButton>
        </div>
      </div>
    </div>
  </div>
</template>
