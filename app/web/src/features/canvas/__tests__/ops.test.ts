// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyOps, moveOps, connectOps, removeOps, cannotRemove, setTimerOps } from '../model/ops.ts'
import { checkGraphShape } from '../../../../../server/canvas/shape.ts'
import type { ApprovalNode, CanvasEdge, CanvasGraph, CanvasNode, GraphOp, RuleNode, StartNode } from '../model/types.ts'

const base = (): CanvasGraph => JSON.parse(readFileSync(new URL('../../../../../server/canvas/__tests__/fixtures/minimal.json', import.meta.url), 'utf8'))
const node = (id: string): CanvasNode => ({ id, kind: 'revise', name: id, position: { x: 1, y: 2 }, size: { w: 240, h: 96 }, doc: '', props: { fields: [] }, parts: {}, timer: null })
const edge = (id: string, source: string, target: string, port = 'out'): CanvasEdge => ({ id, source, port, target, label: '' })
const ok = (g: CanvasGraph) => assert.deepEqual(checkGraphShape(g).findings, [])
const run = (g: CanvasGraph, ops: GraphOp[]) => {
  const before = structuredClone(g)
  const out = applyOps(g, ops)
  assert.deepEqual(g, before, 'input untouched')
  ok(out)
  return out
}

test('fixture is shape-valid', () => ok(base()))

test('addNode and addEdge, duplicates and missing ends throw', () => {
  const g = run(base(), [{ op: 'addNode', node: node('revise1') }, { op: 'addEdge', edge: edge('fe1', 'revise1', 'end-approved') }])
  assert.ok(g.nodes.some((n) => n.id === 'revise1') && g.edges.some((e) => e.id === 'fe1'))
  assert.throws(() => applyOps(base(), [{ op: 'addNode', node: node('start') }]), /^Error: op: duplicate id/)
  assert.throws(() => applyOps(base(), [{ op: 'addNode', node: node('approval1Gw') }]), /duplicate/)
  assert.throws(() => applyOps(base(), [{ op: 'addEdge', edge: edge('fz', 'start', 'nope') }]), /missing node/)
})

test('addEdge on the timer port sets timer.edge, removeEdge clears it', () => {
  let g = applyOps(base(), [{ op: 'addNode', node: node('revise1') }, { op: 'setProps', id: 'revise1', path: 'timer', value: { id: 'revise1Timer', duration: 'PT1H', edge: null } }])
  g = run(g, [{ op: 'addEdge', edge: edge('ft', 'revise1', 'end-approved', 'timer') }])
  assert.equal(g.nodes.find((n) => n.id === 'revise1')!.timer!.edge, 'ft')
  g = run(g, [{ op: 'removeEdge', id: 'ft' }])
  assert.equal(g.nodes.find((n) => n.id === 'revise1')!.timer!.edge, null)
  assert.throws(() => applyOps(base(), [{ op: 'addEdge', edge: edge('ft', 'start', 'end-approved', 'timer') }]), /no timer/)
  assert.throws(() => applyOps(base(), [{ op: 'removeEdge', id: 'zz' }]), /no edge/)
})

test('setProps timer null removes the timer edge', () => {
  let g = applyOps(base(), [{ op: 'addNode', node: node('revise1') }, { op: 'setProps', id: 'revise1', path: 'timer', value: { id: 'revise1Timer', duration: 'PT1H', edge: null } },
    { op: 'addEdge', edge: edge('ft', 'revise1', 'end-approved', 'timer') }])
  g = run(g, setTimerOps({ id: 'revise1' } as CanvasNode, null))
  assert.equal(g.nodes.find((n) => n.id === 'revise1')!.timer, null)
  assert.equal(g.edges.some((e) => e.id === 'ft'), false)
})

test('setProps sets nested paths on nodes and notes, refuses bad ones', () => {
  const g = run(base(), [{ op: 'setProps', id: 'approval1', path: 'props.exceptionNote', value: false }, { op: 'setProps', id: 'start', path: 'name', value: 'X' }])
  assert.equal((g.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.exceptionNote, false)
  for (const path of ['', 'id', 'props.nope.deep', 'props.__proto__.x', 'kind', 'props..x']) {
    assert.throws(() => applyOps(base(), [{ op: 'setProps', id: 'start', path, value: 1 }]), /^Error: op: path/, path)
  }
  assert.throws(() => applyOps(base(), [{ op: 'setProps', id: 'nope', path: 'name', value: 1 }]), /no node or note/)
  assert.throws(() => applyOps(base(), [{ op: 'setProps', id: 'start', path: 'props.fields.0.name.x', value: 1 }]), /path/)
  assert.equal(({} as { x?: unknown }).x, undefined)
})

test('setProcess adds and removes a note, refuses other roots', () => {
  const note = { id: 'note1', text: 'a', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: 'start', linkId: 'note1Link' }
  let g = run(base(), [{ op: 'setProcess', path: 'notes', value: [note] }])
  assert.equal(g.notes.length, 1)
  g = run(g, [{ op: 'setProps', id: 'note1', path: 'text', value: 'b' }])
  assert.equal(g.notes[0].text, 'b')
  g = run(g, [{ op: 'setProcess', path: 'notes', value: [] }])
  assert.equal(g.notes.length, 0)
  run(base(), [{ op: 'setProcess', path: 'process.name', value: 'Tên mới' }])
  for (const path of ['nodes', 'edges', 'format', 'tables', '']) assert.throws(() => applyOps(base(), [{ op: 'setProcess', path, value: [] }]), /path/, path)
})

test('setTable adds, edits, replaces and removes', () => {
  const t = { key: 'mauThu_t1', file: 't1', fileId: 'mauThuT1', fileName: 'n', name: 'n', hit: 'FIRST', role: 'value', inputs: [], outputs: [], rows: [] }
  let g = run(base(), [{ op: 'setTable', key: 'mauThu_t1', path: '', value: t }])
  assert.equal(g.tables.length, 2)
  g = run(g, [{ op: 'setTable', key: 'mauThu_t1', path: 'name', value: 'm' }])
  assert.equal(g.tables[1].name, 'm')
  g = run(g, [{ op: 'setTable', key: 'mauThu_t1', path: '', value: { ...t, name: 'k' } }])
  assert.equal(g.tables.length, 2)
  g = run(g, [{ op: 'setTable', key: 'mauThu_t1', path: '', value: null }])
  assert.equal(g.tables.length, 1)
  assert.throws(() => applyOps(g, [{ op: 'setTable', key: 'zz', path: '', value: null }]), /no table/)
  assert.throws(() => applyOps(g, [{ op: 'setTable', key: 'zz', path: 'name', value: 1 }]), /no table/)
})

test('removeNode drops its edges and detaches notes; unknown op and id throw', () => {
  const note = { id: 'note1', text: 'a', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: 'revise1', linkId: 'note1Link' }
  let g = applyOps(base(), [{ op: 'addNode', node: node('revise1') }, { op: 'addEdge', edge: edge('fe1', 'start', 'revise1') }, { op: 'setProcess', path: 'notes', value: [note] }])
  g = run(g, [{ op: 'removeNode', id: 'revise1' }])
  assert.equal(g.edges.some((e) => e.id === 'fe1'), false)
  assert.deepEqual([g.notes[0].attachedTo, g.notes[0].linkId], [null, null])
  assert.throws(() => applyOps(base(), [{ op: 'removeNode', id: 'zz' }]), /no node/)
  assert.throws(() => applyOps(base(), [{ op: 'explode' } as unknown as GraphOp]), /^Error: op: unknown op/)
})

test('moveOps and connectOps', () => {
  const g = run(base(), moveOps({ start: { x: 5, y: 6 } }))
  assert.deepEqual(g.nodes[0].position, { x: 5, y: 6 })
  let h = applyOps(base(), [{ op: 'addNode', node: node('revise1') }])
  h = run(h, connectOps(h, { source: 'start', port: 'out', target: 'revise1' }))
  const before = h.edges.filter((e) => e.source === 'start' && e.port === 'out')
  assert.equal(before.length, 1)
  const ops = connectOps(h, { source: 'start', port: 'out', target: 'end-approved' })
  assert.equal(ops[0].op, 'removeEdge')
  h = run(h, ops)
  const now = h.edges.filter((e) => e.source === 'start' && e.port === 'out')
  assert.deepEqual(now.map((e) => e.target), ['end-approved'])
  assert.notEqual(now[0].id, before[0].id)
})

test('removeOps keeps start and nulls document / screening with the last block', () => {
  const g = base()
  assert.deepEqual(removeOps(g, ['start']), [])
  const ops = removeOps(g, ['issue1'])
  assert.deepEqual(ops.map((o) => o.op), ['removeNode', 'setProcess'])
  assert.equal(run(g, ops).document, null)
  const two = applyOps(g, [{ op: 'addNode', node: { ...g.nodes.find((n) => n.id === 'issue1')!, id: 'issue2', parts: { gateway: 'issue2Gw', toFlow: 'issue2Done' } } as CanvasNode }])
  assert.equal(removeOps(two, ['issue1']).some((o) => o.op === 'setProcess'), false)
  assert.equal(removeOps(two, ['issue1', 'issue2']).some((o) => o.op === 'setProcess'), true)
  const s = applyOps(g, [{ op: 'setProcess', path: 'screening', value: { criteria: [], normal: [], fields: [], context: [], attachment: false } }])
  assert.equal(run(s, removeOps(s, ['screen1'])).screening, null)
})

test('removeOps removes a lone edge', () => {
  const g = applyOps(base(), [{ op: 'addNode', node: node('revise1') }, { op: 'addEdge', edge: edge('fe1', 'start', 'revise1') }])
  const out = run(g, removeOps(g, ['fe1']))
  assert.equal(out.edges.length, g.edges.length - 1)
})

test('setTable refuses a value whose key differs', () => {
  const t = { key: 'a_t1', file: 't1', fileId: 'aT1', fileName: 'n', name: 'n', hit: 'FIRST', role: 'value', inputs: [], outputs: [], rows: [] }
  assert.throws(() => applyOps(base(), [{ op: 'setTable', key: 'other', path: '', value: t }]), /^Error: op: table key/)
})

test('setProps refuses inherited and array-property targets', () => {
  const g = base()
  ;(g.nodes[0] as StartNode).props.fields = [{ id: 'a', name: 'a', type: 'string', required: false }]
  for (const path of ['props.fields.length', 'props.fields.x', 'props.toString', 'props.fields.0.hasOwnProperty']) {
    assert.throws(() => applyOps(g, [{ op: 'setProps', id: 'start', path, value: 1 }]), /^Error: op: path/, path)
  }
  run(g, [{ op: 'setProps', id: 'start', path: 'props.fields.0.name', value: 'b' }])
})

test('removeOps removes the table of a removed rule unless another rule shares it', () => {
  const g = base()
  const key = (g.nodes.find((n) => n.id === 'rule1') as RuleNode).props.table
  const ops = removeOps(g, ['rule1'])
  assert.deepEqual(ops.filter((o) => o.op === 'setTable'), [{ op: 'setTable', key, path: '', value: null }])
  assert.equal(run(g, ops).tables.some((t) => t.key === key), false)
  const shared = applyOps(g, [{ op: 'addNode', node: { ...g.nodes.find((n) => n.id === 'rule1')!, id: 'rule2' } as CanvasNode }])
  assert.equal(removeOps(shared, ['rule1']).some((o) => o.op === 'setTable'), false)
  assert.equal(removeOps(shared, ['rule1', 'rule2']).filter((o) => o.op === 'setTable').length, 1)
})

test('a rule table stays while a branch still uses it; setTable refuses an undefined value', () => {
  const g = base()
  const rule = g.nodes.find((n) => n.id === 'rule1') as RuleNode
  const branch = { ...node('gw1'), kind: 'branch', props: { rows: [], otherwise: true }, parts: { dmn: { task: 'gw1Dmn', table: rule.props.table, flow: 'gw1DmnDone' } } } as CanvasNode
  const both = applyOps(g, [{ op: 'addNode', node: branch }])
  assert.equal(removeOps(both, ['rule1']).some((o) => o.op === 'setTable'), false)
  assert.throws(() => applyOps(g, [{ op: 'setTable', key: 'x', path: '', value: undefined }]), /^Error: op: table value/)
  assert.throws(() => applyOps(g, [{ op: 'setTable', key: rule.props.table, path: 'name', value: undefined }]), /^Error: op: table value/)
})

test('removeOps never leaves the graph without an end; cannotRemove says why', () => {
  const g = base()
  const end = (id: string): CanvasNode => ({ ...g.nodes.find((n) => n.id === 'end-approved')!, id, name: id })
  const three = applyOps(g, [{ op: 'addNode', node: end('end-approved-2') }])
  const ends = three.nodes.filter((n) => n.kind === 'end').map((n) => n.id)
  const all = removeOps(three, ends)
  assert.equal(all.filter((o) => o.op === 'removeNode').length, ends.length - 1)
  assert.equal(run(three, all).nodes.filter((n) => n.kind === 'end').length, 1)
  assert.equal(removeOps(three, [ends[0]]).length, 1)
  const one = { ...g, nodes: g.nodes.filter((n) => n.kind !== 'end' || n.id === 'end-approved') }
  assert.equal(removeOps(one, ['end-approved']).some((o) => o.op === 'removeNode'), false)
  assert.equal(cannotRemove(g, ['start']), 'Không xóa được bước Người gửi nộp hồ sơ')
  assert.equal(cannotRemove(g, ends), 'Quy trình cần ít nhất một kết quả')
  assert.equal(cannotRemove(three, [ends[0]]), null)
  assert.equal(cannotRemove(g, ['issue1']), null)
})
