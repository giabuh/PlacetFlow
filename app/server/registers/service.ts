// SPDX-License-Identifier: Apache-2.0
import { mergeTemplate, type TemplateSnapshot } from './upgrade.ts'
import { registerTemplate } from '../studio/resource.ts'
import { HttpError } from '../errors.ts'
import { access, controlled, lifecycle, cell, definition, fail, fold, newCode, preview, statusOptions, usesTeams, type Book, type Entry, type Field, type Sheet, type Team } from './model.ts'

type Actor = { id: string; roles: string[]; heads?: string[] }
const ADMIN = 'quan-tri-quy-trinh'
export const headedGroups = async (gw: (svc: string, path: string) => Promise<unknown>, svc: string, roles: string[]): Promise<string[]> =>
  [...new Set((await gw(svc, '/data/ns_don_vi?select=nhom_truong') as { nhom_truong?: string | null }[]).flatMap(u => u.nhom_truong && roles.includes(u.nhom_truong) ? [u.nhom_truong] : []))]
// The person with the groups they head, read only for somebody who owns the register (or makes one) without administering processes.
export const asKeeper = async <U extends Actor>(user: U, owns: boolean, heads: (roles: string[]) => Promise<string[]>): Promise<U & { heads?: string[] }> =>
  owns && !user.roles.includes(ADMIN) ? { ...user, heads: await heads(user.roles) } : user
export type Change = { action:'upgrade'|'detach'|'restore-template'; data:TemplateSnapshot }
  | { action: 'insert'; data: Omit<Entry, 'id'>[] }
  | { action: 'edit'; data: { id: string; column: number; fields: Entry['fields']; reason?: string } }
  | { action: 'request-retirement' | 'approve-retirement' | 'decline-retirement'; data: { id: string; column: number; reason: string } }
  | { action: 'share'; data: { reader: string | null; editor: string | null } }
// What only the owner does (SQL 050). The answer names what stands in the way; see REFUSED.
export type Care = { action: 'rename'; data: { name: string } } | { action: 'columns'; data: { fields: Field[] } }
  | { action: 'code'; data: { id: string; code: string } } | { action: 'fill'; data: { column: number; value: string | number } }
  | { action: 'remove'; data: { id: string } } | { action: 'retire' | 'reopen'; data: Record<string, never> }
const CARE = ['rename', 'columns', 'code', 'fill', 'remove', 'retire', 'reopen']
export type Store = {
  books(): Promise<Book[]>
  sizes(ids: string[]): Promise<{ book: string; size: number }[]>
  teams(): Promise<Team[]>
  heads(roles: string[]): Promise<string[]>
  care(book: Book, actor: string, care: Care): Promise<string>
  // The cases that use a row, in words, for the refusal to delete it.
  usedBy(book: string, row: string): Promise<string>
  rows(id: string): Promise<Entry[]>
  create(book: Omit<Book, 'id' | 'revision'>): Promise<Book>
  apply(book: Book, actor: string, change: Change): Promise<boolean>
}
const denied = () => new HttpError(403, 'Bạn không có quyền thực hiện thao tác này.')
const REFUSED: Record<string, string> = {
  taken: 'Mã này đã có trong sổ.',
  linked: 'Một sổ khác đang liên kết tới dòng này. Xóa các dòng liên kết ở sổ đó trước.',
  reminder: 'Cột này đang dùng để nhắc đến hạn. Tắt nhắc hoặc chọn cột khác trong “Nhắc đến hạn” trước khi ẩn.',
  open: 'Còn quy trình đang ghi vào sổ. Ngừng cho phép các quy trình đó trong “Chia sẻ” trước.',
  parent: 'Còn sổ khác đang liên kết với sổ này. Ngừng dùng sổ đó trước.',
  'parent-retired': 'Sổ mà sổ này liên kết tới đang ngừng dùng. Dùng lại sổ đó trước.',
}
const stale = () => new HttpError(409, 'Sổ đã thay đổi. Tải lại sổ và kiểm tra dữ liệu trước khi lưu.')
export async function registers(store: Store, person: Actor, id?: string, body?: unknown) {
  if (!person.id) throw denied()
  const books = await store.books()
  const actor = await asKeeper(person, (!id && body !== undefined) || books.some(b => b.owner === person.id), store.heads)
  const visible = books.flatMap(b => {
    const a = access(b, actor)
    return a ? [a] : []
  })
  const input = (body ?? {}) as Record<string, unknown>
  if (!id) {
    if (body === undefined) {
      const sizes = new Map((visible.length ? await store.sizes(visible.map(b => b.id)) : []).map(s => [s.book, s.size]))
      return visible.map(b => ({ ...b, size: sizes.get(b.id) ?? 0 }))
    }
    if (!actor.roles.includes(ADMIN) && !actor.heads?.length) throw new HttpError(403, 'Chỉ trưởng đơn vị và Quản trị quy trình tạo được sổ.')
    let template
    if (Object.hasOwn(input,'template')) {
      try { template = registerTemplate(input.template) }
      catch { return fail('Mẫu sổ không hợp lệ. Hãy tải lại tệp từ Kho mẫu.') }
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
  const rows = a.manage ? records : records.map(({ retirement_reason: _, ...row }) => ({ ...row, fields: row.fields.map((v, i) => a.fields[i]?.hidden ? '' : v) }))
  const links = parent ? (await store.rows(parent.id)).map(({ id, code }) => ({ id, code })) : []
  // Rows and the rights used to project them must belong to the same revision.
  const latest = await store.books()
  if (!latest.some(b => b.id === id && b.revision === a.revision) ||
      (parent && !latest.some(b => b.id === parent.id && b.revision === parent.revision))) throw stale()
  const sheet: Sheet = { ...a, rows: parent ? rows : rows.map(r => ({ ...r, linked: null })), links,
    ...(usesTeams(a) && { teams: await store.teams() }),
    ...(a.manage && book.previous_template && {canRestore:true}),
    ...(a.manage && book.template && {template:book.template}),
    ...(a.manage && { reader: book.reader, editor: book.editor, ...(actor.heads && { shareWith: actor.heads }) }) }
  if (body === undefined) return sheet
  if (!a.edit && !(a.retired && input.action === 'reopen')) throw denied()
  if (input.revision !== a.revision) throw stale()
  const save = async (change: Change) => {
    if (!await store.apply(book, actor.id, change)) throw stale()
    return { revision: book.revision + 1 }
  }
  if (CARE.includes(input.action as string)) {
    if (!a.manage) throw denied()
    const care = careOf(sheet, input)
    const state = await store.care(book, actor.id, care)
    if (state === 'used') throw new HttpError(409, 'Chưa xóa được vì ' + await store.usedBy(book.id, (care.data as { id: string }).id) + ' đang dùng dòng này.', { code: 'row-used' })
    if (Object.hasOwn(REFUSED, state)) throw new HttpError(409, REFUSED[state], { code: state })
    if (state !== 'ok') throw stale()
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
    const teams = await store.teams()
    const group = (key: unknown) => key === null ? null : typeof key === 'string' && teams.some(t => t.id === key)
      ? !actor.heads || actor.heads.includes(key) ? key : fail('Sổ của đơn vị chỉ chia sẻ được trong nhóm bạn phụ trách.') : fail('Chọn nhóm đang có trong tổ chức.')
    return save({ action: 'share', data: { reader: group(input.reader), editor: group(input.editor) } })
  }
  if (input.action === 'preview' || input.action === 'insert') {
    if (a.parent && !parent) throw denied()
    const result = preview(sheet, input.text, input.columns)
    // good: the person chose to leave out the rows that are still wrong.
    const taken = input.action === 'insert' && input.good === true ? result.rows.filter(r => !r.errors.length) : result.rows
    if (rows.length + taken.length > 1000) return fail('Sổ này giới hạn 1.000 dòng. Hãy giảm số dòng nhập.')
    if (input.action === 'preview') return result
    if (!taken.length || taken.some(r => r.errors.length) || input.confirm !== true) return fail('Kiểm tra và xác nhận các dòng hợp lệ trước khi nhập.')
    return save({ action: 'insert', data: taken.map(r => r.data) })
  }
  // Not the projected row: what a hidden column holds is kept.
  const row = records.find(r => r.id === input.id)
  const index = input.column
  if (!row || typeof index !== 'number' || !Number.isInteger(index) || !a.fields[index] || a.fields[index].hidden) return fail('Chọn ô cần sửa.')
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
  } else if (input.action === 'edit') fields[index] = cell(field, input.value, sheet.teams)
  else return fail('Thao tác không hợp lệ.')
  return save({ action: 'edit', data: { id: row.id, column: index, fields, reason } })
}

// Checked here for the words; SQL 050 checks again, under the lock of the register, what must hold.
function careOf(sheet: Sheet, input: Record<string, unknown>): Care {
  const row = () => sheet.rows.find(r => r.id === input.id)?.id ?? fail('Dòng này không còn trong sổ.')
  if (input.action === 'rename') return { action: 'rename', data: { name: definition({ name: input.name, fields: sheet.fields }).name } }
  if (input.action === 'columns') {
    const wanted = Array.isArray(input.fields) ? input.fields as Partial<Field>[] : []
    if (wanted.length < sheet.fields.length) return fail('Cột đã có không xóa được, chỉ ẩn được.')
    // An existing column keeps its type. A new one may stay empty: the rows there are have nothing in it, and a workflow may be adding rows.
    const { fields } = definition({ name: sheet.name, fields: wanted.map((f, i) => ({ ...(sheet.fields[i] ?? { type: f?.type, required: false }), name: f?.name, hidden: f?.hidden })) })
    if (fields.some(f => f.type === 'lifecycle' && f.hidden)) return fail('Cột cho biết dòng nào còn dùng thì luôn hiện.')
    if (fields.every(f => f.hidden)) return fail('Sổ cần ít nhất một cột đang hiện.')
    return { action: 'columns', data: { fields } }
  }
  if (input.action === 'code') {
    const id = row(), code = newCode(input.code)
    if (sheet.rows.some(r => r.id !== id && fold(r.code) === fold(code))) throw new HttpError(409, REFUSED.taken, { code: 'taken' })
    return { action: 'code', data: { id, code } }
  }
  if (input.action === 'fill') {
    const field = typeof input.column === 'number' ? sheet.fields[input.column] : undefined
    if (!field || field.hidden || controlled(field)) return fail('Chọn cột cần điền.')
    const value = cell({ ...field, required: true }, input.value, sheet.teams)
    if (!sheet.rows.some(r => r.fields[input.column as number] === '')) return fail('Cột này không còn ô trống.')
    return { action: 'fill', data: { column: input.column as number, value } }
  }
  if (input.confirm !== true) return fail('Xác nhận trước khi thực hiện.')
  return input.action === 'remove' ? { action: 'remove', data: { id: row() } } : { action: input.action as 'retire' | 'reopen', data: {} }
}
