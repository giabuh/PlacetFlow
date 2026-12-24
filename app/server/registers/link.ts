// SPDX-License-Identifier: Apache-2.0
// Links a case to a register row that outlives it. The definition only names the register (Workspace.record), so the
// register's owner must also have allowed the workflow (allowRecordLink), and SQL 048 checks that again under the book lock.
import type { gw as platformGw } from '../infra/platform.ts'
import type { RecordLink, Workspace } from '../studio/workspace.ts'
import { HttpError } from '../errors.ts'
import { typedDay } from '../workflow/day.ts'
import { bare, controlled, fold, lifecycle, type Book, type Entry } from './model.ts'

export type StartField = { id: string; name?: string; type: string; required?: boolean }
export type LinkProblem = { code: string; message: string; column?: number; field?: string }

// Start fields that can fill each column type. A date is typed into a text field and checked when the case starts.
const FILLS = { text: ['string', 'enum', 'long', 'date'], number: ['long'], date: ['string', 'date'], team: ['string', 'enum'] }

// book: undefined when the register is gone or the publisher does not manage it.
// personal: start fields whose value is masked before it is stored, so it cannot identify a row.
export function checkRecordLink(workspace: Workspace, startFields: StartField[], book: Book | undefined, personal: string[] = []): LinkProblem[] {
  const link = workspace.record
  if (!link) return []
  if (!book || book.id !== link.register) return [{ code: 'register-missing', message: 'Sổ lưu hồ sơ không còn hoặc bạn không quản lý sổ này.' }]
  if (book.retired_at) return [{ code: 'register-missing', message: 'Sổ “' + book.name + '” đã ngừng dùng. Dùng lại sổ hoặc chọn sổ khác.' }]
  const problems: LinkProblem[] = []
  const fields = new Map(startFields.map((f) => [f.id, f]))
  const code = fields.get(link.code)
  if (!code || !code.required || !['string', 'long'].includes(code.type))
    problems.push({ code: 'code-field', field: link.code, message: 'Mã trong sổ cần lấy từ một mục chữ hoặc số bắt buộc của biểu mẫu tạo mới.' })
  else if (personal.includes(link.code))
    problems.push({ code: 'code-personal', field: link.code, message: 'Mục “' + (code.name ?? code.id) + '” được che khi lưu nên không dùng làm mã trong sổ được.' })
  if (book.parent) problems.push({ code: 'linked-register', message: 'Sổ “' + book.name + '” cần mã liên kết cho mỗi dòng nên chưa nhận dòng mới từ quy trình. Chọn sổ khác.' })
  for (const [key, id] of Object.entries(link.columns)) {
    const column = Number(key), target = book.fields[column], source = fields.get(id)
    const at = { column, field: id }
    if (!target) problems.push({ code: 'column-missing', ...at, message: 'Sổ “' + book.name + '” không còn cột thứ ' + (column + 1) + '.' })
    else if (controlled(target)) problems.push({ code: 'controlled-column', ...at, message: 'Cột “' + target.name + '” chỉ đổi qua thao tác xác nhận trong sổ.' })
    else if (!source) problems.push({ code: 'field-missing', ...at, message: 'Cột “' + target.name + '” lấy dữ liệu từ một mục không còn trong biểu mẫu tạo mới.' })
    else if (!FILLS[target.type as keyof typeof FILLS].includes(source.type))
      problems.push({ code: 'type-mismatch', ...at, message: 'Mục “' + (source.name ?? id) + '” không cùng kiểu dữ liệu với cột “' + target.name + '”.' })
    else if (target.required && !target.hidden && !source.required)
      problems.push({ code: 'required-optional', ...at, message: 'Cột “' + target.name + '” bắt buộc nên mục “' + (source.name ?? id) + '” cũng phải bắt buộc.' })
  }
  book.fields.forEach((f, column) => {
    if (f.required && !f.hidden && !controlled(f) && !Object.hasOwn(link.columns, column))
      problems.push({ code: 'required-unmapped', column, message: 'Chọn mục cho cột bắt buộc “' + f.name + '”.' })
  })
  return problems
}

// Publication calls this right before the definition goes live. The register's owner opens the register to this process;
// anyone else may only publish again with columns the owner already allowed.
export async function allowRecordLink(gw: typeof platformGw, svc: string, user: { id: string }, workspace: Workspace, processKey: string): Promise<void> {
  if (!workspace.record) return
  const ok = await gw<boolean>(svc, '/data/rpc/register_allow', { method: 'POST', body: { p_book: workspace.record.register, p_actor: user.id, p_process: processKey,
    p_columns: Object.keys(workspace.record.columns).map(Number) } })
  if (!ok) throw new HttpError(403, 'Chủ sổ chưa cho phép quy trình này ghi vào các cột đã chọn. Nhờ chủ sổ đưa vào sử dụng.')
}

// What the owner opened, if the register still has that owner.
export type Grant = { owner: string; columns: number[] }
export const covers = (book: Book, grants: Grant[], link: RecordLink): boolean =>
  grants.some((g) => g.owner === book.owner && Object.keys(link.columns).every((c) => g.columns.includes(Number(c))))

// fields: only what the asker typed and the row holds too. A guessed code must not open the rest of the row.
export type Candidate = { code: string; fields: Record<string, string | number> }
// ĐT-01, dt 1 and Đt01 are one code to a person: no marks, case, separators or leading zeros.
const plain = (v: unknown) => bare(String(v)).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const plainCode = (v: string) => plain(v).replace(/(^|\D)0+(?=\d)/g, '$1').replaceAll(' ', '')

// Rows a new case may really be about: the same code written differently, or the same person or thing under another code.
// One shared value is only enough when nothing else was given, so a common value does not list the register.
export function nearMatches(book: Book, rows: Entry[], link: RecordLink, code: string, values: Record<string, unknown>): Candidate[] {
  const mapped = Object.entries(link.columns).map(([i, field]) => ({ i: Number(i), field })).filter(({ i }) => book.fields[i] && !controlled(book.fields[i]))
    .map(({ i, field }) => ({ i, field, given: plain(book.fields[i].type === 'date' && typedDay(String(values[field] ?? '').trim()) || (values[field] ?? '')) }))
  const wanted = mapped.filter(({ i, given }) => book.fields[i].type !== 'number' && given.length >= 3)
  const life = book.fields.findIndex((f) => f.type === 'lifecycle')
  return rows.filter((r) => life < 0 || r.fields[life] !== lifecycle.retired)
    .map((r) => ({ r, exact: fold(r.code) === fold(code), code: plainCode(code) !== '' && plainCode(r.code) === plainCode(code),
      same: wanted.filter(({ i, given }) => plain(r.fields[i]) === given).length }))
    .filter((m) => m.exact || m.code || (m.same > 0 && m.same >= Math.min(2, wanted.length)))
    .sort((a, b) => Number(b.exact) - Number(a.exact) || Number(b.code) - Number(a.code) || b.same - a.same)
    .slice(0, 5)
    .map(({ r }) => ({ code: r.code, fields: Object.fromEntries(mapped.filter(({ i, given }) => given !== '' && plain(r.fields[i]) === given).map(({ i, field }) => [field, r.fields[i]])) }))
}
