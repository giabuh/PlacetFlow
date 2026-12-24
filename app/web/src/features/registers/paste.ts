// SPDX-License-Identifier: Apache-2.0
// A table pasted from Excel on its way to a register: what each column holds, and the text that is sent once it was corrected.
import { cell, controlled, fold, type Definition, type Field, type Pasted, type Team } from '../../../../server/registers/model.ts'
import type { Kept, NewColumn } from './kept.ts'

// Quoted, with tabs between: read back by the server as the same cells.
export const toText = ({ titles, rows }: Pasted): string => [titles, ...rows.map((r) => r.cells)]
  .map((line) => line.map((c) => '"' + c.replaceAll('\t', ' ').replaceAll('"', '""') + '"').join('\t')).join('\n')

export const MAX_COLUMNS = 20
// Types a pasted column can have. A state starts the same for every new row, so its column is added later or in an empty register.
export const PASTED_TYPES = ['text', 'number', 'date', 'team'] as const
const valuesOf = (pasted: Pasted, at: number) => pasted.rows.map((r) => r.cells[at] ?? '').filter(Boolean)
const most = (n: number, of: number) => n * 3 >= of * 2
function guessType(values: string[], teams: Team[]): NewColumn['type'] {
  if (!values.length) return 'text'
  const fits = (type: NewColumn['type']) => values.filter((v) => { try { return cell({ name: '', type, required: true }, v, teams) !== '' } catch { return false } }).length
  // A date or an amount written wrong here and there: the person is shown those cells instead of getting a column of text.
  if (most(fits('date'), values.length)) return 'date'
  // A telephone number or a code that begins with 0 would lose it as a number.
  if (!values.some((v) => /^0\d/.test(v)) && most(fits('number'), values.length)) return 'number'
  return fits('team') === values.length ? 'team' : 'text'
}
export function guess(pasted: Pasted, teams: Team[]): NonNullable<Kept['create']> {
  const used = new Set(['mã', 'mã liên kết', ''])
  const columns = pasted.titles.flatMap((title, at): NewColumn[] => {
    const values = valuesOf(pasted, at)
    if (!title && !values.length) return []
    const base = title.replace(/\s+/g, ' ').slice(0, 55) || 'Cột ' + (at + 1)
    let name = base
    for (let n = 2; used.has(fold(name)); n++) name = base + ' ' + n
    used.add(fold(name))
    return [{ at, name, type: guessType(values, teams), required: false, take: true }]
  })
  // The code names a row: filled everywhere and never twice. One that calls itself a code comes first.
  const single = columns.filter(({ at }) => { const values = valuesOf(pasted, at!); return values.length === pasted.rows.length && new Set(values.map(fold)).size === values.length && values.every((v) => v.length <= 80 && !/[\x00-\x1F]/.test(v)) })
  const calledCode = ({ at }: NewColumn) => /^(mã|ma|số hiệu|ký hiệu|code|id)(\s|$)/i.test(pasted.titles[at!]!)
  // Written twice or left out in a few rows it is still the code, and those rows are shown to be put right.
  const nearly = columns.find((c) => calledCode(c) && most(new Set(valuesOf(pasted, c.at!).map(fold)).size, pasted.rows.length))
  const code = (single.find(calledCode) ?? nearly ?? single[0])?.at ?? null
  columns.filter((c) => c.at !== code).slice(MAX_COLUMNS).forEach((c) => { c.take = false })
  return { name: '', parent: null, code, columns }
}

// The register as the choices stand, and the sheet in its order. places: where each of its columns is in the pasted one, null for the number given to each row.
export function build({ name, parent, code, columns }: NonNullable<Kept['create']>, pasted?: Pasted): { definition: Definition; sheet?: Pasted; places: (number | null)[] } {
  const taken = columns.filter((c) => c.take && (c.at === null || c.at !== code))
  const fields = taken.map((c): Field => ({ name: c.name.trim(), type: c.type, required: c.required || controlled(c) }))
  const filled = taken.filter((c) => c.at !== null)
  const places = [code, ...filled.map((c) => c.at)]
  return { definition: { name: name.trim(), parent, fields }, places,
    ...(pasted && { sheet: { titles: ['Mã', ...filled.map((c) => c.name.trim())], rows: pasted.rows.map((r, i) => ({ row: r.row, cells: places.map((at) => (at === null ? String(i + 1) : r.cells[at] ?? '')) })) } }) }
}
