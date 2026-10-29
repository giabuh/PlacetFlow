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

export function readScreeningRule(xml) {
  const object = xml.match(/<dataObject\b[^>]*\bid="screeningRule"[^>]*>([\s\S]*?)<\/dataObject>/)?.[1]
  const name = object?.match(/<flowable:value>([^<]+)<\/flowable:value>/)?.[1]?.trim() ?? null
  if (name && !/^[a-z_]+$/.test(name)) throw new Error('Tên quy tắc không hợp lệ')
  return name
}

export function requestGuidance(history, vars, task) {
  if (task?.taskDefinitionKey === 'supplement') return {
    summary: 'Phòng CTSV đang chờ bạn bổ sung thông tin trên hồ sơ này.', nextAction: 'supplement', label: 'Bổ sung thông tin',
  }
  if (history.endTime) {
    if (history.endActivityId === 'end-approved' && vars.documentId) return {
      summary: 'Giấy đã được cấp. Bạn có thể xem và tải tại mục Giấy tờ.', nextAction: 'documents', label: 'Xem giấy tờ',
    }
    return {
      summary: history.endActivityId === 'end-rejected' ? 'Hồ sơ đã bị từ chối. Hãy đọc ý kiến cán bộ; liên hệ phòng CTSV nếu cần làm rõ.' : 'Quy trình đã kết thúc nhưng chưa ghi nhận giấy được cấp. Hãy liên hệ phòng CTSV.',
      nextAction: 'contact', label: 'Xem ý kiến cán bộ',
    }
  }
  return {
    summary: vars.issueError ? 'Chưa cấp được giấy; cán bộ CTSV đang cần kiểm tra lại. Hiện bạn chưa cần bổ sung thông tin.' : task ? 'Hồ sơ đang chờ cán bộ CTSV xử lý. Hiện bạn chưa cần bổ sung thông tin.' : 'Hồ sơ đang được kiểm tra và xử lý. Hiện bạn chưa cần bổ sung thông tin.',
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
    throw new HttpError(409, 'Không đọc được lịch sử bổ sung; hãy liên hệ phòng CTSV')
  }
}

export function revisionVariables(props, previous, next, actor) {
  const revisions = parseRevisions(previous.revisionHistory)
  if (revisions.length >= 50) throw new HttpError(409, 'Hồ sơ đã bổ sung 50 lần; hãy liên hệ phòng CTSV')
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
