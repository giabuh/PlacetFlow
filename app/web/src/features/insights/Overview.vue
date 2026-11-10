<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Overview: the figures of the one view the BFF picked for the user (admin, leader, reviewer or requester) over the
     chosen period. The screen loads /overview itself, again on "Làm mới" and when the period changes; what is shown
     follows the shape of the answer (chart kind, progress, table, quotas), never a figure the answer does not hold. -->
<script setup>
import { ref, computed, inject, watch, onMounted } from 'vue'
import { kc, api } from '../../core/api.js'
import { t, T } from '../../core/terms.js'
import { RUN, RELOAD, NAVIGATE, ROUTE } from '../../core/run.js'
import { ago, dateTime, hours, number, personName, vietnamHour } from '../../core/format.js'
import { itemTime, sourceQuery, sourceText } from './source.js'
import BanTinPanel from '../ekg/BanTinPanel.vue'
import HoiDap from '../ekg/HoiDap.vue'
import UiPanel from '../../ui/UiPanel.vue'
import UiStatCard from '../../ui/UiStatCard.vue'
import UiLineChart from '../../ui/UiLineChart.vue'
import UiBarList from '../../ui/UiBarList.vue'
import UiQuotaList from '../../ui/UiQuotaList.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiField from '../../ui/UiField.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiSelect from '../../ui/UiSelect.vue'
import UiDialog from '../../ui/UiDialog.vue'

// hoiDap: GET /api/hoi-dap/quyen lets the user ask about the figures (the graph has an expense process).
defineProps({ busy: String, hoiDap: Boolean })
const run = inject(RUN)
const navigate = inject(NAVIGATE)
const me = kc.tokenParsed ?? {}

const banTin = ref(null)
// The period is remembered for the tab; storage may be unavailable (private mode, blocked), then it is just not kept.
const PERIODS = [7, 30, 90]
const PERIOD_OPTIONS = PERIODS.map((n) => ({ value: n, label: `${n} ngày` }))
const STORE = 'dxos.overview.days'
function readDays() {
  try {
    const n = Number(sessionStorage.getItem(STORE))
    return PERIODS.includes(n) ? n : 30
  } catch {
    return 30
  }
}
function keepDays(n) {
  try {
    sessionStorage.setItem(STORE, String(n))
  } catch {
    // Not kept: the choice still applies to this page.
  }
}
const days = ref(readDays())

// "Số liệu chi tiết": folded by default for a reader who has today's cards, open for anyone else. The reader's own choice is
// remembered on this browser; storage may be blocked, then the default holds.
const FIGURES = 'dxos.overview.figures'
function readFigures() {
  try {
    const v = localStorage.getItem(FIGURES)
    return v === null ? null : v === '1'
  } catch {
    return null
  }
}
const figuresChoice = ref(readFigures())
const figuresOpen = computed(() => figuresChoice.value ?? !banTin.value?.the?.length)
function toggleFigures() {
  figuresChoice.value = !figuresOpen.value
  try { localStorage.setItem(FIGURES, figuresChoice.value ? '1' : '0') } catch { /* not kept */ }
}

// A card's "Hỏi trợ lý" fills the question below; the reader still presses "Hỏi".
const cauHoi = ref(null)
const askFromCard = (cau) => { cauHoi.value = { text: cau, at: Date.now() } }

const data = ref(null)
// The daily risk bulletin is fetched once when the screen opens, apart from /overview: changing the period does not reload
// it, and a failure hides the block without interrupting the overview figures.
const loadBanTin = () => {
  api('/ban-tin').then((b) => { banTin.value = b }, () => { banTin.value = null })
}
// Only the answer of the latest load is shown, so overlapping loads cannot finish out of order. When loading another
// period fails, the select goes back to the period of the figures on screen, so it never names figures it does not show.
let latest = 0
let reverting = false
const load = () => run('Đang tải…', async () => {
  const token = ++latest
  let answer
  try {
    answer = await api(`/overview?days=${days.value}`)
  } catch (e) {
    if (token === latest && data.value && days.value !== data.value.days) {
      reverting = true
      days.value = data.value.days
    }
    throw e
  }
  if (token === latest) data.value = answer
  openLinkedQuota(answer)
})
// A bulletin item about a unit's budget opens here with ?dinh-muc=<unit>: show that quota's source once, on the first figures.
const route = inject(ROUTE, null)
let linked = false
function openLinkedQuota(answer) {
  const code = route?.value.query?.['dinh-muc']
  if (linked || !code) return
  linked = true
  const quota = answer.quotas?.find((x) => x.code === code)
  if (quota) openSource({ so: 'quota.used', donVi: quota.code }, `Định mức ${quota.unit}`)
}

watch(days, (n) => {
  keepDays(n)
  if (reverting) reverting = false
  else load()
})
onMounted(() => {
  load()
  loadBanTin()
})
watch(inject(RELOAD), load)

const hour = vietnamHour()
const greeting = `Chào buổi ${hour < 12 ? 'sáng' : hour < 18 ? 'chiều' : 'tối'}, ${personName(me) || 'bạn'}`
const subtitle = computed(() => `Số liệu ${data.value.days} ngày gần nhất${data.value.limited ? ` · tính trên 1000 ${t('hoSo')} gần nhất` : ''}`)
const compareLabel = computed(() => `so với ${data.value.days} ngày trước`)

const chart = computed(() => data.value?.chart ?? null)
const sum = (values) => (values ?? []).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
const lineLabel = computed(() => {
  const series = chart.value?.kind === 'lines' ? chart.value.series : []
  return `${T('hoSo')} đến và đã xử lý mỗi ngày trong ${data.value.days} ngày: ${series.map((s) => `${s.label} ${sum(s.values)}`).join(', ')}`
})
// Counts of a process: approved and rejected ended in the period, running is the number now.
const LABEL = { approved: 'Đã duyệt', rejected: 'Từ chối', running: 'Đang chạy' }
const barRows = computed(() => (chart.value?.kind === 'bars' ? chart.value.rows : []).map((r) => ({
  key: r.key,
  label: r.name,
  segments: [
    { label: LABEL.approved, value: r.approved, tone: 'good' },
    { label: LABEL.rejected, value: r.rejected, tone: 'bad' },
    { label: LABEL.running, value: r.running, tone: 'info' },
  ],
})))

// Requester: the step is null while an automated step runs, and a step count is shown only when the answer has one.
const progressColumns = [
  { key: 'title', label: T('deNghi'), primary: true },
  { key: 'current', label: 'Bước hiện tại' },
  { key: 'step', label: 'Tiến độ' },
]
const stepOf = (p) => (Number.isFinite(p.at) && Number.isFinite(p.of) && p.of > 0 ? `bước ${p.at}/${p.of}` : null)
const openTrack = (id) => { if (id) navigate('track', { id }) }

const processColumns = [
  { key: 'name', label: T('quyTrinh'), primary: true },
  { key: 'running', label: `${LABEL.running} (hiện tại)` },
  { key: 'approved', label: `${LABEL.approved} trong kỳ` },
  { key: 'rejected', label: `${LABEL.rejected} trong kỳ` },
  { key: 'avgHours', label: 'Xử lý trung bình trong kỳ' },
  { key: 'aiWarnRate', label: 'AI cảnh báo trong kỳ' },
]
// Every figure on the screen is grouped the vi-VN way (1.234; 20,5).
const trendOf = (t) => (t ? { ...t, prev: number(t.prev) } : null)
const percent = (n) => (Number.isFinite(n) ? `${number(n)}%` : '—')
const cellText = { running: number, approved: number, rejected: number, avgHours: hours, aiWarnRate: percent }

const SOURCE_COLUMNS = new Set(['running', 'approved', 'rejected', 'avgHours', 'aiWarnRate'])
const columnLabel = (key) => processColumns.find((c) => c.key === key).label

// "Nguồn": where one figure comes from. Loaded apart from the page (own loading and error), and only the latest request's answer is shown.
const source = ref(null)
let sourceToken = 0
async function openSource(params, label) {
  const token = ++sourceToken
  source.value = { label, loading: true, error: null, answer: null }
  try {
    const answer = await api(sourceQuery(params, data.value.days))
    if (token === sourceToken) source.value = { label, loading: false, error: null, answer, text: sourceText(answer) }
  } catch (e) {
    if (token === sourceToken) source.value = { label, loading: false, error: e.message, answer: null }
  }
}
const closeSource = () => { sourceToken++; source.value = null }
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0 wrap-anywhere">
        <h2 class="font-display text-heading font-bold">{{ greeting }}</h2>
        <p v-if="data" class="mt-1 text-small text-fog">{{ subtitle }}</p>
      </div>
      <UiField id="overview-days" label="Khoảng thời gian">
        <UiSelect id="overview-days" v-model="days" :options="PERIOD_OPTIONS" :disabled="!!busy" class="sm:w-40" />
      </UiField>
    </div>

    <BanTinPanel :ban-tin="banTin" @hoi="askFromCard" />
    <HoiDap v-if="hoiDap" compact :busy="busy" :cau="cauHoi" />

    <div v-if="data">
      <button type="button" class="cursor-pointer text-small font-semibold text-steel underline" :aria-expanded="figuresOpen" aria-controls="so-lieu-chi-tiet" @click="toggleFigures">
        {{ figuresOpen ? '▾' : '▸' }} Số liệu chi tiết
      </button>
    </div>
    <div v-if="data && figuresOpen" id="so-lieu-chi-tiet" class="flex flex-col gap-4">
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <UiStatCard v-for="c in data.cards" :key="c.id" :label="c.label" :value="number(c.value)" :note="c.note ?? undefined"
          :trend="trendOf(c.trend)" :compare-label="compareLabel">
          <UiButton variant="link" size="sm" :aria-label="`Nguồn của ${c.label}`" @click="openSource({ so: c.id }, c.label)">Nguồn</UiButton>
        </UiStatCard>
      </div>

      <div class="grid gap-3 lg:grid-cols-3">
        <div class="min-w-0 lg:col-span-2">
          <UiPanel v-if="chart?.kind === 'lines'" :title="`${T('hoSo')} đến và đã xử lý`" :description="`${data.days} ngày gần nhất`">
            <UiLineChart :labels="chart.labels" :series="chart.series" :aria-label="lineLabel" />
          </UiPanel>
          <UiPanel v-else-if="chart?.kind === 'bars'" :title="`${T('hoSo')} theo ${t('quyTrinh')}`" :description="`${LABEL.approved}, ${LABEL.rejected.toLowerCase()}: kết thúc trong ${data.days} ngày gần nhất; ${LABEL.running.toLowerCase()}: số hiện tại`">
            <UiBarList :rows="barRows" :empty="`Chưa có ${t('hoSo')} nào trong kỳ.`" />
          </UiPanel>
          <UiPanel v-else-if="Array.isArray(data.progress)" :title="`${T('deNghi')} đang chạy`" flush>
            <UiTable :columns="progressColumns" :rows="data.progress" row-key="processInstanceId" :page-size="5"
              :empty="`Không có ${t('deNghi')} nào đang chạy.`">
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

        <div class="flex min-w-0 flex-col gap-3">
          <!-- Leader: the units' limits beside the figures, as in the V2 sketch; only when the answer holds them. -->
          <UiPanel v-if="Array.isArray(data.quotas)" :title="`Định mức theo ${t('donVi')}`" description="Đã dùng so với hạn mức">
            <UiQuotaList :quotas="data.quotas">
              <template #action="{ quota }">
                <UiButton variant="link" size="sm" :aria-label="`Nguồn của định mức ${quota.unit}`" @click="openSource({ so: 'quota.used', donVi: quota.code }, `Định mức ${quota.unit}`)">Nguồn</UiButton>
              </template>
            </UiQuotaList>
          </UiPanel>
          <UiPanel title="Hoạt động gần đây">
            <ul v-if="data.activity?.length" class="flex flex-col gap-3">
              <li v-for="(a, i) in data.activity" :key="i" class="flex flex-col gap-0.5 text-small">
                <span>{{ a.text }}</span>
                <time :datetime="a.at" :title="dateTime(a.at)" class="text-micro text-fog">{{ ago(a.at) }}</time>
              </li>
            </ul>
            <p v-else class="py-6 text-center text-body text-fog">Chưa có hoạt động</p>
          </UiPanel>
        </div>
      </div>

      <UiPanel v-if="Array.isArray(data.table)" :title="`Theo ${t('quyTrinh')}`" flush>
        <UiTable :columns="processColumns" :rows="data.table" row-key="key" :empty="`Chưa có ${t('quyTrinh')} nào trong phạm vi.`">
          <template v-for="key in SOURCE_COLUMNS" :key="key" #[`cell-${key}`]="{ row }">
            <UiButton v-if="Number.isFinite(row[key])" variant="link" :aria-label="`Nguồn của ${columnLabel(key)}, ${row.name}: ${cellText[key](row[key])}`"
              @click="openSource({ so: `process.${key}`, quyTrinh: row.key }, `${columnLabel(key)}, ${row.name}`)">{{ cellText[key](row[key]) }}</UiButton>
            <template v-else>—</template>
          </template>
        </UiTable>
      </UiPanel>
    </div>

    <UiDialog :open="!!source" info title="Nguồn của số liệu" @close="closeSource">
      <div v-if="source" class="flex min-w-0 flex-col gap-3 text-body wrap-anywhere">
        <p v-if="source.loading" role="status" class="text-fog">Đang tải…</p>
        <UiAlert v-else-if="source.error" tone="error">{{ source.error }}</UiAlert>
        <template v-else>
          <div>
            <p class="text-small text-fog">{{ source.answer.label }}</p>
            <p class="font-display text-heading font-bold tabular-nums">{{ source.text.value }}</p>
            <p v-if="source.text.ratio" class="text-small text-fog">{{ source.text.ratio }}</p>
            <p v-if="source.text.previous" class="text-small text-fog">{{ source.text.previous }}</p>
          </div>
          <p>{{ source.answer.rule }}</p>
          <p v-if="source.text.period" class="text-small text-fog">{{ source.text.period }}</p>
          <div v-if="source.answer.sources?.length">
            <p class="text-small font-semibold">Lấy từ</p>
            <ul class="list-disc pl-5 text-small">
              <li v-for="s in source.answer.sources" :key="s.name">{{ s.name }}<template v-if="s.detail"> — {{ s.detail }}</template></li>
            </ul>
          </div>
          <p class="text-small text-fog">{{ source.text.computed }}</p>
          <UiAlert v-if="source.text.limited" tone="wait">{{ source.text.limited }}</UiAlert>
          <ul v-if="source.answer.items?.length" class="flex flex-col gap-2 border-t border-ash pt-3">
            <li v-for="(it, i) in source.answer.items" :key="i" class="flex flex-col gap-0.5 text-small">
              <a v-if="it.href" :href="it.href" class="font-medium text-blue underline" @click="closeSource">{{ it.title }}</a>
              <span v-else class="font-medium">{{ it.title }}</span>
              <span class="text-micro text-fog">{{ itemTime(it.at) }}<template v-if="it.note"> · {{ it.note }}</template></span>
            </li>
          </ul>
          <p v-if="source.text.more" class="text-small text-fog">{{ source.text.more }}</p>
          <UiAlert v-if="source.text.check && source.answer.check.matches === false" tone="wait">{{ source.text.check }}</UiAlert>
          <p v-else-if="source.text.check" class="text-small text-fog">{{ source.text.check }}</p>
        </template>
      </div>
    </UiDialog>
  </div>
</template>
