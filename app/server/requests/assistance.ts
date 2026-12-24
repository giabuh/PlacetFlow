// SPDX-License-Identifier: Apache-2.0
import { HttpError } from '../errors.ts'
import { toVariables } from '../workflow/forms.ts'
import { DEFAULT_TERMS, t, T } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import { endWord, outcomeOf, reviewed } from '../workflow/progress.ts'
import { paperNote, type PaperNews } from '../documents/papers.ts'
import { levelUpOf, whoDecides } from './level-up.ts'
import type { Holder } from './holder.ts'
import type { DraftValidation, FlowableVariable, FormProperty, RequestGuidance, RevisionEntry } from './types.ts'

// previous: the stored variables of the request ({ id: value }), read server-side, never from the client; an unchanged
// location in it skips the 24 h window.
export function validateDraft(props: FormProperty[], raw: unknown, partial = true, { previous }: { previous?: Record<string, unknown> } = {}): DraftValidation {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(400, 'Biểu mẫu không hợp lệ')
  const fields = props.filter((p) => p.writable)
  for (const p of fields) {
    const value = (raw as Record<string, unknown>)[p.id]
    if (value != null && typeof value !== 'string' && !(p.type === 'long' && typeof value === 'number') && !(p.device && typeof value === 'object')) {
      throw new HttpError(400, `"${p.name}" không hợp lệ`)
    }
    if (p.id === 'title' && typeof value === 'string' && value.trim().length > 200) {
      throw new HttpError(400, `"${p.name}" tối đa 200 ký tự`)
    }
  }
  const values = Object.fromEntries(toVariables(fields.map((p) => ({ ...p, required: false })), raw as Record<string, unknown>, { previous }).map((v: FlowableVariable) => [v.name, v.value]))
  const empty = (id: string): boolean => values[id] === undefined || values[id] === ''
  // Counted days are missing when a date is: the date is what the person can fill in.
  const asked = new Set(fields.filter((p) => p.required && empty(p.id)).flatMap((p) => (p.count ? [p.count.from, p.count.to].filter(empty) : [p.id])))
  const missing = fields.filter((p) => asked.has(p.id)).map(({ id, name }) => ({ id, name }))
  if (!partial && missing.length) throw new HttpError(400, `Thiếu "${missing[0].name}"`)
  return { values, missing }
}

// The submitter's own task (assigned to the initiator) is the only thing a requester can act on.
export function requestGuidance(history: { endTime?: string | null; endActivityId?: string | null; deleteReason?: string | null }, vars: Record<string, unknown>, task: { id?: string; assignee?: string | null; name?: string } | null, terms: Partial<Terms> = DEFAULT_TERMS, { hasIssue = true, paper = null, holder = null }: { hasIssue?: boolean; paper?: PaperNews; holder?: Holder | null } = {}): RequestGuidance {
  if (task && task.assignee && task.assignee === vars.initiator) return {
    summary: `${T(terms, 'deNghi')} đang chờ bạn: ${task.name}.`, nextAction: 'supplement', label: task.name!,
  }
  if (history.endTime) {
    const outcome = outcomeOf(history.endActivityId, history.deleteReason)
    if (outcome === 'withdrawn') return { summary: `Bạn đã rút lại ${t(terms, 'deNghi')} này. Không ai phải xử lý nữa.`, nextAction: 'done', label: 'Đã rút lại' }
    if (outcome === 'cancelled') return { summary: `${T(terms, 'deNghi')} đã hủy, không có quyết định nào.`, nextAction: 'done', label: 'Đã hủy' }
    if (outcome === 'approved' && vars.documentId && paper) return {
      summary: paperNote(paper, terms), problem: true, ...(paper.revoked ? { nextAction: 'contact', label: 'Đã thu hồi' } : { nextAction: 'documents', label: `Xem ${t(terms, 'vanBan')}` }),
    }
    if (outcome === 'approved' && vars.documentId) return {
      summary: `${T(terms, 'vanBan')} đã được cấp. Bạn xem và tải được ngay.`, nextAction: 'documents', label: `Xem ${t(terms, 'vanBan')}`,
    }
    // A process with no issuing step ends approved with no document, and that is the whole answer.
    if (outcome === 'approved' && !hasIssue) return { summary: `${T(terms, 'deNghi')} đã ${reviewed(vars) ? 'được duyệt' : 'hoàn thành'}.`, nextAction: 'done', label: endWord(history.endActivityId, vars) }
    const label = `Xem ý kiến ${t(terms, 'nguoiDuyet')}`
    if (outcome === 'rejected') return { summary: `${T(terms, 'deNghi')} đã bị từ chối. Hãy đọc ý kiến ${t(terms, 'nguoiDuyet')}, rồi sửa và gửi lại nếu cần.`, nextAction: 'contact', label }
    return { summary: `${T(terms, 'quyTrinh')} đã kết thúc nhưng chưa ghi nhận ${t(terms, 'vanBan')} được cấp. Hãy liên hệ ${t(terms, 'donVi')} xử lý.`, nextAction: 'contact', label, problem: true }
  }
  const up = task && levelUpOf(vars, task)
  return {
    summary: up ? up.to ? `${T(terms, 'deNghi')} đang chờ ${holder?.name ?? up.name} ở bước ${task.name}, vì bạn là người duyệt duy nhất của bước này. Bạn chưa cần làm gì.`
        : `${T(terms, 'deNghi')} đang chờ: ${task.name}. ${whoDecides(up)}`
      : vars.issueError ? `Chưa cấp được ${t(terms, 'vanBan')}; ${t(terms, 'nguoiDuyet')} đang kiểm tra lại. Bạn chưa cần làm gì.`
      : task && holder?.instead ? `${T(terms, 'deNghi')} đang chờ ${holder.name} ở bước ${task.name}, được giao làm thay ${holder.instead}. Bạn chưa cần làm gì.`
      : task ? `${T(terms, 'deNghi')} đang chờ: ${task.name}. Bạn chưa cần làm gì.` : `${T(terms, 'deNghi')} đang được kiểm tra và xử lý. Bạn chưa cần làm gì.`,
    nextAction: 'wait', label: 'Đang xử lý', ...(vars.issueError || up && !up.to ? { problem: true as const } : {}), ...(holder ? { holder } : {}),
  }
}

export function parseRevisions(value: unknown, terms: Partial<Terms> = DEFAULT_TERMS): RevisionEntry[] {
  if (!value) return []
  try {
    const rows = JSON.parse(value as string)
    if (!Array.isArray(rows)) throw new Error('not array')
    return rows as RevisionEntry[]
  } catch {
    throw new HttpError(409, `Không đọc được lịch sử bổ sung; hãy liên hệ ${t(terms, 'donVi')} xử lý ${t(terms, 'hoSo')}`)
  }
}

export function revisionVariables(props: FormProperty[], previous: Record<string, unknown>, next: Record<string, unknown>, actor: string, terms: Partial<Terms> = DEFAULT_TERMS, reply = ''): FlowableVariable[] {
  const revisions = parseRevisions(previous.revisionHistory, terms)
  if (revisions.length >= 50) throw new HttpError(409, `${T(terms, 'hoSo')} đã bổ sung 50 lần; hãy liên hệ ${t(terms, 'donVi')} xử lý ${t(terms, 'hoSo')}`)
  const fields = props.filter((p) => p.writable)
  // Only a "bo-sung" decision takes the snapshot (index.ts); a revise step reached any other way compares with the values
  // as they stand, not with a snapshot left from an earlier round.
  let before: Record<string, unknown> = Object.fromEntries(fields.map((p) => [p.id, previous[p.id] ?? '']))
  if (previous.decision === 'bo-sung' && previous.supplementBefore) {
    try { before = JSON.parse(previous.supplementBefore as string) as Record<string, unknown> } catch { throw new HttpError(409, 'Không đọc được bản trước khi bổ sung') }
  }
  const changes = fields.filter((p) => (before[p.id] ?? '') !== (next[p.id] ?? '')).map((p) => ({
    id: p.id, name: p.name, before: before[p.id] ?? '', after: next[p.id] ?? '',
  }))
  const history = [...revisions, { at: new Date().toISOString(), actor, question: previous.comment ?? '', comment: previous.comment ?? '', ...(reply && { reply }), changes }]
  // Typed as the start form types them: a long written as text would compare as text in a gateway or a table.
  const typed = new Map<string, FlowableVariable>(toVariables(fields.map((p) => ({ ...p, required: false })), next, { previous }).map((v: FlowableVariable) => [v.name, v]))
  const strings = {
    revisionHistory: JSON.stringify(history), supplementChanges: JSON.stringify(changes),
    aiVerdict: '', aiReview: '', ruleReasons: '', exceptionNote: '', issueError: '', workerError: '', decision: '',
  }
  return [
    ...fields.map((p) => typed.get(p.id) ?? { name: p.id, type: 'string', value: '' }),
    ...Object.entries(strings).map(([name, value]) => ({ name, type: 'string', value })),
    { name: 'ruleOk', type: 'boolean', value: false },
    ...(previous.aiNgoai ? [{ name: 'aiNgoai', type: 'boolean', value: false }] : []),
  ]
}
