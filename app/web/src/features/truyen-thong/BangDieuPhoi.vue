<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Manager dispatch board: one row per consultant (load bar, available/paused), columns Waiting / Holding / Nurturing / Closed.
     Managers drag a customer card to another row to transfer it; staff can only view. -->
<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount } from 'vue'
import { api } from '../../core/api.ts'
import { toast } from '../../ui/toast.ts'
import { card } from '../../ui/classes.ts'
import UiBadge from '../../ui/UiBadge.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiStatCard from '../../ui/UiStatCard.vue'
import TruyenThongIcon from './TruyenThongIcon.vue'
import { phutTruoc, type DieuPhoiLane, type DieuPhoiResponse, type HopThuItem } from './truyen-thong.ts'

const emit = defineEmits<{ open: [senderId: string] }>()

const data = ref<DieuPhoiResponse | null>(null)
const err = ref('')
const dragging = ref<{ senderId: string; from: string } | null>(null)
const dropLane = ref<string | null>(null)
let timer: ReturnType<typeof setInterval> | null = null

type ColKey = keyof DieuPhoiLane['cards']
const COLS: Array<{ key: ColKey; label: string; icon: string }> = [
  { key: 'cho', label: 'Đang chờ người', icon: 'clock' },
  { key: 'giu', label: 'Đang giữ', icon: 'user' },
  { key: 'cham-soc', label: 'Đang chăm sóc theo lịch', icon: 'gift' },
  { key: 'chot', label: 'Đã chốt', icon: 'check' },
]

async function load() {
  try {
    data.value = await api<DieuPhoiResponse>('/truyen-thong/dieu-phoi')
    err.value = ''
  } catch (e) {
    err.value = (e as Error)?.message || 'Chưa tải được bảng điều phối.'
  }
}

function onDragStart(item: HopThuItem, lane: DieuPhoiLane, ev: DragEvent) {
  if (!data.value?.laQuanLy || item.trangThai === 'da-chot') return
  dragging.value = { senderId: item.senderId, from: lane.username }
  ev.dataTransfer?.setData('text/plain', item.senderId)
}

async function onDrop(lane: DieuPhoiLane) {
  const d = dragging.value
  dragging.value = null
  dropLane.value = null
  if (!d || d.from === lane.username || !lane.username) return
  try {
    await api('/truyen-thong/dieu-phoi/chuyen', { method: 'POST', body: { senderId: d.senderId, toUser: lane.username } })
    toast({ title: `Đã chuyển khách cho ${lane.ten || lane.username}` })
    await load()
  } catch (e) {
    err.value = (e as Error)?.message || 'Chưa chuyển được khách.'
  }
}

function moTaThe(item: HopThuItem, col: ColKey): string {
  if (col === 'cho') return item.lyDoCho || 'Khách cần người'
  if (col === 'cham-soc') {
    if (item.viecCanLam) return `Việc: gọi điện / Zalo (${item.viecCanLam})`
    return item.lichTiepTheo ? `Tiếp theo: ${item.lichTiepTheo.tieuDe}` : 'Đang chạy lịch'
  }
  return [item.sanPham, item.chiNhanh].filter(Boolean).join(' · ') || item.tinCuoi
}

onMounted(() => {
  void load()
  timer = setInterval(() => { void load() }, 20_000)
})
onBeforeUnmount(() => { if (timer) clearInterval(timer) })
defineExpose({ reload: load })
</script>

<template>
  <div class="flex flex-col gap-4">
    <div v-if="data" class="grid gap-3 sm:grid-cols-5">
      <UiStatCard label="Khách chat trong 24 giờ" :value="data.kpi.dangChat" tone="blue" icon="inbox" />
      <UiStatCard label="Đang trả lời tự động" :value="data.kpi.tuDong" tone="blue" icon="activity" />
      <UiStatCard label="Đang chờ, chưa ai nhận" :value="data.kpi.choChuaNhan" tone="amber" icon="inbox" />
      <UiStatCard label="Đang chăm sóc theo lịch" :value="data.kpi.dangChamSoc" tone="blue" icon="activity" />
      <UiStatCard label="Đã chốt trong 24 giờ" :value="data.kpi.daChotHomNay" tone="green" icon="check" />
    </div>

    <UiAlert v-if="err" tone="error">{{ err }}</UiAlert>

    <section class="overflow-x-auto" :class="card">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-ash px-4 py-2.5">
        <span class="inline-flex items-center gap-1.5 text-small font-semibold text-charcoal">
          <TruyenThongIcon name="kanban" size="sm" class="text-blue" />Bảng điều phối khách
        </span>
        <span class="text-micro text-fog">
          {{ data?.laQuanLy ? 'Kéo thẻ khách sang hàng nhân viên khác để chuyển khách.' : 'Chỉ Trưởng phòng được kéo thẻ chuyển khách.' }}
        </span>
      </div>

      <div class="grid min-w-max grid-cols-5 text-small">
        <div class="border-r border-b border-ash bg-paper-soft px-3 py-2 font-semibold text-steel">Nhân viên</div>
        <div v-for="c in COLS" :key="c.key" class="inline-flex items-center gap-1.5 border-r border-b border-ash bg-paper-soft px-3 py-2 font-semibold text-steel">
          <TruyenThongIcon :name="c.icon" size="xs" />{{ c.label }}
        </div>

        <template v-for="lane in data?.lanes ?? []" :key="lane.username || 'chua-giao'">
          <div class="flex flex-col gap-1 border-r border-b border-ash px-3 py-2.5 transition"
            :class="[lane.username ? 'bg-canvas' : 'bg-red-tint', dropLane === lane.username && dragging ? 'bg-blue-tint' : '']"
            @dragover.prevent="dropLane = lane.username" @dragleave="dropLane = null" @drop.prevent="onDrop(lane)">
            <span class="font-semibold text-charcoal">{{ lane.username ? (lane.ten || lane.username) : 'Chưa giao' }}</span>
            <template v-if="lane.username">
              <span class="flex flex-wrap items-center gap-1 text-micro text-fog">
                <span class="inline-flex items-center gap-1" :class="lane.sanSang ? 'text-green' : 'text-steel'">
                  <span class="size-2 rounded-pill" :class="lane.sanSang ? 'bg-green' : 'bg-smoke'" aria-hidden="true" />
                  {{ lane.sanSang ? 'Sẵn sàng' : 'Tạm nghỉ' }}
                </span>
                <span v-if="lane.chiNhanh">· {{ lane.chiNhanh }}</span>
              </span>
              <span class="text-micro tabular-nums text-steel">{{ lane.dangGiu }}/{{ data?.gioiHan ?? 5 }} khách</span>
              <span class="block h-1.5 w-full overflow-hidden rounded-pill bg-ash" aria-hidden="true">
                <span class="block h-full rounded-pill" :class="lane.dangGiu >= (data?.gioiHan ?? 5) ? 'bg-red' : 'bg-blue'"
                  :style="{ width: `${Math.min(100, Math.round((lane.dangGiu / (data?.gioiHan ?? 5)) * 100))}%` }" />
              </span>
            </template>
            <span v-else class="text-micro text-steel">Khách chờ không ai nhận</span>
          </div>

          <div v-for="c in COLS" :key="c.key" class="flex min-h-24 w-56 flex-col gap-1.5 border-r border-b border-ash p-2 transition"
            :class="[lane.username ? 'bg-paper-soft' : 'bg-red-tint', dropLane === lane.username && dragging ? 'bg-blue-tint' : '']"
            @dragover.prevent="dropLane = lane.username" @dragleave="dropLane = null" @drop.prevent="onDrop(lane)">
            <button v-for="item in lane.cards[c.key]" :key="item.senderId" type="button"
              :draggable="Boolean(data?.laQuanLy) && item.trangThai !== 'da-chot'"
              class="flex cursor-pointer flex-col gap-1 rounded-button border bg-canvas px-2.5 py-2 text-left text-micro transition hover:border-blue"
              :class="item.choQuaLau ? 'border-red' : 'border-ash'"
              @dragstart="onDragStart(item, lane, $event)" @click="emit('open', item.senderId)">
              <span class="flex items-center justify-between gap-2">
                <span class="truncate text-small font-semibold text-charcoal">{{ item.hoTen }}</span>
                <span class="shrink-0 tabular-nums" :class="item.choQuaLau ? 'font-bold text-red' : 'text-fog'">
                  {{ c.key === 'cho' ? phutTruoc(item.giaoLuc) : phutTruoc(item.tinCuoiLuc) }}
                </span>
              </span>
              <span class="truncate text-steel">{{ moTaThe(item, c.key) }}</span>
              <span class="flex flex-wrap gap-1">
                <span v-if="item.nhanTuAppFb" class="inline-flex items-center gap-1 text-violet"><TruyenThongIcon name="phone" size="xs" />App Facebook</span>
                <UiBadge v-if="item.xinNhanBoi" tone="wait">{{ item.xinNhanBoi }} xin nhận</UiBadge>
              </span>
            </button>
          </div>
        </template>
      </div>
      <p v-if="data && !data.lanes.length" class="px-4 py-8 text-center text-small text-fog">
        Chưa có tư vấn viên. Thêm đội tư vấn ở mục Trung tâm Bot &amp; Skill.
      </p>
    </section>
  </div>
</template>
