// SPDX-License-Identifier: Apache-2.0
// One mapping from process states to badge tones, so every screen colours the same state the same way.

export const VERDICT_LABEL = { 'hop-le': 'Hợp lệ', 'can-luu-y': 'Cần lưu ý', 'khong-kha-dung': 'AI không khả dụng', 'khong-du-dieu-kien': 'Không đủ điều kiện' }
export const DOCUMENT_LABEL = { 'hop-le': 'Hợp lệ', 'het-han': 'Hết hạn', 'da-thu-hoi': 'Đã thu hồi' }

const VERDICT_TONE = { 'hop-le': 'good', 'can-luu-y': 'wait', 'khong-du-dieu-kien': 'bad' }
const DOCUMENT_TONE = { 'hop-le': 'good', 'het-han': 'wait', 'da-thu-hoi': 'bad' }

// kind 'request' takes a request row ({ done, status }); the others take the state id.
export function toneOf(kind, value) {
  if (kind === 'request') return !value.done ? 'wait' : value.status === 'Đã duyệt' ? 'good' : 'bad'
  return (kind === 'verdict' ? VERDICT_TONE : DOCUMENT_TONE)[value] ?? 'neutral'
}

// The BFF's status of a request: the open step's name, RUNNING while an automated step runs, or the outcome once done.
export const RUNNING = 'Hồ sơ đang được xử lý'
// The status line of a request row or timeline ({ done, status, taskId? }): the outcome or RUNNING as they are, the open
// step as "Đang chờ bạn: …" when it is the user's own task (taskId), otherwise "Đang chờ …".
export function requestStatus(r) {
  if (r.done || r.status === RUNNING) return r.status
  return r.taskId ? `Đang chờ bạn: ${r.status}` : `Đang chờ ${r.status}`
}

// The screening rule's result as a badge: null (no rule ran) shows no card; a failed check needs at least one reason,
// otherwise the screening has not produced a result yet and is never shown as "Không đạt".
export function ruleVerdict(rule) {
  if (!rule) return null
  const reasons = rule.ok ? [] : (rule.reasons ?? []).filter(Boolean)
  if (rule.ok) return { tone: 'good', label: 'Đạt', reasons }
  return reasons.length ? { tone: 'bad', label: 'Không đạt', reasons } : { tone: 'neutral', label: 'Chưa có kết quả', reasons }
}
