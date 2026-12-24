// SPDX-License-Identifier: Apache-2.0
// The files a department puts in, as its screens read them: how old the data is, what a new version changes, and what the columns mean in
// one sentence each.
import type { ColumnShapes } from '../../../../server/ekg/types.ts'
import { KEY, type SourceForm } from './ban-do.ts'
import { number } from '../../core/format.ts'
import { plain } from '../../ui/table.ts'

export const MAX_TEXT = 2 * 1024 * 1024
export const TOO_LARGE = 'Tệp có quá nhiều dữ liệu cho một lần. Tối đa 5.000 dòng, 40 cột; hãy tách thành hai tệp.'
const DAY = 86400000

// Whole days since the data was read; `stale` from the same 30 days the bulletin reminds after.
export function age(docLuc: string | null | undefined, now = Date.now(), days = 30): { days: number; stale: boolean } {
  const d = Math.max(0, Math.floor((now - Date.parse(docLuc as string)) / DAY))
  return { days: d, stale: d >= days }
}

export function changeText(v: { them?: number; bot?: number; sua?: number }): string {
  const parts = [v.them && `thêm ${number(v.them, 0)}`, v.sua && `sửa ${number(v.sua, 0)}`, v.bot && `bớt ${number(v.bot, 0)}`].filter(Boolean).join(', ')
  return parts ? `${parts[0]!.toUpperCase()}${parts.slice(1)} dòng` : 'Không đổi dòng nào'
}

// The server counts the lines it was sent; the person looks at the rows of their own file.
export const inFile = (problem: string, rows: number[]): string => problem.replace(/([Dd]òng) (\d+)/g, (all, word, n) => (rows[Number(n) - 1] ? `${word} ${rows[Number(n) - 1]}` : all))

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
export type { ColumnShapes }
