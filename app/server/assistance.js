// SPDX-License-Identifier: Apache-2.0
import { HttpError, toVariables } from './forms.js'

export function validateDraft(props, raw, partial = true) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new HttpError(400, 'Biểu mẫu không hợp lệ')
  const fields = props.filter((p) => p.writable)
  for (const p of fields) {
    const value = raw[p.id]
    if (value != null && typeof value !== 'string' && !(p.type === 'long' && typeof value === 'number')) {
      throw new HttpError(400, `"${p.name}" không hợp lệ`)
    }
    if (p.id === 'title' && typeof value === 'string' && value.trim().length > 200) {
      throw new HttpError(400, `"${p.name}" tối đa 200 ký tự`)
    }
  }
  const values = Object.fromEntries(toVariables(fields.map((p) => ({ ...p, required: false })), raw).map((v) => [v.name, v.value]))
  const missing = fields.filter((p) => p.required && (values[p.id] === undefined || values[p.id] === '')).map(({ id, name }) => ({ id, name }))
  if (!partial && missing.length) throw new HttpError(400, `Thiếu "${missing[0].name}"`)
  return { values, missing }
}

// The submitter's own task (assigned to the initiator) is the only thing a requester can act on.
export function requestGuidance(history, vars, task) {
  if (task && task.assignee && task.assignee === vars.initiator) return {
    summary: `Hồ sơ đang chờ bạn: ${task.name}.`, nextAction: 'supplement', label: task.name,
  }
  if (history.endTime) {
    if (history.endActivityId === 'end-approved' && vars.documentId) return {
      summary: 'Văn bản đã được cấp. Bạn có thể xem và tải tại mục Văn bản.', nextAction: 'documents', label: 'Xem văn bản',
    }
    return {
      summary: history.endActivityId === 'end-rejected' ? 'Hồ sơ đã bị từ chối. Hãy đọc ý kiến người duyệt; liên hệ đơn vị xử lý nếu cần làm rõ.' : 'Quy trình đã kết thúc nhưng chưa ghi nhận văn bản được cấp. Hãy liên hệ đơn vị xử lý.',
      nextAction: 'contact', label: 'Xem ý kiến người duyệt',
    }
  }
  return {
    summary: vars.issueError ? 'Chưa cấp được văn bản; người duyệt đang kiểm tra lại. Hiện bạn chưa cần bổ sung thông tin.'
      : task ? `Hồ sơ đang chờ: ${task.name}. Hiện bạn chưa cần bổ sung thông tin.` : 'Hồ sơ đang được kiểm tra và xử lý. Hiện bạn chưa cần bổ sung thông tin.',
    nextAction: 'wait', label: 'Đang xử lý',
  }
}

export function parseRevisions(value) {
  if (!value) return []
  try {
    const rows = JSON.parse(value)
    if (!Array.isArray(rows)) throw new Error('not array')
    return rows
  } catch {
    throw new HttpError(409, 'Không đọc được lịch sử bổ sung; hãy liên hệ đơn vị xử lý hồ sơ')
  }
}

export function revisionVariables(props, previous, next, actor) {
  const revisions = parseRevisions(previous.revisionHistory)
  if (revisions.length >= 50) throw new HttpError(409, 'Hồ sơ đã bổ sung 50 lần; hãy liên hệ đơn vị xử lý hồ sơ')
  let before
  try { before = JSON.parse(previous.supplementBefore || '{}') } catch { throw new HttpError(409, 'Không đọc được bản trước khi bổ sung') }
  const fields = props.filter((p) => p.writable)
  const changes = fields.filter((p) => (before[p.id] ?? '') !== (next[p.id] ?? '')).map((p) => ({
    id: p.id, name: p.name, before: before[p.id] ?? '', after: next[p.id] ?? '',
  }))
  const history = [...revisions, { at: new Date().toISOString(), actor, question: previous.comment ?? '', comment: previous.comment ?? '', changes }]
  const strings = {
    ...Object.fromEntries(fields.map((p) => [p.id, next[p.id] ?? ''])),
    revisionHistory: JSON.stringify(history), supplementChanges: JSON.stringify(changes),
    aiVerdict: '', aiReview: '', ruleReasons: '', exceptionNote: '', issueError: '', workerError: '', decision: '',
  }
  return [
    ...Object.entries(strings).map(([name, value]) => ({ name, type: 'string', value })),
    { name: 'ruleOk', type: 'boolean', value: false },
  ]
}
