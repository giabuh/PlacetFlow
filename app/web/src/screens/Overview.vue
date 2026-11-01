<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Overview: the figures of the one view the BFF picked for the user (admin, leader, reviewer or requester) over the
     chosen period. The screen loads /overview itself, again on "Làm mới" and when the period changes; what is shown
     follows the shape of the answer (chart kind, progress, table, quotas), never a figure the answer does not hold. -->
<script setup>
import { ref, computed, inject, watch, onMounted } from 'vue'
import { kc, api } from '../api.js'
import { RUN, RELOAD, NAVIGATE } from '../run.js'
import { control } from '../ui/classes.js'
import UiPanel from '../ui/UiPanel.vue'
import UiStatCard from '../ui/UiStatCard.vue'
import UiLineChart from '../ui/UiLineChart.vue'
import UiBarList from '../ui/UiBarList.vue'
import UiTable from '../ui/UiTable.vue'
import UiButton from '../ui/UiButton.vue'
import UiField from '../ui/UiField.vue'

defineProps({ busy: String })
const run = inject(RUN)
const navigate = inject(NAVIGATE)
const me = kc.tokenParsed ?? {}

// The period is remembered for the tab; storage may be unavailable (private mode, blocked), then it is just not kept.
const PERIODS = [7, 30, 90]
const STORE = 'dxos.overview.days'
function readDays() {
  try {
    const n = Number(sessionStorage.getItem(STORE))
    return PERIODS.includes(n) ? n : 30
  } catch {
    return 30
  }
}
const days = ref(readDays())

const data = ref(null)
// An answer for a period the select has already left is dropped.
const load = () => run('Đang tải…', async () => {
  const asked = days.value
  const answer = await api(`/overview?days=${asked}`)
  if (days.value === asked) data.value = answer
})

watch(days, (n) => {
  try {
    sessionStorage.setItem(STORE, String(n))
  } catch {
    // Not kept: the choice still applies to this page.
  }
  load()
})
onMounted(load)
watch(inject(RELOAD), load)

const hour = new Date().getHours()
const greeting = `Chào buổi ${hour < 12 ? 'sáng' : hour < 18 ? 'chiều' : 'tối'}, ${me.name ?? me.preferred_username ?? 'bạn'}`
const subtitle = computed(() => `Số liệu ${data.value.days} ngày gần nhất${data.value.limited ? ' · tính trên 1000 hồ sơ gần nhất' : ''}`)
const compareLabel = computed(() => `so với ${data.value.days} ngày trước`)

const chart = computed(() => data.value?.chart ?? null)
const sum = (values) => (values ?? []).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
const lineLabel = computed(() => {
  const series = chart.value?.kind === 'lines' ? chart.value.series : []
  return `Hồ sơ đến và đã xử lý mỗi ngày trong ${data.value.days} ngày: ${series.map((s) => `${s.label} ${sum(s.values)}`).join(', ')}`
})
const barRows = computed(() => (chart.value?.kind === 'bars' ? chart.value.rows : []).map((r) => ({
  key: r.key,
  label: r.name,
  segments: [
    { label: 'Đã duyệt', value: r.approved, tone: 'good' },
    { label: 'Từ chối', value: r.rejected, tone: 'bad' },
    { label: 'Đang chạy', value: r.running, tone: 'info' },
  ],
})))

// Requester: the step is null while an automated step runs, and a step count is shown only when the answer has one.
const progressColumns = [
  { key: 'title', label: 'Đề nghị', primary: true },
  { key: 'current', label: 'Bước hiện tại' },
  { key: 'step', label: 'Tiến độ' },
]
const stepOf = (p) => (Number.isFinite(p.at) && Number.isFinite(p.of) && p.of > 0 ? `bước ${p.at}/${p.of}` : null)
const openTrack = (id) => { if (id) navigate('track', { id }) }

const processColumns = [
  { key: 'name', label: 'Quy trình', primary: true },
  { key: 'running', label: 'Đang chạy' },
  { key: 'approved', label: 'Đã duyệt' },
  { key: 'rejected', label: 'Từ chối' },
  { key: 'avgHours', label: 'Thời gian xử lý trung bình' },
  { key: 'aiWarnRate', label: 'AI cảnh báo' },
]
const number = (n) => n.toLocaleString('vi-VN', { maximumFractionDigits: 1 })
const hours = (n) => (Number.isFinite(n) ? `${number(n)} giờ` : '—')
const percent = (n) => (Number.isFinite(n) ? `${number(n)}%` : '—')

// Leader: the bar is the limit split into used and left; the amounts, in đồng, are in the label. left may be below
// zero when a unit went over its limit: the bar shows nothing left and the label the real figure.
const money = (n) => (Number.isFinite(n) ? `${new Intl.NumberFormat('vi-VN').format(n)} đ` : '—')
const quotaRows = computed(() => (data.value?.quotas ?? []).map((q) => ({
  key: q.unit,
  label: `${q.unit} · Đã dùng ${money(q.used)} / ${money(q.limit)} · Còn lại ${money(q.left)}`,
  segments: [
    { label: 'Đã dùng', value: q.used, tone: 'wait' },
    { label: 'Còn lại', value: q.left, tone: 'good' },
  ],
})))

const relative = new Intl.RelativeTimeFormat('vi', { numeric: 'auto' })
// [below this many seconds, unit, seconds per unit]; a year beyond the last.
const UNITS = [[60, 'second', 1], [3600, 'minute', 60], [86400, 'hour', 3600], [2592000, 'day', 86400], [31536000, 'month', 2592000]]
function ago(at) {
  const ms = Date.parse(at)
  if (Number.isNaN(ms)) return ''
  const s = (ms - Date.now()) / 1000
  const [, unit, size] = UNITS.find(([limit]) => Math.abs(s) < limit) ?? [0, 'year', 31536000]
  return relative.format(Math.round(s / size), unit)
}
const exact = (at) => (Number.isNaN(Date.parse(at)) ? '' : new Date(at).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' }))
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0 wrap-anywhere">
        <h2 class="text-heading font-semibold">{{ greeting }}</h2>
        <p v-if="data" class="mt-1 text-small text-fog">{{ subtitle }}</p>
      </div>
      <UiField id="overview-days" label="Khoảng thời gian">
        <select id="overview-days" v-model.number="days" :class="control" class="sm:w-40">
          <option v-for="n in PERIODS" :key="n" :value="n">{{ n }} ngày</option>
        </select>
      </UiField>
    </div>

    <template v-if="data">
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <UiStatCard v-for="c in data.cards" :key="c.id" :label="c.label" :value="c.value" :note="c.note ?? undefined"
          :trend="c.trend" :compare-label="compareLabel" />
      </div>

      <div class="grid gap-3 lg:grid-cols-3">
        <div class="min-w-0 lg:col-span-2">
          <UiPanel v-if="chart?.kind === 'lines'" title="Hồ sơ đến và đã xử lý" :description="`${data.days} ngày gần nhất`">
            <!-- The chart's screen-reader table is positioned off its box; clipping here keeps it from widening a narrow page. -->
            <div class="relative overflow-hidden">
              <UiLineChart :labels="chart.labels" :series="chart.series" :aria-label="lineLabel" />
            </div>
          </UiPanel>
          <UiPanel v-else-if="chart?.kind === 'bars'" title="Hồ sơ theo quy trình" :description="`Bắt đầu trong ${data.days} ngày gần nhất`">
            <UiBarList :rows="barRows" empty="Chưa có hồ sơ nào trong kỳ." />
          </UiPanel>
          <UiPanel v-else-if="Array.isArray(data.progress)" title="Đề nghị đang chạy" flush>
            <UiTable :columns="progressColumns" :rows="data.progress" row-key="processInstanceId" :page-size="5"
              empty="Không có đề nghị nào đang chạy.">
              <template #cell-title="{ row }">
                <UiButton v-if="row.processInstanceId" variant="link" @click="openTrack(row.processInstanceId)">{{ row.title || row.process }}</UiButton>
                <span v-else>{{ row.title || row.process }}</span>
                <p v-if="row.title && row.process" class="text-micro text-fog">{{ row.process }}</p>
              </template>
              <template #cell-current="{ row }">{{ row.current ?? 'Đang xử lý' }}</template>
              <template #cell-step="{ row }">{{ stepOf(row) ?? '—' }}</template>
            </UiTable>
          </UiPanel>
        </div>

        <UiPanel title="Hoạt động gần đây">
          <ul v-if="data.activity?.length" class="flex flex-col gap-3">
            <li v-for="(a, i) in data.activity" :key="i" class="flex flex-col gap-0.5 text-small">
              <span>{{ a.text }}</span>
              <time :datetime="a.at" :title="exact(a.at)" class="text-micro text-fog">{{ ago(a.at) }}</time>
            </li>
          </ul>
          <p v-else class="py-6 text-center text-body text-fog">Chưa có hoạt động</p>
        </UiPanel>
      </div>

      <UiPanel v-if="Array.isArray(data.table)" title="Theo quy trình" flush>
        <UiTable :columns="processColumns" :rows="data.table" row-key="key" empty="Chưa có quy trình nào trong phạm vi.">
          <template #cell-avgHours="{ row }">{{ hours(row.avgHours) }}</template>
          <template #cell-aiWarnRate="{ row }">{{ percent(row.aiWarnRate) }}</template>
        </UiTable>
      </UiPanel>

      <UiPanel v-if="Array.isArray(data.quotas)" title="Định mức theo đơn vị" description="Đã dùng so với hạn mức">
        <UiBarList :rows="quotaRows" empty="Chưa có định mức." />
      </UiPanel>
    </template>
  </div>
</template>
