<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Overview: the figures of the one view the BFF picked for the user (admin, leader, reviewer or requester) over the
     chosen period. The screen loads /overview itself, again on "Làm mới" and when the period changes; what is shown
     follows the shape of the answer (chart kind, progress, table, quotas), never a figure the answer does not hold.
     Laid out as the V2 sketch: the figures, today's bulletin, the flow and the quotas, then each process and what just
     happened. Questions go to the floating assistant (TroLyNoi), not a box on this page. -->
<script setup>
import { ref, computed, inject, watch, onMounted, onBeforeUnmount, nextTick } from 'vue'
import { showTarget } from '../../core/target.js'
import { kc, api } from '../../core/api.js'
import { t, T } from '../../core/terms.js'
import { RUN, RELOAD, NAVIGATE, ROUTE } from '../../core/run.js'
import { ago, dateTime, hours, number, personName, vietnamHour } from '../../core/format.js'
import { itemTime, sourceQuery, sourceText } from './source.js'
import BanTinPanel from '../ekg/BanTinPanel.vue'
import { askAssistant } from '../tro-ly/ask.js'
import { datTrang, roiTrang } from '../tro-ly/ngu-canh.js'
import UiPanel from '../../ui/UiPanel.vue'
import UiStatCard from '../../ui/UiStatCard.vue'
import { vReveal } from '../../ui/reveal.js'
import UiLineChart from '../../ui/UiLineChart.vue'
import UiQuotaList from '../../ui/UiQuotaList.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'

// hoiDap: GET /api/hoi-dap/quyen lets the user ask the assistant (the graph has an expense process).
defineProps({ busy: String, hoiDap: Boolean })
const run = inject(RUN)
const navigate = inject(NAVIGATE)
const me = kc.tokenParsed ?? {}

const banTin = ref(null)
// The period is remembered for the tab; storage may be unavailable (private mode, blocked), then it is just not kept.
const PERIODS = [7, 30, 90]
const STORE = 'placetflow.overview.days'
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
// The assistant answers about this overview and period while it is open.
const pageCtx = computed(() => ({ loai: 'tong-quan', ky: days.value }))
watch(pageCtx, (now, before) => { if (before) roiTrang(before); datTrang(now) }, { immediate: true })
onBeforeUnmount(() => roiTrang(pageCtx.value))

// A card's "Hỏi trợ lý" opens the floating assistant with the question filled in; the reader still presses "Hỏi".
const askFromCard = (cau) => askAssistant(cau)

const data = ref(null)
// The daily risk bulletin is fetched once when the screen opens, apart from /overview: changing the period does not reload
// it, and a failure hides the block without interrupting the overview figures.
const loadBanTin = () => {
  api('/ban-tin').then((b) => { banTin.value = b }, () => { banTin.value = null })
}
// Only the answer of the latest load is shown, so overlapping loads cannot finish out of order. When loading another
// period fails, the period buttons go back to the figures on screen, so they never name figures that are not shown.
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
  openLinkedQuota()
})
// A bulletin item about a unit's budget opens here with ?dinh-muc=<unit> (the card sits on this page): land on that quota.
const route = inject(ROUTE, null)
const quotaCode = computed(() => route?.value.query?.['dinh-muc'])
function openLinkedQuota() {
  if (quotaCode.value) nextTick(() => showTarget(`dinh-muc-${quotaCode.value}`))
}
watch(quotaCode, openLinkedQuota)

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
const today = new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date())
// Each figure's coloured mark; a figure of things waiting too long turns calm when there is none.
const LOOK = { running: ['blue', 'activity'], waiting: ['blue', 'inbox'], stale: ['amber', 'clock'], supplement: ['amber', 'edit'], finished: ['green', 'check'],
  handled: ['green', 'check'], quick: ['green', 'check'], issued: ['violet', 'doc'], validDocs: ['violet', 'doc'] }
const lookOf = (c) => (c.id === 'stale' && c.value === 0 ? ['green', 'clock'] : LOOK[c.id] ?? ['blue', ''])
// The page arrives in turn: header, figures one after another, then the rest.
const delay = (ms) => ({ animationDelay: `${ms}ms` })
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
// The share approved among the decided ones; none decided gives no rate rather than 0%.
const rateOf = (r) => (r.approved + r.rejected > 0 ? Math.round((100 * r.approved) / (r.approved + r.rejected)) : null)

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
  { key: 'running', label: LABEL.running },
  { key: 'rate', label: 'Tỷ lệ duyệt' },
  { key: 'approved', label: LABEL.approved },
  { key: 'rejected', label: LABEL.rejected },
  { key: 'avgHours', label: 'Xử lý TB' },
  { key: 'aiWarnRate', label: 'AI cảnh báo' },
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
  <div class="vao-rieng flex flex-col gap-4">
    <div class="rise-in flex flex-wrap items-end justify-between gap-3">
      <div class="min-w-0 wrap-anywhere">
        <p class="text-micro font-semibold tracking-wide text-blue uppercase">{{ today }}</p>
        <h2 class="mt-0.5 font-display text-heading font-bold">{{ greeting }}</h2>
        <p v-if="data" class="mt-1 text-small text-fog">{{ subtitle }}</p>
      </div>
      <div id="overview-days" role="radiogroup" aria-label="Khoảng thời gian" class="inline-flex rounded-button border border-ash bg-paper p-0.5">
        <button v-for="n in PERIODS" :id="`overview-days-${n}`" :key="n" type="button" role="radio" :aria-checked="days === n" :disabled="!!busy"
          class="h-8 cursor-pointer rounded-button px-3 text-small font-medium disabled:cursor-default"
          :class="days === n ? 'bg-canvas text-charcoal shadow-subtle' : 'text-steel hover:text-charcoal'" @click="days = n">{{ n }} ngày</button>
      </div>
    </div>

    <div v-if="data" class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <UiStatCard v-for="(c, i) in data.cards" :id="`so-lieu-${c.id}`" :key="c.id" class="rise-in" :style="delay(80 + i * 70)" :label="c.label" :value="c.value" :format="number"
        :note="c.note ?? undefined" :trend="trendOf(c.trend)" :compare-label="compareLabel" :tone="lookOf(c)[0]" :icon="lookOf(c)[1]">
        <UiButton variant="link" size="sm" :aria-label="`Nguồn của ${c.label}`" @click="openSource({ so: c.id }, c.label)">Nguồn</UiButton>
      </UiStatCard>
    </div>

    <div v-reveal class="rise-in" :style="delay(380)">
    <BanTinPanel :ban-tin="banTin" :can-ask="hoiDap" @hoi="askFromCard" @open="(l) => l.query?.['dinh-muc'] && nextTick(() => showTarget(`dinh-muc-${l.query['dinh-muc']}`))" />
    </div>

    <template v-if="data">
      <!-- One grid: with the leader's quotas, what just happened sits under the flow; else beside it. -->
      <div class="grid gap-3 lg:grid-cols-5">
        <div v-reveal class="rise-in min-w-0 lg:col-span-3" :style="delay(480)">
          <UiPanel v-if="chart?.kind === 'lines'" id="luu-luong" :title="`Lưu lượng ${t('hoSo')} (${data.days} ngày)`" :description="chart.series.map((s) => `${s.label}: ${number(sum(s.values))}`).join(' · ')">
            <UiLineChart :labels="chart.labels" :series="chart.series" :aria-label="lineLabel" />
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
        <!-- Leader: the units' limits beside the flow, as in the V2 sketch; only when the answer holds them. -->
        <UiPanel v-if="Array.isArray(data.quotas)" v-reveal class="rise-in min-w-0 lg:col-span-2 lg:row-span-2" :style="delay(560)" :title="`Định mức theo ${t('donVi')}`" description="Đã dùng so với hạn mức năm">
          <UiQuotaList :quotas="data.quotas">
            <template #action="{ quota }">
              <UiButton variant="link" size="sm" :aria-label="`Nguồn của định mức ${quota.unit}`" @click="openSource({ so: 'quota.used', donVi: quota.code }, `Định mức ${quota.unit}`)">Nguồn</UiButton>
            </template>
          </UiQuotaList>
        </UiPanel>
        <UiPanel v-reveal class="rise-in min-w-0" :class="Array.isArray(data.quotas) ? 'lg:col-span-3' : 'lg:col-span-2'" :style="delay(160)" title="Vừa diễn ra">
          <ul v-if="data.activity?.length" class="flex flex-col gap-3">
            <li v-for="(a, i) in data.activity" :key="i" class="flex items-baseline justify-between gap-3 text-small">
              <span class="min-w-0 wrap-anywhere">{{ a.text }}</span>
              <time :datetime="a.at" :title="dateTime(a.at)" class="shrink-0 text-micro text-fog">{{ ago(a.at) }}</time>
            </li>
          </ul>
          <p v-else class="py-6 text-center text-body text-fog">Chưa có hoạt động</p>
        </UiPanel>
      </div>

        <UiPanel v-if="Array.isArray(data.table)" v-reveal class="rise-in min-w-0" :style="delay(160)" :title="`Theo ${t('quyTrinh')}`" description="Đang chạy là số hiện tại; các cột khác tính trong kỳ. Bấm vào số để xem nguồn." flush>
          <UiTable :columns="processColumns" :rows="data.table" row-key="key" :empty="`Chưa có ${t('quyTrinh')} nào trong phạm vi.`">
            <template #cell-name="{ row }"><span :id="`quy-trinh-${row.key}`">{{ row.name }}</span></template>
            <template #cell-rate="{ row }">
              <span v-if="rateOf(row) !== null" class="flex items-center gap-2">
                <span class="h-1.5 w-16 overflow-hidden rounded-pill bg-red-tint" aria-hidden="true"><span class="block h-full bg-green" :style="{ width: `${rateOf(row)}%` }" /></span>
                <span class="tabular-nums">{{ rateOf(row) }}%</span>
              </span>
              <template v-else>—</template>
            </template>
            <template v-for="key in SOURCE_COLUMNS" :key="key" #[`cell-${key}`]="{ row }">
              <UiButton v-if="Number.isFinite(row[key])" variant="link" :aria-label="`Nguồn của ${columnLabel(key)}, ${row.name}: ${cellText[key](row[key])}`"
                @click="openSource({ so: `process.${key}`, quyTrinh: row.key }, `${columnLabel(key)}, ${row.name}`)">{{ cellText[key](row[key]) }}</UiButton>
              <template v-else>—</template>
            </template>
          </UiTable>
        </UiPanel>
    </template>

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
