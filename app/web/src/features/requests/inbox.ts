// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Filters of the task inbox: pure functions over the rows of GET /api/tasks and the #/viec?quy-trinh=<key>&buoc=<stepKey>&ai=<verdict>&muc=<level> query.
import { VERDICT_LABEL, IMPACT_LABEL } from '../../ui/status.ts'
import { t, T } from '../../core/terms.ts'

// The verdict names are those of the badges (ui/status.ts), so the filter and the table say the same thing.
export const AI_FILTERS = [
  ['', 'Tất cả'],
  ...['hop-le', 'can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung'].map((v) => [v, VERDICT_LABEL[v]]),
]

export const IMPACT_FILTERS = [['', 'Tất cả'], ...['thap', 'trung-binh', 'cao', 'nghiem-trong'].map((v) => [v, IMPACT_LABEL[v]])]

// Bulk approval takes only confirmed review steps (excluding the user's own requests) that the AI found valid and the graph
// rates below Cao or does not rate (not an expense process); a level that could not be computed (impactFailed) is read one by one.
// The BFF checks everything again.
export const batchable = (t) => !t.ownRequest && t.review === true && t.aiVerdict === 'hop-le' && !t.impactFailed && t.impactLevel !== 'cao' && t.impactLevel !== 'nghiem-trong'

// System tasks (a source confirmation) have no initiator.
export const senderName = (t) => t.initiator || 'Hệ thống'

// The most ids POST /api/tasks/batch takes in one call (MAX_BATCH of the BFF).
export const BATCH_LIMIT = 100

// An empty filter matches every task; every filter must match, and the order of the list is kept.
export function filterTasks(tasks, { process = '', buoc = '', ai = '', muc = '' } = {}) {
  return tasks.filter((t) => (!process || t.processKey === process) && (!buoc || t.taskDefinitionKey === buoc) && (!ai || t.aiVerdict === ai) && (!muc || t.impactLevel === muc))
}

// One entry per process that has tasks (a task without processKey cannot be filtered by process, so it is not counted), by name.
export function processCounts(tasks) {
  const byKey = new Map()
  for (const t of tasks) {
    if (!t.processKey) continue
    const entry = byKey.get(t.processKey) ?? { key: t.processKey, name: t.process || t.processKey, count: 0 }
    entry.count++
    byKey.set(t.processKey, entry)
  }
  return [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
}

// The process shown for a task, with the same fallback as processCounts.
export const processName = (t) => t.process || t.processKey || '—'

// Route query → filter. A missing or empty value means "all"; an AI or impact value outside its list is ignored. A process key is
// kept even when no task has it (a typo, or its last task was just approved), so the filter never silently widens.
export function readFilter(query = {}) {
  const process = typeof query['quy-trinh'] === 'string' ? query['quy-trinh'] : ''
  const buoc = typeof query.buoc === 'string' ? query.buoc : ''
  const ai = AI_FILTERS.some(([value]) => value === query.ai) ? query.ai : ''
  const muc = IMPACT_FILTERS.some(([value]) => value === query.muc) ? query.muc : ''
  return { process, buoc, ai, muc }
}

// Filter → route query for navigate('tasks', {}, query); routeOf leaves the empty values out.
export const filterQuery = ({ process = '', buoc = '', ai = '', muc = '' } = {}) => ({ 'quy-trinh': process, buoc, ai, muc })

// Options of the process select: all tasks first (every task, also those without processKey), then one per process.
// A selected key that no task has gets a readable placeholder, never the raw key.
export function processOptions(tasks, selected = '') {
  const counts = processCounts(tasks)
  const options = [{ value: '', label: `Tất cả ${t('quyTrinh')} (${tasks.length})` }, ...counts.map((p) => ({ value: p.key, label: `${p.name} (${p.count})` }))]
  if (selected && !counts.some((p) => p.key === selected)) options.push({ value: selected, label: `${T('quyTrinh')} đã chọn (0)` })
  return options
}

// Approves ids in calls of at most `size`: send(ids) is one POST /api/tasks/batch and answers { done, skipped }. Returns the
// counts; when a call fails after earlier ones went through, the error says how many were already approved or skipped.
export async function approveInBatches(ids, send, size = BATCH_LIMIT) {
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
    throw new Error(`Đã duyệt ${done}, bỏ qua ${skipped}${extra} trước khi gặp lỗi: ${e?.message || 'Lỗi không rõ'}`)
  }
  return unconfirmed ? { done, skipped, unconfirmed } : { done, skipped }
}

// Splits ids into calls the batch endpoint accepts.
export function batches(ids, size = BATCH_LIMIT) {
  const out = []
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size))
  return out
}
