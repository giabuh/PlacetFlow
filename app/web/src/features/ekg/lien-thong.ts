// SPDX-License-Identifier: Apache-2.0
// The confirmation tasks of the knowledge graph (spec 2) as the task page reads them: which tasks are one, the proposal
// behind one (GET /api/tasks/:id/lien-thong), the values a decision sends, and a column's value shape in words.
import type { ColumnShape, PhieuView, SourceWay, TaskLienThongResponse } from '../../../../server/ekg/types.ts'
import { date, dateTime } from '../../core/format.ts'
import { T } from '../../core/terms.ts'

export const LIEN_THONG = 'xac-nhan-lien-thong'
export const KIND_TITLE: Record<string, string> = { nguon: 'Dữ liệu mới chờ xác nhận', gop: 'Nhà cung cấp ghi tay này là ai?', 'xung-dot': 'Hai phòng ghi khác nhau', phieu: 'Yêu cầu sửa dữ liệu' }
export const isLienThong = (task: { processKey?: string | null } | null | undefined): boolean => task?.processKey === LIEN_THONG
// A value picked or typed on a confirmation task goes only with the decisions that read it (server/ekg/lien-thong.ts check):
// the vendor with "dong-y", the right value with "da-sua", the reason with "chap-nhan" and "tu-choi".
const GOES_WITH: Record<string, string[]> = { ungVien: ['dong-y'], giaTriDung: ['da-sua'], lyDo: ['chap-nhan', 'tu-choi'] }
export const decisionValues = <T extends Record<string, unknown>>(values: T, isConfirmation: boolean): T => (isConfirmation
  ? { ...values, ...Object.fromEntries(Object.entries(GOES_WITH).filter(([k, decisions]) => k in values && !decisions.includes(values.decision as string)).map(([k]) => [k, undefined])) }
  : values)
const pct = (x: number | null | undefined): string => `${Math.round((x ?? 0) * 100)}%`

export async function fetchProposal<T = TaskLienThongResponse>(get: (path: string) => Promise<T>, task: { id: string }): Promise<{ proposal: T | null; error: string }> {
  try {
    return { proposal: await get(`/tasks/${encodeURIComponent(task.id)}/lien-thong`), error: '' }
  } catch (e) {
    return { proposal: null, error: (e as Error).message || 'Chưa tải được nội dung cần xác nhận' }
  }
}

// Who corrects a value, said before the press, in the answer and on the task that follows (D75). Only what the product sends to the software
// of a unit settles by itself; an unknown way is corrected by a person, which is never a false promise.
export type Place = { muc?: string | null; nguon?: string; phongBan?: string; them?: boolean }
export const placeOf = (p: Pick<PhieuView, 'muc' | 'nguon' | 'phongBan' | 'thaoTac'>): Place => ({ muc: p.muc, nguon: p.nguon, phongBan: p.phongBan, them: p.thaoTac === 'them' })
export const byHand = (p: Place): string => `${p.them ? 'thêm' : 'sửa'} ${p.muc === 'tep' ? `trong tệp “${p.nguon}”, rồi tải bản mới lên` : `ở “${p.nguon}” trong phần mềm của ${p.phongBan}`}`
export function correction(p: Place): { before: string; press: string; said: { title: string; message: string } } {
  if (p.muc === 'ghi') {
    const itself = `PlacetFlow gửi giá trị mới sang phần mềm của ${p.phongBan}. Việc này tự xong khi đọc lại thấy giá trị mới.`
    return { before: itself, press: `Đồng ý ${p.them ? 'thêm' : 'sửa'}`, said: { title: 'Đã đồng ý', message: itself } }
  }
  return { before: `PlacetFlow không tự ${p.them ? 'thêm' : 'sửa'} được. Đồng ý xong, bạn ${byHand(p)}. Bạn sẽ thấy việc này ở ${T('hopViec')}.`, press: `Đồng ý, tôi sẽ ${p.them ? 'thêm' : 'sửa'}`,
    said: { title: 'Đã đồng ý, dữ liệu chưa đổi', message: `Bạn cần tự ${byHand(p)}. Việc này sẽ hiện ở ${T('hopViec')} sau ít phút.` } }
}
// The same on the page of the step: the answer that agrees, by its id, for a conflict with a department to follow and for a change ticket.
type Asked = { loai?: string; master?: { department: string } | null; deviating?: { view: string } | null; members?: { view: string; label?: string; department: string; muc?: string }[]; phieu?: PhieuView | null }
export function agreeing(p: Asked | null | undefined): { id: string; fix: ReturnType<typeof correction> } | null {
  if (p?.loai === 'phieu' && p.phieu) return { id: 'ap-dung', fix: correction(placeOf(p.phieu)) }
  const ours = p?.loai === 'xung-dot' && p.master ? p.members?.find((m) => m.view === p.deviating?.view) : undefined
  return ours ? { id: 'da-sua', fix: correction({ muc: ours.muc, nguon: ours.label, phongBan: ours.department }) } : null
}

// Where a value was read and when. Neither the files nor the software of a unit tell who wrote it, so the page says that, and how a careful
// person finds out: never from the paper that asks for the change.
export function readFrom(m: { label?: string; muc?: string; docLuc?: SourceWay['docLuc'] }): string {
  const name = m.label ? ` “${m.label}”` : ''
  if (m.muc === 'tep') return `Tệp${name}, ${m.docLuc ? `tải lên ${date(m.docLuc)}` : 'không rõ tải lên ngày nào'}`
  return `${m.label ? `Danh sách${name}` : 'Phần mềm của phòng'}, ${m.docLuc ? `đọc lúc ${dateTime(m.docLuc)}` : 'không rõ đọc lúc nào'}`
}
const ASK: Record<string, string> = {
  bankAccount: 'Chưa chắc số nào đúng thì gọi nhà cung cấp theo số điện thoại trên hợp đồng đã ký. Đừng gọi số ghi trong thư báo đổi tài khoản.',
  taxCode: 'Chưa chắc mã nào đúng thì xem lại hợp đồng hoặc hóa đơn của nhà cung cấp.',
}
export const doubts = (p: { concept?: string; master?: { department: string } | null }): string[] => [
  `Không rõ ai đã ghi các giá trị này và ghi ngày nào.${p.master ? ` ${p.master.department} là nơi tổ chức lấy làm chuẩn, chưa phải là đã kiểm tra.` : ''}`,
  ASK[p.concept ?? ''] ?? '',
].filter(Boolean)

// What a change ticket asks for, one line per field.
export const changeLines = (p: Pick<PhieuView, 'thaoTac' | 'truong'>): string[] => p.truong.map((f) => (p.thaoTac === 'sua' && f.cu != null ? `${f.nhan}: ${f.cu} → ${f.moi}` : `${f.nhan}: ${f.moi}`))

// Counts and booleans only (server/ekg/mapping.ts shapesOf), never a value.
export function shapeText(s: ColumnShape | null | undefined): string {
  if (!s) return ''
  if (s.empty === 1) return 'Toàn bộ trống'
  const parts: string[] = []
  if (s.empty > 0) parts.push(`${pct(s.empty)} trống`)
  if (s.digits) parts.push(s.digits.min === s.digits.max ? `${s.digits.min} chữ số` : `${s.digits.min}–${s.digits.max} chữ số`)
  if (s.email) parts.push('dạng email')
  if (s.date) parts.push('dạng ngày')
  if (s.accents) parts.push('chữ có dấu')
  parts.push(`${pct(s.distinct)} giá trị khác nhau`)
  return parts.join(' · ')
}
