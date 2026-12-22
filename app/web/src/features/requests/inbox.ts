// SPDX-License-Identifier: Apache-2.0
// Filters of the task inbox: pure functions over the rows of GET /api/tasks and the #/viec?quy-trinh=<key>&buoc=<stepKey>&ai=<verdict>&muc=<level> query.
import { VERDICT_LABEL, IMPACT_LABEL } from '../../ui/status.ts'
import { t, T } from '../../core/terms.ts'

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
  workspace?: unknown // declared by its process: the task belongs to an application
}
export type InboxFilter = { process: string; buoc: string; ai: string; muc: string }
export type InboxFilterInput = Partial<InboxFilter>
export type BatchSendResult = { done: unknown[]; skipped: unknown[]; unconfirmed?: unknown[] }

// The verdict names are those of the badges (ui/status.ts), so the filter and the table say the same thing.
export const AI_FILTERS: [string, string][] = [
  ['', 'Tất cả'],
  ...['hop-le', 'can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung'].map((v): [string, string] => [v, VERDICT_LABEL[v]]),
]

export const IMPACT_FILTERS: [string, string][] = [['', 'Tất cả'], ...['thap', 'trung-binh', 'cao', 'nghiem-trong'].map((v): [string, string] => [v, IMPACT_LABEL[v]])]

// Bulk approval takes only confirmed review steps (excluding the user's own requests) that the AI found valid and the graph
// rates below Cao or does not rate (not an expense process); a level that could not be computed (impactFailed) is read one by one.
// The BFF checks everything again.
export const batchable = (t: TaskFilterable): boolean => !t.ownRequest && (!t.mode || t.mode === 'review') && t.review === true && t.aiVerdict === 'hop-le' && !t.impactFailed && t.impactLevel !== 'cao' && t.impactLevel !== 'nghiem-trong'

export function taskAction(task: TaskFilterable): string {
  if (task.mode === 'supplement' || (!task.mode && task.taskDefinitionKey === 'supplement')) return 'Bổ sung'
  if (task.mode === 'staff') return 'Nhập liệu'
  return task.mode === 'review' || task.review ? 'Xem xét' : 'Mở'
}

// System tasks (a source confirmation) have no initiator.
export const senderName = (t: { initiator?: unknown }): string => t.initiator as string || 'Hệ thống'

// The most ids POST /api/tasks/batch takes in one call (MAX_BATCH of the BFF).
export const BATCH_LIMIT = 100

// An empty filter matches every task; every filter must match, and the order of the list is kept.
export function filterTasks<T extends TaskFilterable>(tasks: T[], { process = '', buoc = '', ai = '', muc = '' }: InboxFilterInput = {}): T[] {
  return tasks.filter((t) => (!process || t.processKey === process) && (!buoc || t.taskDefinitionKey === buoc) && (!ai || t.aiVerdict === ai) && (!muc || t.impactLevel === muc))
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
  return { process, buoc, ai, muc }
}

// Filter → route query for navigate('tasks', {}, query); routeOf leaves the empty values out.
export const filterQuery = ({ process = '', buoc = '', ai = '', muc = '' }: InboxFilterInput = {}): Record<string, string> => ({ 'quy-trinh': process, buoc, ai, muc })

// Options of the process select: all tasks first (every task, also those without processKey), then one per process.
// A selected key that no task has gets a readable placeholder, never the raw key.
export function processOptions(tasks: TaskFilterable[], selected = ''): { value: string; label: string }[] {
  const counts = processCounts(tasks)
  const word = tasks.length && tasks.every((x) => x.workspace) ? 'ứng dụng' : t('quyTrinh')
  const options = [{ value: '', label: `Tất cả ${word} (${tasks.length})` }, ...counts.map((p) => ({ value: p.key, label: `${p.name} (${p.count})` }))]
  if (selected && !counts.some((p) => p.key === selected)) options.push({ value: selected, label: `${T('quyTrinh')} đã chọn (0)` })
  return options
}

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
