// SPDX-License-Identifier: Apache-2.0
// The asker's waiting tasks for the assistant (spec .ke-hoach/2026-11-10-tro-ly-hoi-thoai-thiet-ke.md), read as the asker through
// get(path) → JSON or null. The order is computed here, so the model only repeats it.
import { vnd } from '../ekg/format.js'
import { OVERDUE_HOURS } from '../insights/operations.js'

const MAX = 8
const VERDICT = { 'hop-le': 'Hợp lệ', 'can-luu-y': 'Cần lưu ý', 'khong-du-dieu-kien': 'Không đủ điều kiện', 'khong-kha-dung': 'AI không khả dụng' }
const LEVEL = { thap: 'Thấp', 'trung-binh': 'Trung bình', cao: 'Cao', 'nghiem-trong': 'Nghiêm trọng' }
const HIGH = new Set(['cao', 'nghiem-trong'])

export async function docViecCho(get, { now = Date.now, cho = false } = {}) {
  const list = await get('/api/tasks')
  if (!Array.isArray(list)) return null
  const tasks = list.slice(0, MAX)
  const impacts = await Promise.all(tasks.map((t) => Promise.resolve(get(`/api/tasks/${encodeURIComponent(t.id)}/impact?gon=1`)).catch(() => null)))
  const rows = tasks.map((t, i) => {
    const hours = (now() - Date.parse(t.createTime)) / 36e5
    const b = impacts[i]?.budget
    const over = Number.isFinite(b?.remaining) && b.remaining < 0 ? -b.remaining : 0
    return { t, b, over, hours, days: Math.floor(hours / 24), high: HIGH.has(t.impactLevel),
      quick: t.aiVerdict === 'hop-le' && (!t.impactLevel || t.impactLevel === 'thap') && !over }
  })
  // Look closely first (over budget or high impact), then the longest waiting, last those quick to approve.
  const group = (r) => (r.over || r.high ? 0 : r.quick ? 2 : 1)
  const ordered = [...rows].sort((x, y) => group(x) - group(y) || y.hours - x.hours)
  const why = (r) => (r.over ? `xem kỹ, vượt ngân sách ${vnd(r.over)}` : r.high ? 'xem kỹ, tác động Cao'
    : r.quick ? 'AI đánh giá Hợp lệ, tác động Thấp, duyệt nhanh được' : `đã chờ ${r.days} ngày`)
  const facts = [
    { key: 'viec-cho:tong', id: 'viec-cho:tong', kind: 'TongHop', loai: 'Việc đang chờ', ten: 'Hộp việc của bạn', chiTiet: [`Số việc: ${list.length}`,
      `Chờ quá ${OVERDUE_HOURS / 24} ngày: ${rows.filter((r) => r.hours > OVERDUE_HOURS).length}`, `AI đánh giá Hợp lệ: ${rows.filter((r) => r.t.aiVerdict === 'hop-le').length}`,
      `Tác động Cao: ${rows.filter((r) => r.high).length}`] },
    { key: 'viec-cho:thu-tu', id: 'viec-cho:thu-tu', kind: 'TongHop', loai: 'Việc đang chờ', ten: 'Thứ tự gợi ý', chiTiet: ordered.map((r, i) => `${i + 1}. ${r.t.title}: ${why(r)}`) },
    ...ordered.map((r) => ({ key: `Task:${r.t.id}`, id: `Task:${r.t.id}`, kind: 'Task', loai: 'Việc đang chờ', ten: r.t.title ?? r.t.name, href: `#/viec/${r.t.id}`,
      ...(cho && { cho: `viec-${r.t.id}` }),
      chiTiet: [`Quy trình: ${r.t.process}`, `Bước: ${r.t.name}`, `Đã chờ: ${r.days} ngày`, r.t.aiVerdict && `AI: ${VERDICT[r.t.aiVerdict] ?? r.t.aiVerdict}`,
        r.t.impactLevel && `Tác động: ${LEVEL[r.t.impactLevel] ?? r.t.impactLevel}`, Number.isFinite(r.b?.amount) && `Số tiền: ${vnd(r.b.amount)}`,
        r.over ? `Vượt ngân sách: ${vnd(r.over)}` : Number.isFinite(r.b?.remaining) && `Còn lại sau khi duyệt: ${vnd(r.b.remaining)}`].filter(Boolean) })),
  ]
  return { facts, viec: ordered.map((r) => ({ id: r.t.id, title: r.t.title ?? r.t.name })),
    thuTu: ordered.map((r) => ({ id: r.t.id, title: r.t.title ?? r.t.name, lyDo: why(r), nhom: ['xem-ky', 'cho-lau', 'nhanh'][group(r)] })) }
}
