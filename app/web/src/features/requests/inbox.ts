// SPDX-License-Identifier: Apache-2.0
// The task inbox: pure functions over the rows of GET /api/tasks and the
// #/viec?quy-trinh=<key>&buoc=<stepKey>&ai=<verdict>&muc=<level>&han=qua query.
import type { Reminder, TaskSummary } from '../../../../server/requests/types.ts'
import { shortDateTime } from '../../core/format.ts'
import { t } from '../../core/terms.ts'
import { verdictLabel, IMPACT_LABEL, type Tone } from '../../ui/status.ts'
import { filterRows } from '../../ui/table.ts'
import { theoThuTu } from '../tro-ly/lam-giup.ts'

// A row of the lists the browser holds (App.vue); a row of an older answer may lack what was added since.
export type WorkItem = Omit<TaskSummary, 'title' | 'initiator' | 'aiVerdict' | 'initiatorName' | 'amount' | 'overdue' | 'impactWhy' | 'reminder' | 'ruleWhy' | 'question'>
  & Partial<Pick<TaskSummary, 'initiatorName' | 'amount' | 'overdue' | 'impactWhy' | 'reminder' | 'ruleWhy' | 'question'>> & { title?: string; initiator?: string | null; aiVerdict?: string | null }

export type TaskFilterable = {
  id?: string | number
  processKey?: string | null
  process?: string | null
  taskDefinitionKey?: string | null
  aiVerdict?: unknown
  impactLevel?: string | null
  impactFailed?: boolean
  mode?: 'staff' | 'review' | 'supplement'
  review?: boolean | null
  ownRequest?: boolean
  initiator?: unknown
  overdue?: boolean
  createTime?: string
  workspace?: unknown // declared by its process: the task belongs to an application
}
export type InboxFilter = { process: string; buoc: string; ai: string; muc: string; han: string }
export type InboxFilterInput = Partial<InboxFilter>
export type BatchSendResult = { done: unknown[]; skipped: unknown[]; unconfirmed?: unknown[] }

// The verdict names are those of the badges (ui/status.ts). One entry holds what passed, by the rules alone or read by a model too.
export const AI_FILTERS: [string, string][] = [
  ['', 'Tất cả'],
  ['hop-le', 'Đạt kiểm tra'], ...['can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung'].map((v): [string, string] => [v, verdictLabel(v)]),
]

export const IMPACT_FILTERS: [string, string][] = [['', 'Tất cả'], ...['thap', 'trung-binh', 'cao', 'nghiem-trong'].map((v): [string, string] => [v, IMPACT_LABEL[v]])]

// Bulk approval takes only confirmed review steps (excluding the user's own requests) that passed the check and the graph
// rates below Cao or does not rate (not an expense process); a level that could not be computed (impactFailed) is read one by one.
// The BFF checks everything again.
export const batchable = (t: TaskFilterable): boolean => !t.ownRequest && (!t.mode || t.mode === 'review') && t.review === true && t.aiVerdict === 'hop-le' && !t.impactFailed && t.impactLevel !== 'cao' && t.impactLevel !== 'nghiem-trong'

// System tasks (a source confirmation) have no initiator.
export const senderName = (t: { initiator?: unknown; initiatorName?: string | null }): string => t.initiatorName || t.initiator as string || 'Hệ thống'

// What this person can do now; a case they sent themself waits for somebody else.
export const forMe = <T extends { ownRequest?: boolean }>(tasks: T[]): T[] => tasks.filter((t) => !t.ownRequest)

// The one number of what waits for this person, on every page: the cases, and the register rows that are due.
export const waitingCount = (tasks: { ownRequest?: boolean }[], dues: unknown[] = []): number => forMe(tasks).length + dues.length

// The one order of the home page and of the list: what is late, then what came back to its sender, then whoever waited longest.
const pressing = (t: TaskFilterable): number => (t.overdue ? 0 : t.mode === 'supplement' ? 1 : 2)
export const inboxOrder = <T extends TaskFilterable>(tasks: T[]): T[] =>
  [...tasks].sort((a, b) => pressing(a) - pressing(b) || (Date.parse(a.createTime ?? '') || 0) - (Date.parse(b.createTime ?? '') || 0))

// The rows as the list shows them, without the cases this person sent (they wait for somebody else), which is also the way from one case to the next. suggested: the order the assistant proposed.
export const searchFields = (t: WorkItem): unknown[] => [t.title, t.workspace?.subject, t.name, processName(t), t.initiatorName, t.initiator]
export const inboxRows = (tasks: WorkItem[], filter: InboxFilterInput, query: string, suggested?: string[] | null): WorkItem[] =>
  filterRows(theoThuTu(filterTasks(inboxOrder(forMe(tasks)), filter), suggested), query, searchFields)

const HOUR = 36e5
export function waited(at: string | null | undefined, now = Date.now()): string {
  const h = (now - Date.parse(at ?? '')) / HOUR
  return !Number.isFinite(h) ? '' : h < 1 ? 'Vừa đến' : `Chờ ${waitedFor(at, now)}`
}
export function waitedFor(at: string | null | undefined, now = Date.now()): string {
  const h = (now - Date.parse(at ?? '')) / HOUR
  return !Number.isFinite(h) ? '' : h < 1 ? 'dưới 1 giờ' : h < 24 ? `${Math.floor(h)} giờ` : `${Math.floor(h / 24)} ngày`
}

// "Ban Giám đốc nhắc lúc 13:58" (D63); another day than today is named.
export function reminded({ by, at }: Reminder, now = Date.now()): string {
  const [day, time] = shortDateTime(at).split(' '), today = shortDateTime(new Date(now).toISOString()).split(' ')[0]
  return `${by} nhắc lúc ${time}${day === today ? '' : ` ngày ${day}`}`
}

// The one thing a row has to say beyond its facts; nothing about what is in order. Red is kept for a case that failed its rules: on every
// second row it would say nothing.
export function rowNote(t: WorkItem): { tone: Tone; text: string } | null {
  if (t.aiVerdict === 'khong-du-dieu-kien') return { tone: 'bad', text: [verdictLabel(t.aiVerdict, t.aiBy), t.ruleWhy].filter(Boolean).join(': ') }
  if (t.impactWhy) return { tone: 'wait', text: t.impactWhy }
  if (t.impactLevel === 'cao' || t.impactLevel === 'nghiem-trong') return { tone: 'wait', text: `Ảnh hưởng ${IMPACT_LABEL[t.impactLevel]!.toLowerCase()}` }
  if (t.aiVerdict === 'can-luu-y') return { tone: 'wait', text: verdictLabel(t.aiVerdict, t.aiBy) }
  return t.impactFailed ? { tone: 'neutral', text: 'Chưa tính được ảnh hưởng' } : null
}

// Everything a row says beyond its facts, the same on the home page and in the list: what its sender is asked, who reminded, what is out of order.
export const rowNotes = (row: WorkItem): { id: string; tone: Tone; text: string }[] => {
  const note = rowNote(row)
  return [...row.mode === 'supplement' ? [{ id: 'hoi', tone: 'wait' as const, text: `Cần bạn bổ sung: ${row.question || `mở ra để xem ${t('nguoiDuyet')} cần gì`}` }] : [],
    ...row.reminder ? [{ id: 'nhac', tone: 'wait' as const, text: reminded(row.reminder) }] : [], ...note ? [{ id: 'canh-bao', ...note }] : []]
}

// The most ids POST /api/tasks/batch takes in one call (MAX_BATCH of the BFF).
export const BATCH_LIMIT = 100

// An empty filter matches every task; every filter must match, and the order of the list is kept.
export function filterTasks<T extends TaskFilterable>(tasks: T[], { process = '', buoc = '', ai = '', muc = '', han = '' }: InboxFilterInput = {}): T[] {
  return tasks.filter((t) => (!han || !!t.overdue) && (!process || t.processKey === process) && (!buoc || t.taskDefinitionKey === buoc) && (!ai || t.aiVerdict === ai) && (!muc || t.impactLevel === muc))
}

// One entry per process that has tasks (a task without processKey cannot be filtered by process, so it is not counted), by name.
export function processCounts(tasks: TaskFilterable[]): { key: string; name: string; count: number }[] {
  const byKey = new Map<string, { key: string; name: string; count: number }>()
  for (const t of tasks) {
    if (!t.processKey) continue
    const entry = byKey.get(t.processKey) ?? { key: t.processKey, name: t.process || t.processKey, count: 0 }
    entry.count++
    byKey.set(t.processKey, entry)
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

// The process shown for a task, with the same fallback as processCounts.
export const processName = (t: { process?: string | null; processKey?: string | null }): string => t.process || t.processKey || '—'

// Route query → filter. A missing or empty value means "all"; an AI or impact value outside its list is ignored. A process key is
// kept even when no task has it (a typo, or its last task was just approved), so the filter never silently widens.
export function readFilter(query: Record<string, unknown> = {}): InboxFilter {
  const process = typeof query['quy-trinh'] === 'string' ? query['quy-trinh'] : ''
  const buoc = typeof query.buoc === 'string' ? query.buoc : ''
  const ai = AI_FILTERS.some(([value]) => value === query.ai) ? query.ai as string : ''
  const muc = IMPACT_FILTERS.some(([value]) => value === query.muc) ? query.muc as string : ''
  return { process, buoc, ai, muc, han: query.han === 'qua' ? 'qua' : '' }
}

// Filter → route query for navigate('tasks', {}, query); routeOf leaves the empty values out.
export const filterQuery = ({ process = '', buoc = '', ai = '', muc = '', han = '' }: InboxFilterInput = {}): Record<string, string> => ({ 'quy-trinh': process, buoc, ai, muc, han })

// The old page "Việc theo quy trình" (#/bang-cong-viec?mot=…&hai=…&viec=…): one task, the list of one process, or everything.
export const fromWorkbench = ({ mot, hai, viec, tu }: Record<string, string>): { name: 'tasks' | 'task'; params: Record<string, string>; query: Record<string, string> } =>
  viec ? { name: 'task', params: { id: viec }, query: tu === 'home' ? { tu } : {} } : { name: 'tasks', params: {}, query: mot && (!hai || hai === mot) ? { 'quy-trinh': mot } : {} }

// Approves ids in calls of at most `size`: send(ids) is one POST /api/tasks/batch and answers { done, skipped }. Returns the
// counts; when a call fails after earlier ones went through, the error says how many were already approved or skipped.
export async function approveInBatches(ids: string[], send: (chunk: string[]) => Promise<BatchSendResult>, size = BATCH_LIMIT): Promise<{ done: number; skipped: number; unconfirmed?: number }> {
  let done = 0
  let skipped = 0
  let unconfirmed = 0
  try {
    for (const chunk of batches(ids, size)) {
      const result = await send(chunk)
      done += result.done.length
      skipped += result.skipped.length
      unconfirmed += result.unconfirmed?.length ?? 0
    }
  } catch (e) {
    if (!done && !skipped && !unconfirmed) throw e
    const extra = unconfirmed ? `, chưa xác nhận ${unconfirmed}` : ''
    throw new Error(`Đã duyệt ${done}, bỏ qua ${skipped}${extra} trước khi gặp lỗi: ${(e as Error)?.message || 'Lỗi không rõ'}`)
  }
  return unconfirmed ? { done, skipped, unconfirmed } : { done, skipped }
}

// Splits ids into calls the batch endpoint accepts.
export function batches<T>(ids: T[], size = BATCH_LIMIT): T[][] {
  const out: T[][] = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}
