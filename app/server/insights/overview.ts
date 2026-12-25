// SPDX-License-Identifier: Apache-2.0
// Overview figures per role (spec §5.3, §9.3). Pure: the BFF reads process history, open tasks and the document
// register for the user's scope and passes them in. Every figure is a count of what was passed; when there is nothing
// to divide by the figure is null, so the output never holds NaN or Infinity and nothing is estimated.
import { codeLabel } from '../sources/linked.ts'
import { cameToResult, outcomeOf } from '../workflow/progress.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { DEFAULT_TERMS, t, T } from '../org/terms.ts'
import type { Notice } from '../registers/automation.ts'
import { daysLate } from '../registers/inspection-list.ts'
import { today } from '../workflow/day.ts'
import { verdictLabel } from '../requests/verdict.ts'
import type { TermKey, Terms } from '../org/types.ts'
import type {
  LineageMember,
  LineageResult,
  LineageSource,
  LineageUnit,
  OverviewActivityItem,
  OverviewChart,
  OverviewDays,
  OverviewDocEvent,
  OverviewDocument,
  OverviewInput,
  OverviewInstance,
  OverviewResponse,
  OverviewTableRow,
  OverviewTask,
  OverviewTrend,
  OverviewView,
  TrailEntry,
} from './types.ts'

export const DAYS: readonly OverviewDays[] = [7, 30, 90]

const HOUR = 3600 * 1000
const withdrawn = (i: OverviewInstance): boolean => outcomeOf(i.endActivityId, i.deleteReason) === 'withdrawn'
const DAY = 24 * HOUR
// One threshold for "waiting too long" everywhere: these cards, the operations board and the chat reminder.
export const STALE_HOURS = 72
const STALE_AFTER = STALE_HOURS * HOUR
const ACTIVITY_LIMIT = 8
const AI_WARNING = new Set<string | null | undefined>(['can-luu-y', 'khong-du-dieu-kien'])
// The rest are the answers of Liên thông's own process (processes/he-thong/xac-nhan-lien-thong.bpmn20.xml).
const VERBS: Record<string, string> = { duyet: 'đã duyệt', 'tu-choi': 'đã từ chối', 'bo-sung': 'yêu cầu bổ sung', 'tra-lai': 'đã trả lại', 'dong-y': 'đã xác nhận',
  'khong-phai': 'đã bác', 'da-sua': 'sửa theo giá trị đúng', 'chap-nhan': 'đã giữ nguyên', 'ap-dung': 'đã đồng ý' }
const VN_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' })

// One approval-trail row as people read it, shared by the timeline (index.ts), the activity below and the mock
// (web/dev/fixtures.ts): "<step>: <name> <verb>". The name falls back to the username, the verb to the decision code
// (own keys only, so "constructor" is not read through the prototype).
export const decisionVerb = (decision: string | undefined): string => (Object.hasOwn(VERBS, String(decision)) ? VERBS[decision!] : decision as string)
export const trailLine = (r: Pick<TrailEntry, 'step' | 'by' | 'byName' | 'decision'>): string => `${r.step ? `${r.step}: ` : ''}${r.byName || r.by} ${decisionVerb(r.decision)}`

// Admin first, then leader, then reviewer; a person with several roles sees the highest view.
export function chooseView(roles: string[] | null | undefined, reviewerProcessCount: number): OverviewView {
  const has = (role: string) => Array.isArray(roles) && roles.includes(role)
  if (has('quan-tri-quy-trinh')) return 'admin'
  if (has('ban-giam-doc')) return 'leader'
  return reviewerProcessCount > 0 ? 'reviewer' : 'requester'
}

export function periodBounds(now: Date, days: number): { from: Date; prevFrom: Date; to: Date } {
  const to = now.getTime()
  return { from: new Date(to - days * DAY), prevFrom: new Date(to - 2 * days * DAY), to: new Date(to) }
}

// Milliseconds of an ISO string or Date; NaN for anything else, which fails every comparison below.
const msOf = (value: unknown): number => {
  if (value instanceof Date) return value.getTime()
  if (typeof value === 'string' && value) return Date.parse(value)
  return NaN
}

// Calendar day in Vietnam (UTC+7): 23:30 UTC is already the next day. null when the value is not a time.
export function vnDay(value: unknown): string | null {
  const t = msOf(value)
  if (!Number.isFinite(t)) return null
  const part = Object.fromEntries(VN_DAY.formatToParts(t).map(({ type, value: v }) => [type, v]))
  return `${part.year}-${part.month}-${part.day}`
}

// `days` consecutive Vietnam days ending today. Vietnam has no daylight saving, so whole UTC days step through it.
function dayLabels(now: Date, days: number): string[] {
  const [y, m, d] = vnDay(now)!.split('-').map(Number)
  const last = Date.UTC(y, m - 1, d)
  return Array.from({ length: days }, (_, i) => new Date(last - (days - 1 - i) * DAY).toISOString().slice(0, 10))
}

const count = <T>(list: T[], keep: (x: T) => boolean): number => list.reduce((n, x) => n + (keep(x) ? 1 : 0), 0)

export const LINEAGE_ITEMS = 50
const HOURS = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })

type OwnRow = TrailEntry & { instance: OverviewInstance }
type FigureKind = 'hoSo' | 'quyetDinh' | 'viec' | 'vanBan'
type FigureMember = OverviewInstance | OverviewTask | Notice | OverviewDocument | OwnRow
type Figure = {
  id: string
  label: string
  kind: FigureKind
  members: FigureMember[]
  atOf: (x: FigureMember) => string | null | undefined
  note: string | null
  period: boolean
  trend: OverviewTrend | null
}
const mean = (hours: number[]): number | null => (hours.length ? Math.round((hours.reduce((a, h) => a + h, 0) / hours.length) * 10) / 10 : null)

type ProcessFigureData = {
  key: string
  name: string
  late: OverviewTask[]
  lists: { running: OverviewInstance[]; completed: OverviewInstance[]; approved: OverviewInstance[]; rejected: OverviewInstance[] }
  timed: OverviewInstance[]
  hoursOf: Map<OverviewInstance, number>
  hoursBefore: Map<OverviewInstance, number> // of the period before
  warned: OverviewInstance[]
  started: OverviewInstance[]
  values: { running: number; overdue: number; completed: number; approved: number; rejected: number; approvalRate: number | null; avgHours: number | null; avgHoursBefore: number | null; aiWarnRate: number | null }
}

// Every figure of the overview with the records it counts (spec 7): summarize shows the counts, lineageOf one figure
// with its records, so a figure and its explanation are the same computation.
function figures(input: OverviewInput) {
  const { view, username, days, now } = input
  const terms = input.terms ?? DEFAULT_TERMS
  const roles = input.roles ?? []
  const limited = Boolean(input.limited)
  const processes = input.processes ?? []
  const keys = new Set(processes.map((p) => p.key))
  const names = new Map(processes.map((p) => [p.key, p.name]))

  const bounds = periodBounds(now, days)
  const [from, prevFrom, to] = [bounds.from.getTime(), bounds.prevFrom.getTime(), bounds.to.getTime()]
  const inPeriod = (value: unknown): boolean => { const t = msOf(value); return from < t && t <= to }
  const inPrevious = (value: unknown): boolean => { const t = msOf(value); return prevFrom < t && t <= from }
  const against = (cur: number, prev: number): OverviewTrend | null => (limited ? null : { prev, pct: prev > 0 ? Math.round(((cur - prev) / prev) * 100) || 0 : null })
  const trend = <M>(list: M[], timeOf: (x: M) => unknown): OverviewTrend | null => against(count(list, (x) => inPeriod(timeOf(x))), count(list, (x) => inPrevious(timeOf(x))))

  // Defence in depth: outside the requester view only the processes in scope count, whatever else was passed.
  const scoped = <T extends { processKey: string }>(list: T[]): T[] => (view === 'requester' ? list : list.filter((x) => keys.has(x.processKey)))
  const instances = scoped(input.instances ?? [])
  // A process that is in no list (the platform's own, or one that is gone) is told by what it is, never by its key.
  const nameOf = (key: string, own?: string | null): string => names.get(key) ?? (isSystemProcess(key) ? 'Dữ liệu của phòng' : own || `${T(terms, 'quyTrinh')} không còn dùng`)
  const tasks = scoped(input.tasks ?? [])
  const documents = input.documents ?? []
  const running = (i: OverviewInstance): boolean => !i.endTime
  const reviews = tasks.filter((t) => t.review)
  const isStale = (t: OverviewTask): boolean => msOf(t.createTime) < now.getTime() - STALE_AFTER
  const staleReviews = reviews.filter(isStale)
  // What the viewer can do now, counted as the inbox and the menu count it (web inbox.ts waitingCount): a case they sent waits for somebody else,
  // a hand-over or a supplement counts whatever process it belongs to, and so does a register row that is due.
  const forMe = (input.tasks ?? []).filter((t) => !t.own)
  const lateForMe = forMe.filter(isStale).length, lateDues = (input.dues ?? []).filter((n) => daysLate(n.due, today(now.getTime())) > 0).length
  // Each own decision keeps its request, so its lineage can name it.
  // A question of Dữ liệu của phòng they settled is work they did, as "Đã xử lý" lists it, though its process stands in no table.
  const ownRows: OwnRow[] = [...instances, ...(view === 'reviewer' ? (input.instances ?? []).filter((i) => isSystemProcess(i.processKey)) : [])].flatMap((i) => (i.trail ?? []).filter((r) => r.by === username).map((r) => ({ ...r, instance: i })))
  const finished = instances.filter((i) => cameToResult(i.endActivityId, i.deleteReason))
  const startTime = (i: OverviewInstance) => i.startTime
  const endTime = (i: OverviewInstance) => i.endTime
  const issuedAt = (d: OverviewDocument) => d.issued_at
  const rowAt = (r: OwnRow) => r.at
  // Cases, as "Đã xử lý" lists them: one that was decided twice counts once, by the last decision of the time.
  const handledIn = (during: (value: unknown) => boolean): OwnRow[] => [...new Map(ownRows.filter((r) => during(r.at)).sort((a, b) => msOf(a.at) - msOf(b.at)).map((r) => [r.instance.id, r])).values()]
  const handled = handledIn(inPeriod)
  const createTime = (t: OverviewTask) => t.createTime

  // A figure: the kind of its members, the time each is counted at, and the members; a period figure keeps the trend.
  const nowFig = <M extends FigureMember>(id: string, label: string, kind: FigureKind, members: M[], atOf: (x: M) => string | null | undefined, note: string | null = null) => ({ id, label, kind, members, atOf, note, period: false, trend: null }) as unknown as Figure
  const periodFig = <M extends FigureMember>(id: string, label: string, kind: FigureKind, list: M[], atOf: (x: M) => string | null | undefined) => ({ id, label, kind, atOf, note: null, period: true,
    members: list.filter((x) => inPeriod(atOf(x))), trend: trend(list, atOf) }) as unknown as Figure

  let cards: Figure[], scopeDocuments: OverviewDocument[]
  if (view === 'requester') {
    scopeDocuments = documents
    cards = [
      nowFig('running', `${T(terms, 'deNghi')} đang xử lý`, 'hoSo', instances.filter(running), startTime),
      nowFig('supplement', 'Cần tôi bổ sung', 'viec', tasks.filter((t) => !t.review), createTime),
      nowFig('validDocs', `${T(terms, 'vanBan')} còn hiệu lực`, 'vanBan', documents.filter((d) => d.holder_id === username && d.status === 'hop-le'), issuedAt),
      periodFig('finished', `${T(terms, 'deNghi')} kết thúc trong kỳ`, 'hoSo', finished, endTime),
    ]
  } else if (view === 'reviewer') {
    scopeDocuments = documents.filter((d) => roles.includes(d.issuer_group))
    cards = [
      nowFig<OverviewTask | Notice>('waiting', 'Việc đang chờ tôi', 'viec', [...forMe, ...input.dues ?? []], (x) => ('due' in x ? x.due : x.createTime), [lateForMe && `${lateForMe} việc quá 3 ngày`, lateDues && `${lateDues} dòng quá hạn trong sổ`].filter(Boolean).join(', ') || null),
      nowFig('quick', 'Đạt kiểm tra, duyệt nhanh được', 'viec', forMe.filter((t) => t.review && t.aiVerdict === 'hop-le'), createTime),
      { ...periodFig('handled', 'Tôi đã xử lý trong kỳ', 'quyetDinh', handled, rowAt), trend: against(handled.length, handledIn(inPrevious).length) },
      periodFig('issued', `${T(terms, 'vanBan')} nhóm tôi cấp trong kỳ`, 'vanBan', scopeDocuments, issuedAt),
    ]
  } else if (view === 'leader' || view === 'admin') {
    scopeDocuments = documents.filter((d) => keys.has(d.process_key))
    cards = [
      nowFig('running', `${T(terms, 'hoSo')} đang xử lý`, 'hoSo', instances.filter(running), startTime),
      nowFig('stale', `${T(terms, 'hoSo')} chờ quá 3 ngày`, 'viec', staleReviews, createTime),
      periodFig('finished', `${T(terms, 'hoSo')} kết thúc trong kỳ`, 'hoSo', finished, endTime),
      periodFig('issued', `${T(terms, 'vanBan')} đã cấp trong kỳ`, 'vanBan', scopeDocuments, issuedAt),
    ]
  } else {
    throw new Error(`Unknown overview view: ${view}`)
  }

  // Results count by end time (spec §9.3); running is the current number. A case nobody had to approve is completed, not approved.
  const perProcess: ProcessFigureData[] = processes.map((p) => {
    const own = instances.filter((i) => i.processKey === p.key)
    const ended = own.filter((i) => inPeriod(i.endTime))
    const started = own.filter((i) => inPeriod(i.startTime) && !i.aiHidden)
    // A negative duration (an end before its start: clock skew, an imported row) is no duration at all.
    // One its sender took back was never handled, so it says nothing about how long handling takes.
    const hoursIn = (list: OverviewInstance[]) => new Map<OverviewInstance, number>(list.filter((i) => !withdrawn(i)).map((i): [OverviewInstance, number] => [i, (msOf(i.endTime) - msOf(i.startTime)) / HOUR]).filter(([, h]) => Number.isFinite(h) && h >= 0))
    const average = (hours: Map<OverviewInstance, number>) => mean([...hours.values()])
    const hoursOf = hoursIn(ended), hoursBefore = hoursIn(own.filter((i) => inPrevious(i.endTime))), timed = [...hoursOf.keys()]
    const warned = started.filter((i) => AI_WARNING.has(i.aiVerdict))
    const completed = ended.filter((i) => outcomeOf(i.endActivityId) === 'approved')
    const lists = {
      running: own.filter(running),
      completed,
      approved: completed.filter((i) => i.reviewed),
      rejected: ended.filter((i) => outcomeOf(i.endActivityId) === 'rejected'),
    }
    const late = staleReviews.filter((t) => t.processKey === p.key)
    const decided = lists.approved.length + count(lists.rejected, (i) => Boolean(i.reviewed))
    return {
      key: p.key, name: p.name, late, lists, timed, hoursOf, hoursBefore, warned, started,
      values: {
        running: lists.running.length, overdue: late.length, completed: completed.length, approved: lists.approved.length, rejected: lists.rejected.length,
        approvalRate: decided ? Math.round((100 * lists.approved.length) / decided) : null,
        avgHours: average(hoursOf), avgHoursBefore: limited ? null : average(hoursBefore),
        aiWarnRate: started.length ? Math.round((100 * warned.length) / started.length) : null,
      },
    }
  })

  return { view, terms, limited, bounds, nameOf, instances, finished, tasks, scopeDocuments, cards, perProcess, handled, rowAt, isStale }
}

// Finance may keep a budget for a unit that the organization has not added yet.
const noUnit = (code: string, labels: OverviewInput['unitLabels']): boolean => !!labels && !Object.hasOwn(labels, code)
const unitName = (code: string, labels: OverviewInput['unitLabels'], terms: Partial<Terms>): string => (noUnit(code, labels) ? `${T(terms, 'donVi')} chưa đặt tên (${code})` : codeLabel(code, labels))

export function summarize(input: OverviewInput): OverviewResponse {
  const f = figures(input)
  const { view, terms } = f
  const { days, now } = input
  const cards = f.cards.map((c) => ({ id: c.id, label: c.label, value: c.members.length, note: c.note, trend: c.trend }))
  const table: OverviewTableRow[] = f.perProcess.map((p) => ({ key: p.key, name: p.name, ...p.values }))
  // The sentence the "Nguồn" dialog shows for each figure, for the assistant to explain the page.
  const q = (key: TermKey): string => t(terms, key)
  const explain = Object.fromEntries([
    ...cards.map((c) => c.id),
    ...(view === 'requester' ? [] : ['process.running', 'process.overdue', 'process.completed', 'process.approved', 'process.rejected', 'process.avgHours', 'process.aiWarnRate']),
    ...(view === 'leader' || input.quotas ? ['quota.used'] : []),
  ].filter((id) => RULES[id]).map((id) => [id, RULES[id](view, q)]))

  // Requests arriving per day against those handled: a reviewer's own decisions, or for the whole scope the requests that ended.
  let chart: OverviewChart | null = null
  if (view !== 'requester') {
    const labels = dayLabels(now, days)
    const index = new Map(labels.map((day, i) => [day, i]))
    const perDay = (times: (string | Date | null | undefined)[]): number[] => {
      const values = labels.map(() => 0)
      for (const t of times) {
        const i = index.get(vnDay(t)!)
        if (i !== undefined) values[i] += 1
      }
      return values
    }
    const handled = view === 'reviewer'
      ? { id: 'handled', label: 'Đã xử lý', values: perDay(f.handled.map(f.rowAt)) }
      : { id: 'finished', label: 'Kết thúc', values: perDay(f.finished.map((i) => i.endTime).filter(Boolean)) }
    chart = {
      kind: 'lines', labels,
      series: [{ id: 'incoming', label: `${T(terms, 'hoSo')} đến`, values: perDay(f.instances.map((i) => i.startTime)) }, handled],
    }
  }

  const all = (of: 'hoursOf' | 'hoursBefore') => f.perProcess.flatMap((p) => [...p[of].values()])

  // unitLabels: the registry's labels of the quota view's don_vi codes; a unit without one shows its code.
  return {
    view, days, limited: f.limited, cards, explain, chart,
    progress: view === 'requester' ? input.progress ?? null : null,
    table: view === 'requester' ? null : table,
    speed: view === 'leader' ? { avgHours: mean(all('hoursOf')), before: f.limited ? null : mean(all('hoursBefore')), count: all('hoursOf').length, countBefore: f.limited ? null : all('hoursBefore').length } : null,
    passedOver: input.passedOver ?? 0,
    quotas: Array.isArray(input.quotas)
      ? input.quotas.map((q) => ({ code: q.don_vi, unit: unitName(q.don_vi, input.unitLabels, terms), used: q.da_duyet, limit: q.han_muc, left: q.con_lai, ...(noUnit(q.don_vi, input.unitLabels) && { noUnit: true as const }) }))
      : null,
    activity: activityOf(view, f.instances, f.scopeDocuments, input.docEvents ?? [], f.nameOf, terms),
  }
}

const RULES: Record<string, (v: OverviewView, q: (key: TermKey) => string) => string> = {
  running: (v, q) => (v === 'requester' ? `Số ${q('deNghi')} bạn đã gửi chưa kết thúc, tính tại lúc xem.`
    : `Số ${q('hoSo')} chưa kết thúc của các ${q('quyTrinh')} trong phạm vi của bạn, tính tại lúc xem.`),
  supplement: (v, q) => `Số việc bổ sung đang chờ bạn: ${q('deNghi')} được trả về để bạn sửa và gửi lại.`,
  validDocs: (v, q) => `Số ${q('vanBan')} cấp cho bạn đang còn hiệu lực (chưa hết hạn, chưa bị thu hồi).`,
  finished: (v, q) => (v === 'requester' ? `Số ${q('deNghi')} của bạn có kết quả trong kỳ: hoàn thành hoặc bị từ chối. Không tính ${q('deNghi')} đã rút lại hoặc đã hủy.`
    : `Số ${q('hoSo')} của các ${q('quyTrinh')} trong phạm vi của bạn có kết quả trong kỳ: hoàn thành hoặc bị từ chối. Không tính ${q('hoSo')} đã rút lại hoặc đã hủy.`),
  waiting: (_, q) => `Số việc bạn làm được ngay: việc của nhóm bạn, việc giao riêng cho bạn, ${q('deNghi')} cần bạn bổ sung, dòng đến hạn trong sổ dữ liệu. Không tính ${q('deNghi')} do chính bạn gửi, vì người khác duyệt. Tính tại lúc xem.`,
  quick: () => 'Trong các việc duyệt đang chờ bạn, số việc đạt kiểm tra tự động: đúng quy tắc của quy trình và, nếu có trợ lý AI đọc nội dung, không thấy vấn đề.',
  handled: (_, q) => `Số ${q('hoSo')} bạn đã duyệt, từ chối hoặc yêu cầu bổ sung trong kỳ. Mỗi ${q('hoSo')} tính một lần.`,
  issued: (v, q) => (v === 'reviewer' ? `Số ${q('vanBan')} nhóm của bạn cấp trong kỳ.`
    : `Số ${q('vanBan')} của các ${q('quyTrinh')} trong phạm vi của bạn được cấp trong kỳ.`),
  stale: (v, q) => `Số việc duyệt của các ${q('quyTrinh')} trong phạm vi của bạn đã chờ hơn ${STALE_HOURS} giờ (3 ngày).`,
  'process.running': (v, q) => `Số ${q('hoSo')} chưa kết thúc của ${q('quyTrinh')} này, tính tại lúc xem.`,
  'process.overdue': (v, q) => `Số việc duyệt của ${q('quyTrinh')} này đã chờ hơn ${STALE_HOURS} giờ (3 ngày), tính tại lúc xem.`,
  'process.completed': (v, q) => `Số ${q('hoSo')} của ${q('quyTrinh')} này hoàn thành trong kỳ, có hoặc không qua bước duyệt; không tính ${q('hoSo')} bị từ chối, đã rút lại hoặc đã hủy.`,
  'process.approved': (v, q) => `Trong các ${q('hoSo')} của ${q('quyTrinh')} này hoàn thành trong kỳ, số ${q('hoSo')} đã được duyệt ở một bước duyệt.`,
  'process.rejected': (v, q) => `Số ${q('hoSo')} của ${q('quyTrinh')} này kết thúc ở nhánh từ chối trong kỳ.`,
  'process.avgHours': (v, q) => `Trung bình số giờ từ lúc gửi đến lúc kết thúc của các ${q('hoSo')} thuộc ${q('quyTrinh')} này kết thúc trong kỳ; bỏ các ${q('hoSo')} đã rút lại hoặc có thời gian âm.`,
  'process.aiWarnRate': (v, q) => `Tỷ lệ ${q('hoSo')} gửi trong kỳ của ${q('quyTrinh')} này có kết quả kiểm tra "Cần xem kỹ" hoặc "Không đủ điều kiện".`,
  'quota.used': (v, q) => `Tổng tiền các phiếu phê duyệt còn hiệu lực cấp trong năm nay cho ${q('donVi')} này, cộng các dòng đã duyệt của sổ chi cũ cùng năm.`,
}

type ProcessMetricKey = 'running' | 'overdue' | 'completed' | 'approved' | 'rejected' | 'avgHours' | 'aiWarnRate'
type ProcessFigureSpec = {
  label: string
  list: (p: ProcessFigureData) => OverviewInstance[] | OverviewTask[]
  at: ((i: OverviewInstance) => string | null | undefined) | ((t: OverviewTask) => string | null | undefined)
  kind?: FigureKind
  period: boolean
  unit?: LineageUnit
}

const PROCESS_FIGURES: Record<ProcessMetricKey, ProcessFigureSpec> = {
  running: { label: 'Đang chạy (hiện tại)', list: (p) => p.lists.running, at: (i: OverviewInstance) => i.startTime, period: false },
  overdue: { label: 'Chờ quá 3 ngày', list: (p) => p.late, at: (t: OverviewTask) => t.createTime, period: false, kind: 'viec' },
  completed: { label: 'Hoàn thành trong kỳ', list: (p) => p.lists.completed, at: (i: OverviewInstance) => i.endTime, period: true },
  approved: { label: 'Đã duyệt trong kỳ', list: (p) => p.lists.approved, at: (i: OverviewInstance) => i.endTime, period: true },
  rejected: { label: 'Từ chối trong kỳ', list: (p) => p.lists.rejected, at: (i: OverviewInstance) => i.endTime, period: true },
  avgHours: { label: 'Xử lý trung bình trong kỳ', list: (p) => p.timed, at: (i: OverviewInstance) => i.endTime, period: true, unit: 'hours' },
  aiWarnRate: { label: 'Có cảnh báo khi kiểm tra trong kỳ', list: (p) => p.warned, at: (i: OverviewInstance) => i.startTime, period: true, unit: 'percent' },
}

// One figure with its records (spec 7), or null when this viewer has no such figure. Members are the full list.
export function lineageOf(input: OverviewInput, metric: string, { process = null, unit = null }: { process?: string | null; unit?: string | null } = {}): LineageResult | null {
  const f = figures(input)
  const { view, terms } = f
  const q = (key: TermKey): string => t(terms, key)
  const requester = view === 'requester'
  const flowable: LineageSource = { name: `Lịch sử ${q('hoSo')}`, detail: requester
    ? `Các ${q('deNghi')} bạn gửi bắt đầu hoặc kết thúc từ đầu kỳ trước và mọi ${q('deNghi')} còn mở`
    : `Các ${q('hoSo')} trong phạm vi bắt đầu hoặc kết thúc từ đầu kỳ trước và mọi ${q('hoSo')} còn mở` }
  const SOURCES: Record<FigureKind, LineageSource[]> = {
    hoSo: [flowable], quyetDinh: [flowable],
    viec: [{ name: 'Việc đang chờ', detail: '' }],
    vanBan: [{ name: `Sổ ${q('vanBan')}`, detail: requester ? `Mọi ${q('vanBan')} cấp cho bạn` : `Các ${q('vanBan')} cấp từ đầu kỳ trước` }],
  }
  const period = { from: f.bounds.from.toISOString(), to: f.bounds.to.toISOString() }
  const answer = (o: Omit<LineageResult, 'metric' | 'unit' | 'period' | 'previous' | 'ratio' | 'limited' | 'rule'> & Partial<Pick<LineageResult, 'unit' | 'period' | 'previous' | 'ratio'>>): LineageResult => ({ metric, unit: 'count', period: null, previous: null, ratio: null, limited: f.limited, rule: RULES[metric](view, q), ...o })

  if (metric === 'quota.used') {
    const row = view === 'leader' && Array.isArray(input.quotas) ? input.quotas.find((x) => x.don_vi === unit) : undefined
    if (!row) return null
    return answer({ label: `Đã dùng · ${unitName(row.don_vi, input.unitLabels, terms)}`, value: row.da_duyet, unit: 'vnd', members: [],
      sources: [{ name: 'Định mức năm (tài chính)', detail: 'Hạn mức của năm nay' },
        { name: `Phiếu phê duyệt trong sổ ${q('vanBan')}`, detail: 'Chỉ các phiếu chưa bị thu hồi' },
        { name: 'Sổ chi cũ', detail: 'Các dòng đã duyệt của năm nay' }] })
  }

  let fig: Pick<Figure, 'label' | 'members' | 'atOf' | 'period' | 'trend' | 'note'> | undefined, value: number | null, ratio: { counted: number; of: number } | null = null, kind: FigureKind = 'hoSo', unitOf: LineageUnit = 'count', hoursOf: Map<OverviewInstance, number> | null = null
  if (metric.startsWith('process.')) {
    const key = metric.slice('process.'.length) as ProcessMetricKey
    const spec = Object.hasOwn(PROCESS_FIGURES, key) ? PROCESS_FIGURES[key] : null
    const p = requester || !spec ? null : f.perProcess.find((x) => x.key === process)
    if (!p) return null
    fig = { label: `${p.name} · ${spec!.label}`, members: spec!.list(p), atOf: spec!.at as (x: FigureMember) => string | null | undefined, period: spec!.period, trend: null, note: null }
    value = p.values[key]
    unitOf = spec!.unit ?? 'count'
    kind = spec!.kind ?? 'hoSo'
    if (key === 'avgHours') hoursOf = p.hoursOf
    if (key === 'aiWarnRate') ratio = { counted: p.warned.length, of: p.started.length }
  } else {
    fig = f.cards.find((c) => c.id === metric)
    if (!fig) return null
    value = fig.members.length
    kind = (fig as Figure).kind
  }

  const titleOf = (i: OverviewInstance): string => i.title || f.nameOf(i.processKey, i.process)
  const instanceTitle = new Map(f.instances.map((i) => [i.id, titleOf(i)]))
  // A requester's own requests and tasks open for them. What anybody else may open is asked for the few that are shown (routes.ts).
  const itemOf = (x: FigureMember): LineageResult['members'][number] => {
    if (kind === 'quyetDinh') return { kind, id: (x as OwnRow).instance.id, title: titleOf((x as OwnRow).instance), at: (x as OwnRow).at, note: decisionVerb((x as OwnRow).decision), href: null, caseId: (x as OwnRow).instance.id }
    if ('due' in x) return { kind: 'dong', id: x.item, title: [x.label, x.code].filter(Boolean).join(' · '), at: x.due, note: `Đến hạn trong sổ ${x.name}`, href: `#/so-du-lieu/${x.book}/dong/${x.item}` }
    if (kind === 'viec') {
      const title = [(x as OverviewTask).name, instanceTitle.get((x as OverviewTask).processInstanceId!) ?? (x as OverviewTask).title ?? f.nameOf((x as OverviewTask).processKey, (x as OverviewTask).process)].filter(Boolean).join(' · ')
      return { kind, id: (x as OverviewTask).id, title, at: (x as OverviewTask).createTime, note: f.isStale(x as OverviewTask) ? 'quá 3 ngày' : null, ...(requester ? { href: `#/viec/${(x as OverviewTask).id}` } : { href: null, caseId: (x as OverviewTask).processInstanceId }) }
    }
    if (kind === 'vanBan') return { kind, id: null, title: (x as OverviewDocument).doc_type_label || T(terms, 'vanBan'), at: (x as OverviewDocument).issued_at, note: null, href: null }
    const note = hoursOf ? `${HOURS.format(hoursOf.get(x as OverviewInstance)!)} giờ`
      : metric === 'process.aiWarnRate' ? verdictLabel((x as OverviewInstance).aiVerdict)
      : (x as OverviewInstance).title ? f.nameOf((x as OverviewInstance).processKey, (x as OverviewInstance).process) : null
    return { kind, id: (x as OverviewInstance).id, title: titleOf(x as OverviewInstance), at: fig!.atOf(x), note, ...(requester ? { href: `#/de-nghi/${(x as OverviewInstance).id}` } : { href: null, caseId: (x as OverviewInstance).id }) }
  }
  const members = fig.members.map(itemOf).sort((a, b) => (msOf(b.at) || 0) - (msOf(a.at) || 0) || String(a.id).localeCompare(String(b.id)))
  return answer({ label: fig.label, value, unit: unitOf, period: fig.period ? period : null, ratio, sources: SOURCES[kind], members,
    previous: fig.trend ? { value: fig.trend.prev } : null })
}

// The newest milestones first. Requesters read their own requests; everyone else reads the decisions on the requests
// in scope. Every view also reads the issuing or revoking of its documents (for requesters, the documents passed in).
// Each item carries its parts beside the sentence, so the page can draw them (kind, decision code, who, title); documents
// of one type issued (or revoked) on one Vietnamese day are one item with their count.
function activityOf(view: OverviewView, instances: OverviewInstance[], documents: OverviewDocument[], docEvents: OverviewDocEvent[], nameOf: (key: string, own?: string | null) => string, terms: Partial<Terms>): OverviewActivityItem[] {
  const items: { t: number; text: string; kind: string; decision: string | null; who: string | null; title: string; count: number }[] = []
  const add = (at: unknown, item: { kind: string; title: string; text: string; decision?: string | null; who?: string | null; count?: number }) => {
    const t = msOf(at)
    if (Number.isFinite(t)) items.push({ t, decision: null, who: null, count: 1, ...item })
  }
  const person = (r: TrailEntry): string | undefined => r.byName || r.by
  const titleOf = (i: OverviewInstance): string => i.title || nameOf(i.processKey, i.process)

  for (const i of instances) {
    const title = titleOf(i)
    const decided = (r: TrailEntry) => ({ kind: 'quyet-dinh', decision: r.decision ?? null, who: person(r) ?? null, title })
    if (view === 'requester') {
      add(i.startTime, { kind: 'gui', title, text: `Bạn gửi "${title}"` })
      for (const r of i.trail ?? []) add(r.at, { ...decided(r), text: trailLine(r) })
      for (const r of i.revisions ?? []) add(r?.at, { kind: 'bo-sung-lai', title, text: `Bạn bổ sung "${title}"` })
      if (i.endTime) add(i.endTime, withdrawn(i) ? { kind: 'rut-lai', title, text: `Bạn rút lại "${title}"` } : { kind: 'ket-thuc', title, text: `"${title}" đã kết thúc` })
    } else {
      for (const r of i.trail ?? []) add(r.at, { ...decided(r), text: `${person(r)} ${decisionVerb(r.decision)} "${title}"` })
    }
  }
  const labels = new Map(documents.map((d) => [d.id, d.doc_type_label || '']))
  const groups = new Map<string, { t: number; kind: 'cap' | 'thu-hoi'; decision: null; who: null; title: string; count: number }>()
  for (const e of docEvents) {
    const title = labels.get(e.document_id)
    const t = msOf(e.at)
    if (title === undefined || (e.kind !== 'cap' && e.kind !== 'thu-hoi') || !Number.isFinite(t)) continue
    const key = `${e.kind}|${title}|${VN_DAY.format(t)}`
    const g = groups.get(key)
    if (g) { g.count++; g.t = Math.max(g.t, t) } else { groups.set(key, { t, kind: e.kind, decision: null, who: null, title, count: 1 }) }
  }
  // doc_type_label is a purpose or a process name, not a document noun: quote it after "văn bản", as the titles above.
  for (const g of groups.values()) {
    const verb = g.kind === 'cap' ? 'cấp' : 'thu hồi'
    items.push({ ...g, text: `Đã ${verb}${g.count > 1 ? ` ${g.count}` : ''} ${t(terms, 'vanBan')}${g.title ? ` "${g.title}"` : ''}` })
  }
  return items.sort((a, b) => b.t - a.t).slice(0, ACTIVITY_LIMIT)
    .map(({ t, text, kind, decision, who, title, count }) => ({ at: new Date(t).toISOString(), text, kind, decision, who, title, count }))
}
