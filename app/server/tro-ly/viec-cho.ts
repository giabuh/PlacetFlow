// SPDX-License-Identifier: Apache-2.0
// The asker's waiting tasks for the assistant (spec .ke-hoach/2026-11-10-tro-ly-hoi-thoai-thiet-ke.md), read as the asker through
// get(path) → JSON or null. The order is computed here, so the model only repeats it.
import { vnd } from '../ekg/format.ts'
import { OVERDUE_HOURS } from '../insights/operations.ts'
import { isReview } from '../requests/instances.ts'
import { isSystemProcess } from '../workflow/system.ts'
import type { AppReader, DuyetNhanhDanhGia, ImpactData, PageFact, TaskDetail, TaskSummary, ViecChoResult, ViecChoThuTu } from './types.ts'

const MAX = 8
const VERDICT: Record<string, string> = { 'hop-le': 'Hợp lệ', 'can-luu-y': 'Cần lưu ý', 'khong-du-dieu-kien': 'Không đủ điều kiện', 'khong-kha-dung': 'AI không khả dụng' }
const LEVEL: Record<string, string> = { thap: 'Thấp', 'trung-binh': 'Trung bình', cao: 'Cao', 'nghiem-trong': 'Nghiêm trọng' }
const HIGH = new Set(['cao', 'nghiem-trong'])

// Single source of truth for quick-approval eligibility shared by viec-cho.ts, chuan-bi.ts, and duong-tat.ts.
// Mirrors POST /api/tasks/batch (review step, non-system, AI 'hop-le', impact not failed and below Cao) plus budget remaining >= 0 when known.
export function danhGiaDuyetNhanh(t: Partial<TaskSummary> | null | undefined, { review, budget }: { review?: boolean | null; budget?: { remaining?: number | null } | null } = {}): DuyetNhanhDanhGia {
  if (isSystemProcess(t?.processKey)) {
    return { ok: false, lyDo: `Việc "${t!.name}" là xác nhận liên thông, hãy mở hồ sơ để xử lý`, nhomLyDo: 'là xác nhận liên thông, hãy mở hồ sơ để xử lý' }
  }
  if (t?.processKey === 'duyet-truyen-thong') {
    return { ok: false, lyDo: 'Bài truyền thông cần mở xem trước trước khi duyệt', nhomLyDo: 'bài truyền thông cần mở xem trước trước khi duyệt' }
  }
  if (review === false) {
    return { ok: false, lyDo: `Bước "${t!.name}" không phải bước duyệt, hãy mở hồ sơ để xử lý`, nhomLyDo: 'không phải bước duyệt, hãy mở hồ sơ để xử lý' }
  }
  if (review !== true) {
    return { ok: false, lyDo: 'Chưa xác nhận được bước duyệt, hãy mở hồ sơ để kiểm tra', nhomLyDo: 'chưa xác nhận được bước duyệt, hãy mở hồ sơ để kiểm tra' }
  }
  if (t?.impactFailed) {
    return { ok: false, lyDo: 'Chưa tính được tác động, hãy xem riêng', nhomLyDo: 'chưa tính được tác động, hãy mở xem riêng' }
  }
  const over = Number.isFinite(budget?.remaining) && budget!.remaining! < 0 ? -budget!.remaining! : 0
  if (over) {
    return { ok: false, lyDo: `Vượt ngân sách ${vnd(over)}, hãy xem riêng`, nhomLyDo: 'vượt ngân sách' }
  }
  if (HIGH.has(t?.impactLevel!)) {
    const label = LEVEL[t!.impactLevel!] ?? t!.impactLevel
    return { ok: false, lyDo: `Tác động ${label}, hãy xem riêng`, nhomLyDo: `tác động ${label}` }
  }
  if (t?.aiVerdict !== 'hop-le') {
    return { ok: false, lyDo: 'AI chưa đánh giá Hợp lệ', nhomLyDo: 'AI chưa đánh giá Hợp lệ' }
  }
  return { ok: true, lyDo: null, nhomLyDo: null }
}

// Determines whether a waiting task is a review step using the same isReview(form) logic as POST /api/tasks/batch.
// Reuses form properties or precomputed `review` from GET /api/tasks; only reads /api/tasks/:id when missing and requested.
// Returns true (confirmed review), false (confirmed non-review), or null (missing data -> fail closed).
export async function reviewStatusOf(t: Partial<TaskSummary> | null | undefined, get?: AppReader, { readDetail = true }: { readDetail?: boolean } = {}): Promise<boolean | null> {
  if (Array.isArray(t?.form)) return isReview(t.form)
  if (typeof t?.review === 'boolean') return t.review
  if (!readDetail || !t?.id || typeof get !== 'function') return null
  const detail = await Promise.resolve(get(`/api/tasks/${encodeURIComponent(t.id)}`)).catch(() => null) as TaskDetail | null
  return Array.isArray(detail?.form) ? isReview(detail.form) : null
}

type TaskRow = {
  t: TaskSummary
  b: ImpactData['budget']
  over: number
  hours: number
  days: number
  high: boolean
  review: boolean | null
  dg: DuyetNhanhDanhGia
  quick: boolean
}

export async function docViecCho(get: AppReader, { now = Date.now, cho = false }: { now?: () => number; cho?: boolean } = {}): Promise<ViecChoResult | null> {
  const list = await get('/api/tasks') as TaskSummary[] | null
  if (!Array.isArray(list)) return null
  const tasks = list.slice(0, MAX)
  const reviews = await Promise.all(tasks.map(async (t) => {
    const known = await reviewStatusOf(t, get, { readDetail: false })
    if (known !== null) return known
    const maybeQuick = !t.impactFailed && t.aiVerdict === 'hop-le' && !HIGH.has(t.impactLevel!)
    return maybeQuick ? reviewStatusOf(t, get, { readDetail: true }) : null
  }))
  const impacts = await Promise.all(tasks.map((t, i) => (reviews[i] === false || t.impactFailed
    ? null
    : Promise.resolve(get(`/api/tasks/${encodeURIComponent(t.id)}/impact?gon=1`)).catch(() => null)))) as Array<ImpactData | null>
  const rows: TaskRow[] = tasks.map((t, i) => {
    const hours = (now() - Date.parse(t.createTime)) / 36e5
    const b = impacts[i]?.budget
    const over = Number.isFinite(b?.remaining) && b!.remaining < 0 ? -b!.remaining : 0
    const review = reviews[i]
    const dg = danhGiaDuyetNhanh(t, { review, budget: b })
    return { t, b, over, hours, days: Math.floor(hours / 24), high: HIGH.has(t.impactLevel!), review, dg, quick: dg.ok }
  })
  // Look closely first (over budget or high impact), then the longest waiting, last those quick to approve.
  const group = (r: TaskRow): number => (r.over || r.high ? 0 : r.quick ? 2 : 1)
  const ordered = [...rows].sort((x, y) => group(x) - group(y) || y.hours - x.hours)
  const quickWhy = (r: TaskRow): string => ['AI đánh giá Hợp lệ', r.t.impactLevel && `tác động ${LEVEL[r.t.impactLevel] ?? r.t.impactLevel}`, 'duyệt nhanh được'].filter(Boolean).join(', ')
  const why = (r: TaskRow): string => (r.review === false ? `không phải bước duyệt (${r.t.name}), hãy mở hồ sơ để xử lý`
    : r.review === null ? 'chưa xác nhận được bước duyệt, hãy mở hồ sơ để kiểm tra'
      : r.t.impactFailed ? 'chưa tính được tác động, hãy mở xem riêng'
        : r.over ? `xem kỹ, vượt ngân sách ${vnd(r.over)}`
          : r.high ? `xem kỹ, tác động ${LEVEL[r.t.impactLevel!] ?? r.t.impactLevel}`
            : r.quick ? quickWhy(r) : `đã chờ ${r.days} ngày`)
  const facts: PageFact[] = [
    { key: 'viec-cho:tong', id: 'viec-cho:tong', kind: 'TongHop', loai: 'Việc đang chờ', ten: 'Hộp việc của bạn', chiTiet: [`Số việc: ${list.length}`,
      `Chờ quá ${OVERDUE_HOURS / 24} ngày: ${rows.filter((r) => r.hours > OVERDUE_HOURS).length}`,
      `AI đánh giá Hợp lệ: ${rows.filter((r) => r.review === true && r.t.aiVerdict === 'hop-le').length}`,
      `Tác động Cao: ${rows.filter((r) => r.high).length}`] },
    { key: 'viec-cho:thu-tu', id: 'viec-cho:thu-tu', kind: 'TongHop', loai: 'Việc đang chờ', ten: 'Thứ tự gợi ý', chiTiet: ordered.map((r, i) => `${i + 1}. ${r.t.title}: ${why(r)}`) },
    ...ordered.map((r): PageFact => ({ key: `Task:${r.t.id}`, id: `Task:${r.t.id}`, kind: 'Task', loai: 'Việc đang chờ', ten: r.t.title ?? r.t.name, href: `#/viec/${r.t.id}`,
      ...(cho && { cho: `viec-${r.t.id}` }),
      duyetNhanh: { du: r.dg.ok, lyDo: r.dg.nhomLyDo },
      chiTiet: [`Quy trình: ${r.t.process}`, `Bước: ${r.t.name}`, `Bước duyệt: ${r.review === true ? 'Có' : r.review === false ? 'Không' : 'Chưa xác nhận'}`,
        `Đã chờ: ${r.days} ngày`, r.review !== false && r.t.aiVerdict && `AI: ${VERDICT[r.t.aiVerdict] ?? r.t.aiVerdict}`,
        r.t.impactFailed ? 'Tác động: Chưa tính được' : r.t.impactLevel && `Tác động: ${LEVEL[r.t.impactLevel] ?? r.t.impactLevel}`,
        Number.isFinite(r.b?.amount) && `Số tiền: ${vnd(r.b!.amount)}`,
        r.over ? `Vượt ngân sách: ${vnd(r.over)}` : Number.isFinite(r.b?.remaining) && `Còn lại sau khi duyệt: ${vnd(r.b!.remaining)}`,
        `Duyệt nhanh: ${r.dg.ok ? 'Có' : `Không (${r.dg.nhomLyDo})`}`].filter(Boolean) as string[] })),
  ]
  return { facts, viec: ordered.map((r) => ({ id: r.t.id, title: r.t.title ?? r.t.name })),
    thuTu: ordered.map((r) => ({ id: r.t.id, title: r.t.title ?? r.t.name, lyDo: why(r), nhom: ['xem-ky', 'cho-lau', 'nhanh'][group(r)] as ViecChoThuTu['nhom'] })) }
}
