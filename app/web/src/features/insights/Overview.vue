<!-- SPDX-License-Identifier: Apache-2.0 -->
<!-- Overview (#/tong-quan): what needs this person today, then the figures of the one view the server picked for them (admin, leader,
     reviewer or requester). A figure opens the list of what it counts; how it is worked out is folded under that list. What supports no
     decision of today waits behind "Xem thêm số liệu". Everything comes from GET /api/overview and GET /api/ban-tin, each with its own
     failure. -->
<script setup lang="ts">
import { ref, reactive, computed, inject, watch, onMounted, onBeforeUnmount, nextTick, type PropType } from 'vue'
import { holderText } from '../../../../server/requests/holder.ts'
import type { LineageMember, LineageResponse, OverviewActivityItem, OverviewCard, OverviewProgressItem, OverviewResponse, OverviewTableRow, OverviewView } from '../../../../server/insights/types.ts'
import type { BanTinResponse, BanTinTomTatResponse } from '../../../../server/ekg/types.ts'
import type { BulletinLink } from '../../../../server/tro-ly/types.ts'
import { revealTarget, showTarget } from '../../core/target.ts'
import type { SharedList } from '../../core/shared-list.ts'
import type { Notice } from '../../../../server/registers/automation.ts'
import { daysLate } from '../../../../server/registers/inspection-list.ts'
import { today } from '../../../../server/workflow/day.ts'
import { filterQuery, forMe, waitedFor, waitingCount, type WorkItem } from '../requests/inbox.ts'
import type { AdminProcessRow } from '../../../../server/workflow/types.ts'
import { kc, api } from '../../core/api.ts'
import { t, T } from '../../core/terms.ts'
import { RUN, RELOAD, NAVIGATE, ROUTE } from '../../core/run.ts'
import { ago, dateTime, hours, number, personName, type PersonClaims } from '../../core/format.ts'
import { itemTime, sourceQuery, sourceText, type SourceParams, type SourceText } from './source.ts'
import { routeOf } from '../../core/router.ts'
import { overallSpeed, speed } from './compare.ts'
import { WHO_OPENS } from './operations-view.ts'
import { standsAt } from '../../ui/status.ts'
import { appOf, listBehind, nounOf, OPEN, type AppRef } from './app-lists.ts'
import ProcessFigure from './ProcessFigure.vue'
import FlowBars from './FlowBars.vue'
import BanTinPanel, { type OwnRow } from '../ekg/BanTinPanel.vue'
import { askAssistant } from '../tro-ly/ask.ts'
import type { TheBanTin } from '../../../../server/tro-ly/types.ts'
import { datTrang, roiTrang } from '../tro-ly/ngu-canh.ts'
import UiPanel from '../../ui/UiPanel.vue'
import UiStatStrip from '../../ui/UiStatStrip.vue'
import UiDisclosure from '../../ui/UiDisclosure.vue'
import UiRow from '../../ui/UiRow.vue'
import UiSheet from '../../ui/UiSheet.vue'
import UiQuotaList from '../../ui/UiQuotaList.vue'
import UiTable from '../../ui/UiTable.vue'
import UiButton from '../../ui/UiButton.vue'
import UiAlert from '../../ui/UiAlert.vue'
import UiEmpty from '../../ui/UiEmpty.vue'
import UiIcon from '../../ui/UiIcon.vue'
import UiSegment from '../../ui/UiSegment.vue'

type ApiCall = <T = unknown>(path: string) => Promise<T>
type StripCard = Omit<OverviewCard, 'note'> & { note?: string; shortLabel?: string; mobileLabel?: string }
type QuotaRow = { code?: string; noUnit?: true; unit: string; used: number; limit: number; left: number }
type ActivityIcon = { icon: string; cls: string; does?: string }
type ActivityRow = OverviewActivityItem & { index: number; item: { icon: ActivityIcon | null; line: string } }
type SourceLoaded = { label: string; loading: false; error: null; answer: LineageResponse; text: SourceText }
type SourceState = { params: SourceParams } & (
  | { label: string; loading: true; error: null; answer: null }
  | { label: string; loading: false; error: string; answer: null }
  | SourceLoaded)

// hoiDap: GET /api/hoi-dap/quyen lets the user ask the assistant (the graph has an expense process).
const props = defineProps({
  apps: Array as PropType<AppRef[]>,
  busy: String,
  hoiDap: Boolean,
  leader: Boolean, // of the whole organization: late reviews of others are more pressing than their own fresh work
  tasks: Object as PropType<SharedList<WorkItem[]>>, // the reader's waiting work, as the inbox and the sidebar count it
  dues: Object as PropType<SharedList<Notice[]>>, // and the register rows that are due
  callApi: { type: Function as PropType<ApiCall>, default: api },
  user: { type: Object as PropType<PersonClaims>, default: null },
  initialData: { type: Object as PropType<OverviewResponse | null>, default: null },
  initialBanTin: { type: Object as PropType<BanTinResponse | null>, default: null },
})
const run = inject(RUN)!
const navigate = inject(NAVIGATE)!
const me = computed<NonNullable<PersonClaims>>(() => props.user ?? (kc.tokenParsed as NonNullable<PersonClaims> | undefined) ?? {})

const banTin = ref<BanTinResponse | null>(props.initialBanTin)
const banTinFailed = ref('')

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
// The assistant answers about this overview and period while it is open.
const canRemind = computed(() => ((banTin.value?.the ?? []) as TheBanTin[]).some((c) => c.nut.some((n) => n.ma === 'nhac')))
const pageCtx = computed(() => ({ loai: 'tong-quan' as const, ky: days.value, nhac: canRemind.value }))
watch(pageCtx, (now, before) => { if (before) roiTrang(before); datTrang(now) }, { immediate: true })
onBeforeUnmount(() => roiTrang(pageCtx.value))

// A card's "Hỏi trợ lý" opens the assistant panel with the question filled in; the reader still presses "Hỏi".
const askFromCard = (cau: string) => askAssistant(cau)

const data = ref<OverviewResponse | null>(props.initialData)
const failed = ref('')
const showAllActivity = ref(false)

// The bulletin is read apart from the figures: changing the period does not reload it. A failure keeps the last answer and says so.
const loadBanTin = () => props.callApi<BanTinResponse>('/ban-tin').then((b) => {
  banTin.value = b
  banTinFailed.value = ''
  // The sentence of a model comes after the items.
  if (b.dangViet) props.callApi<BanTinTomTatResponse>('/ban-tin/tom-tat').then((r) => { if (banTin.value && r.summary) banTin.value.summary = r.summary }, () => {})
}, (e: Error) => { banTinFailed.value = e.message || 'Lỗi không rõ' })
const reloadWork = () => Promise.all([loadBanTin(), props.tasks?.failed ? props.tasks.load() : null])
// Only the answer of the latest load is shown, so overlapping loads cannot finish out of order. When loading another
// period fails, the period buttons go back to the figures on screen, so they never name figures that are not shown.
let latest = 0
let reverting = false
const load = () => run('Đang tải…', async () => {
  const token = ++latest
  let answer: OverviewResponse
  try {
    answer = await props.callApi<OverviewResponse>(`/overview?days=${days.value}`)
  } catch (e) {
    if (token === latest && data.value && days.value !== data.value.days) {
      reverting = true
      days.value = data.value.days
    }
    // With nothing on screen yet the failure stands in the place of the figures, with a way to try again.
    if (data.value) throw e
    if (token === latest) failed.value = (e as Error).message || 'Lỗi không rõ'
    return
  }
  if (token === latest) {
    data.value = answer
    failed.value = ''
    showAllActivity.value = false
  }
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
  if (!props.initialData) load()
  if (!props.initialBanTin) loadBanTin()
})
const reload = inject(RELOAD, null)
if (reload) watch(reload, () => { load(); loadBanTin() })

// A process administrator has no bulletin of their own: the automatic steps that failed in the processes they manage stand here.
// Without an answer the page about processes still tells.
const stuck = ref<{ key: string; name: string; n: number }[]>([])
watch(() => data.value?.view, (view) => {
  if (view === 'admin') props.callApi<AdminProcessRow[]>('/admin/processes').then((rows) => { stuck.value = rows.flatMap((r) => (r.health?.deadLetters ? [{ key: r.key, name: r.name ?? r.key, n: r.health.deadLetters }] : [])) }, () => {})
}, { immediate: true })

// The reader's own rows above the bulletin: the work that waits for them, then what a process administrator answers for.
const cardOf = (id: string) => data.value?.cards.find((c) => c.id === id)
// As the number in the sidebar counts them.
const work = computed(() => props.tasks?.news ?? props.tasks?.value ?? [])
const mine = computed(() => forMe(work.value))
const own = computed((): OwnRow[] => {
  const waiting = mine.value, count = waitingCount(work.value, props.dues?.value), dues = props.dues?.value.length ?? 0
  const late = waiting.filter((x) => x.overdue)
  // The longest late first, as the list comes.
  const passed = (props.dues?.value ?? []).map((n) => daysLate(n.due, today())).filter((n) => n > 0)
  const oldest = late.reduce<WorkItem | null>((a, b) => (a && a.createTime! <= b.createTime! ? a : b), null)
  const stale = data.value?.view === 'admin' ? cardOf('stale')?.value ?? 0 : 0
  return [
    ...count ? [{ id: 'viec-cua-toi', gap: late.length + passed.length > 0, sauGap: props.leader && !late.length && !passed.length, nhan: `Mở ${T('hopViec')}`, ketLuan: `${number(count)} việc đang chờ bạn${late.length ? `, ${number(late.length)} việc quá 3 ngày` : ''}${passed.length ? `, ${number(passed.length)} dòng quá hạn` : ''}`,
      chiTiet: [oldest ? `Chờ lâu nhất: ${oldest.title || oldest.name}, từ ${ago(oldest.createTime!).toLocaleLowerCase('vi')}.` : waiting.length && 'Chưa có việc nào chờ quá 3 ngày.', dues && `${waiting.length ? 'Trong đó có' : 'Có'} ${number(dues)} dòng đến hạn trong sổ dữ liệu${passed.length ? `, trễ nhất ${number(Math.max(...passed))} ngày` : ''}.`].filter(Boolean).join(' ') }] : [],
    ...stuck.value.map((p) => ({ id: `ket-${p.key}`, gap: true, nhan: 'Xem việc bị kẹt', ketLuan: `${number(p.n)} bước tự động bị lỗi trong ${p.name}`, chiTiet: `Các ${t('hoSo')} này đứng yên cho tới khi có người cho chạy lại.` })),
    ...stale ? [{ id: 'cho-lau', gap: false, nhan: `Xem ${t('hoSo')}`, ketLuan: `${number(stale)} ${t('hoSo')} chờ duyệt quá 3 ngày`, chiTiet: `Trong các ${t('quyTrinh')} bạn quản lý.` }] : [],
  ]
})
function openOwn(id: string) {
  if (id === 'viec-cua-toi') navigate('tasks', {}, filterQuery({ han: mine.value.some((x) => x.overdue) ? 'qua' : '' }))
  else if (id === 'cho-lau') openSource({ so: 'stale' }, cardOf('stale')!.label)
  else navigate('admin')
}

// Shortened display labels per view; c.label stays intact for aria-label and the list.
const stripLabels = (c: OverviewCard, view: OverviewView | undefined): { shortLabel?: string; mobileLabel?: string } => {
  const during = `${data.value?.days} ngày`
  if (view === 'requester') {
    if (c.id === 'running') return { mobileLabel: 'Đang xử lý' }
    if (c.id === 'supplement') return { mobileLabel: 'Cần bổ sung' }
    if (c.id === 'validDocs') return { shortLabel: `${T('vanBan')} hiệu lực`, mobileLabel: T('vanBan') }
    if (c.id === 'finished') return { shortLabel: `Kết thúc, ${during}` }
    return {}
  }
  if (c.id === 'running') return { mobileLabel: 'Đang xử lý' }
  if (c.id === 'stale') return { shortLabel: 'Chờ quá 3 ngày', mobileLabel: 'Quá 3 ngày' }
  if (c.id === 'finished') return { shortLabel: `Kết thúc, ${during}` }
  if (c.id === 'waiting') return { shortLabel: 'Đang chờ tôi' }
  if (c.id === 'quick') return { shortLabel: 'Duyệt nhanh được' }
  if (c.id === 'handled') return { shortLabel: `Tôi đã xử lý, ${during}` }
  if (c.id === 'issued') return { shortLabel: `${view === 'reviewer' ? `${T('vanBan')} phòng cấp` : `${T('vanBan')} đã cấp`}, ${during}` }
  return {}
}
const stripItems = computed(() => (data.value?.cards ?? []).map((c) => ({ ...c, ...stripLabels(c, data.value?.view), trend: c.trend && { ...c.trend, than: before.value }, bad: c.id === 'stale' && c.value > 0 })) as StripCard[])

const before = computed(() => `${data.value?.days} ngày trước`)
const during = computed(() => `${data.value?.days} ngày`)
// A period without one before it: said once, instead of a growth from zero.
const allSpeed = computed(() => (data.value?.speed ? overallSpeed(data.value.speed, data.value.days) : ''))
const nothingBefore = computed(() => { const c = (data.value?.cards ?? []).filter((x) => x.trend && x.value); return c.length > 0 && c.every((x) => !x.trend!.prev) })
const noSpeedBefore = computed(() => !data.value?.limited && active.value.some((r) => r.avgHours !== null) && active.value.every((r) => r.avgHoursBefore === null))
const perApp = computed(() => `Hoàn thành, từ chối và thời gian xử lý tính trong ${during.value}.${noSpeedBefore.value && !allSpeed.value ? ` ${before.value} chưa có ${t('hoSo')} nào xong, nên chưa so được nhanh hay chậm.` : ''}`)

const chart = computed(() => data.value?.chart ?? null)

// The unit nearest to its limit first; a budget under a code that no unit has stands last.
const quotas = computed(() => (data.value?.quotas ? [...data.value.quotas].sort((a, b) => Number(!!a.noUnit) - Number(!!b.noUnit) || b.used / (b.limit || 1) - a.used / (a.limit || 1)) as QuotaRow[] : null))

// Recent activity: max 5 rows initially, consecutive rows with the same ago() string grouped under one micro heading.
const ACTIVITY_PAGE = 5
const DECISION_ICON: Record<string, ActivityIcon> = {
  duyet: { icon: 'check', cls: 'bg-green-tint text-green', does: 'duyệt' },
  'dong-y': { icon: 'check', cls: 'bg-green-tint text-green', does: 'xác nhận' },
  'chap-nhan': { icon: 'check', cls: 'bg-green-tint text-green', does: 'giữ nguyên' },
  'ap-dung': { icon: 'check', cls: 'bg-green-tint text-green', does: 'đồng ý' },
  'tu-choi': { icon: 'x', cls: 'bg-red-tint text-red-deep', does: 'từ chối' },
  'khong-phai': { icon: 'x', cls: 'bg-red-tint text-red-deep', does: 'bác' },
  'bo-sung': { icon: 'undo-2', cls: 'bg-amber-tint text-amber', does: 'yêu cầu bổ sung' },
  'tra-lai': { icon: 'undo-2', cls: 'bg-amber-tint text-amber', does: 'trả lại' },
  'da-sua': { icon: 'pencil', cls: 'bg-paper text-steel', does: 'sửa theo giá trị đúng' },
}
const KIND_ICON: Record<string, ActivityIcon> = {
  cap: { icon: 'file-text', cls: 'bg-blue-tint text-blue' },
  'thu-hoi': { icon: 'x', cls: 'bg-red-tint text-red-deep' },
  gui: { icon: 'send', cls: 'bg-paper text-steel' },
  'bo-sung-lai': { icon: 'rotate-ccw', cls: 'bg-paper text-steel' },
  'ket-thuc': { icon: 'circle-check', cls: 'bg-paper text-steel' },
  'rut-lai': { icon: 'undo-2', cls: 'bg-paper text-steel' },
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
    if (!icon || !a.who) return { icon: null, line: a.text }
    return { icon, line: [`${whoShort(a.who)} ${icon.does}`, a.title].filter(Boolean).join(' · ') }
  }
  if (a.kind === 'cap' || a.kind === 'thu-hoi') {
    const verb = a.kind === 'cap' ? 'Cấp' : 'Thu hồi'
    const n = Number.isFinite(a.count) && a.count> 0 ? a.count : 1
    const tail = a.title ? ` · ${a.title}` : ''
    return { icon: KIND_ICON[a.kind], line: `${verb} ${number(n)} ${t('vanBan')}${tail}` }
  }
  if (a.kind === 'gui' && a.title) return { icon: KIND_ICON.gui, line: `Bạn gửi · ${a.title}` }
  if (a.kind === 'bo-sung-lai' && a.title) return { icon: KIND_ICON['bo-sung-lai'], line: `Bạn bổ sung · ${a.title}` }
  if (a.kind === 'rut-lai' && a.title) return { icon: KIND_ICON['rut-lai'], line: `Bạn rút lại · ${a.title}` }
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
  { key: 'current', label: 'Đang ở đâu' },
  { key: 'step', label: 'Tiến độ' },
])
const stepOf = (p: OverviewProgressItem) => (Number.isFinite(p.at) && Number.isFinite(p.of) && p.of!> 0 ? `bước ${p.at}/${p.of}` : null)
const openTrack = (id: string) => { if (id) navigate('track', { id }) }

// By application: what is late first; those nothing happened in are only named.
const processColumns = computed(() => [
  { key: 'name', label: 'Ứng dụng', primary: true },
  { key: 'running', label: 'Đang xử lý' },
  { key: 'overdue', label: 'Quá 3 ngày' },
  { key: 'completed', label: `Hoàn thành, ${during.value}` },
  { key: 'rejected', label: `Từ chối, ${during.value}` },
  { key: 'avgHours', label: `Xử lý trung bình, ${during.value}` },
])
const appHref = (key: string) => (appOf(props.apps, key) ? routeOf('app', { key }) : undefined)
const isIdle = (r: OverviewTableRow) => r.running === 0 && r.completed === 0 && r.rejected === 0
const active = computed(() => (data.value?.table ?? []).filter((r) => !isIdle(r)).sort((a, b) => b.overdue - a.overdue || b.running - a.running))
const idle = computed(() => (data.value?.table ?? []).filter(isIdle))

// The list behind one figure, beside the page. Loaded apart (own loading and error); only the latest request's answer is shown.
const source = ref<SourceState | null>(null)
// The results of a period are part of the application's list of all results.
const sourceList = ref<{ href: string; text: string } | null>(null)
const RESULTS: Record<string, [stage: string, words: string]> = { 'process.completed': ['approved', 'đã hoàn thành'], 'process.approved': ['approved', 'đã hoàn thành'], 'process.rejected': ['rejected', 'bị từ chối'] }
let sourceToken = 0
async function openSource(params: SourceParams, label: string) {
  const app = appOf(props.apps, params.quyTrinh ?? ''), result = RESULTS[params.so ?? '']
  const href = result && listBehind(app, result[0], 1)
  sourceList.value = href ? { href, text: `Xem mọi ${nounOf(app)} ${result[1]} trong ứng dụng` } : null
  const token = ++sourceToken
  source.value = { params, label, loading: true, error: null, answer: null }
  try {
    const answer = await props.callApi<LineageResponse>(sourceQuery(params, data.value!.days))
    if (token === sourceToken) source.value = { params, label, loading: false, error: null, answer, text: sourceText(answer) }
  } catch (e) {
    if (token === sourceToken) source.value = { params, label, loading: false, error: (e as Error).message, answer: null }
  }
}
const closeSource = () => { sourceToken++; source.value = null }
const loaded = computed(() => (source.value?.answer ? source.value as SourceState & SourceLoaded : null))

// Behind a figure of open cases: who has each, and for how long.
const heldBy = (it: LineageMember) => [it.holder ? holderText(it.holder) : it.with === 'sender' ? `${T('nguoiGui')} đang bổ sung` : it.with === 'system' && 'Hệ thống đang xử lý', it.since && `chờ ${waitedFor(it.since)}`].filter(Boolean).join(' · ')

function onBulletinOpen(l: BulletinLink) {
  const quota = l.query?.['dinh-muc'], process = l.query?.['quy-trinh']
  if (quota) nextTick(() => showTarget(`dinh-muc-${quota}`))
  else if (process) nextTick(() => revealTarget(`quy-trinh-${process}`))
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <BanTinPanel :ban-tin="banTin" :own="own" :own-work="!!mine.length" :loading="!banTin && !banTinFailed" :failed="banTinFailed || tasks?.failed || ''" :reload="reloadWork" :call-api="callApi" :can-ask="hoiDap"
      @own="openOwn" @taken="tasks?.peek()" @hoi="(cau) => askFromCard(cau ?? '')" @open="onBulletinOpen" />

    <section aria-labelledby="so-lieu-tieu-de" class="flex flex-col gap-3">
      <div class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id="so-lieu-tieu-de" class="font-display text-heading font-bold">Số liệu</h2>
        <UiSegment id="overview-days" v-model="days" label="Khoảng thời gian" :items="PERIODS.map((n) => ({ id: n, label: `${n} ngày`, disabled: !!busy }))" />
      </div>
      <UiAlert v-if="failed" tone="error">
        <p>Chưa tải được số liệu: {{ failed }}</p>
        <template #action><UiButton size="sm" :disabled="!!busy" @click="load">Thử lại</UiButton></template>
      </UiAlert>
      <div v-else-if="!data" role="status" aria-label="Đang tải số liệu" class="h-24 rounded-card border border-ash bg-canvas"></div>
      <template v-else>
        <UiStatStrip :items="stripItems" :on-source="(c) => openSource({ so: c.id }, c.label)" />
        <p v-if="allSpeed" id="nhanh-hay-cham" class="text-body text-charcoal">{{ allSpeed }}</p>
        <p v-if="data.passedOver" id="chua-gom" class="text-body text-charcoal">Chưa gồm {{ number(data.passedOver) }} {{ t('hoSo') }} đang xử lý của {{ t('donVi') }} bạn đã chuyển thẳng lên cấp trên duyệt, không qua bạn.</p>
        <p v-if="nothingBefore" id="chua-co-ky-truoc" class="text-small text-fog">Chưa có số liệu của {{ before }} để so.</p>
        <p v-if="data.limited" id="tong-quan-gioi-han" class="text-small text-fog">Số liệu tính trên 1000 {{ t('hoSo') }} gần nhất.</p>
      </template>
    </section>

    <template v-if="data">
      <UiPanel v-if="quotas" id="ngan-sach-nam" :title="`Ngân sách năm theo ${t('donVi')}`" :description="`Đã duyệt chi trong năm trên hạn mức, chưa trừ khoản đang chờ duyệt.${quotas.length > 1 ? ` ${T('donVi')} gần hết hạn mức nhất đứng đầu.` : ''}`">
        <UiQuotaList :quotas="quotas" :on-source="data.view === 'leader' ? (q) => openSource({ so: 'quota.used', donVi: q.code }, `Đã dùng của ${q.unit}`) : null" />
        <p v-if="quotas.some((q) => q.noUnit)" id="dinh-muc-chua-co" class="mt-4 text-small text-steel">Có hạn mức lập cho một mã chưa có trong danh sách {{ t('donVi') }}. Người lập hạn mức kiểm tra lại mã, hoặc quản trị hệ thống thêm {{ t('donVi') }} đó.</p>
      </UiPanel>

      <UiPanel v-if="data.progress" :title="`${T('deNghi')} đang xử lý`" flush>
    <UiTable :columns="progressColumns" :rows="data.progress" row-key="processInstanceId" :page-size="5"
      :empty="`Không có ${t('deNghi')} nào đang xử lý.`">
      <template #cell-title="{ row }">
        <UiButton v-if="row.processInstanceId" variant="quiet" @click="openTrack(row.processInstanceId)">{{ row.title || row.process }}</UiButton>
        <span v-else>{{ row.title || row.process }}</span>
        <p v-if="row.title && row.process" class="text-micro text-fog">{{ row.process }}</p>
      </template>
      <template #cell-current="{ row }">{{ row.current ? standsAt(row.current, row.holder) : 'Đang xử lý tự động' }}</template>
      <template #cell-step="{ row }">{{ stepOf(row) ?? '—' }}</template>
    </UiTable>
      </UiPanel>

      <UiPanel v-if="data.table" title="Theo ứng dụng" :description="data.table.length ? perApp : undefined" flush>
        <UiEmpty v-if="!data.table.length" title="Bạn chưa phụ trách ứng dụng nào">
          <template v-if="data.view === 'admin'" #action><UiButton :href="routeOf('canvas')">{{ `Tạo ${t('quyTrinh')}` }}</UiButton></template>
        </UiEmpty>
        <template v-else>
          <UiTable :columns="processColumns" :rows="active" row-key="key" :page-size="50" :empty="`Chưa có ${t('hoSo')} nào trong ${data.days} ngày.`">
            <template #cell-name="{ row }"><component :is="appOf(apps, row.key) ? 'a' : 'span'" :id="`quy-trinh-${row.key}`" :href="appHref(row.key)" class="font-semibold" :class="appOf(apps, row.key) && 'hover:text-blue hover:underline'">{{ row.name }}</component></template>
            <template #cell-running="{ row }"><ProcessFigure :value="row.running" :text="number(row.running)" :label="`Đang xử lý, ${row.name}`" :href="listBehind(appOf(apps, row.key), OPEN, row.running)" @open="openSource({ so: 'process.running', quyTrinh: row.key }, `Đang xử lý · ${row.name}`)" /></template>
            <template #cell-overdue="{ row }"><ProcessFigure bad :value="row.overdue" :text="number(row.overdue)" :label="`Chờ quá 3 ngày, ${row.name}`" @open="openSource({ so: 'process.overdue', quyTrinh: row.key }, `Chờ quá 3 ngày · ${row.name}`)" /></template>
            <template #cell-completed="{ row }"><ProcessFigure :value="row.completed" :text="number(row.completed)" :label="`Hoàn thành, ${row.name}`" @open="openSource({ so: 'process.completed', quyTrinh: row.key }, `Hoàn thành · ${row.name}`)" /></template>
            <template #cell-rejected="{ row }"><ProcessFigure :value="row.rejected" :text="number(row.rejected)" :label="`Từ chối, ${row.name}`" @open="openSource({ so: 'process.rejected', quyTrinh: row.key }, `Từ chối · ${row.name}`)" /></template>
            <template #cell-avgHours="{ row }"><ProcessFigure :value="row.avgHours" :text="hours(row.avgHours)" :label="`Xử lý trung bình, ${row.name}`" @open="openSource({ so: 'process.avgHours', quyTrinh: row.key }, `Thời gian xử lý · ${row.name}`)" /><p v-if="!noSpeedBefore && !data.limited" class="text-micro text-steel">{{ speed(row.avgHours, row.avgHoursBefore, data.days) }}</p></template>
          </UiTable>
          <div v-if="idle.length" class="border-t border-ash px-4.5 py-1">
            <UiDisclosure id="ung-dung-chua-co" :summary="`${idle.length} ứng dụng chưa có ${t('hoSo')} trong ${data.days} ngày`">
              <ul class="flex flex-col gap-1.5 pl-6"><li v-for="row in idle" :key="row.key"><component :is="appOf(apps, row.key) ? 'a' : 'span'" :id="`quy-trinh-${row.key}`" :href="appHref(row.key)" :class="appOf(apps, row.key) && 'hover:text-blue hover:underline'">{{ row.name }}</component></li></ul>
            </UiDisclosure>
          </div>
        </template>
      </UiPanel>

      <UiDisclosure id="xem-them-so-lieu" framed summary="Xem thêm số liệu">
        <div class="grid gap-6 pt-2" :class="chart && 'lg:grid-cols-2'">
          <section v-if="chart" id="luu-luong" aria-labelledby="luu-luong-tieu-de" class="flex min-w-0 flex-col gap-3">
            <h3 id="luu-luong-tieu-de" class="font-semibold">{{ T('hoSo') }} đến và đã xử lý</h3>
            <FlowBars :chart="chart" />
          </section>
          <section aria-labelledby="vua-dien-ra-tieu-de" class="flex min-w-0 flex-col gap-3">
            <h3 id="vua-dien-ra-tieu-de" class="font-semibold">Vừa diễn ra</h3>
            <div v-if="activityGroups.length" class="flex flex-col gap-2.5">
              <div v-for="g in activityGroups" :key="g.when" class="flex flex-col gap-1.5">
                <p class="text-micro font-semibold tracking-wide text-fog uppercase">{{ g.when }}</p>
                <ul class="flex flex-col gap-1.5">
                  <li v-for="row in g.rows" :key="row.index" :title="dateTime(row.at)" class="flex items-start gap-2 text-small">
                    <template v-if="row.item.icon">
                      <span aria-hidden="true"
                        class="mt-0.5 inline-flex size-4.5 shrink-0 items-center justify-center rounded-pill text-micro font-bold"
                        :class="row.item.icon.cls"><UiIcon :name="row.item.icon.icon" class="size-3" /></span>
                      <span class="min-w-0 flex-1 text-charcoal wrap-anywhere">{{ row.item.line }}</span>
                    </template>
                    <span v-else class="min-w-0 flex-1 text-charcoal wrap-anywhere">{{ row.item.line }}</span>
                    <time :datetime="row.at" :title="dateTime(row.at)" class="sr-only">{{ dateTime(row.at) }}</time>
                  </li>
                </ul>
              </div>
              <UiButton v-if="extraActivity> 0" id="vua-dien-ra-them" variant="quiet" size="sm" :aria-expanded="showAllActivity" class="self-start"
                @click="showAllActivity = !showAllActivity">{{ showAllActivity ? 'Thu gọn' : `Xem thêm ${extraActivity}` }}</UiButton>
            </div>
            <p v-else class="text-fog">Chưa có hoạt động nào.</p>
          </section>
        </div>
      </UiDisclosure>
    </template>

    <UiSheet :open="!!source" full :title="source?.label ?? ''" :description="loaded?.text.period ?? undefined" @close="closeSource">
      <p v-if="source?.loading" role="status" class="text-fog">Đang tải…</p>
      <UiAlert v-else-if="source?.error" tone="error">
        <p>{{ source.error }}</p>
        <template #action><UiButton size="sm" @click="openSource(source.params, source.label)">Thử lại</UiButton></template>
      </UiAlert>
      <template v-else-if="loaded">
        <p class="font-display text-stat font-extrabold tabular-nums tracking-stat">{{ loaded.text.value }}</p>
        <div v-if="loaded.answer.items?.length" class="-mx-4.5 border-y border-ash">
          <p v-if="loaded.answer.items.some((it) => it.locked)" class="border-b border-ash px-4.5 py-2.5 text-small text-steel">{{ WHO_OPENS() }}</p>
          <ul class="divide-y divide-ash">
            <UiRow v-for="(it, i) in loaded.answer.items" :key="i" :title="it.title" :meta="[itemTime(it.at), it.note].filter(Boolean).join(' · ')" :href="it.href ?? undefined" :locked="it.locked" @click="(e: MouseEvent) => { if ((e.target as HTMLElement).closest('a')) closeSource() }">
              <p v-if="heldBy(it)" class="mt-0.5 text-small text-charcoal wrap-anywhere">{{ heldBy(it) }}</p>
            </UiRow>
          </ul>
        </div>
        <p v-if="loaded.text.more" class="text-small text-fog">{{ loaded.text.more }}</p>
        <a v-if="sourceList" id="nguon-danh-sach" :href="sourceList.href" class="font-semibold text-blue-deep hover:underline">{{ sourceList.text }}</a>
        <UiAlert v-if="loaded.answer.check?.matches === false" tone="wait">{{ loaded.text.check }}</UiAlert>
        <UiDisclosure summary="Cách tính con số này">
          <div class="flex flex-col gap-2 pl-6 text-small text-steel">
            <p>{{ loaded.answer.rule }}</p>
            <p v-if="loaded.text.ratio">{{ loaded.text.ratio }}</p>
            <p v-if="loaded.text.previous">{{ loaded.text.previous }}</p>
            <ul v-if="loaded.answer.sources?.length" class="list-disc pl-5"><li v-for="s in loaded.answer.sources" :key="s.name">{{ [s.name, s.detail].filter(Boolean).join(': ') }}</li></ul>
            <p v-if="loaded.answer.check?.matches">{{ loaded.text.check }}</p>
            <p v-if="loaded.text.limited">{{ loaded.text.limited }}</p>
            <p>{{ loaded.text.computed }}</p>
          </div>
        </UiDisclosure>
      </template>
    </UiSheet>
  </div>
</template>
