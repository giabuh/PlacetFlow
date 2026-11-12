// SPDX-License-Identifier: Apache-2.0
// The assistant's prepared actions on the web (the card TheLamGiup.vue): which rows are ticked, what the confirm button says,
// the call it makes, and the two hand-offs to pages (fill an open task's decision; sort the inbox). The server prepared the card
// (hanhDong) and checks everything again when the person confirms; nothing here runs without that press.
import { ref } from 'vue'
import { money } from '../../core/format.js'
import { t, T } from '../../core/terms.js'

// An open task's decision filled by the card: { taskId, decision, comment, troLy, at }. TaskDetail takes it when it shows that task.
export const dien = ref(null)
// The inbox order the card suggested: { ids, at }, or null for the usual order. Only the view changes.
export const sapXep = ref(null)

// chon: { [id]: false } for the rows the person unticked; every other row stays ticked.
export const daChon = (h, chon = {}) => (h?.muc ?? []).filter((m) => chon[m.id] !== false)

// The confirm button's words, recounted when rows are unticked.
export function nhanXacNhan(h, chon = {}) {
  const rows = daChon(h, chon)
  if (h.viec === 'duyet-nhanh') {
    const tong = rows.reduce((s, m) => s + (Number.isFinite(m.soTien) ? m.soTien : 0), 0)
    return `Duyệt ${rows.length} ${t('hoSo')}${tong ? ` (tổng ${money(tong)})` : ''}`
  }
  if (h.viec === 'giao-tam') return `Giao tạm ${rows.length} ${t('hoSo')}`
  return h.xacNhan?.nhan ?? 'Xác nhận'
}

const LY_DO_MIN = 3
const LY_DO_MAX = 500
// A one-press confirmation: the path for api() (without /api), its body, or { loi } when it cannot be sent yet.
export function yeuCau(h, chon = {}, lyDo = '') {
  const x = h.xacNhan
  const ids = daChon(h, chon).map((m) => m.id)
  if (!ids.length) return { loi: `Hãy chọn ít nhất một ${t('hoSo')}.` }
  const reason = String(lyDo ?? '').trim()
  if (x.canLyDo && (reason.length < LY_DO_MIN || reason.length > LY_DO_MAX)) return { loi: `Hãy nêu lý do (${LY_DO_MIN}–${LY_DO_MAX} ký tự).` }
  const body = { ...x.body, ...(x.truongId && { [x.truongId]: ids }), ...(x.canLyDo && { lyDo: reason }) }
  // The black box records that the assistant prepared a decision; other routes take no such mark.
  if (x.url.startsWith('/api/tasks')) body.troLy = h.troLy
  return { path: x.url.replace(/^\/api/, ''), body }
}

// What the person sees once the server answered a one-press confirmation.
export function ketQuaText(h, r) {
  if (h.viec === 'duyet-nhanh') {
    const done = r?.done?.length ?? 0
    const skipped = (r?.skipped ?? []).map((s) => s.message).filter(Boolean)
    return [`Đã duyệt ${done} ${t('hoSo')}.`, skipped.length ? `${skipped.length} ${t('hoSo')} không duyệt: ${skipped.join('; ')}.` : ''].filter(Boolean).join(' ')
  }
  if (h.viec === 'giao-tam') return `Đã giao tạm. ${T('nguoiNhan')} thấy ${t('hoSo')} trong ${T('hopViec')} của họ.`
  return 'Đã xong.'
}

// The inbox in the suggested order: the suggested ids first, in that order, then any other task as it was.
export function theoThuTu(tasks, ids) {
  if (!ids?.length) return tasks
  const at = new Map(ids.map((id, i) => [id, i]))
  return [...tasks].sort((a, b) => (at.get(a.id) ?? Infinity) - (at.get(b.id) ?? Infinity))
}
