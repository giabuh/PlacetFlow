<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Core service health for quan-tri-he-thong: measured on open and on demand (at most once every 5s), and the webhook line. -->
<script setup lang="ts">
import { ref, computed, inject, watch, onMounted, onBeforeUnmount, type PropType } from 'vue'
import type { HopDenStatus, ServiceStatus, SystemStatusResponse, WebhookStatus } from '../../../../server/system/types.ts'
import { api } from '../../core/api.ts'
import { NAVIGATE, RUN, RELOAD } from '../../core/run.ts'
import { t } from '../../core/terms.ts'
import { number, shortDateTime } from '../../core/format.ts'
import { toneOf } from '../../ui/status.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'

const props = defineProps({
  userRoles: { type: Array as PropType<string[]>, default: () => [] },
  busy: String,
})

const run = inject(RUN)!
const navigate = inject(NAVIGATE)!

const COOLDOWN_MS = 5000
const TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const services = ref<ServiceStatus[]>([])
const webhook = ref<WebhookStatus | null>(null)
const hopDen = ref<HopDenStatus | null>(null)
const checkedAt = ref('')
const loaded = ref(false)
const cooling = ref(false)
let timer: ReturnType<typeof setTimeout> | null = null

function clockTime(iso: string) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = Object.fromEntries(TIME.formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.hour}:${p.minute}:${p.second}`
}

function startCooldown() {
  cooling.value = true
  clearTimeout(timer!)
  timer = setTimeout(() => { cooling.value = false }, COOLDOWN_MS)
}

const load = () => run('Đang đo…', async () => {
  const answer = await api<SystemStatusResponse>('/admin/status')
  services.value = answer.services ?? []
  webhook.value = answer.webhook ?? null
  hopDen.value = answer.hopDen ?? null
  checkedAt.value = answer.checkedAt ?? ''
  loaded.value = true
  startCooldown()
})

function measure() {
  if (cooling.value) return
  load()
}

// A service nobody turned on is not counted: it is neither well nor in trouble.
const used = computed(() => services.value.filter((s) => !s.off))
const okCount = computed(() => used.value.filter((s) => s.ok).length)
const downCount = computed(() => services.value.filter((s) => !s.ok).length)
// "gửi gần nhất 08/11 10:20 · 2 tin chờ · 1 tin lỗi"; off: why, or how to turn it on.
const webhookLine = computed(() => {
  const w = webhook.value
  if (!w) return ''
  if (!w.on) return w.note || 'Đặt WEBHOOK_URL và WEBHOOK_SECRET trong .env để gửi sự kiện sang hệ thống khác.'
  const last = w.lastSent ? `gửi gần nhất ${shortDateTime(w.lastSent)}` : 'chưa gửi tin nào'
  return [last, w.pending !== undefined && `${number(w.pending, 0)} tin chờ`, w.failed !== undefined && `${number(w.failed, 0)} tin lỗi`].filter(Boolean).join(' · ')
})
function ageLabel(ms: number | null | undefined) {
  if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 60_000) return ''
  const mins = Math.floor(ms / 60_000)
  if (mins < 60) return `${number(mins, 0)} phút`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `${number(hours, 0)} giờ`
  return `${number(Math.floor(hours / 24), 0)} ngày`
}

const hopDenLine = computed(() => {
  const h = hopDen.value
  if (!h) return ''
  const pending = h.pending ?? 0
  const reconciling = h.reconciling ?? 0
  if (pending > 0 || reconciling > 0) {
    const age = ageLabel(h.oldestAgeMs)
    const oldest = h.oldestAt ? (age ? `từ ${shortDateTime(h.oldestAt)} (${age})` : `từ ${shortDateTime(h.oldestAt)}`) : ''
    return [
      pending > 0 && `${number(pending, 0)} niêm phong chờ phục hồi`,
      reconciling > 0 && `${number(reconciling, 0)} chờ đối chiếu`,
      oldest,
    ].filter(Boolean).join(' · ')
  }
  return h.lastRecoveredAt ? `0 chờ phục hồi · phục hồi gần nhất ${shortDateTime(h.lastRecoveredAt)}` : '0 chờ phục hồi'
})
const canManageProcesses = computed(() => props.userRoles.includes('quan-tri-quy-trinh'))

const columns = [
  { key: 'label', label: 'Dịch vụ', primary: true },
  { key: 'ok', label: 'Trạng thái' },
  { key: 'ms', label: 'Phản hồi' },
  { key: 'note', label: 'Ghi chú' },
]

onMounted(load)
onBeforeUnmount(() => clearTimeout(timer!))
watch(inject(RELOAD)!, load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel :title="loaded ? `${okCount}/${used.length} dịch vụ hoạt động bình thường` : 'Đang đo…'"
      :description="checkedAt ? `Đo trực tiếp lúc ${clockTime(checkedAt)} · mỗi dịch vụ chờ tối đa 3 giây` : ''" flush>
      <template #actions>
        <UiBadge v-if="loaded" :tone="downCount ? 'wait' : 'good'">{{ downCount ? `${downCount} dịch vụ cần xem` : 'Tất cả ổn định' }}</UiBadge>
        <UiButton variant="secondary" :disabled="!!busy || cooling" @click="measure">Đo lại</UiButton>
      </template>
      <UiTable :columns="columns" :rows="services" :page-size="10" :empty="busy || !loaded ? 'Đang đo…' : 'Chưa có dữ liệu.'">
        <template #cell-label="{ row }"><span class="font-medium">{{ row.label }}</span></template>
        <template #cell-ok="{ row }">
          <UiBadge :tone="row.off ? 'neutral' : toneOf('service', row.ok)">{{ row.off ? 'Chưa bật' : row.ok ? 'Hoạt động' : 'Không phản hồi' }}</UiBadge>
        </template>
        <template #cell-ms="{ row }"><span class="font-mono">{{ row.off ? '—' : `${number(row.ms, 0)} ms` }}</span></template>
        <template #cell-note="{ row }"><span class="text-fog">{{ row.note || '—' }}</span></template>
      </UiTable>
    </UiPanel>

    <div v-if="webhook" class="flex flex-wrap items-center gap-2 rounded-card border border-ash px-3.5 py-2.5 text-small">
      <span class="font-medium">Webhook</span>
      <UiBadge :tone="!webhook.on ? 'neutral' : webhook.failed ? 'wait' : 'good'">{{ webhook.on ? 'Bật' : 'Tắt' }}</UiBadge>
      <span class="text-fog">{{ webhookLine }}</span>
    </div>

    <div v-if="hopDen" class="flex flex-wrap items-center gap-2 rounded-card border border-ash px-3.5 py-2.5 text-small">
      <span class="font-medium">Hộp đen quyết định</span>
      <UiBadge :tone="(hopDen.pending > 0 || hopDen.reconciling > 0) ? 'wait' : 'good'">{{ hopDen.pending > 0 ? 'Chờ phục hồi' : hopDen.reconciling > 0 ? 'Chờ đối chiếu' : 'Ổn định' }}</UiBadge>
      <span class="text-fog">{{ hopDenLine }}</span>
    </div>

    <p class="rounded-card border border-dashed border-ash bg-paper-soft px-3.5 py-2.5 text-small text-fog">
      Sức khỏe từng {{ t('quyTrinh') }} (việc tự động bị kẹt, việc chờ lâu) xem ở
      <UiButton v-if="canManageProcesses" variant="quiet" @click="navigate('admin')">Quản lý {{ t('quyTrinh') }}</UiButton><span v-else>Quản lý {{ t('quyTrinh') }}</span>.
      Kết quả đo được nhớ 5 giây để bấm "Đo lại" liên tục không làm tải các dịch vụ.
    </p>
  </div>
</template>
