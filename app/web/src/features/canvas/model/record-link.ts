// SPDX-License-Identifier: Apache-2.0
// Each case can belong to a row of a register (Workspace.record). What the settings offer comes from asking the server's own
// check about each choice, so the two cannot disagree; here its answers are placed at the control that causes them.
import { checkRecordLink, type LinkProblem, type StartField } from '../../../../../server/registers/link.ts'
import { controlled, fold, types, type Book, type Summary } from '../../../../../server/registers/model.ts'
import type { AppFinding } from '../../../../../server/studio/app.ts'
import type { Block, RecordLink, Workspace } from '../../../../../server/studio/workspace.ts'
import { t, T } from '../../../core/terms.ts'
import { workspaceIn, type PageRef } from './app-workspace.ts'
import type { CanvasGraph } from './types.ts'

export type LinkBook = Pick<Summary, 'id' | 'name' | 'fields' | 'parent' | 'manage'>
// columns: by position in the register.
export type LinkIssues = { register?: string; code?: string; columns: Record<string, string> }
export type LinkField = { id: string; name: string }
// stale: mapped, but the register no longer takes a value there.
export type ColumnRow = { index: number; name: string; type: string; required: boolean; stale: boolean; value: string; options: LinkField[] }

export const MAX_REGISTERS = 10
export const startFields = (graph: CanvasGraph) => (graph.nodes.find((n) => n.kind === 'start')?.props.fields ?? []) as (StartField & { personal?: unknown })[]
const personalIn = (graph: CanvasGraph) => startFields(graph).filter((f) => f.personal).map((f) => f.id)
const nameIn = (fields: StartField[], id: string | undefined) => fields.find((f) => f.id === id)?.name || id || ''

const check = (graph: CanvasGraph, record: RecordLink, book: LinkBook | undefined): LinkProblem[] =>
  checkRecordLink({ ...workspaceIn(graph), record }, startFields(graph), book as Book | undefined, personalIn(graph))
const bare = (id: string): LinkBook => ({ id, name: '', fields: [], parent: null, manage: true })

// Why a register cannot be chosen; '' when it can.
export const bookProblem = (book: LinkBook): string =>
  book.parent ? 'Mỗi dòng cần mã liên kết tới một sổ khác, nên ' + t('quyTrinh') + ' chưa thêm dòng mới vào sổ này được.'
    : !book.manage ? 'Bạn không quản lý sổ này. Chủ sổ là người cho phép ' + t('quyTrinh') + ' ghi vào, bằng cách tự liên kết và đưa vào sử dụng.' : ''

export function codeFields(graph: CanvasGraph): LinkField[] {
  return startFields(graph).filter((f) => !check(graph, { register: 'x', code: f.id, columns: {} }, bare('x')).length).map((f) => ({ id: f.id, name: f.name || f.id }))
}

const fits = (graph: CanvasGraph, book: LinkBook, index: number, id: string) =>
  !check(graph, { register: book.id, code: '', columns: { [index]: id } }, book).some((p) => p.column === index)

export function columnRows(graph: CanvasGraph, book: LinkBook, columns: Record<string, string> = workspaceIn(graph).record?.columns ?? {}): ColumnRow[] {
  const open = book.fields.flatMap((f, index) => (controlled(f) || (f.hidden && !(index in columns)) ? [] : [{ index, name: f.name, type: types[f.type], required: f.required, stale: false, value: columns[index] ?? '',
    options: startFields(graph).filter((s) => fits(graph, book, index, s.id)).map((s) => ({ id: s.id, name: s.name || s.id })) }]))
  const stale = Object.keys(columns).map(Number).filter((i) => !open.some((r) => r.index === i))
    .map((index) => ({ index, name: book.fields[index]?.name ?? 'Cột thứ ' + (index + 1), type: '', required: false, stale: true, value: columns[index], options: [] }))
  return [...open, ...stale]
}

// A column takes the start field of the same name when that field fits.
function suggested(graph: CanvasGraph, book: LinkBook): Record<string, string> {
  return Object.fromEntries(columnRows(graph, book, {}).flatMap((r) => {
    const same = r.options.find((o) => fold(o.name) === fold(r.name))
    return same ? [[r.index, same.id]] : []
  }))
}

const shown = (blocks: Block[], register: string): boolean => blocks.some((b) => b.register === register || shown(b.children ?? [], register))
// The register of the link joins the application's registers, and leaves with it unless a page shows it.
function registersWithout({ registers, record, pages }: Workspace): string[] {
  return registers.filter((id) => id !== record?.register || pages.some((p) => shown(p.blocks, id)))
}
export function linkTo(graph: CanvasGraph, book: LinkBook, code: string): Pick<Workspace, 'registers' | 'record'> {
  return { registers: [...registersWithout(workspaceIn(graph)).filter((id) => id !== book.id), book.id], record: { register: book.id, code, columns: suggested(graph, book) } }
}
export const unlink = (graph: CanvasGraph): Pick<Workspace, 'registers' | 'record'> => ({ registers: registersWithout(workspaceIn(graph)), record: undefined })

const GONE = 'Mục đang chọn không còn trong biểu mẫu tạo mới. Chọn mục khác.'
function words(p: LinkProblem, fields: StartField[]): string {
  const name = '“' + nameIn(fields, p.field) + '”'
  switch (p.code) {
    case 'register-missing': return 'Sổ này không còn hoặc bạn không mở được. Chọn sổ khác, hoặc nhờ chủ sổ kiểm tra.'
    case 'linked-register': return 'Mỗi dòng của sổ này cần mã liên kết tới một sổ khác, nên ' + t('quyTrinh') + ' chưa thêm dòng mới được. Chọn sổ khác.'
    case 'code-field': return fields.some((f) => f.id === p.field) ? 'Mã cần lấy từ một mục chữ hoặc số bắt buộc.' : GONE
    case 'code-personal': return 'Mục ' + name + ' được che khi lưu nên không dùng làm mã được. Chọn mục khác.'
    case 'column-missing': return 'Sổ không còn cột này. Bỏ cột khỏi liên kết.'
    case 'controlled-column': return 'Cột này chỉ đổi qua thao tác xác nhận trong sổ. Bỏ cột khỏi liên kết.'
    case 'field-missing': return GONE
    case 'type-mismatch': return 'Mục ' + name + ' không cùng kiểu dữ liệu với cột này. Chọn mục khác.'
    case 'required-optional': return 'Cột này bắt buộc nên mục ' + name + ' cũng phải bắt buộc. Chọn mục khác, hoặc đặt mục đó là bắt buộc ở phần ' + T('quyTrinh') + '.'
    case 'required-unmapped': return 'Cột này bắt buộc. Chọn mục để điền vào.'
    default: return p.message
  }
}

// book: null when the list was read and the register is not in it; undefined while it is not known, which only leaves what the
// workflow itself can tell.
export function linkIssues(graph: CanvasGraph, book: LinkBook | null | undefined): LinkIssues {
  const { record, registers } = workspaceIn(graph)
  const out: LinkIssues = { columns: {} }
  if (!record) return out
  const fields = startFields(graph)
  if (book === undefined) {
    for (const [column, id] of Object.entries(record.columns)) if (!fields.some((f) => f.id === id)) out.columns[column] = GONE
  }
  for (const p of check(graph, record, book === undefined ? bare(record.register) : book ?? undefined)) {
    if (p.column !== undefined) { if (book !== undefined) out.columns[p.column] ??= words(p, fields) }
    else if (p.code.startsWith('code-')) out.code ??= words(p, fields)
    else out.register ??= words(p, fields)
  }
  if (!out.register && !registers.includes(record.register)) out.register = 'Ứng dụng chưa liên kết với sổ này. Chọn lại sổ.'
  return out
}
// The link has no page of its own, so the application's findings name the create page, where nothing can settle them.
export const isLinkFinding = (f: AppFinding): boolean => f.page === 'create' && !f.block && (f.code === 'field-missing' || f.code === 'register-missing')
// What the server says about the link: record-* from the process check, the bare codes of registers/link.ts in a release report.
const LINK_CODES = new Set(['register-missing', 'code-field', 'code-personal', 'linked-register', 'column-missing', 'controlled-column', 'field-missing', 'type-mismatch', 'required-optional', 'required-unmapped'])
export const isLinkProblem = ({ code, page, block }: { code: string; page?: string; block?: string }): boolean =>
  code.startsWith('record-') || (page === 'create' && !block && LINK_CODES.has(code))
// Whether a place opened from a list of findings means the link rather than the create page.
export const meansLink = (findings: AppFinding[], at: PageRef): boolean =>
  at.page === 'create' && !at.block && findings.some(isLinkFinding) && !findings.some((f) => f.page === 'create' && !isLinkFinding(f))
export const issueCount = (i: LinkIssues): number => Number(!!i.register) + Number(!!i.code) + Object.keys(i.columns).length
