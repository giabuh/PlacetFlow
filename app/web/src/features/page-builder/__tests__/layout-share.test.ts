// SPDX-License-Identifier: Apache-2.0
// Page layouts between organizations: reading a stranger's file, matching its fields, and what a shared page leaves behind.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { flowOf, resolveApp } from '../../../../../server/studio/app.ts'
import { board } from '../../../../../server/studio/fixtures/layout.ts'
import { resource } from '../../../../../server/studio/resource.ts'
import { instantiate } from '../../../../../server/studio/solution.ts'
import { templates } from '../../../../../server/studio/templates.ts'
import { defaultWorkspace, isWorkspace, type Block, type Page, type Workspace } from '../../../../../server/studio/workspace.ts'
import { addLayout, fieldUses, firstMatches, layoutFrom, matchOptions, readLayout } from '../layout-share.ts'

const flowFor = (id: string) => { const m = templates.find((t) => t.id === id)!; return flowOf(instantiate(m, 'a', 'b', m.steps.map(() => 'c'))) }
const stock = flowFor('nhap-kho'), hiring = flowFor('tuyen-dung')
const file = (v: unknown, name = 'mau.json') => { const b = typeof v === 'string' ? new TextEncoder().encode(v) : v instanceof Uint8Array ? v : new TextEncoder().encode(JSON.stringify(v)); return { name, size: b.length, arrayBuffer: async () => b.slice().buffer as ArrayBuffer } }
const added = (r: ReturnType<typeof addLayout>) => { assert.ok(r.ok); assert.ok(isWorkspace(r.workspace)); return r }
const page = (blocks: Block[], more: Partial<Page> = {}): Page => ({ id: 'page', kind: 'custom', title: 'Theo dõi', audience: ['ke-toan'], nav: true, blocks, ...more })
const META = { title: 'Theo dõi', id: 'theo-doi', version: '1.0.0' }

test('a good file is read; every other file says what it is', async () => {
  assert.deepEqual(await readLayout(file(board)), board)
  const says = async (v: unknown, re: RegExp, name?: string) => assert.rejects(readLayout(file(v, name)), re)
  await says(board, /tệp JSON hoặc ZIP/, 'mau.docx')
  await says('{', /không đọc được/)
  await says('[]', /không phải mẫu trang/)
  await says(new Uint8Array([0xff, 0xfe, 0]), /UTF-8/)
  await says(' '.repeat(300_000), /256 KB/)
  await says({ ...board, format: 'placetflow-resource/2' }, /mới hơn/)
  await says({ format: 'placetflow-application/3' }, /gói ứng dụng/)
  await says({ ...board, kind: 'register' }, /không phải mẫu trang/)
  await says({ ...board, blocks: [{ id: 'x', type: 'records', scope: 'tat-ca' }] }, /Khối “x”: thiết lập không hợp lệ/)
  await says('PK', /nén/, 'mau.zip')
})

test('an error never repeats a long text from the file', async () => {
  await assert.rejects(readLayout(file({ ...board, blocks: [{ id: 'x', type: 'script', title: 'x'.repeat(5000) }] })), (e: Error) => e.message.length < 500)
})

test('the fields of a layout are listed once, with where they are used and what fits', () => {
  const uses = fieldUses(board)
  assert.deepEqual(uses.map((u) => [u.id, u.label, u.type]), [['quantity', '', 'number'], ['sku', '', 'any'], ['title', 'Tên lô', 'any'], ['bin', '', 'any']])
  assert.deepEqual(uses[0].blocks, ['Số liệu “Tổng giá trị”', 'Danh sách hồ sơ'])
  const quantity = matchOptions(uses[0], stock, 'custom')
  assert.ok(quantity.some((f) => f.id === 'quantity') && quantity.every((f) => f.type === 'long'))
  assert.deepEqual(firstMatches(board, stock, 'custom'), { quantity: 'quantity', sku: 'sku', title: 'title', bin: 'bin' })
})

test('matched fields are renamed everywhere, the others leave their blocks, and nothing else changes', () => {
  const target = hiring.start.fields.find((f) => f.type !== 'long')!.id
  const before: Workspace = { ...defaultWorkspace(), subject: 'Ứng viên' }
  const r = added(addLayout(hiring, before, board, { sku: target, title: target }))
  const made = r.workspace.pages.find((p) => p.id === r.id)!
  const [, columns, list] = made.blocks
  assert.equal(columns.children![0].measure, undefined)
  assert.deepEqual(columns.children![1].measure, { by: 'field', field: target })
  assert.deepEqual(list.fields, { order: [target], labels: { [target]: 'Tên lô' } })
  assert.deepEqual(list.when, [{ field: target, op: 'filled' }])
  assert.deepEqual(resolveApp(hiring, r.workspace).findings.map((f) => f.code), ['register-missing'])
  assert.equal(r.todo.length, 1)
  assert.deepEqual([r.workspace.subject, made.audience], ['Ứng viên', []])
})

test('two fields matched to one do not appear twice', () => {
  const item = { ...board, blocks: [{ id: 'l', type: 'records', fields: { order: ['a', 'b'], hide: ['c', 'd'] } }] as Block[] }
  const r = added(addLayout(stock, defaultWorkspace(), item, { a: 'title', b: 'title', c: 'sku', d: 'sku' }))
  assert.deepEqual(r.workspace.pages[0].blocks[0].fields, { order: ['title'], hide: ['sku'] })
})

test('a chart whose field is not matched counts by step; names inherited by every object are not matches', () => {
  const item = { ...board, blocks: [{ id: 'c', type: 'chart', measure: { by: 'field', field: 'constructor' } }] as Block[] }
  assert.deepEqual(added(addLayout(stock, defaultWorkspace(), item, {})).workspace.pages[0].blocks[0].measure, { by: 'stage' })
})

test('a group of blocks joins the open page when that page can hold them', () => {
  const item = { ...board, use: 'blocks' as const, blocks: [{ id: 'h', type: 'history' }] as Block[] }
  const r = added(addLayout(stock, defaultWorkspace(), item, {}, 'record'))
  assert.deepEqual([r.id, r.workspace.pages[0].blocks.map((b) => b.id)], ['record', ['summary', 'history', 'history-2']])
  const wrong = addLayout(stock, defaultWorkspace(), item, {}, 'home')
  assert.match(wrong.ok ? '' : wrong.problem, /Lịch sử xử lý.*không dùng được/)
})

test('a button to a standard page follows that page under its own id here', () => {
  const w: Workspace = { ...defaultWorkspace(), pages: [page([{ id: 'x', type: 'divider' }], { id: 'trang-dau', kind: 'home', audience: [] })] }
  const item = { ...board, blocks: [{ id: 'b', type: 'button', title: 'Về', action: { kind: 'page', page: 'home' } }] as Block[] }
  const r = added(addLayout(stock, w, item, {}))
  assert.deepEqual(r.workspace.pages.at(-1)!.blocks[0].action, { kind: 'page', page: 'trang-dau' })
  assert.deepEqual(r.todo, [])
})

test('a shared page leaves behind everything that belongs to this application, and says so', () => {
  const own: Block[] = [
    { id: 'text', type: 'text', text: 'Xem việc trước.' },
    { id: 's', type: 'section', children: [{ id: 'f', type: 'form' }] },
    { id: 'r', type: 'register', register: '11111111-1111-4111-8111-111111111111' },
    { id: 'l', type: 'records', stages: ['stage1'], fields: { hide: ['bin'] }, when: [{ field: 'sku', op: 'eq', value: 'Khách A' }, { field: 'sku', op: 'filled' }] },
    { id: 'a', type: 'button', title: 'Bán', action: { kind: 'start', workflow: 'ban-hang', map: { x: 'sku' } } },
    { id: 'p', type: 'button', title: 'Riêng', action: { kind: 'page', page: 'page-2' } },
    { id: 'h', type: 'button', title: 'Về', action: { kind: 'page', page: 'trang-dau' } },
  ]
  const home = page([], { id: 'trang-dau', kind: 'home' })
  const r = layoutFrom(page(own), [home, page(own), page([], { id: 'page-2' })], META)
  assert.deepEqual(r.problems, [])
  assert.deepEqual(resource(JSON.parse(JSON.stringify(r.item))), r.item)
  assert.deepEqual(r.item!.blocks.map((b) => b.id), ['text', 'r', 'l', 'a', 'p', 'h'])
  assert.doesNotMatch(JSON.stringify(r.item), /ke-toan|11111111|stage1|Khách A|ban-hang|page-2|trang-dau/)
  assert.deepEqual(r.item!.blocks[2].when, [{ field: 'sku', op: 'filled' }])
  assert.deepEqual(r.item!.blocks[5].action, { kind: 'page', page: 'home' })
  assert.equal(r.left.length, 6)
  added(addLayout(stock, defaultWorkspace(), r.item!, firstMatches(r.item!, stock, 'custom')))
})

test('a page of one case is shared as a group of blocks; a page with only its form cannot be shared', () => {
  assert.equal(layoutFrom(page([{ id: 'h', type: 'history' }], { kind: 'record' }), [], META).item!.use, 'blocks')
  const form = layoutFrom(page([{ id: 'f', type: 'form' }], { kind: 'create' }), [], META)
  assert.deepEqual([form.item, form.problems.length], [null, 1])
})

test('private text, a bad id and a bad version stop the export with a reason', () => {
  const problems = (blocks: Block[], more: object = {}) => layoutFrom(page(blocks), [], { ...META, ...more }).problems.join(' ')
  assert.match(problems([{ id: 't', type: 'text', text: 'Gọi 0912 345 678' }]), /số điện thoại/)
  assert.match(problems([{ id: 't', type: 'divider' }], { id: 'A' }), /Mã mẫu/)
  assert.match(problems([{ id: 't', type: 'divider' }], { version: '1' }), /Phiên bản/)
  assert.match(problems([{ id: 't', type: 'divider' }], { title: '' }), /Tên mẫu/)
})
