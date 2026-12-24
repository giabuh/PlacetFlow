// SPDX-License-Identifier: Apache-2.0
// Uploaded CSV files as sources (Liên thông mức 1 "Tải tệp"): what an upload would change and what refuses it. Pure: rows
// in, counts and sentences out. A row is an array of text in the file's column order.
import { parseConcept, normalize, CONCEPT_LABEL } from './concepts.ts'
import type { CellDiff, ColumnDiff, CsvColumn, RowDiff, SourceRegistrationCheck } from './types.ts'

const clean = (v: unknown): string => String(v ?? '').trim()
// A Vietnamese tax code: 10 digits, or 13 for a branch (0101234567-001).
const taxCodeOk = (v: unknown): boolean => [10, 13].includes(clean(v).replace(/\D/g, '').length)
const NGAY = 'không phải ngày thật (viết 31/12/2026 hoặc 2026-12-31)'
// What the sync would drop (concepts.ts normalize: '' is no usable value), said while the person still has the file.
const LOI: Record<string, (v: unknown) => string | null> = {
  taxCode: (v) => (taxCodeOk(v) ? null : 'phải có 10 hoặc 13 chữ số'),
  phone: (v) => (normalize('phone', v) ? null : 'phải có ít nhất 9 chữ số'),
  email: (v) => (normalize('email', v) ? null : 'không đúng dạng email'),
  bankAccount: (v) => (normalize('bankAccount', v) ? null : 'không có chữ số'),
  purchasedAt: (v) => (normalize('purchasedAt', v) ? null : NGAY),
  expiresAt: (v) => (normalize('expiresAt', v) ? null : NGAY),
}
export const motLoi = (problems: string[]): string => `${problems[0]}${problems.length > 1 ? ` (và ${problems.length - 1} lỗi khác)` : ''}`

// key: the index of the registered key column, or -1 before registration (rows are then compared whole).
export function khacBiet(oldRows: unknown[][], newRows: unknown[][], key = -1): RowDiff {
  const id = (r: unknown[]): string => (key >= 0 ? clean(r[key]) : JSON.stringify(r))
  const before = new Map<string, string>(oldRows.map((r) => [id(r), JSON.stringify(r)]))
  const after = new Map<string, string>(newRows.map((r) => [id(r), JSON.stringify(r)]))
  let them = 0
  let sua = 0
  for (const [k, v] of after) {
    if (!before.has(k)) them++
    else if (before.get(k) !== v) sua++
  }
  return { them, bot: [...before.keys()].filter((k) => !after.has(k)).length, sua }
}

// The cells that differ in the rows both versions have, at most `max`: "Sửa 1 dòng" says nothing without which one.
export function oDoi(columns: Array<Pick<CsvColumn, 'label'>>, oldRows: unknown[][], newRows: unknown[][], key: number, max = 5): CellDiff[] {
  if (key < 0) return []
  const before = new Map(oldRows.map((r) => [clean(r[key]), r]))
  return newRows.flatMap((r) => {
    const old = before.get(clean(r[key]))
    return old ? columns.flatMap((c, i) => (clean(old[i]) === clean(r[i]) ? [] : [{ dong: clean(r[key]), cot: c.label, cu: clean(old[i]), moi: clean(r[i]) }])) : []
  }).slice(0, max)
}

export const cotDoi = (oldNames: string[], newNames: string[]): ColumnDiff => ({
  them: newNames.filter((n) => !oldNames.includes(n)), thieu: oldNames.filter((n) => !newNames.includes(n)) })

// registration: { khoa, khai_niem } of the source, or null before it is registered. Lines count the header as line 1.
export function kiemTep({ columns, rows }: { columns: Array<Pick<CsvColumn, 'name'> & Partial<CsvColumn>>; rows: unknown[][] }, registration: SourceRegistrationCheck | null | undefined): string[] {
  if (!registration) return []
  const names = columns.map((c) => c.name)
  const k = names.indexOf(registration.khoa)
  if (k < 0) return [`Thiếu cột “${registration.khoa}”, là cột để nhận ra từng dòng`]
  const key = columns[k]!.label ?? registration.khoa
  const problems: Array<[number, string]> = []
  const seen = new Map<string, number>()
  rows.forEach((r, i) => {
    const v = clean(r[k])
    if (!v) problems.push([i, `Dòng ${i + 2}: cột “${key}” trống nên không nhận ra được dòng này`])
    else if (seen.has(v)) problems.push([i, `Dòng ${i + 2}: “${v}” ở cột “${key}” đã có ở dòng ${seen.get(v)}`])
    else seen.set(v, i + 2)
  })
  const at: Record<string, number> = {}
  for (const [column, value] of Object.entries(registration.khai_niem ?? {})) {
    const c = names.indexOf(column)
    const concept = parseConcept(value)?.concept
    if (c < 0 || !LOI[concept!]) continue
    at[concept!] = c
    rows.forEach((r, i) => {
      const v = clean(r[c])
      const loi = v && LOI[concept!](v)
      if (loi) problems.push([i, `Dòng ${i + 2}: ${(CONCEPT_LABEL as Record<string, string>)[concept!].toLowerCase()} "${v}" ${loi}`])
    })
  }
  if (at.purchasedAt !== undefined && at.expiresAt !== undefined) {
    rows.forEach((r, i) => {
      const [mua, het] = [normalize('purchasedAt', r[at.purchasedAt]), normalize('expiresAt', r[at.expiresAt])]
      if (mua && het && het < mua) problems.push([i, `Dòng ${i + 2}: ngày hết hạn trước ngày mua`])
    })
  }
  return problems.sort((a, b) => a[0] - b[0]).map(([, text]) => text)
}
