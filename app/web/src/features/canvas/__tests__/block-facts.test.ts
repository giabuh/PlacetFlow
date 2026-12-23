// SPDX-License-Identifier: Apache-2.0
// What the hover card and the side panel's overview say about a block, from the graph, the data map and the findings.
import test from 'node:test'
import assert from 'node:assert/strict'
import { blockFacts, groupLabels, type BlockFacts } from '../model/block-facts.ts'
import { CATALOG } from './test-catalog.ts'
import type { CanvasDataMap, CanvasEdge, CanvasField, CanvasFieldType, CanvasFinding, CanvasGraph, CanvasNode, CanvasTable, NodeKind } from '../model/types.ts'

const field = (id: string, name: string, type: CanvasFieldType = 'string'): CanvasField => ({ id, name, type, required: false })
const node = (id: string, kind: NodeKind, props: Record<string, unknown>, extra: Record<string, unknown> = {}): CanvasNode => ({ id, kind, name: id, props, timer: null, position: { x: 0, y: 0 }, size: { w: 96, h: 96 }, ...extra } as CanvasNode)
const edge = (id: string, source: string, port: string, target: string, label = ''): CanvasEdge => ({ id, source, port, target, label })
const table = { key: 't', name: 'T', role: 'value', inputs: [{ var: 'so', type: 'number', label: '' }], outputs: [{ name: 'cap', type: 'string', label: 'Cấp' }],
  rows: [{ id: 'r1', cells: ['> 100'], out: ['"GĐ"'], note: '' }, { id: 'r2', cells: ['-'], out: ['"TP"'], note: '' }] } as CanvasTable
const G = {
  nodes: [
    node('start', 'start', { fields: [field('so', 'Số tiền', 'long'), field('ly', 'Lý do')] }),
    node('lk', 'lookup', {}), node('rl', 'rule', { table: 't' }), node('br', 'branch', { rows: [{ id: 'b1', when: [{ var: 'so', op: '>', value: 100 }] }], otherwise: true }),
    node('ap', 'approval', { groups: ['hanh-chinh'], groupFrom: null, decisions: ['duyet', 'tu-choi', 'bo-sung'] }, { timer: { duration: 'P3D' } }),
    node('ok', 'end', { outcome: 'approved' }), node('no', 'end', { outcome: 'rejected' }),
  ],
  edges: [edge('e1', 'start', 'out', 'lk'), edge('e2', 'lk', 'out', 'rl'), edge('e3', 'rl', 'out', 'br'), edge('e4', 'br', 'b1', 'ap'), edge('e5', 'br', 'otherwise', 'no'),
    edge('e6', 'ap', 'duyet', 'ok'), edge('e7', 'ap', 'tu-choi', 'no'), edge('e8', 'ap', 'timer', 'no')],
  lookups: [{ order: 1, name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }],
  tables: [table], notes: [], screening: { criteria: ['a', 'b'] }, document: { template: 'phieu-phe-duyet' },
} as unknown as CanvasGraph
const dataMap: CanvasDataMap = {
  so: { producers: ['start'], users: ['rl', 'br'], personal: false },
  hs_ten: { producers: ['lk'], users: ['rl'], personal: true }, hs_ma: { producers: ['lk'], users: [], personal: false }, hs_found: { producers: ['lk'], users: ['br'], personal: false },
  cap: { producers: ['rl'], users: [], personal: false }, decision: { producers: ['ap'], users: [], personal: false },
}
const facts = (id: string, extra: Record<string, unknown> = {}, opts?: { full?: boolean }) => blockFacts(G.nodes.find((n) => n.id === id)!, G, { catalog: CATALOG, dataMap, findings: [], ...extra }, opts)
const row = (f: BlockFacts, label: string) => f.rows.find((r) => r.label === label || r.word === label)!

test('groupLabels reads one source once, two columns of it as a count, and drops the found flag', () => {
  assert.deepEqual(groupLabels(['Hồ sơ: có dữ liệu', 'Hồ sơ · Chức vụ']), ['Hồ sơ'])
  assert.deepEqual(groupLabels(['Hồ sơ · Chức vụ', 'Số tiền', 'Hồ sơ · Họ tên']), ['Hồ sơ (2 mục)', 'Số tiền'])
  assert.deepEqual(groupLabels(['A', 'A']), ['A'])
})

test('rule: DÙNG groups by source, RA lists what it makes, then TIẾP THEO and the rule count', () => {
  const f = facts('rl')
  assert.deepEqual(row(f, 'DÙNG').chips, ['Hồ sơ nhân viên', 'Số tiền'])
  assert.deepEqual(row(f, 'RA').chips, ['Cấp'])
  assert.deepEqual(row(f, 'TIẾP THEO'), { port: 'out', word: 'TIẾP THEO', tone: 'label', to: 'br' })
  assert.equal(f.meta, '2 luật')
  assert.deepEqual([f.title, f.kind, f.icon], ['rl', 'Quy tắc tính', 'rule'])
})

test('branch: one row per connected port with its target, the sentence as the word', () => {
  const f = facts('br')
  assert.equal(f.rows.length, 2)
  assert.deepEqual(f.rows.map((r) => [r.word, r.to]), [['Số tiền lớn hơn 100', 'ap'], ['Còn lại', 'no']])
})

test('approval: who, the deadline, one row per decision and the timer, plus the first finding', () => {
  const f = facts('ap', { findings: [{ node: 'ap', severity: 'warning', message: 'Nhóm này ít người' }, { node: 'ap', severity: 'error', message: 'Thiếu cổng' }] as CanvasFinding[] })
  assert.equal(row(f, 'AI DUYỆT').text, 'Hành chính')
  assert.equal(row(f, 'HẠN').text, '3 ngày')
  assert.deepEqual(f.rows.filter((r) => r.icon).map((r) => [r.icon, r.word, r.to]), [['check', 'Duyệt', 'ok'], ['x', 'Từ chối', 'no']]) // bo-sung has no edge: omitted
  assert.equal(row(f, 'HẾT GIỜ').to, 'no')
  assert.equal(f.meta, '3 quyết định')
  assert.deepEqual(f.finding, { severity: 'error', message: 'Thiếu cổng' })
  assert.deepEqual(f.badges, { errors: 1, warnings: 1, personal: false })
  assert.equal(facts('ap').finding, undefined)
})

test('lookup: NGUỒN and LẤY (column names, no found flag)', () => {
  const f = facts('lk')
  assert.deepEqual(row(f, 'NGUỒN').chips, ['Hồ sơ nhân viên'])
  assert.deepEqual(row(f, 'LẤY').chips, ['Mã', 'Họ tên'])
  assert.equal(row(f, 'TIẾP THEO').to, 'rl')
  assert.equal(f.badges.personal, true)
})

test('start and end: one line; screening and issue read their own data', () => {
  assert.equal(facts('start').line, 'Điểm bắt đầu · người gửi điền 2 mục')
  assert.equal(facts('ok').line, 'Kết quả cuối: được duyệt')
  assert.equal(facts('no').line, 'Kết quả cuối: bị từ chối')
  assert.deepEqual(facts('ok').rows, [])
  const scr = blockFacts(node('sc', 'screening', {}, { timer: { duration: 'PT2H' } }), G, { catalog: CATALOG })
  assert.equal(row(scr, 'TIÊU CHÍ').text, '2 tiêu chí')
  assert.equal(scr.meta, 'Hạn 2 giờ')
  assert.equal(row(blockFacts(node('is', 'issue', {}), G, { catalog: CATALOG }), 'MẪU').text, 'Phiếu phê duyệt')
})

test('a row with no data is absent; chips cap at 4 with a count unless full', () => {
  const bare = blockFacts(node('ap2', 'approval', { groups: null, groupFrom: null, decisions: ['duyet'] }), G, { catalog: CATALOG })
  assert.deepEqual(bare.rows, [])
  assert.equal(bare.meta, '1 quyết định')
  const many = { ...Object.fromEntries('abcdef'.split('').map((c) => [`f${c}`, { producers: [], users: ['rl'], personal: false }])) }
  const g = { ...G, nodes: G.nodes.map((n) => (n.id === 'start' ? { ...n, props: { fields: 'abcdef'.split('').map((c) => field(`f${c}`, `Mục ${c}`)) } } : n)) } as CanvasGraph
  const rl = g.nodes.find((n) => n.id === 'rl')!
  const short = blockFacts(rl, g, { catalog: CATALOG, dataMap: many }).rows[0]
  assert.deepEqual([short.chips!.length, short.more], [4, 2])
  const long = blockFacts(rl, g, { catalog: CATALOG, dataMap: many }, { full: true }).rows[0]
  assert.deepEqual([long.chips!.length, long.more], [6, 0])
})

test('staff: the who row reads NGƯỜI XỬ LÝ, and says so when no one is chosen; approval keeps AI DUYỆT', () => {
  const staff = (props: Record<string, unknown>) => blockFacts(node('st', 'staff', { fields: [], ...props }), G, { catalog: CATALOG, dataMap, findings: [] })
  const chosen = staff({ groups: ['hanh-chinh'] })
  assert.equal(row(chosen, 'NGƯỜI XỬ LÝ').text, 'Hành chính')
  assert.equal(row(chosen, 'AI DUYỆT'), undefined)
  assert.equal(row(staff({ groups: [] }), 'NGƯỜI XỬ LÝ').text, 'Chưa chọn ai xử lý')
  assert.equal(row(facts('ap'), 'AI DUYỆT').text, 'Hành chính')
})

test('staff: a block called by number says so', () => {
  const staff = (props: Record<string, unknown>) => blockFacts(node('st', 'staff', { fields: [], groups: ['hanh-chinh'], ...props }), G, { catalog: CATALOG, dataMap, findings: [] })
  assert.equal(row(staff({ dispatch: true }), 'GỌI SỐ').text, 'Theo số thứ tự')
  assert.ok(!JSON.stringify(staff({})).includes('GỌI SỐ'))
})
