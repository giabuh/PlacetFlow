// SPDX-License-Identifier: Apache-2.0
// A department's own file (Liên thông mức 1) as its screens read it: which files the drop zone takes, the state of a
// source in words, and how old its data is.
export const MAX_BYTES = 3 * 1024 * 1024
export const EXCEL_HINT = 'Đây là tệp Excel. Trong Excel chọn Tệp › Lưu thành › CSV UTF-8 (*.csv), rồi thả tệp .csv vào đây.'
const DAY = 86400000

export type TepFileLike = { name?: string; size: number }
export type TepStateBadge = { label: string; tone: 'good' | 'wait' | 'neutral' }

// A sentence when the file cannot be sent, '' when it can.
export function fileProblem(file: TepFileLike | null | undefined): string {
  const name = String(file?.name ?? '')
  if (/\.(xlsx?|xlsm|ods)$/i.test(name)) return EXCEL_HINT
  if (!/\.csv$/i.test(name)) return 'Chỉ nhận tệp .csv.'
  if (file!.size > MAX_BYTES) return 'Tệp lớn hơn 3 MB; hãy tách bớt dòng rồi tải lại.'
  return ''
}

export const STATE: Record<string, TepStateBadge> = {
  'hoat-dong': { label: 'Đang dùng làm căn cứ', tone: 'good' },
  'cho-xac-nhan': { label: 'Chờ trưởng phòng xác nhận', tone: 'wait' },
  'chua-dang-ky': { label: 'Chưa đăng ký', tone: 'neutral' },
}
export const stateOf = (dangKy: string | null | undefined): TepStateBadge => STATE[dangKy as string] ?? STATE['chua-dang-ky']

// Whole days since the data was read; `stale` from the same 30 days the bulletin reminds after.
export function age(docLuc: string | null | undefined, now = Date.now(), days = 30): { days: number; stale: boolean } {
  const d = Math.max(0, Math.floor((now - Date.parse(docLuc as string)) / DAY))
  return { days: d, stale: d >= days }
}

// "+3 · −1 · ~2", the parts that are not zero; a first upload counts only what it added.
export function changeText(v: { them?: number; bot?: number; sua?: number }): string {
  const parts = [v.them && `+${v.them}`, v.bot && `−${v.bot}`, v.sua && `~${v.sua}`].filter(Boolean)
  return parts.join(' · ') || 'không đổi'
}
