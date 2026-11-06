// SPDX-License-Identifier: Apache-2.0
// The confirmation tasks of the knowledge graph (spec 2) as the task page reads them: which tasks are one, the proposal
// behind one (GET /api/tasks/:id/lien-thong), the values a decision sends, and a column's value shape in words.
export const LIEN_THONG = 'xac-nhan-lien-thong'
export const KIND_TITLE = { nguon: 'Nguồn cần xác nhận', gop: 'Nhà cung cấp có thể là', 'xung-dot': 'Dữ liệu lệch giữa các bên' }
export const isLienThong = (task) => task?.processKey === LIEN_THONG
// The vendor picked on a confirmation task goes with "dong-y" only; any other decision sends none.
export const decisionValues = (values, isConfirmation) => (isConfirmation && values.decision !== 'dong-y' ? { ...values, ungVien: undefined } : values)
const pct = (x) => `${Math.round((x ?? 0) * 100)}%`

export async function fetchProposal(get, task) {
  try {
    return { proposal: await get(`/tasks/${encodeURIComponent(task.id)}/lien-thong`), error: '' }
  } catch (e) {
    return { proposal: null, error: e.message || 'Chưa tải được nội dung cần xác nhận' }
  }
}

// Counts and booleans only (server/ekg/mapping.js shapesOf), never a value.
export function shapeText(s) {
  if (!s) return ''
  if (s.empty === 1) return 'Toàn bộ trống'
  const parts = []
  if (s.empty > 0) parts.push(`${pct(s.empty)} trống`)
  if (s.digits) parts.push(s.digits.min === s.digits.max ? `${s.digits.min} chữ số` : `${s.digits.min}–${s.digits.max} chữ số`)
  if (s.email) parts.push('dạng email')
  if (s.date) parts.push('dạng ngày')
  if (s.accents) parts.push('chữ có dấu')
  parts.push(`${pct(s.distinct)} giá trị khác nhau`)
  return parts.join(' · ')
}
