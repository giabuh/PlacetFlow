// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// One mapping from process states to badge tones, so every screen colours the same state the same way.

export const VERDICT_LABEL = { 'hop-le': 'Hợp lệ', 'can-luu-y': 'Cần lưu ý', 'khong-kha-dung': 'AI không khả dụng', 'khong-du-dieu-kien': 'Không đủ điều kiện' }
export const DOCUMENT_LABEL = { 'hop-le': 'Hợp lệ', 'het-han': 'Hết hạn', 'da-thu-hoi': 'Đã thu hồi' }

// How much approving would cost the organization (the knowledge graph's impact level, advisory).
export const IMPACT_LABEL = { thap: 'Thấp', 'trung-binh': 'Trung bình', cao: 'Cao', 'nghiem-trong': 'Nghiêm trọng' }

const VERDICT_TONE = { 'hop-le': 'good', 'can-luu-y': 'wait', 'khong-du-dieu-kien': 'bad' }
const DOCUMENT_TONE = { 'hop-le': 'good', 'het-han': 'wait', 'da-thu-hoi': 'bad', 'khong-xac-minh': 'bad', 'khong-ton-tai': 'bad' }
const IMPACT_TONE = { thap: 'good', 'trung-binh': 'wait', cao: 'bad', 'nghiem-trong': 'bad' }

// The tones of Giao diện V2 (docs/design/DESIGN_SYSTEM.md): blue a step waiting on a person, grey dashed a step the
// system runs by itself, green done or approved, amber a condition or a supplement, red only a refusal, a revocation or an
// error, light grey not reached yet.
export const TONES = ['current', 'system', 'good', 'wait', 'bad', 'neutral']

// kind 'request' takes a request row ({ done, running, status, taskId? }): while it runs, an automated step is grey, the
// requester's own supplement task (taskId) amber, a person's review blue. 'handled' takes an inbox handled row ({ waitingFor });
// 'preflight' a draft check ({ missing, verdict }); 'lookup' whether a linked record was found; 'deploy' an upload preview
// ({ replaces }); 'service' and 'account' a boolean health/enabled flag. The others take the state id.
export function toneOf(kind, value) {
  if (kind === 'request') {
    if (value.done) return value.status === 'Đã duyệt' ? 'good' : 'bad'
    return value.running ? 'system' : value.taskId ? 'wait' : 'current'
  }
  if (kind === 'handled') return value?.waitingFor === 'Đang xử lý tự động' ? 'system' : 'current'
  if (kind === 'preflight') return value?.missing?.length ? 'wait' : toneOf('verdict', value?.verdict)
  if (kind === 'lookup') return value ? 'good' : 'wait'
  if (kind === 'deploy') return value?.replaces ? 'wait' : 'good'
  if (kind === 'service' || kind === 'account') return value ? 'good' : 'bad'
  if (kind === 'impact') return IMPACT_TONE[value] ?? 'neutral'
  return (kind === 'verdict' ? VERDICT_TONE : DOCUMENT_TONE)[value] ?? 'neutral'
}

// The tone of one timeline step ({ state, decision? }, see UiStepper) and, when the timeline's graph is known, its node:
// the issuing step is the system's, a step that may not happen ('maybe') is a condition.
export function stepTone(step, node = null) {
  if (step.state === 'done') return step.decision === 'tu-choi' ? 'bad' : step.decision === 'bo-sung' ? 'wait' : 'good'
  if (step.issue || node?.issue) return 'system'
  return { current: 'current', maybe: 'wait' }[step.state] ?? 'neutral'
}

// The status line of a request row or timeline ({ done, running, status, taskId? }): the outcome, or the BFF's running text,
// as they are; the open step as "Đang chờ bạn: …" when it is the user's own task (taskId), otherwise "Đang chờ …". The flag,
// not the text: the BFF builds that text from the organization's words.
export function requestStatus(r) {
  if (r.done || r.running) return r.status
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
