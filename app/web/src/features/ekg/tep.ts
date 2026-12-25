// SPDX-License-Identifier: Apache-2.0
// The files a department puts in, as its screens read them: how old the data is, what a new version changes, and what the columns mean in
// one sentence each.
import type { ColumnShapes } from '../../../../server/ekg/types.ts'
import { KEY, type SourceForm } from './ban-do.ts'
import { ago, number } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'
import { plain } from '../../ui/table.ts'

export const MAX_TEXT = 2 * 1024 * 1024
export const TOO_LARGE = 'Tệp có quá nhiều dữ liệu cho một lần. Tối đa 5.000 dòng, 40 cột; hãy tách thành hai tệp.'
const DAY = 86400000

// Whole days since the data was read; `stale` from the same 30 days the bulletin reminds after.
export function age(docLuc: string | null | undefined, now = Date.now(), days = 30): { days: number; stale: boolean } {
  const d = Math.max(0, Math.floor((now - Date.parse(docLuc as string)) / DAY))
  return { days: d, stale: d >= days }
}

// Inside a line: "cập nhật hôm qua".
export const readAgo = (at: string): string => ago(at).replace(/^\p{Lu}/u, (c) => c.toLowerCase())

export function changeText(v: { them?: number; bot?: number; sua?: number }): string {
  const parts = [v.them && `thêm ${number(v.them, 0)}`, v.sua && `sửa ${number(v.sua, 0)}`, v.bot && `bớt ${number(v.bot, 0)}`].filter(Boolean).join(', ')
  return parts ? `${parts[0]!.toUpperCase()}${parts.slice(1)} dòng` : 'Không đổi dòng nào'
}

// The server counts the lines it was sent; the person looks at the rows of their own file.
export const inFile = (problem: string, rows: number[]): string => problem.replace(/([Dd]òng) (\d+)/g, (all, word, n) => (rows[Number(n) - 1] ? `${word} ${rows[Number(n) - 1]}` : all))

// "“G1”, Số lượng: 1.250 → 1.205": which cell a new version changes.
export const cellText = (d: { dong: string; cot: string; cu: string; moi: string }): string => `“${d.dong}”, ${d.cot}: ${d.cu || 'trống'} → ${d.moi || 'trống'}`

// Two values of each column, so a person recognises it without reading about its shape.
export const examplesOf = (columns: Column[], rows: string[][]): Record<string, string[]> =>
  Object.fromEntries(columns.map((c, i) => [c.name, [...new Set(rows.map((r) => (r[i] ?? '').trim()).filter(Boolean))].slice(0, 2)]))

export type Column = { name: string; label: string }
export type Concepts = Record<string, { label: string; concepts: Array<{ value: string; label: string }> }>
// "Mỗi dòng là một nhà cung cấp": the proposal as the person reads it before they agree.
export function meaningOf(form: SourceForm, columns: Column[], concepts: Concepts): { line: string; by: string; used: string[]; unused: string[] } {
  const kind = concepts[form.thuc_the]
  const label = (name: string) => columns.find((c) => c.name === name)?.label ?? name
  return {
    line: kind ? `Mỗi dòng là một ${kind.label.toLowerCase()}.` : '',
    by: form[KEY] ? `Nhận ra từng dòng bằng cột “${label(form[KEY])}”.` : '',
    used: columns.flatMap((c) => { const said = kind?.concepts.find((x) => x.value === form.khai_niem[c.name]); return !said ? [] : [plain(c.label) === plain(said.label) ? c.label : `“${c.label}” là ${said.label.toLowerCase()}`] }),
    unused: columns.filter((c) => !form.khai_niem[c.name] && c.name !== form[KEY]).map((c) => c.label),
  }
}
// What the data is used for today, in sentences: only what the rules of the server do with a file of a unit (resolve.ts, impact.ts). Its
// records are kept from everybody (ca_nhan), so no list, no difference between units and no warning about an asset comes from it.
// meanings: "Vendor.taxCode", ... Empty: nothing reads it but this page.
// compared: a source of the unit's own software, whose values are held against those of other units (quality.ts).
export function usesOf(meanings: string[], compared = false): string[] {
  const has = (...m: string[]) => m.some((x) => meanings.includes(x))
  const contact = (kind: string) => has(`${kind}.phone`, `${kind}.email`, `${kind}.bankAccount`)
  const same = 'trùng số điện thoại, email hoặc số tài khoản với một người'
  return [
    compared && has('Vendor.taxCode', 'Vendor.bankAccount') && `So với danh sách nhà cung cấp của ${t('phongBan')} khác. Chỗ ghi khác nhau hiện ở Dữ liệu của phòng để hỏi lại.`,
    has('Vendor.taxCode') && has('Vendor.name') && `Khi ${t('deNghi')} ghi mã số thuế có trong dữ liệu này, ${t('nguoiDuyet')} thấy tên nhà cung cấp.`,
    has('Vendor.taxCode') && contact('Vendor') && `${T('nguoiDuyet')} được cảnh báo khi nhà cung cấp trong dữ liệu này ${same} của tổ chức.`,
    contact('Person') && `${T('nguoiDuyet')} được cảnh báo khi nhà cung cấp ${same} trong dữ liệu này.`,
    has('Category.code') && has('Category.name') && 'Trợ lý và phần tra cứu gọi tên loại chi theo dữ liệu này.',
  ].filter(Boolean) as string[]
}
export type { ColumnShapes }
