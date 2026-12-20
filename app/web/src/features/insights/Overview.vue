<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Overview: the compact figures of the one view the BFF picked for the user (admin, leader, reviewer or requester)
     over the chosen period. Everything comes from GET /api/overview and GET /api/ban-tin; hidden details open in one
     press (UiInfo, Nguồn dialog, Xem thêm, folded zero-activity processes) or on hover (title), with full labels and
     numbers kept in aria-label for screen readers. -->
<script setup lang="ts">
import { ref, reactive, computed, inject, watch, onMounted, onBeforeUnmount, nextTick, type PropType } from 'vue'
import type { LineageResponse, OverviewActivityItem, OverviewCard, OverviewProgressItem, OverviewResponse, OverviewTableRow, OverviewView } from '../../../../server/insights/types.ts'
import type { BanTinResponse, BulletinLink } from '../../../../server/ekg/types.ts'
import type { TruyenThongKpi } from '../../../../server/truyen-thong/types.ts'
import { revealTarget, showTarget } from '../../core/target.ts'
import { kc, api } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { RUN, RELOAD, NAVIGATE, ROUTE } from '../../core/run.ts'
import { ago, dateTime, hours, number, personName, vietnamHour, type PersonClaims } from '../../core/format.ts'
import { itemTime, sourceQuery, sourceText, type SourceParams, type SourceText } from './source.ts'
import { readCachedOverview, writeCachedBanTin, writeCachedKpi, writeCachedOverview } from './overview-cache.ts'
import BanTinPanel from '../ekg/BanTinPanel.vue'
import { askAssistant } from '../tro-ly/ask.ts'
import { datTrang, roiTrang } from '../tro-ly/ngu-canh.ts'
import { card } from '../../ui/classes.ts'
import { countUp } from '../../ui/count-up.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiStatStrip from '../../ui/UiStatStrip.vue'
import UiInfo from '../../ui/UiInfo.vue'
import { vReveal } from '../../ui/reveal.ts'
import UiLineChart from '../../ui/UiLineChart.vue'
import UiQuotaList from '../../ui/UiQuotaList.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiDialog from '../../ui/UiDialog.vue'
import TruyenThongIcon from '../truyen-thong/TruyenThongIcon.vue'

type ApiCall = <T = unknown>(path: string) => Promise<T>
type OverviewClaims = (NonNullable<PersonClaims> & { username?: string; sub?: string }) | null | undefined
type StripCard = Omit<OverviewCard, 'note'> & { note?: string; shortLabel?: string; mobileLabel?: string }
type CardDelta = { text: string; cls: string; title: string }
type QuotaRow = { code?: string; unit: string; used: number; limit: number; left: number }
type ActivityIcon = { mark: string; cls: string }
type ActivityRow = OverviewActivityItem & { index: number; item: { icon: ActivityIcon | null; line: string } }
type SourceLoaded = { label: string; loading: false; error: null; answer: LineageResponse; text: SourceText }
type LineageCheck = NonNullable<LineageResponse['check']>
type SourceState =
  | { label: string; loading: true; error: null; answer: null }
  | { label: string; loading: false; error: string; answer: null }
  | SourceLoaded

// hoiDap: GET /api/hoi-dap/quyen lets the user ask the assistant (the graph has an expense process).
const props = defineProps({
  busy: String,
  hoiDap: Boolean,
  callApi: { type: Function as PropType<ApiCall>, default: api },
  user: { type: Object as PropType<OverviewClaims>, default: null },
  initialData: { type: Object as PropType<OverviewResponse | null>, default: null },
  initialBanTin: { type: Object as PropType<BanTinResponse | null>, default: null },
  useCache: { type: Boolean as PropType<boolean | undefined>, default: undefined },
})
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const cacheOn = computed(() => props.useCache ?? (props.callApi === api))
const me = computed<NonNullable<OverviewClaims>>(() => props.user ?? (kc.tokenParsed as NonNullable<OverviewClaims> | undefined) ?? {})
const userKey = computed(() => (cacheOn.value ? (me.value.preferred_username || me.value.username || me.value.sub || '') : ''))

// The period is remembered for the tab; storage may be unavailable (private mode, blocked), then it is just not kept.
const PERIODS = [7, 30, 90]
const STORE = 'placetflow.overview.days'
function readDays(): number {
  try {
    const n = Number(sessionStorage.getItem(STORE))
    return PERIODS.includes(n) ? n : 30
  } catch {
    return 30
  }
}
function keepDays(n: number) {
  try {
    sessionStorage.setItem(STORE, String(n))
  } catch {
    // Not kept: the choice still applies to this page.
  }
}
const days = ref(props.initialData?.days ?? readDays())
const initialCache = readCachedOverview(userKey.value, days.value)

const banTin = ref<BanTinResponse | null>(props.initialBanTin ?? initialCache.banTin)
const allChecked = ref(false)
watch(banTin, () => { allChecked.value = false })

// The assistant answers about this overview and period while it is open.
const pageCtx = computed(() => ({ loai: 'tong-quan' as const, ky: days.value }))
watch(pageCtx, (now, before) => { if (before) roiTrang(before); datTrang(now) }, { immediate: true })
onBeforeUnmount(() => roiTrang(pageCtx.value))

// A card's "Hỏi trợ lý" opens the floating assistant with the question filled in; the reader still presses "Hỏi".
const askFromCard = (cau: string) => askAssistant(cau)

const data = ref<OverviewResponse | null>(props.initialData ?? initialCache.overview)
const kpiTruyenThong = ref<TruyenThongKpi | null>(initialCache.kpi)
const showAllActivity = ref(false)
const showZeroProcesses = ref(false)

const isTruyenThongKpi = (v: unknown): v is TruyenThongKpi =>
  Boolean(
    v
    && typeof v === 'object'
    && typeof (v as TruyenThongKpi).khachMoi7Ngay === 'number'
    && typeof (v as TruyenThongKpi).choNguoi === 'number'
    && typeof (v as TruyenThongKpi).biChan7Ngay === 'number',
  )
const showKenhKhachKpi = computed(() => Boolean(kpiTruyenThong.value && kpiTruyenThong.value.batKenhKhach !== false))

// The daily risk bulletin is fetched once when the screen opens, apart from /overview: changing the period does not reload
// it, switching pages reuses the cached bulletin immediately, and a failure never wipes an already-displayed bulletin.
let banTinLatest = 0
const loadBanTin = (force = false) => {
  if (!force && banTin.value && cacheOn.value) return
  const token = ++banTinLatest
  const key = userKey.value
  props.callApi<BanTinResponse>('/ban-tin').then(
    (b) => {
      if (token !== banTinLatest) return
      banTin.value = b
      const saveKey = key || userKey.value
      if (saveKey) writeCachedBanTin(saveKey, b)
    },
    () => {
      if (token !== banTinLatest) return
      if (!banTin.value) banTin.value = null
    },
  )
}
let kpiLatest = 0
const loadTruyenThongKpi = () => {
  const period = days.value
  const key = userKey.value
  const token = ++kpiLatest
  props.callApi<TruyenThongKpi>(`/truyen-thong/kpi?days=${period}`).then(
    (k) => {
      if (token !== kpiLatest) return
      if (isTruyenThongKpi(k)) {
        kpiTruyenThong.value = k
        const saveKey = key || userKey.value
        if (saveKey) writeCachedKpi(saveKey, period, k)
      } else if (!kpiTruyenThong.value) {
        kpiTruyenThong.value = null
      }
    },
    () => {
      if (token !== kpiLatest) return
      if (!kpiTruyenThong.value) kpiTruyenThong.value = null
    },
  )
}
// Only the answer of the latest load is shown, so overlapping loads cannot finish out of order. When loading another
// period fails, the period buttons go back to the figures on screen, so they never name figures that are not shown.
let latest = 0
let reverting = false
const load = (silent = false) => {
  const period = days.value
  const key = userKey.value
  const token = ++latest
  const runLoad = async () => {
    let answer: OverviewResponse
    try {
      answer = await props.callApi<OverviewResponse>(`/overview?days=${period}`)
    } catch (e) {
      if (token === latest && data.value && days.value !== data.value.days) {
        reverting = true
        days.value = data.value.days
      }
      if (!silent) throw e
      return
    }
    if (token === latest) {
      data.value = answer
      const saveKey = key || userKey.value
      if (saveKey) writeCachedOverview(saveKey, answer.days ?? period, answer)
      if (!silent) {
        showAllActivity.value = false
        showZeroProcesses.value = false
      }
    }
    openLinkedQuota()
  }
  return silent ? runLoad() : run('Đang tải…', runLoad)
}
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
  else {
    const cached = readCachedOverview(userKey.value, n)
    if (cached.overview) {
      data.value = cached.overview
      showAllActivity.value = false
      showZeroProcesses.value = false
    }
    if (cached.kpi) kpiTruyenThong.value = cached.kpi
    load(Boolean(cached.overview))
    loadTruyenThongKpi()
  }
})
watch(userKey, (next, prev) => {
  if (!next || next === prev) return
  const cached = readCachedOverview(next, days.value)
  if (prev) {
    banTinLatest++
    latest++
    kpiLatest++
    banTin.value = props.initialBanTin ?? cached.banTin
    data.value = props.initialData ?? cached.overview
    kpiTruyenThong.value = cached.kpi
    if (!props.initialBanTin) loadBanTin()
    if (!props.initialData) load(Boolean(data.value))
    loadTruyenThongKpi()
    return
  }
  if (!banTin.value && cached.banTin) {
    banTinLatest++
    banTin.value = cached.banTin
  }
  if (!data.value && cached.overview) data.value = cached.overview
  if (!kpiTruyenThong.value && cached.kpi) kpiTruyenThong.value = cached.kpi
  if (!banTin.value && !props.initialBanTin) loadBanTin()
})
onMounted(() => {
  if (data.value) openLinkedQuota()
  if (!props.initialData) load(Boolean(data.value))
  if (!props.initialBanTin) loadBanTin()
  loadTruyenThongKpi()
})
const reload = inject(RELOAD, null)
if (reload) watch(reload, () => { load(); loadTruyenThongKpi(); loadBanTin(true) })

const hour = vietnamHour()
const greeting = computed(() => `Chào buổi ${hour < 12 ? 'sáng' : hour < 18 ? 'chiều' : 'tối'}, ${personName(me.value) || 'bạn'}`)
const dateParts = Object.fromEntries(
  new Intl.DateTimeFormat('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' })
    .formatToParts(new Date())
    .map(({ type, value }) => [type, value]),
)
const shortToday = `${dateParts.weekday} ${dateParts.day}/${dateParts.month}`

const banTinClock = computed(() => {
  const s = dateTime(banTin.value?.syncedAt)
  return s === '—' ? '—' : s.slice(-5)
})
const banTinEmpty = computed(() => Boolean(banTin.value?.syncedAt && !banTin.value.syncError && (!banTin.value.the?.length || allChecked.value)))
const showBanTinRow = computed(() => Boolean(banTin.value?.syncedAt && (!banTinEmpty.value || banTin.value.syncError || allChecked.value)))

const delay = (ms: number) => ({ animationDelay: `${ms}ms` })

// Shortened display labels per view; c.label stays intact for aria-label and the source dialog.
const stripLabels = (c: OverviewCard, view: OverviewView | undefined): { shortLabel?: string; mobileLabel?: string } => {
  if (view === 'requester') {
    if (c.id === 'running') return { mobileLabel: 'Đang xử lý' }
    if (c.id === 'supplement') return { mobileLabel: 'Cần bổ sung' }
    if (c.id === 'validDocs') return { shortLabel: `${T('vanBan')} hiệu lực`, mobileLabel: T('vanBan') }
    if (c.id === 'finished') return { shortLabel: 'Kết thúc trong kỳ', mobileLabel: 'Kết thúc' }
    return {}
  }
  if (c.id === 'running') return { mobileLabel: 'Đang chạy' }
  if (c.id === 'stale') return { shortLabel: 'Chờ quá 3 ngày', mobileLabel: 'Quá 3 ngày' }
  if (c.id === 'finished') return { shortLabel: 'Kết thúc trong kỳ', mobileLabel: 'Kết thúc' }
  if (c.id === 'issued') return { shortLabel: `${T('vanBan')} đã cấp`, mobileLabel: T('vanBan') }
  return {}
}
const stripItems = computed(() => (data.value?.cards ?? []).map((c) => ({ ...c, ...stripLabels(c, data.value?.view) })) as StripCard[])

// Reviewer view merges `waiting` + `quick` into one action card, with shortened labels on the remaining cards.
const waitingCard = computed(() => data.value?.cards?.find((c) => c.id === 'waiting') ?? null)
const quickCard = computed(() => data.value?.cards?.find((c) => c.id === 'quick') ?? null)
const reviewerSideCards = computed(() => (data.value?.cards ?? [])
  .filter((c) => c.id !== 'waiting' && c.id !== 'quick')
  .map((c) => ({
    ...c,
    shortLabel: c.id === 'handled' ? 'Tôi đã xử lý' : c.id === 'issued' ? `${T('vanBan')} phòng cấp` : c.label,
  })))

const reviewerShown = reactive<Record<string, number | string>>({})
const reviewerStops = new Map<string, () => void>()
watch(() => (data.value?.view === 'reviewer' ? (data.value.cards ?? []).map((c) => [c.id, c.value] as [string, number | string]) : [] as [string, number | string][]), (next, prev = []) => {
  const old = new Map(prev)
  for (const [id, to] of next) {
    reviewerStops.get(id)?.()
    if (typeof to !== 'number') { reviewerShown[id] = to; continue }
    const from = old.has(id) && typeof old.get(id) === 'number' ? old.get(id) as number : 0
    reviewerStops.set(id, countUp(from, to, (n) => { reviewerShown[id] = n }))
  }
}, { immediate: true })
onBeforeUnmount(() => { for (const stop of reviewerStops.values()) stop() })
const reviewerDisplay = (c: OverviewCard) => {
  const v = Object.hasOwn(reviewerShown, c.id) ? reviewerShown[c.id] : c.value
  return typeof v === 'number' ? number(Math.round(v)) : String(v ?? '')
}

const deltaOf = (c: OverviewCard): CardDelta | null => {
  if (typeof c.value !== 'number' || !Number.isFinite(c.trend?.prev)) return null
  const d = c.value - c.trend!.prev
  if (d === 0) return null
  return {
    text: d > 0 ? `+${number(d)}` : `\u2212${number(Math.abs(d))}`,
    cls: d > 0 ? 'bg-blue-tint text-blue' : 'bg-paper text-steel',
    title: `Kỳ trước: ${number(c.trend!.prev)}`,
  }
}
const cardSourceAria = (c: OverviewCard) => {
  const prev = Number.isFinite(c.trend?.prev) ? `, kỳ trước ${number(c.trend!.prev)}` : ''
  return `Nguồn của ${c.label}: ${number(c.value)}${prev}`
}

const chart = computed(() => data.value?.chart ?? null)
const sum = (values: number[] | null | undefined) => (values ?? []).reduce((a, b) => a + (Number.isFinite(b) ? b : 0), 0)
const chartSeries = computed(() => (chart.value?.kind === 'lines'
  ? chart.value.series.map((s) => (s.id === 'incoming' ? { ...s, label: 'Đến' } : s))
  : []))
const lineLabel = computed(() => {
  const series = chart.value?.kind === 'lines' ? chart.value.series : []
  return `${T('hoSo')} đến và đã xử lý mỗi ngày trong ${data.value!.days} ngày: ${series.map((s) => `${s.label} ${sum(s.values)}`).join(', ')}`
})

const hasQuotas = computed(() => Array.isArray(data.value?.quotas))

// Recent activity: max 5 rows initially, consecutive rows with the same ago() string grouped under one micro heading.
const ACTIVITY_PAGE = 5
const DECISION_ICON: Record<string, ActivityIcon> = {
  duyet: { mark: '✓', cls: 'bg-green-tint text-green' },
  'dong-y': { mark: '✓', cls: 'bg-green-tint text-green' },
  'chap-nhan': { mark: '✓', cls: 'bg-green-tint text-green' },
  'ap-dung': { mark: '✓', cls: 'bg-green-tint text-green' },
  'tu-choi': { mark: '✕', cls: 'bg-red-tint text-red-deep' },
  'khong-phai': { mark: '✕', cls: 'bg-red-tint text-red-deep' },
  'bo-sung': { mark: '↩', cls: 'bg-amber-tint text-amber' },
  'tra-lai': { mark: '↩', cls: 'bg-amber-tint text-amber' },
  'da-sua': { mark: '✎', cls: 'bg-paper text-steel' },
}
const KIND_ICON: Record<string, ActivityIcon> = {
  cap: { mark: '▤', cls: 'bg-blue-tint text-blue' },
  'thu-hoi': { mark: '⊘', cls: 'bg-red-tint text-red-deep' },
  gui: { mark: '→', cls: 'bg-paper text-steel' },
  'bo-sung-lai': { mark: '↻', cls: 'bg-paper text-steel' },
  'ket-thuc': { mark: '•', cls: 'bg-paper text-steel' },
}
function whoShort(who: string | null | undefined) {
  if (!who) return ''
  const selfName = personName(me.value)
  if ((selfName && who === selfName) || (me.value.preferred_username && who === me.value.preferred_username)) return 'Bạn'
  return who
}
function activityView(a: OverviewActivityItem): { icon: ActivityIcon | null; line: string } {
  if (a.kind === 'quyet-dinh') {
    const icon = DECISION_ICON[a.decision!]
    if (!icon || (!a.who && !a.title)) return { icon: null, line: a.text }
    return { icon, line: [whoShort(a.who), a.title].filter(Boolean).join(' · ') }
  }
  if (a.kind === 'cap' || a.kind === 'thu-hoi') {
    const verb = a.kind === 'cap' ? 'Cấp' : 'Thu hồi'
    const n = Number.isFinite(a.count) && a.count > 0 ? a.count : 1
    const tail = a.title ? ` · ${a.title}` : ''
    return { icon: KIND_ICON[a.kind], line: `${verb} ${number(n)} ${t('vanBan')}${tail}` }
  }
  if (a.kind === 'gui' && a.title) return { icon: KIND_ICON.gui, line: `Bạn gửi · ${a.title}` }
  if (a.kind === 'bo-sung-lai' && a.title) return { icon: KIND_ICON['bo-sung-lai'], line: `Bạn bổ sung · ${a.title}` }
  if (a.kind === 'ket-thuc' && a.title) return { icon: KIND_ICON['ket-thuc'], line: `Kết thúc · ${a.title}` }
  return { icon: null, line: a.text }
}
const shownActivity = computed(() => {
  const list = data.value?.activity ?? []
  return showAllActivity.value ? list : list.slice(0, ACTIVITY_PAGE)
})
const extraActivity = computed(() => Math.max(0, (data.value?.activity?.length ?? 0) - ACTIVITY_PAGE))
const activityGroups = computed(() => {
  const groups: { when: string; rows: ActivityRow[] }[] = []
  for (const [index, a] of shownActivity.value.entries()) {
    const when = ago(a.at)
    const row: ActivityRow = { ...a, index, item: activityView(a) }
    const last = groups.at(-1)
    if (last && last.when === when) last.rows.push(row)
    else groups.push({ when, rows: [row] })
  }
  return groups
})

// Requester: the step is null while an automated step runs, and a step count is shown only when the answer has one.
const progressColumns = computed(() => [
  { key: 'title', label: T('deNghi'), primary: true },
  { key: 'current', label: 'Bước hiện tại' },
  { key: 'step', label: 'Tiến độ' },
])
const stepOf = (p: OverviewProgressItem) => (Number.isFinite(p.at) && Number.isFinite(p.of) && p.of! > 0 ? `bước ${p.at}/${p.of}` : null)
const openTrack = (id: string) => { if (id) navigate('track', { id }) }

// By process: merge approval columns into one 2-colour bar + ✓ / ✕ source buttons; fold rows with all-zero activity.
const rateOf = (r: OverviewTableRow) => (r.approved + r.rejected > 0 ? Math.round((100 * r.approved) / (r.approved + r.rejected)) : null)
const percent = (n: number | null | undefined) => (Number.isFinite(n) ? `${number(n as number)}%` : '—')
const isZeroProcess = (r: OverviewTableRow) => r.running === 0 && r.approved === 0 && r.rejected === 0
const visibleTable = computed(() => data.value?.table ?? [])
const activeProcesses = computed(() => visibleTable.value.filter((r) => !isZeroProcess(r)))
const zeroProcesses = computed(() => visibleTable.value.filter(isZeroProcess))

// "Nguồn": where one figure comes from. Loaded apart from the page (own loading and error), and only the latest request's answer is shown.
const source = ref<SourceState | null>(null)
let sourceToken = 0
async function openSource(params: SourceParams, label: string) {
  const token = ++sourceToken
  source.value = { label, loading: true, error: null, answer: null }
  try {
    const answer = await props.callApi<LineageResponse>(sourceQuery(params, data.value!.days))
    if (token === sourceToken) source.value = { label, loading: false, error: null, answer, text: sourceText(answer) }
  } catch (e) {
    if (token === sourceToken) source.value = { label, loading: false, error: (e as Error).message, answer: null }
  }
}
const closeSource = () => { sourceToken++; source.value = null }

function onBulletinOpen(l: BulletinLink) {
  if (l.query?.['dinh-muc']) nextTick(() => showTarget(`dinh-muc-${l.query['dinh-muc']}`))
  else if (l.query?.['quy-trinh']) nextTick(() => revealTarget(`quy-trinh-${l.query['quy-trinh']}`))
}
</script>

<template>
  <div class="vao-rieng flex flex-col gap-3.5">
    <div class="rise-in flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div class="flex min-w-0 flex-col sm:flex-row sm:flex-wrap sm:items-baseline sm:gap-2">
        <h2 class="font-display text-heading font-bold text-charcoal wrap-anywhere">{{ greeting }}</h2>
        <p class="text-small text-fog"><span class="max-sm:hidden" aria-hidden="true">· </span>{{ shortToday }}</p>
      </div>
      <div class="flex flex-wrap items-center gap-2.5">
        <span v-if="banTinEmpty" id="ban-tin-trong" :title="`Bản tin cập nhật lúc ${banTinClock}`"
          class="inline-flex items-center gap-1 rounded-pill bg-green-tint px-2.5 py-1 text-micro font-semibold text-green max-sm:order-2">
          <span aria-hidden="true">✓</span> Hôm nay không có gì cần chú ý<span class="sr-only"> (Bản tin cập nhật lúc {{ banTinClock }})</span>
        </span>
        <UiInfo v-if="data?.limited" id="tong-quan-gioi-han" down :lines="[`Số liệu tính trên 1000 ${t('hoSo')} gần nhất.`]" />
        <div id="overview-days" role="radiogroup" aria-label="Khoảng thời gian"
          class="inline-flex rounded-button border border-ash bg-paper p-0.5 max-sm:order-1">
          <button v-for="n in PERIODS" :id="`overview-days-${n}`" :key="n" type="button" role="radio" :aria-checked="days === n" :disabled="!!busy"
            class="h-8 cursor-pointer rounded-button px-3 text-small font-medium disabled:cursor-default"
            :class="days === n ? 'bg-canvas text-charcoal shadow-subtle' : 'text-steel hover:text-charcoal'" @click="days = n">{{ n }} ngày</button>
        </div>
      </div>
    </div>

    <div v-if="showBanTinRow" v-reveal class="rise-in" :style="delay(80)">
      <BanTinPanel :ban-tin="(banTin as BanTinResponse)" :call-api="callApi" :can-ask="hoiDap" hide-empty @empty="(v) => { allChecked = v }" @hoi="askFromCard" @open="onBulletinOpen" />
    </div>

    <template v-if="data">
      <!-- Kênh khách hàng 3-stat strip (shown only when module is enabled) -->
      <section v-if="showKenhKhachKpi && kpiTruyenThong" id="kpi-truyen-thong" aria-label="Chỉ số Kênh khách hàng"
        class="rise-in flex flex-col gap-3 px-4 py-4 sm:px-5"
        :class="card" :style="delay(90)">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <TruyenThongIcon name="messages-square" size="sm" class="text-blue" />
            <h3 class="text-body font-bold text-charcoal">Kênh khách hàng</h3>
          </div>
          <UiButton id="mo-truyen-thong" size="sm" variant="link" @click="navigate('truyenThong')">
            Mở Kênh khách hàng
          </UiButton>
        </div>
        <div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <div class="flex flex-col gap-1 rounded-card border border-ash bg-paper-soft px-3.5 py-3">
            <div class="flex items-center justify-between gap-2">
              <p class="font-display text-stat font-extrabold tabular-nums tracking-stat text-blue">
                {{ number(kpiTruyenThong.khachMoi7Ngay) }}
              </p>
              <TruyenThongIcon name="user-plus" size="sm" class="text-fog" />
            </div>
            <p class="text-small text-fog">Khách mới từ kênh (7 ngày)</p>
          </div>
          <div class="flex flex-col gap-1 rounded-card border border-ash bg-paper-soft px-3.5 py-3">
            <div class="flex items-center justify-between gap-2">
              <p class="font-display text-stat font-extrabold tabular-nums tracking-stat"
                :class="kpiTruyenThong.choNguoi > 0 ? 'text-amber' : 'text-green'">
                {{ number(kpiTruyenThong.choNguoi) }}
              </p>
              <TruyenThongIcon name="clock" size="sm" class="text-fog" />
            </div>
            <p class="text-small text-fog">Việc đang chờ người</p>
          </div>
          <div class="flex flex-col gap-1 rounded-card border border-ash bg-paper-soft px-3.5 py-3">
            <div class="flex items-center justify-between gap-2">
              <p class="font-display text-stat font-extrabold tabular-nums tracking-stat text-red">
                {{ number(kpiTruyenThong.biChan7Ngay) }}
              </p>
              <TruyenThongIcon name="shield-alert" size="sm" class="text-fog" />
            </div>
            <p class="text-small text-fog">Câu bị Quy chế chặn (7 ngày)</p>
          </div>
        </div>
      </section>

      <!-- Reviewer: merge waiting + quick into one action card; other two cards keep compact labels. -->
      <div v-if="data.view === 'reviewer' && waitingCard" class="rise-in grid grid-cols-2 gap-3 lg:grid-cols-4" :style="delay(140)">
        <div id="so-lieu-waiting" class="col-span-2 flex flex-wrap items-center justify-between gap-3 border-brand-500/40 bg-blue-tint/65 px-4.5 py-3.5" :class="card">
          <div class="flex min-w-0 flex-1 items-center gap-3.5">
            <button id="so-lieu-nut-waiting" type="button" title="Bấm để xem nguồn" :aria-label="cardSourceAria(waitingCard)"
              class="cursor-pointer font-display text-stat font-extrabold tabular-nums tracking-stat text-charcoal underline decoration-silver decoration-dotted underline-offset-4 hover:text-blue"
              @click="openSource({ so: 'waiting' }, waitingCard.label)">{{ reviewerDisplay(waitingCard) }}</button>
            <div class="min-w-0 flex-1">
              <p class="flex flex-wrap items-center gap-2 text-body font-semibold text-charcoal">
                <span>việc đang chờ bạn</span>
                <span v-if="waitingCard.note" class="rounded-pill bg-amber-tint px-2 py-0.5 text-micro font-semibold text-amber">{{ waitingCard.note }}</span>
              </p>
              <p v-if="quickCard" id="so-lieu-quick" class="mt-0.5 flex flex-wrap items-center gap-1.5 text-small text-fog">
                <span>trong đó</span>
                <button id="so-lieu-nut-quick" type="button" title="Bấm để xem nguồn" :aria-label="cardSourceAria(quickCard)"
                  class="cursor-pointer font-semibold tabular-nums text-charcoal underline decoration-silver decoration-dotted underline-offset-4 hover:text-blue"
                  @click="openSource({ so: 'quick' }, quickCard.label)">{{ reviewerDisplay(quickCard) }}</button>
                <span>duyệt nhanh được</span>
                <span title="AI đánh giá &quot;Hợp lệ&quot;" class="rounded-pill bg-paper px-2 py-0.5 text-micro font-semibold text-violet">AI: Hợp lệ</span>
              </p>
            </div>
          </div>
          <UiButton id="mo-hop-viec" variant="primary" size="sm" @click="navigate('tasks')">Mở {{ t('hopViec') }}</UiButton>
        </div>
        <div v-for="c in reviewerSideCards" :id="`so-lieu-${c.id}`" :key="c.id" class="flex min-w-0 flex-col justify-center gap-0.5 px-4 py-3.5 sm:px-4.5" :class="card">
          <button :id="`so-lieu-nut-${c.id}`" type="button" title="Bấm để xem nguồn" :aria-label="cardSourceAria(c)"
            class="cursor-pointer self-start text-left font-display text-page font-extrabold tabular-nums tracking-stat text-charcoal underline decoration-silver decoration-dotted underline-offset-4 hover:text-blue sm:text-stat"
            @click="openSource({ so: c.id }, c.label)">{{ reviewerDisplay(c) }}</button>
          <p class="flex flex-wrap items-center gap-1.5 text-small text-fog wrap-anywhere" :title="c.label">
            <span>{{ c.shortLabel }}</span>
            <span v-if="deltaOf(c)" :title="(deltaOf(c) as CardDelta).title" class="rounded-pill px-2 py-0.5 text-micro font-semibold tabular-nums"
              :class="(deltaOf(c) as CardDelta).cls">{{ (deltaOf(c) as CardDelta).text }}</span>
          </p>
        </div>
      </div>

      <UiStatStrip v-else class="rise-in" :style="delay(140)" :items="stripItems" :on-source="(c) => openSource({ so: c.id }, c.label)" />

      <!-- Desktop order uses lg:order-* to pair (flow | quotas) then (processes | activity) for leaders, or
           (flow | activity) then (processes) without quotas; DOM order matches the phone screen (19c). -->
      <div class="grid gap-3 lg:grid-cols-5 lg:items-start">
        <div v-reveal class="rise-in min-w-0 lg:order-1 lg:col-span-3" :style="delay(220)">
          <UiPanel v-if="chart?.kind === 'lines'" id="luu-luong" :title="`Lưu lượng ${t('hoSo')}`">
            <!-- @vue-expect-error Volar keeps aria-label kebab-cased; UiLineChart.vue (outside scope) declares required ariaLabel prop -->
            <UiLineChart :labels="chart.labels" :series="chartSeries" :aria-label="lineLabel" />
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

        <UiPanel v-if="hasQuotas" v-reveal class="rise-in min-w-0 lg:order-2 lg:col-span-2" :style="delay(280)" title="Định mức năm">
          <template #actions>
            <UiInfo id="dinh-muc-ghi-chu" :lines="['Đã dùng so với hạn mức năm.', 'Bấm vào số để xem nguồn.']" />
          </template>
          <UiQuotaList :quotas="(data.quotas as QuotaRow[])" :on-source="(q) => openSource({ so: 'quota.used', donVi: q.code }, `Định mức ${q.unit}`)" />
        </UiPanel>

        <UiPanel v-reveal class="rise-in min-w-0 lg:col-span-2" :class="hasQuotas ? 'lg:order-4' : 'lg:order-2'" :style="delay(320)" title="Vừa diễn ra">
          <div v-if="activityGroups.length" class="flex flex-col gap-2.5">
            <div v-for="g in activityGroups" :key="g.when" class="flex flex-col gap-1.5">
              <p class="text-micro font-semibold tracking-wide text-fog uppercase">{{ g.when }}</p>
              <ul class="flex flex-col gap-1.5">
                <li v-for="row in g.rows" :key="row.index" :title="dateTime(row.at)" class="flex items-start gap-2 text-small">
                  <template v-if="row.item.icon">
                    <span role="img" :aria-label="row.text"
                      class="mt-0.5 inline-flex size-4.5 shrink-0 items-center justify-center rounded-pill text-micro font-bold"
                      :class="row.item.icon.cls"><span aria-hidden="true">{{ row.item.icon.mark }}</span></span>
                    <span class="min-w-0 flex-1 text-charcoal wrap-anywhere" aria-hidden="true">{{ row.item.line }}</span>
                  </template>
                  <span v-else class="min-w-0 flex-1 text-charcoal wrap-anywhere">{{ row.item.line }}</span>
                  <time :datetime="row.at" :title="dateTime(row.at)" class="sr-only">{{ dateTime(row.at) }}</time>
                </li>
              </ul>
            </div>
            <button v-if="extraActivity > 0" id="vua-dien-ra-them" type="button" :aria-expanded="showAllActivity"
              class="cursor-pointer self-start text-small font-semibold text-blue hover:underline"
              @click="showAllActivity = !showAllActivity">{{ showAllActivity ? 'Thu gọn' : `Xem thêm ${extraActivity}` }}</button>
          </div>
          <p v-else class="py-6 text-center text-body text-fog">Chưa có hoạt động</p>
        </UiPanel>

        <UiPanel v-if="Array.isArray(data.table)" v-reveal class="rise-in min-w-0 lg:order-3"
          :class="hasQuotas ? 'lg:col-span-3' : 'lg:col-span-5'" :style="delay(300)" :title="`Theo ${t('quyTrinh')}`">
          <template #actions>
            <UiInfo id="quy-trinh-ghi-chu" :lines="['Đang chạy là số hiện tại; các cột khác tính trong kỳ.', 'Bấm vào số để xem nguồn.']" />
          </template>
          <p v-if="!data.table.length" class="py-6 text-center text-body text-fog">Chưa có {{ t('quyTrinh') }} nào trong phạm vi.</p>
          <template v-else>
            <!-- Wide screens: 5-column table with 2-colour bar + ✓ / ✕ source links and folded zero-activity rows. -->
            <div class="hidden overflow-x-auto md:block">
              <table class="w-full border-collapse text-small">
                <thead>
                  <tr class="border-b border-ash text-left text-micro font-semibold text-fog">
                    <th scope="col" class="pb-2 pr-3">{{ T('quyTrinh') }}</th>
                    <th scope="col" class="px-2.5 pb-2 whitespace-nowrap">Đang chạy</th>
                    <th scope="col" class="px-2.5 pb-2 whitespace-nowrap">Kết quả trong kỳ</th>
                    <th scope="col" class="px-2.5 pb-2 whitespace-nowrap">Xử lý TB</th>
                    <th scope="col" class="pb-2 pl-2.5 whitespace-nowrap">AI cảnh báo</th>
                  </tr>
                </thead>
                <tbody v-if="activeProcesses.length">
                  <tr v-for="row in activeProcesses" :key="row.key" class="border-b border-ash last:border-b-0">
                    <td class="py-2.5 pr-3 font-medium text-charcoal wrap-anywhere"><span :id="`quy-trinh-${row.key}`">{{ row.name }}</span></td>
                    <td class="px-2.5 py-2.5 whitespace-nowrap">
                      <button type="button" :aria-label="`Nguồn của Đang chạy, ${row.name}: ${number(row.running)}`"
                        class="cursor-pointer font-semibold tabular-nums text-blue hover:underline"
                        @click="openSource({ so: 'process.running', quyTrinh: row.key }, `Đang chạy, ${row.name}`)">{{ number(row.running) }}</button>
                    </td>
                    <td class="px-2.5 py-2.5 whitespace-nowrap">
                      <div class="flex items-center gap-2.5">
                        <div :title="rateOf(row) !== null ? `Tỷ lệ duyệt ${rateOf(row)}%` : 'Chưa có kết quả trong kỳ'"
                          class="flex h-1.5 w-28 shrink-0 overflow-hidden rounded-pill"
                          :class="rateOf(row) !== null ? 'bg-red' : 'bg-paper'" aria-hidden="true">
                          <span v-if="rateOf(row) !== null" class="block h-full bg-green" :style="{ width: `${rateOf(row)}%` }" />
                        </div>
                        <button type="button" :aria-label="`Nguồn của Đã duyệt, ${row.name}: ${number(row.approved)}`"
                          class="cursor-pointer font-semibold tabular-nums text-blue hover:underline"
                          @click="openSource({ so: 'process.approved', quyTrinh: row.key }, `Đã duyệt, ${row.name}`)">{{ number(row.approved) }} <span aria-hidden="true">✓</span></button>
                        <button type="button" :aria-label="`Nguồn của Từ chối, ${row.name}: ${number(row.rejected)}`"
                          class="cursor-pointer font-semibold tabular-nums text-red hover:underline"
                          @click="openSource({ so: 'process.rejected', quyTrinh: row.key }, `Từ chối, ${row.name}`)">{{ number(row.rejected) }} <span aria-hidden="true">✕</span></button>
                      </div>
                    </td>
                    <td class="px-2.5 py-2.5 whitespace-nowrap">
                      <button v-if="Number.isFinite(row.avgHours)" type="button" :aria-label="`Nguồn của Xử lý TB, ${row.name}: ${hours(row.avgHours)}`"
                        class="cursor-pointer font-semibold text-blue hover:underline"
                        @click="openSource({ so: 'process.avgHours', quyTrinh: row.key }, `Xử lý TB, ${row.name}`)">{{ hours(row.avgHours) }}</button>
                      <span v-else class="text-fog">—</span>
                    </td>
                    <td class="py-2.5 pl-2.5 whitespace-nowrap">
                      <button v-if="Number.isFinite(row.aiWarnRate)" type="button" :aria-label="`Nguồn của AI cảnh báo, ${row.name}: ${percent(row.aiWarnRate)}`"
                        class="cursor-pointer font-semibold tabular-nums text-blue hover:underline"
                        @click="openSource({ so: 'process.aiWarnRate', quyTrinh: row.key }, `AI cảnh báo, ${row.name}`)">{{ percent(row.aiWarnRate) }}</button>
                      <span v-else class="text-fog">—</span>
                    </td>
                  </tr>
                </tbody>
                <tbody v-if="zeroProcesses.length" id="quy-trinh-trong-ban" :hidden="!showZeroProcesses || undefined">
                  <tr v-for="row in zeroProcesses" :key="row.key" class="border-b border-ash text-fog">
                    <td class="py-2.5 pr-3 wrap-anywhere"><span :id="`quy-trinh-${row.key}`">{{ row.name }}</span></td>
                    <td class="px-2.5 py-2.5 whitespace-nowrap">
                      <button type="button" :aria-label="`Nguồn của Đang chạy, ${row.name}: 0`"
                        class="cursor-pointer font-semibold tabular-nums text-blue hover:underline"
                        @click="openSource({ so: 'process.running', quyTrinh: row.key }, `Đang chạy, ${row.name}`)">0</button>
                    </td>
                    <td class="px-2.5 py-2.5 whitespace-nowrap">
                      <div class="flex items-center gap-2.5">
                        <div title="Chưa có kết quả trong kỳ" class="h-1.5 w-28 shrink-0 rounded-pill bg-paper" aria-hidden="true" />
                        <button type="button" :aria-label="`Nguồn của Đã duyệt, ${row.name}: 0`"
                          class="cursor-pointer font-semibold tabular-nums text-blue hover:underline"
                          @click="openSource({ so: 'process.approved', quyTrinh: row.key }, `Đã duyệt, ${row.name}`)">0 <span aria-hidden="true">✓</span></button>
                        <button type="button" :aria-label="`Nguồn của Từ chối, ${row.name}: 0`"
                          class="cursor-pointer font-semibold tabular-nums text-red hover:underline"
                          @click="openSource({ so: 'process.rejected', quyTrinh: row.key }, `Từ chối, ${row.name}`)">0 <span aria-hidden="true">✕</span></button>
                      </div>
                    </td>
                    <td class="px-2.5 py-2.5 whitespace-nowrap"><span class="text-fog">—</span></td>
                    <td class="py-2.5 pl-2.5 whitespace-nowrap"><span class="text-fog">—</span></td>
                  </tr>
                </tbody>
                <tbody v-if="zeroProcesses.length">
                  <tr>
                    <td colspan="5" class="pt-2.5">
                      <button id="quy-trinh-an-nut" type="button" :aria-expanded="showZeroProcesses"
                        aria-controls="quy-trinh-trong-ban quy-trinh-trong-dien-thoai"
                        class="cursor-pointer text-small font-medium text-fog hover:text-charcoal"
                        @click="showZeroProcesses = !showZeroProcesses">
                        {{ showZeroProcesses ? '▾' : '▸' }} {{ zeroProcesses.length }} {{ t('quyTrinh') }} chưa có {{ t('hoSo') }} trong kỳ
                      </button>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Phone screens (<md): 3 compact lines per process instead of 6 label/value rows. -->
            <div class="flex flex-col md:hidden">
              <div v-for="row in activeProcesses" :key="row.key" class="flex flex-col gap-1 border-b border-ash py-2.5 text-small first:pt-0 last:border-b-0 last:pb-0">
                <div class="flex flex-wrap items-baseline justify-between gap-2 font-semibold">
                  <span :id="`quy-trinh-${row.key}`" class="min-w-0 text-charcoal wrap-anywhere">{{ row.name }}</span>
                  <button type="button" :aria-label="`Nguồn của Đang chạy, ${row.name}: ${number(row.running)}`"
                    class="cursor-pointer font-semibold tabular-nums text-blue hover:underline"
                    @click="openSource({ so: 'process.running', quyTrinh: row.key }, `Đang chạy, ${row.name}`)">{{ number(row.running) }} đang chạy</button>
                </div>
                <div class="flex items-center gap-2">
                  <div :title="rateOf(row) !== null ? `Tỷ lệ duyệt ${rateOf(row)}%` : 'Chưa có kết quả trong kỳ'"
                    class="flex h-1.5 min-w-0 flex-1 overflow-hidden rounded-pill"
                    :class="rateOf(row) !== null ? 'bg-red' : 'bg-paper'" aria-hidden="true">
                    <span v-if="rateOf(row) !== null" class="block h-full bg-green" :style="{ width: `${rateOf(row)}%` }" />
                  </div>
                  <button type="button" :aria-label="`Nguồn của Đã duyệt, ${row.name}: ${number(row.approved)}`"
                    class="cursor-pointer font-semibold tabular-nums text-blue hover:underline"
                    @click="openSource({ so: 'process.approved', quyTrinh: row.key }, `Đã duyệt, ${row.name}`)">{{ number(row.approved) }} <span aria-hidden="true">✓</span></button>
                  <button type="button" :aria-label="`Nguồn của Từ chối, ${row.name}: ${number(row.rejected)}`"
                    class="cursor-pointer font-semibold tabular-nums text-red hover:underline"
                    @click="openSource({ so: 'process.rejected', quyTrinh: row.key }, `Từ chối, ${row.name}`)">{{ number(row.rejected) }} <span aria-hidden="true">✕</span></button>
                </div>
                <div class="flex flex-wrap items-baseline gap-x-1.5 text-micro text-fog">
                  <span>TB</span>
                  <button v-if="Number.isFinite(row.avgHours)" type="button" :aria-label="`Nguồn của Xử lý TB, ${row.name}: ${hours(row.avgHours)}`"
                    class="cursor-pointer font-medium text-steel underline decoration-silver decoration-dotted underline-offset-2 hover:text-blue"
                    @click="openSource({ so: 'process.avgHours', quyTrinh: row.key }, `Xử lý TB, ${row.name}`)">{{ hours(row.avgHours) }}</button>
                  <span v-else>—</span>
                  <span aria-hidden="true">·</span>
                  <span>AI cảnh báo</span>
                  <button v-if="Number.isFinite(row.aiWarnRate)" type="button" :aria-label="`Nguồn của AI cảnh báo, ${row.name}: ${percent(row.aiWarnRate)}`"
                    class="cursor-pointer font-medium text-steel underline decoration-silver decoration-dotted underline-offset-2 hover:text-blue"
                    @click="openSource({ so: 'process.aiWarnRate', quyTrinh: row.key }, `AI cảnh báo, ${row.name}`)">{{ percent(row.aiWarnRate) }}</button>
                  <span v-else>—</span>
                </div>
              </div>
              <div v-if="zeroProcesses.length" id="quy-trinh-trong-dien-thoai" :hidden="!showZeroProcesses || undefined" class="flex flex-col">
                <div v-for="row in zeroProcesses" :key="row.key" class="flex flex-col gap-1 border-b border-ash py-2.5 text-small text-fog">
                  <div class="flex flex-wrap items-baseline justify-between gap-2 font-medium">
                    <span :id="`quy-trinh-${row.key}`" class="min-w-0 wrap-anywhere">{{ row.name }}</span>
                    <button type="button" :aria-label="`Nguồn của Đang chạy, ${row.name}: 0`"
                      class="cursor-pointer font-semibold tabular-nums text-blue hover:underline"
                      @click="openSource({ so: 'process.running', quyTrinh: row.key }, `Đang chạy, ${row.name}`)">0 đang chạy</button>
                  </div>
                </div>
              </div>
              <button v-if="zeroProcesses.length" type="button" :aria-expanded="showZeroProcesses"
                aria-controls="quy-trinh-trong-ban quy-trinh-trong-dien-thoai"
                class="cursor-pointer self-start pt-2.5 text-small font-medium text-fog hover:text-charcoal"
                @click="showZeroProcesses = !showZeroProcesses">
                {{ showZeroProcesses ? '▾' : '▸' }} {{ zeroProcesses.length }} {{ t('quyTrinh') }} chưa có {{ t('hoSo') }} trong kỳ
              </button>
            </div>
          </template>
        </UiPanel>
      </div>
    </template>

    <UiDialog :open="!!source" info title="Nguồn của số liệu" @close="closeSource">
      <div v-if="source" class="flex min-w-0 flex-col gap-3 text-body wrap-anywhere">
        <p v-if="source.loading" role="status" class="text-fog">Đang tải…</p>
        <UiAlert v-else-if="source.error" tone="error">{{ source.error }}</UiAlert>
        <template v-else>
          <div>
            <p class="text-small text-fog">{{ (source as SourceLoaded).answer.label }}</p>
            <p class="font-display text-heading font-bold tabular-nums">{{ (source as SourceLoaded).text.value }}</p>
            <p v-if="(source as SourceLoaded).text.ratio" class="text-small text-fog">{{ (source as SourceLoaded).text.ratio }}</p>
            <p v-if="(source as SourceLoaded).text.previous" class="text-small text-fog">{{ (source as SourceLoaded).text.previous }}</p>
          </div>
          <p>{{ (source as SourceLoaded).answer.rule }}</p>
          <p v-if="(source as SourceLoaded).text.period" class="text-small text-fog">{{ (source as SourceLoaded).text.period }}</p>
          <div v-if="(source as SourceLoaded).answer.sources?.length">
            <p class="text-small font-semibold">Lấy từ</p>
            <ul class="list-disc pl-5 text-small">
              <li v-for="s in (source as SourceLoaded).answer.sources" :key="s.name">{{ s.name }}<template v-if="s.detail"> — {{ s.detail }}</template></li>
            </ul>
          </div>
          <p class="text-small text-fog">{{ (source as SourceLoaded).text.computed }}</p>
          <UiAlert v-if="(source as SourceLoaded).text.limited" tone="wait">{{ (source as SourceLoaded).text.limited }}</UiAlert>
          <ul v-if="(source as SourceLoaded).answer.items?.length" class="flex flex-col gap-2 border-t border-ash pt-3">
            <li v-for="(it, i) in (source as SourceLoaded).answer.items" :key="i" class="flex flex-col gap-0.5 text-small">
              <a v-if="it.href" :href="it.href" class="font-medium text-blue underline" @click="closeSource">{{ it.title }}</a>
              <span v-else class="font-medium">{{ it.title }}</span>
              <span class="text-micro text-fog">{{ itemTime(it.at) }}<template v-if="it.note"> · {{ it.note }}</template></span>
            </li>
          </ul>
          <p v-if="(source as SourceLoaded).text.more" class="text-small text-fog">{{ (source as SourceLoaded).text.more }}</p>
          <UiAlert v-if="(source as SourceLoaded).text.check && ((source as SourceLoaded).answer.check as LineageCheck).matches === false" tone="wait">{{ (source as SourceLoaded).text.check }}</UiAlert>
          <p v-else-if="(source as SourceLoaded).text.check" class="text-small text-fog">{{ (source as SourceLoaded).text.check }}</p>
        </template>
      </div>
    </UiDialog>
  </div>
</template>
