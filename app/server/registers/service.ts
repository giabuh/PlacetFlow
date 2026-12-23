// SPDX-License-Identifier: Apache-2.0
import { mergeTemplate, type TemplateSnapshot } from './upgrade.ts'
import { registerTemplate } from '../studio/resource.ts'
import { HttpError } from '../errors.ts'
import { access, lifecycle, cell, definition, fail, preview, statusOptions, type Book, type Entry, type Sheet } from './model.ts'

type Actor = { id: string; roles: string[] }
export type Change = { action:'upgrade'|'detach'|'restore-template'; data:TemplateSnapshot }
  | { action: 'insert'; data: Omit<Entry, 'id'>[] }
  | { action: 'edit'; data: { id: string; column: number; fields: Entry['fields']; reason?: string } }
  | { action: 'request-retirement' | 'approve-retirement' | 'decline-retirement'; data: { id: string; column: number; reason: string } }
  | { action: 'share'; data: { reader: string | null; editor: string | null } }
export type Store = {
  books(): Promise<Book[]>
  roles(): Promise<string[]>
  rows(id: string): Promise<Entry[]>
  create(book: Omit<Book, 'id' | 'revision'>): Promise<Book>
  apply(book: Book, actor: string, change: Change): Promise<boolean>
}
const denied = () => new HttpError(403, 'Bạn không có quyền thực hiện thao tác này.')
const stale = () => new HttpError(409, 'Sổ đã thay đổi. Tải lại sổ và kiểm tra dữ liệu trước khi lưu.')
export async function registers(store: Store, actor: Actor, id?: string, body?: unknown) {
  if (!actor.id) throw denied()
  const books = await store.books()
  const visible = books.flatMap(b => {
    const a = access(b, actor)
    return a ? [a] : []
  })
  const input = (body ?? {}) as Record<string, unknown>
  if (!id) {
    if (body === undefined) return visible
    if (!actor.roles.includes('quan-tri-quy-trinh')) throw denied()
    let template
    if (Object.hasOwn(input,'template')) {
      try { template = registerTemplate(input.template) }
      catch { return fail('Mẫu sổ không hợp lệ. Kiểm tra lại tệp Hub.') }
    }
    const def = definition(template ? {fields:template.fields,name:input.name ?? template.title} : input)
    if (def.parent && !visible.some(x => x.id === def.parent && x.manage)) throw denied()
    const b = await store.create({ ...def, ...(template && {template}), owner: actor.id, reader: null, editor: null })
    return access(b, actor)!
  }
  const a = visible.find(b => b.id === id)
  if (!a) throw new HttpError(404, 'Không tìm thấy sổ hoặc bạn không có quyền xem.')
  const book = books.find(b => b.id === id)!
  const parent = visible.find(b => b.id === a.parent)
  const records = await store.rows(id)
  const rows = a.manage ? records : records.map(({ retirement_reason: _, ...row }) => row)
  const links = parent ? (await store.rows(parent.id)).map(({ id, code }) => ({ id, code })) : []
  // Rows and the rights used to project them must belong to the same revision.
  const latest = await store.books()
  if (!latest.some(b => b.id === id && b.revision === a.revision) ||
      (parent && !latest.some(b => b.id === parent.id && b.revision === parent.revision))) throw stale()
  const sheet: Sheet = { ...a, rows: parent ? rows : rows.map(r => ({ ...r, linked: null })), links,
    ...(a.manage && book.previous_template && {canRestore:true}),
    ...(a.manage && book.template && {template:book.template}),
    ...(a.manage && { reader: book.reader, editor: book.editor }) }
  if (body === undefined) return sheet
  if (!a.edit) throw denied()
  if (input.revision !== a.revision) throw stale()
  const save = async (change: Change) => {
    if (!await store.apply(book, actor.id, change)) throw stale()
    return { revision: book.revision + 1 }
  }
  if (input.action==='upgrade' || input.action==='detach' || input.action==='restore-template') {
    if (!a.manage) throw denied()
    const action = input.action
    if (action==='restore-template') {
      if (!book.previous_template) throw stale()
      return save({action,data:book.previous_template})
    }
    if (!book.template) throw stale()
    return save({action,data:action==='detach'
      ? {name:book.name,fields:book.fields,template:null}
      : mergeTemplate(book,input.template,input.choices)})
  }
  if (input.action === 'share') {
    if (!a.manage) throw denied()
    const roles = await store.roles()
    const group = (key: unknown) => key === null ? null : typeof key === 'string' && roles.includes(key)
      ? key : fail('Chọn nhóm đang có trong tổ chức.')
    return save({ action: 'share', data: { reader: group(input.reader), editor: group(input.editor) } })
  }
  if (input.action === 'preview' || input.action === 'insert') {
    if (a.parent && !parent) throw denied()
    const result = preview(sheet, input.text, input.columns)
    if (rows.length + result.rows.length > 1000) return fail('Sổ này giới hạn 1.000 dòng. Hãy giảm số dòng nhập.')
    if (input.action === 'preview') return result
    if (!result.rows.length || result.rows.some(r => r.errors.length) || input.confirm !== true) return fail('Kiểm tra và xác nhận các dòng hợp lệ trước khi nhập.')
    return save({ action: 'insert', data: result.rows.map(r => r.data) })
  }
  const row = rows.find(r => r.id === input.id)
  const index = input.column
  if (!row || typeof index !== 'number' || !Number.isInteger(index) || !a.fields[index]) return fail('Chọn ô cần sửa.')
  const field = a.fields[index]
  const fields = row.fields.slice()
  let reason: string | undefined
  if (field.type === 'lifecycle') {
    const action = input.action
    if (action === 'request-retirement') {
      if (actor.id === book.owner || fields[index] !== lifecycle.active) throw denied()
    } else if (action === 'approve-retirement' || action === 'decline-retirement') {
      if (!a.manage || fields[index] !== lifecycle.pending) throw denied()
    } else throw denied()
    if (input.confirm !== true || typeof input.reason !== 'string' || !input.reason.trim() || input.reason.length > 250)
      return fail('Ghi lý do và xác nhận trước khi gửi.')
    return save({ action, data: { id: row.id, column: index, reason: input.reason.trim() } })
  }
  if (input.action === 'confirm') {
    if (!a.manage || field.type !== 'status') throw denied()
    if (typeof input.value !== 'string' || !statusOptions.includes(input.value) || input.value === fields[index]
        || typeof input.reason !== 'string' || !input.reason.trim() || input.reason.length > 250 || input.confirm !== true)
      return fail('Chọn trạng thái mới, ghi lý do và xác nhận.')
    reason = input.reason.trim()
    fields[index] = input.value
  } else if (input.action === 'edit') fields[index] = cell(field, input.value)
  else return fail('Thao tác không hợp lệ.')
  return save({ action: 'edit', data: { id: row.id, column: index, fields, reason } })
}
