<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Core service health for quan-tri-he-thong: measured on open and on demand (at most once every 5s), and the webhook line. -->
<script setup>
import { ref, computed, inject, watch, onMounted, onBeforeUnmount } from 'vue'
import { api } from '../../core/api.js'
import { NAVIGATE, RUN, RELOAD } from '../../core/run.js'
import { t } from '../../core/terms.js'
import { number, shortDateTime } from '../../core/format.js'
import { toneOf } from '../../ui/status.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiTable from '../../ui/UiTable.vue'
import UiBadge from '../../ui/UiBadge.vue'
import UiButton from '../../ui/UiButton.vue'
import AiConfig from './AiConfig.vue'

const props = defineProps({
  userRoles: { type: Array, default: () => [] },
  busy: String,
})

const run = inject(RUN)
const navigate = inject(NAVIGATE)

const COOLDOWN_MS = 5000
const TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

const services = ref([])
const webhook = ref(null)
const checkedAt = ref('')
const loaded = ref(false)
const cooling = ref(false)
let timer = null

function clockTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const p = Object.fromEntries(TIME.formatToParts(d).map((x) => [x.type, x.value]))
  return `${p.hour}:${p.minute}:${p.second}`
}

function startCooldown() {
  cooling.value = true
  clearTimeout(timer)
  timer = setTimeout(() => { cooling.value = false }, COOLDOWN_MS)
}

const load = () => run('Đang đo…', async () => {
  const answer = await api('/admin/status')
  services.value = answer.services ?? []
  webhook.value = answer.webhook ?? null
  checkedAt.value = answer.checkedAt ?? ''
  loaded.value = true
  startCooldown()
})

function measure() {
  if (cooling.value) return
  load()
}

const okCount = computed(() => services.value.filter((s) => s.ok).length)
const downCount = computed(() => services.value.filter((s) => !s.ok).length)
// "gửi gần nhất 08/11 10:20 · 2 tin chờ · 1 tin lỗi"; off: why, or how to turn it on.
const webhookLine = computed(() => {
  const w = webhook.value
  if (!w) return ''
  if (!w.on) return w.note || 'Đặt WEBHOOK_URL và WEBHOOK_SECRET trong .env để gửi sự kiện sang hệ thống khác.'
  const last = w.lastSent ? `gửi gần nhất ${shortDateTime(w.lastSent)}` : 'chưa gửi tin nào'
  return [last, w.pending !== undefined && `${number(w.pending, 0)} tin chờ`, w.failed !== undefined && `${number(w.failed, 0)} tin lỗi`].filter(Boolean).join(' · ')
})
const canManageProcesses = computed(() => props.userRoles.includes('quan-tri-quy-trinh'))

const columns = [
  { key: 'label', label: 'Dịch vụ', primary: true },
  { key: 'ok', label: 'Trạng thái' },
  { key: 'ms', label: 'Phản hồi' },
  { key: 'note', label: 'Ghi chú' },
]

onMounted(load)
onBeforeUnmount(() => clearTimeout(timer))
watch(inject(RELOAD), load)
</script>

<template>
  <div class="flex flex-col gap-4">
    <UiPanel :title="loaded ? `${okCount}/${services.length} dịch vụ hoạt động bình thường` : 'Đang đo…'"
      :description="checkedAt ? `Đo trực tiếp lúc ${clockTime(checkedAt)} · mỗi dịch vụ chờ tối đa 3 giây` : ''" flush>
      <template #actions>
        <UiBadge v-if="loaded" :tone="downCount ? 'wait' : 'good'">{{ downCount ? `${downCount} dịch vụ cần xem` : 'Tất cả ổn định' }}</UiBadge>
        <UiButton variant="secondary" :disabled="!!busy || cooling" @click="measure">Đo lại</UiButton>
      </template>
      <UiTable :columns="columns" :rows="services" :page-size="10" :empty="busy || !loaded ? 'Đang đo…' : 'Chưa có dữ liệu.'">
        <template #cell-label="{ row }"><span class="font-medium">{{ row.label }}</span></template>
        <template #cell-ok="{ row }">
          <UiBadge :tone="toneOf('service', row.ok)">{{ row.ok ? 'Hoạt động' : 'Không phản hồi' }}</UiBadge>
        </template>
        <template #cell-ms="{ row }"><span class="font-mono">{{ number(row.ms, 0) }} ms</span></template>
        <template #cell-note="{ row }"><span class="text-fog">{{ row.note || '—' }}</span></template>
      </UiTable>
    </UiPanel>

    <AiConfig :busy="busy" @saved="load" />

    <div v-if="webhook" class="flex flex-wrap items-center gap-2 rounded-card border border-ash px-3.5 py-2.5 text-small">
      <span class="font-medium">Webhook</span>
      <UiBadge :tone="!webhook.on ? 'neutral' : webhook.failed ? 'wait' : 'good'">{{ webhook.on ? 'Bật' : 'Tắt' }}</UiBadge>
      <span class="text-fog">{{ webhookLine }}</span>
    </div>

    <p class="rounded-card border border-dashed border-ash bg-paper-soft px-3.5 py-2.5 text-small text-fog">
      Sức khỏe từng {{ t('quyTrinh') }} (việc tự động bị kẹt, việc chờ lâu) xem ở
      <UiButton v-if="canManageProcesses" variant="link" @click="navigate('admin')">Quản lý {{ t('quyTrinh') }}</UiButton><span v-else>Quản lý {{ t('quyTrinh') }}</span>.
      Kết quả đo được nhớ 5 giây để bấm "Đo lại" liên tục không làm tải các dịch vụ.
    </p>
  </div>
</template>
