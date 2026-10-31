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
