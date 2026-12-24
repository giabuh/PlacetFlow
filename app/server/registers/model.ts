// SPDX-License-Identifier: Apache-2.0
import type { TemplateSnapshot } from './upgrade.ts'
import type { RegisterTemplate } from '../studio/resource.ts'
import { HttpError } from '../errors.ts'
import { showDay, typedDay } from '../workflow/day.ts'
import { BAD_NUMBER, readNumber, showNumber } from '../workflow/number.ts'

export const types = { text: 'Chữ', number: 'Số', date: 'Ngày', team: 'Nhóm phụ trách', status: 'Trạng thái (chỉ chủ sổ đổi được)', lifecycle: 'Đang dùng / Ngừng dùng (chủ sổ duyệt)' }
// A column keeps its place for good: rows, reminders and workflows name it by that. So one nobody wants any more is hidden, not removed.
export type Field = { name: string; type: keyof typeof types; required: boolean; hidden?: boolean }
// A group of people. A cell of a team column stores the id and shows the name.
export type Team = { id: string; name: string }
// A unit of the organization. head: the group of whoever heads it.
export type Unit = { id: string; name: string; head: string | null }
// Everybody in one unit, wherever a group is named. The code of a group has no colon.
export const UNIT = 'don-vi:'
export const unitTeam = ({ id, name }: Pick<Unit, 'id' | 'name'>): Team => ({ id: UNIT + id, name: 'Mọi người trong ' + name })
export type Definition = { name: string; fields: Field[]; parent: string | null }
export type Book = Definition & { previous_template?:TemplateSnapshot|null; template?:RegisterTemplate | null; id: string; owner: string; revision: number; reader: string | null; editor: string | null; unit?: string | null; unit_edit?: boolean; retired_at?: string | null }
export type Summary = Omit<Book, 'previous_template' | 'template' | 'owner' | 'reader' | 'editor' | 'unit' | 'unit_edit' | 'retired_at'> & { manage: boolean; edit: boolean; retired?: boolean; size?: number }
export type Entry = { retirement_reason?: string | null; id: string; code: string; fields: (string | number)[]; linked: string | null }
// units: those a register can be opened to by the one who keeps it. head: they keep it as the head of a unit.
export type Sheet = Summary & { canRestore?:boolean; template?:RegisterTemplate; rows: Entry[]; links: { id: string; code: string }[]; teams?: Team[]; reader?: string | null; editor?: string | null; unit?: string | null; unit_edit?: boolean; units?: Unit[]; head?: boolean }
// heads: the units this person heads, unit: the one they are in; only asked for when it matters (service.ts asReader).
export type Actor = { id: string; username?: string; roles: string[]; heads?: Unit[]; unit?: string | null }
type DraftRow = Omit<Entry, 'id'>
// titles: the header line of the sheet. columns: for each name of headers(), the place of its column there, null when it is not found.
// ignored: the places nothing is read from. rows is empty while a required column is not found. hints: read, but perhaps not as it was meant.
// cells: the errors that belong to one cell, by its place in the sheet.
export type PreviewRow = { row: number; data: DraftRow; errors: string[]; cells?: Record<number, string>; hints?: string[] }
export type Preview = { titles: string[]; columns: (number | null)[]; ignored: number[]; rows: PreviewRow[] }
export type Pasted = { titles: string[]; rows: { row: number; cells: string[] }[] }
export const lifecycle = { active: 'Đang sử dụng', pending: 'Chờ duyệt ngừng sử dụng', retired: 'Đã ngừng sử dụng' } as const
export const controlled = (field: Field) => field.type === 'status' || field.type === 'lifecycle'
export const statusOptions = ['Chờ xử lý', 'Đã xác nhận', 'Cần bổ sung']
const initial = (field: Field) => field.type === 'lifecycle' ? lifecycle.active : statusOptions[0]
export const fail = (message: string): never => { throw new HttpError(400, message) }
const clean = (s: unknown, max: number) => {
  if (typeof s !== 'string' || !s.trim() || s.trim().length > max || /[\x00-\x1F]/.test(s)) return fail('Kiểm tra lại tên sổ và tên các cột.')
  return s.trim().normalize('NFC')
}
const BAD_CODE = 'Mã cần từ 1 đến 80 ký tự trên một dòng'
const goodCode = (code: string) => !!code && code.length <= 80 && !/[\x00-\x1F]/.test(code)
export const newCode = (raw: unknown) => { const code = typeof raw === 'string' ? raw.trim().normalize('NFC') : ''; return goodCode(code) ? code : fail(BAD_CODE) }
export const fold = (s: string) => s.normalize('NFC').trim().toLowerCase()
// Without marks: Số lượng and so luong are one name to a person.
export const bare = (s: string) => fold(s).normalize('NFD').replace(/\p{M}/gu, '').replaceAll('đ', 'd')
const typedIn = (b: Definition) => b.fields.filter(f => !controlled(f) && !f.hidden)
export const headers = (b: Definition) => ['Mã', ...(b.parent ? ['Mã liên kết'] : []), ...typedIn(b).map(f => f.name)]
// By place in headers().
export const requiredHeaders = (b: Definition) => [true, ...(b.parent ? [true] : []), ...typedIn(b).map(f => f.required)]
export const usesTeams = (b: Pick<Definition, 'fields'>) => b.fields.some(f => f.type === 'team')
// What stands in brackets at the end of a group's name is a note for administrators. It stays when two groups differ only there.
export function teamsOf(roles: { ma: string; ten?: string | null }[]): Team[] {
  const short = roles.map(r => (r.ten || r.ma).replace(/\s*\([^()]*\)$/, ''))
  return roles.map((r, i) => ({ id: r.ma, name: short[i] && short.indexOf(short[i]) === short.lastIndexOf(short[i]) ? short[i] : r.ten || r.ma }))
}
export function definition(input: Record<string, unknown>): Definition {
  if (!Array.isArray(input.fields) || !input.fields.length || input.fields.length > 20) return fail('Thêm từ 1 đến 20 cột.')
  const names = new Set(['mã', 'mã liên kết'])
  const fields = input.fields.map(f => {
    const name = clean(f?.name, 60)
    if (names.has(fold(name))) return fail('Tên cột bị trùng: ' + name)
    names.add(fold(name))
    if (typeof f.type !== 'string' || !Object.hasOwn(types, f.type)) return fail('Chọn loại dữ liệu cho cột ' + name)
    return { name, type: f.type, required: f.required === true || controlled(f), ...(f.hidden === true && { hidden: true }) }
  })
  if (fields.filter(f => f.type === 'lifecycle').length > 1) return fail('Mỗi sổ chỉ có một cột ngừng sử dụng.')
  return { name: clean(input.name, 80), fields, parent: input.parent == null ? null : clean(input.parent, 36) }
}
export function access(b: Book, actor: Actor): Summary | undefined {
  // The head of a unit keeps registers of their own, as long as nobody outside the units they head can change them.
  const heads = actor.heads ?? []
  const manage = actor.id === b.owner && (actor.roles.includes('quan-tri-quy-trinh') || !!heads.length && (!b.editor || heads.some(u => u.head === b.editor)) && (!b.unit || heads.some(u => u.id === b.unit)))
  const member = !!b.unit && b.unit === actor.unit
  // Out of use: its owner still reads it and can bring it back, nobody else finds it.
  if (b.retired_at) return manage ? { ...summary(b), edit: false, manage, retired: true } : undefined
  const edit = manage || !!b.editor && actor.roles.includes(b.editor) || member && !!b.unit_edit
  if (!edit && !member && !(b.reader && actor.roles.includes(b.reader))) return
  return { ...summary(b), edit, manage }
}
const summary = ({ id, revision, name, fields, parent }: Book) => ({ id, name, revision, fields, parent })
export function cell(field: Field, raw: unknown, teams: Team[] = []): string | number {
  if (controlled(field)) throw new HttpError(403, 'Trạng thái chỉ thay đổi qua thao tác xác nhận riêng.')
  if (typeof raw !== 'string' && typeof raw !== 'number') return fail('Giá trị không hợp lệ.')
  const value = String(raw).trim()
  if (!value && field.required) return fail('Cần điền ' + field.name)
  if (!value) return ''
  if (value.length > 500 || value.includes('\0')) return fail(field.name + ' tối đa 500 ký tự hợp lệ.')
  if (field.type === 'date') return typedDay(value) ?? fail(field.name + ' cần là ngày có thật, ví dụ 31/12/2026.')
  if (field.type === 'team') {
    const named = [(t: Team) => t.id === value, (t: Team) => fold(t.name) === fold(value), (t: Team) => bare(t.name) === bare(value)].map(is => teams.filter(is)).find(found => found.length)
    return named?.length === 1 ? named[0].id : fail(field.name + ': “' + value + '” không phải tên một nhóm trong tổ chức.')
  }
  if (field.type === 'number') {
    // A number that is already one is not text: 1.234 stays 1,234.
    const n = typeof raw === 'number' ? (Math.abs(raw) <= Number.MAX_SAFE_INTEGER ? raw : null) : readNumber(value)
    return n ?? fail(field.name + ' ' + BAD_NUMBER)
  }
  return value
}
// A stored value as a person writes it. cell() reads it back as the same value.
export const showCell = (field: Field, value: string | number, teams: Team[] = []): string =>
  field.type === 'team' ? teams.find(t => t.id === value)?.name ?? String(value) : typeof value === 'number' ? showNumber(value) : field.type === 'date' ? String(showDay(value)) : value

// Accept pasted spreadsheet ranges and UTF-8 CSV, including escaped quotes and quoted line breaks.
function parse(text: string, delimiter: string, headerOnly = false) {
  const rows: string[][] = []
  let row: string[] = [], value = '', quoted = false, closed = false, opened = 0
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n'
    if (quoted) {
      // A quote that opens a cell and is no quoting ends at one in another cell, with everything between.
      if (c === '\t' && delimiter === c) return fail('Ô ở dòng ' + opened + ' mở đầu bằng dấu ngoặc kép (") nhưng không đóng trong chính ô đó. Xóa dấu này rồi xem trước lại.')
      if (c !== '"') value += c
      else if (text[i + 1] === '"') { value += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (c === delimiter || c === '\n') {
      row.push(value.trim())
      if (row.length > 100) return fail('Bảng có quá nhiều cột.')
      if (c === '\n') {
        rows.push(row)
        if (headerOnly) return rows
        row = []
      }
      value = ''
      closed = false
    } else if (closed) return fail('Kiểm tra dấu ngoặc kép ở dòng ' + (rows.length + 1))
    // Inside a cell it is an inch mark or a quotation, as Excel copies it.
    else if (c === '"' && !value.trim()) { quoted = true; value = ''; opened = rows.length + 1 }
    else value += c
  }
  if (quoted) return fail('Thiếu dấu ngoặc kép cuối ô.')
  return rows
}

// A name is matched as it is written, then without spaces and, when one of the two has no marks at all, without marks: Lượng is not Lương.
// Two columns that could both be meant are left to the person.
const near = (a: string, b: string) => bare(a) === fold(a) || bare(b) === fold(b) || tight(fold(a)) === tight(fold(b))
const tight = (s: string) => s.replace(/\s+/g, '')
function locate(names: string[], titles: string[]): (number | null)[] {
  const found: (number | null)[] = names.map(() => null)
  for (const key of [fold, (s: string) => tight(bare(s))]) names.forEach((name, i) => {
    if (found[i] !== null) return
    const at = titles.flatMap((t, j) => key(t) === key(name) && near(t, name) && !found.includes(j) ? [j] : [])
    if (at.length === 1 && names.filter((n, j) => found[j] === null && key(n) === key(name)).length === 1) found[i] = at[0]
  })
  return found
}

// The separator is the one that gives the header line the most known names, then the most columns: a name may hold a comma itself.
export function sheetOf(raw: unknown, names: string[]): Pasted {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 250000) return fail('Dán bảng dữ liệu tối đa 250.000 ký tự.')
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const score = (delimiter: string) => {
    try {
      const [titles] = parse(text, delimiter, true)
      return locate(names, titles).filter(at => at !== null).length * 1000 + titles.length
    } catch { return -1 }
  }
  const delimiter = ['\t', ';', ','].reduce((best, d) => score(d) > score(best) ? d : best)
  const [titles, ...rows] = parse(text, delimiter)
  // Excel writes empty lines for rows that were once used. The others keep the number they have there.
  const filled = rows.map((cells, i) => ({ row: i + 2, cells })).filter(r => r.cells.some(Boolean))
  if (!filled.length || filled.length > 500) return fail('Cần hàng tiêu đề và từ 1 đến 500 dòng dữ liệu.')
  return { titles, rows: filled }
}

// An English Excel writes one thousand two hundred as 1,200, which is read as 1,2.
function commaHint(field: Field, raw: string): string[] {
  const s = raw.replace(/\s/g, '')
  if (!/^-?[1-9]\d{0,2},\d{3}$/.test(s)) return []
  const meant = Number(s.replace(',', ''))
  return [field.name + ': “' + raw + '” được đọc là ' + showNumber(readNumber(s)!) + '. Nếu ý bạn là ' + meant + ', hãy viết ' + showNumber(meant)]
}

// The choice of a person who pointed at the columns: for each name of headers() a place in the sheet or null.
function chosen(value: unknown, names: string[], titles: string[]): (number | null)[] {
  const used = Array.isArray(value) ? value.filter(at => at !== null) : []
  if (!Array.isArray(value) || value.length !== names.length || new Set(used).size !== used.length
      || used.some(at => !Number.isInteger(at) || at < 0 || at >= titles.length)) return fail('Chọn lại cột tương ứng trong bảng của bạn. Mỗi cột chỉ dùng một lần.')
  return value
}

const fixedIn = (b: Definition) => b.fields.filter(f => controlled(f) && !f.hidden)
export const namesIn = (b: Definition) => [...headers(b), ...fixedIn(b).map(f => f.name)]
export const preview = (sheet: Sheet, raw: unknown, choice?: unknown): Preview => check(sheet, sheetOf(raw, namesIn(sheet)), choice)
// The web runs this too, on every correction of a cell; the server has the last word.
export function check(sheet: Pick<Sheet, 'fields' | 'parent' | 'name' | 'rows' | 'links' | 'teams'>, { titles, rows }: Pasted, choice?: unknown): Preview {
  const expected = headers(sheet), fixed = fixedIn(sheet), names = namesIn(sheet)
  const places = locate(names, titles)
  const columns = choice === undefined ? places.slice(0, expected.length) : chosen(choice, expected, titles)
  const states = fixed.map((field, i) => ({ field, at: places[expected.length + i] })).filter((s): s is { field: Field; at: number } => s.at !== null && !columns.includes(s.at))
  const ignored = titles.flatMap((title, i) => !columns.includes(i) && !states.some(s => s.at === i) && (title || rows.some(r => r.cells[i])) ? [i] : [])
  if (requiredHeaders(sheet).some((required, i) => required && columns[i] === null)) return { titles, columns, ignored, rows: [] }
  const used = new Set(sheet.rows.map(r => fold(r.code)))
  const links = new Map(sheet.links.map(r => [fold(r.code), r.id]))
  const value = (cells: string[], i: number) => cells[columns[i] ?? -1] ?? ''
  const counts = new Map<string, number>()
  for (const { cells } of rows) counts.set(fold(value(cells, 0)), (counts.get(fold(value(cells, 0))) ?? 0) + 1)
  return { titles, columns, ignored, rows: rows.map(({ row, cells }) => {
    const code = value(cells, 0).normalize('NFC')
    const errors: string[] = [], wrong: Record<number, string> = {}
    const refuse = (at: number | null, message: string) => { errors.push(message); if (at !== null) wrong[at] = wrong[at] ? wrong[at] + ' · ' + message : message }
    if (cells.length < titles.length || cells.slice(titles.length).some(Boolean)) errors.push('Sai số cột')
    if (!goodCode(code)) refuse(columns[0], BAD_CODE)
    if (used.has(fold(code))) refuse(columns[0], 'Mã đã có trong sổ')
    if (counts.get(fold(code))! > 1) refuse(columns[0], 'Trùng mã trong bảng nhập')
    const linked = sheet.parent ? links.get(fold(value(cells, 1))) ?? null : null
    if (sheet.parent && !linked) refuse(columns[1], 'Không tìm thấy mã liên kết')
    // A state in the sheet that the new row will not have must not be dropped without a word.
    for (const { field, at } of states) if (cells[at] && fold(cells[at]) !== fold(initial(field)))
      refuse(at, field.name + ' của dòng mới luôn là “' + initial(field) + '”. Để trống ô này rồi đổi trong sổ sau khi nhập')
    const hints: string[] = []
    let j = sheet.parent ? 2 : 1
    const fields = sheet.fields.map(f => {
      if (controlled(f)) return initial(f)
      if (f.hidden) return ''
      const at = columns[j], raw = value(cells, j++)
      if (f.type === 'number') hints.push(...commaHint(f, raw))
      try { return cell(f, raw, sheet.teams) } catch (e) { refuse(at, (e as Error).message); return raw }
    })
    return { row, data: { code, fields, linked }, errors, ...(Object.keys(wrong).length && { cells: wrong }), ...(hints.length && { hints }) }
  }) }
}
