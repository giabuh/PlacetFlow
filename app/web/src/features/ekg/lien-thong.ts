// SPDX-License-Identifier: Apache-2.0
// The confirmation tasks of the knowledge graph (spec 2) as the task page reads them: which tasks are one, the proposal
// behind one (GET /api/tasks/:id/lien-thong), the values a decision sends, and a column's value shape in words.
import type { ColumnShape, PhieuView, TaskLienThongResponse } from '../../../../server/ekg/types.ts'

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
