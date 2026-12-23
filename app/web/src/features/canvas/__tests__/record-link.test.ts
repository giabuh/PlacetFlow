// SPDX-License-Identifier: Apache-2.0
// Linking each case to a register row: what is offered, what is stored, and where each problem of the server's check shows.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { applicationTemplates } from '../../../../../server/studio/templates.ts'
import { checkRecordLink } from '../../../../../server/registers/link.ts'
import type { Field } from '../../../../../server/registers/model.ts'
import type { RecordLink } from '../../../../../server/studio/workspace.ts'
import { createGraphState } from '../model/graph-state.ts'
import { appFindings, appOf, graphFromTemplate, workspaceOps } from '../model/app-workspace.ts'
import { bookProblem, codeFields, columnRows, linkIssues, linkTo, meansLink, startFields, unlink, type LinkBook } from '../model/record-link.ts'
import type { CanvasGraph } from '../model/types.ts'

const STOCK = '11111111-1111-4111-8111-111111111111', OTHER = '22222222-2222-4222-8222-222222222222'
const template = applicationTemplates.find((m) => m.id === 'nhap-kho')!
type StartField = ReturnType<typeof startFields>[number]
const START: StartField[] = [
  { id: 'title', name: 'Tên lô', type: 'string', required: true },
  { id: 'sku', name: 'Mã hàng', type: 'string', required: true },
  { id: 'quantity', name: 'Số lượng', type: 'long', required: true },
  { id: 'due', name: 'Hạn dùng', type: 'date', required: false },
  { id: 'phone', name: 'Điện thoại', type: 'string', required: true, personal: true },
  { id: 'note', name: 'Ghi chú', type: 'string', required: false },
]
const made = (record?: RecordLink, registers = record ? [record.register] : []): CanvasGraph => {
  const g = graphFromTemplate(template, 'quan-ly', 'nhan-vien', ['kho', 'kho'])
  const start = g.nodes.find((n) => n.kind === 'start')!
  start.props.fields = START as typeof start.props.fields
  Object.assign(g.process.workspace!, { registers, pages: [], ...(record && { record }) })
  return g
}
const field = (name: string, type: Field['type'] = 'text', required = false): Field => ({ name, type, required })
const book = (fields: Field[], more: Partial<LinkBook> = {}): LinkBook => ({ id: STOCK, name: 'Kho hàng', parent: null, manage: true, fields, ...more })
const stock = book([field('Tên lô', 'text', true), field('Tồn', 'number'), field('Tình trạng', 'status', true), field('Hạn dùng', 'date')])
const patched = (g: CanvasGraph, patch: Parameters<typeof workspaceOps>[1]) => {
  const store = createGraphState({ graph: g })
  const ops = workspaceOps(g, patch)
  assert.ok(ops)
  store.dispatch(ops)
  return store
}

test('a register that cannot take new rows says why', () => {
  assert.equal(bookProblem(stock), '')
  assert.match(bookProblem({ ...stock, parent: OTHER }), /mã liên kết/)
  assert.match(bookProblem({ ...stock, manage: false }), /không quản lý.*chủ sổ/i)
})

test('the code comes from a required text or number that is stored as typed', () => {
  assert.deepEqual(codeFields(made()).map((f) => f.id), ['title', 'sku', 'quantity'])
})

test('linking is one undoable edit that maps columns of the same name and lists the register', () => {
  const g = made()
  const store = patched(g, linkTo(g, stock, 'sku'))
  const w = store.get().graph.process.workspace!
  assert.deepEqual(w.record, { register: STOCK, code: 'sku', columns: { 0: 'title', 3: 'due' } })
  assert.deepEqual(w.registers, [STOCK])
  assert.deepEqual(appFindings(store.get().graph), [])
  assert.deepEqual(linkIssues(store.get().graph, stock), { columns: {} })
  store.undo()
  assert.equal(store.get().graph.process.workspace!.record, undefined)
})

test('another register starts from its own columns; the old one leaves unless a page shows it', () => {
  const g = made({ register: STOCK, code: 'sku', columns: { 0: 'title' } })
  const next = linkTo(g, book([field('Số lượng', 'number')], { id: OTHER }), 'sku')
  assert.deepEqual(next, { registers: [OTHER], record: { register: OTHER, code: 'sku', columns: { 0: 'quantity' } } })
  g.process.workspace!.pages = [{ id: 'page', kind: 'custom', title: 'Kho', audience: [], nav: true, blocks: [{ id: 's', type: 'section', children: [{ id: 'r', type: 'register', register: STOCK }] }] }]
  assert.deepEqual(linkTo(g, book([], { id: OTHER }), 'sku').registers, [STOCK, OTHER])
  assert.deepEqual(unlink(g).registers, [STOCK])
})

test('removing the link leaves a valid draft without it', () => {
  const g = made({ register: STOCK, code: 'sku', columns: {} }, [STOCK, OTHER])
  const w = patched(g, unlink(g)).get().graph.process.workspace!
  assert.deepEqual([Object.hasOwn(w, 'record'), w.registers], [false, [OTHER]])
})

test('each column offers only start fields it can hold; a controlled column is not offered', () => {
  const rows = columnRows(made({ register: STOCK, code: 'sku', columns: {} }), stock)
  assert.deepEqual(rows.map((r) => [r.index, r.name, r.options.map((o) => o.id)]), [
    [0, 'Tên lô', ['title', 'sku', 'quantity', 'phone']], [1, 'Tồn', ['quantity']], [3, 'Hạn dùng', ['title', 'sku', 'due', 'phone', 'note']]])
})

test('a mapped column that is gone or controlled stays listed so it can be taken off', () => {
  const rows = columnRows(made({ register: STOCK, code: 'sku', columns: { 2: 'note', 9: 'note' } }), stock)
  assert.deepEqual(rows.filter((r) => r.stale).map((r) => [r.index, r.name]), [[2, 'Tình trạng'], [9, 'Cột thứ 10']])
})

// Every refusal of the server's check, with the control that shows it. The server is asked too, so a changed rule fails here.
const CASES: [string, RecordLink, LinkBook | null, 'register' | 'code' | number][] = [
  ['register-missing', { register: STOCK, code: 'sku', columns: {} }, null, 'register'],
  ['linked-register', { register: STOCK, code: 'sku', columns: {} }, book([], { parent: OTHER }), 'register'],
  ['code-field', { register: STOCK, code: 'note', columns: {} }, book([]), 'code'],
  ['code-personal', { register: STOCK, code: 'phone', columns: {} }, book([]), 'code'],
  ['column-missing', { register: STOCK, code: 'sku', columns: { 4: 'title' } }, book([]), 4],
  ['controlled-column', { register: STOCK, code: 'sku', columns: { 0: 'title' } }, book([field('Tình trạng', 'status', true)]), 0],
  ['field-missing', { register: STOCK, code: 'sku', columns: { 0: 'da_xoa' } }, book([field('Tên')]), 0],
  ['type-mismatch', { register: STOCK, code: 'sku', columns: { 0: 'title' } }, book([field('Tồn', 'number')]), 0],
  ['required-optional', { register: STOCK, code: 'sku', columns: { 0: 'note' } }, book([field('Tên', 'text', true)]), 0],
  ['required-unmapped', { register: STOCK, code: 'sku', columns: {} }, book([field('Tên', 'text', true)]), 0],
]
for (const [code, record, b, place] of CASES) test('problem ' + code + ' shows at its control, in the words of the Canvas', () => {
  const g = made(record)
  const full = b && { ...b, owner: 'a', revision: 1, reader: null, editor: null }
  assert.deepEqual(checkRecordLink(g.process.workspace!, START, full ?? undefined, ['phone']).map((p) => p.code), [code])
  const { columns, ...rest } = linkIssues(g, b)
  const said = { ...rest, ...columns } as Record<string, string>
  assert.deepEqual(Object.keys(said), [String(place)])
  assert.doesNotMatch(said[place], /[Tt]rường/)
})

test('a register not read yet is not called missing, and lost start fields still show', () => {
  assert.deepEqual(linkIssues(made({ register: STOCK, code: 'sku', columns: { 0: 'title' } }), undefined), { columns: {} })
  const lost = linkIssues(made({ register: STOCK, code: 'gone', columns: { 0: 'gone' } }), undefined)
  assert.deepEqual([Object.keys(lost), Object.keys(lost.columns)], [['columns', 'code'], ['0']])
})

test('a register taken off the application is named at the register', () => {
  assert.match(linkIssues(made({ register: STOCK, code: 'sku', columns: {} }, []), book([])).register!, /Chọn lại sổ/)
})

test('a finding of the link opens the link; one of the create page itself opens the page', () => {
  const g = made({ register: STOCK, code: 'da_xoa', columns: {} })
  const { findings } = appOf(g)
  assert.deepEqual([meansLink(findings, { page: 'create' }), meansLink(findings, { page: 'home' }), meansLink([], { page: 'create' })], [true, false, false])
  g.process.workspace!.pages = [{ id: 'create', kind: 'create', title: 'Tạo', audience: [], nav: false, blocks: [] }]
  assert.equal(meansLink(appOf(g).findings, { page: 'create' }), false)
})
