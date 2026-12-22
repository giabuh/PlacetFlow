// SPDX-License-Identifier: Apache-2.0
import type { TemplateSnapshot } from './upgrade.ts'
import type { RegisterTemplate } from '../studio/resource.ts'
import { HttpError } from '../errors.ts'

export const types = { text: 'Văn bản', number: 'Số', date: 'Ngày', status: 'Trạng thái có kiểm soát', lifecycle: 'Ngừng sử dụng có xét duyệt' }
export type Field = { name: string; type: keyof typeof types; required: boolean }
export type Definition = { name: string; fields: Field[]; parent: string | null }
export type Book = Definition & { previous_template?:TemplateSnapshot|null; template?:RegisterTemplate | null; id: string; owner: string; revision: number; reader: string | null; editor: string | null }
export type Summary = Omit<Book, 'previous_template' | 'template' | 'owner' | 'reader' | 'editor'> & { manage: boolean; edit: boolean }
export type Entry = { retirement_reason?: string | null; id: string; code: string; fields: (string | number)[]; linked: string | null }
export type Sheet = Summary & { canRestore?:boolean; template?:RegisterTemplate; rows: Entry[]; links: { id: string; code: string }[]; reader?: string | null; editor?: string | null }
type Actor = { id: string; roles: string[] }
type DraftRow = Omit<Entry, 'id'>
export type Preview = { row: number; data: DraftRow; errors: string[] }[]
export const lifecycle = { active: 'Đang sử dụng', pending: 'Chờ duyệt ngừng sử dụng', retired: 'Đã ngừng sử dụng' } as const
export const controlled = (field: Field) => field.type === 'status' || field.type === 'lifecycle'
export const statusOptions = ['Chờ xử lý', 'Đã xác nhận', 'Cần bổ sung']
export const fail = (message: string): never => { throw new HttpError(400, message) }
const clean = (s: unknown, max: number) => {
  if (typeof s !== 'string' || !s.trim() || s.trim().length > max || /[\x00-\x1F]/.test(s)) return fail('Kiểm tra lại tên sổ và tên các cột.')
  return s.trim().normalize('NFC')
}
export const fold = (s: string) => s.normalize('NFC').trim().toLowerCase()
export const headers = (b: Definition) => ['Mã', ...(b.parent ? ['Mã liên kết'] : []), ...b.fields.filter(f => !controlled(f)).map(f => f.name)]
export function definition(input: Record<string, unknown>): Definition {
  if (!Array.isArray(input.fields) || !input.fields.length || input.fields.length > 20) return fail('Thêm từ 1 đến 20 cột.')
  const names = new Set(['mã', 'mã liên kết'])
  const fields = input.fields.map(f => {
    const name = clean(f?.name, 60)
    if (names.has(fold(name))) return fail('Tên cột bị trùng: ' + name)
    names.add(fold(name))
    if (typeof f.type !== 'string' || !Object.hasOwn(types, f.type)) return fail('Chọn loại dữ liệu cho cột ' + name)
    return { name, type: f.type, required: f.required === true || controlled(f) }
  })
  if (fields.filter(f => f.type === 'lifecycle').length > 1) return fail('Mỗi sổ chỉ có một cột ngừng sử dụng.')
  return { name: clean(input.name, 80), fields, parent: input.parent == null ? null : clean(input.parent, 36) }
}
export function access(b: Book, actor: Actor): Summary | undefined {
  const manage = actor.id === b.owner && actor.roles.includes('quan-tri-quy-trinh')
  const edit = manage || !!b.editor && actor.roles.includes(b.editor)
  if (!edit && !(b.reader && actor.roles.includes(b.reader))) return
  const { id, revision, name, fields, parent } = b
  return { id, name, revision, fields, parent, edit, manage }
}
export function cell(field: Field, raw: unknown): string | number {
  if (controlled(field)) throw new HttpError(403, 'Trạng thái chỉ thay đổi qua thao tác xác nhận riêng.')
  if (typeof raw !== 'string' && typeof raw !== 'number') return fail('Giá trị không hợp lệ.')
  const value = String(raw).trim()
  if (!value && field.required) return fail('Cần điền ' + field.name)
  if (!value) return ''
  if (value.length > 500 || value.includes('\0')) return fail(field.name + ' tối đa 500 ký tự hợp lệ.')
  if (field.type === 'date' && (value.startsWith('0000-') || !/^\d{4}-\d\d-\d\d$/.test(value) || !Number.isFinite(Date.parse(value))
      || new Date(value).toISOString().slice(0, 10) !== value)) return fail(field.name + ' cần ngày hợp lệ dạng YYYY-MM-DD.')
  if (field.type === 'number') {
    if (!/^-?\d+(\.\d+)?$/.test(value) || Math.abs(Number(value)) > Number.MAX_SAFE_INTEGER) return fail(field.name + ' phải là số.')
    return Number(value)
  }
  return value
}

// Accept pasted spreadsheet ranges and UTF-8 CSV, including escaped quotes and quoted line breaks.
function parse(raw: unknown) {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > 250000) return fail('Dán bảng dữ liệu tối đa 250.000 ký tự.')
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
  const delimiter = text.split('\n', 1)[0].includes('\t') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = [], value = '', quoted = false, closed = false
  for (let i = 0; i <= text.length; i++) {
    const c = text[i] ?? '\n'
    if (quoted) {
      if (c !== '"') value += c
      else if (text[i + 1] === '"') { value += '"'; i++ }
      else { quoted = false; closed = true }
    } else if (c === delimiter || c === '\n') {
      row.push(value.trim())
      if (row.length > 22) return fail('Bảng có quá nhiều cột.')
      if (c === '\n') {
        if (i < text.length || row.length > 1 || value) rows.push(row)
        row = []
      }
      value = ''
      closed = false
    } else if (closed || (c === '"' && value)) return fail('Kiểm tra dấu ngoặc kép ở dòng ' + (rows.length + 1))
    else if (c === '"') quoted = true
    else value += c
  }
  if (quoted) return fail('Thiếu dấu ngoặc kép cuối ô.')
  if (rows.length < 2 || rows.length > 501) return fail('Cần hàng tiêu đề và từ 1 đến 500 dòng dữ liệu.')
  return rows
}

export function preview(sheet: Sheet, raw: unknown): Preview {
  const [titles, ...rows] = parse(raw)
  const expected = headers(sheet)
  if (titles.length !== expected.length || expected.some((h, i) => fold(h) !== fold(titles[i])))
    return fail('Hàng đầu cần đúng thứ tự cột: ' + expected.join(' · ') + '. Bỏ cột trạng thái có kiểm soát.')
  const used = new Set(sheet.rows.map(r => fold(r.code)))
  const links = new Map(sheet.links.map(r => [fold(r.code), r.id]))
  const counts = new Map<string, number>()
  for (const [code] of rows) counts.set(fold(code), (counts.get(fold(code)) ?? 0) + 1)
  return rows.map((row, i) => {
    const code = row[0].normalize('NFC')
    const errors: string[] = []
    if (row.length !== expected.length) errors.push('Sai số cột')
    if (!code || code.length > 80 || /[\x00-\x1F]/.test(code)) errors.push('Mã cần từ 1 đến 80 ký tự trên một dòng')
    if (used.has(fold(code))) errors.push('Mã đã có trong sổ')
    if (counts.get(fold(code))! > 1) errors.push('Trùng mã trong bảng nhập')
    const linked = sheet.parent ? links.get(fold(row[1] ?? '')) ?? null : null
    if (sheet.parent && !linked) errors.push('Không tìm thấy mã liên kết')
    let j = sheet.parent ? 2 : 1
    const fields = sheet.fields.map(f => {
      if (f.type === 'lifecycle') return lifecycle.active
      if (f.type === 'status') return statusOptions[0]
      const raw = row[j++] ?? ''
      try { return cell(f, raw) } catch (e) { errors.push((e as Error).message); return raw }
    })
    return { row: i + 2, data: { code, fields, linked }, errors }
  })
}
