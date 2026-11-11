// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyOps } from '../model/ops.js'
import { copyOf, duplicateOps, getClipboard, pasteOps, setClipboard, clearClipboard } from '../model/clipboard.js'

const node = (id, kind, x, y = 0, over = {}) => ({ id, kind, name: id, position: { x, y }, size: { w: 96, h: 96 }, doc: '', props: {}, parts: {}, timer: null, ...over })
const table = (key, file, name) => ({ key, file, fileId: `P${file}`, fileName: name, name, hit: 'FIRST', role: 'value', inputs: [], outputs: [], rows: [] })
const edge = (id, source, port, target) => ({ id, source, port, target, label: '' })
// start -> lookup1 -> rule1 -> approval1 (timer) -> end ; the approval's timer goes to end too
function graph(key = 'p') {
  return {
    process: { key }, lookups: [{ name: 'tc', view: 'v_tc', from: 'initiator', order: 1 }], tables: [table('p_t1', 't1', 'Luật A')], screening: null, document: null, notes: [], groups: [],
    nodes: [
      node('start', 'start', 0),
      node('lookup1', 'lookup', 200),
      node('rule1', 'rule', 400, 0, { props: { table: 'p_t1' } }),
      node('approval1', 'approval', 600, 0, { props: { groups: null, groupFrom: null, decisions: ['duyet'], exceptionNote: false }, parts: { gateway: 'approval1Gw', doneFlow: 'approval1Done' }, timer: { id: 'approval1Timer', duration: 'PT1H', edge: 'f5' } }),
      node('end1', 'end', 800, 0, { props: { outcome: 'approved' } }),
    ],
    edges: [edge('f1', 'start', 'out', 'lookup1'), edge('f2', 'lookup1', 'out', 'rule1'), edge('f3', 'rule1', 'out', 'approval1'), edge('f4', 'approval1', 'duyet', 'end1'), edge('f5', 'approval1', 'timer', 'end1')],
  }
}

test('copyOf takes the blocks, the edges between them, their tables and the lookups; the start block is skipped', () => {
  const p = copyOf(graph(), ['start', 'lookup1', 'rule1'])
  assert.equal(p.v, 1)
  assert.equal(p.from, 'p')
  assert.deepEqual(p.nodes.map((n) => n.id), ['lookup1', 'rule1'])
  assert.deepEqual(p.edges.map((e) => e.id), ['f2'])
  assert.deepEqual(p.tables.map((t) => t.key), ['p_t1'])
  assert.equal(p.lookups.length, 1)
  assert.equal('lookups' in copyOf(graph(), ['rule1']), false)
  assert.equal(copyOf(graph(), ['start']), null)
})

test('paste in the same process: new ids, shared table, internal edges only, relative positions, one undo step', () => {
  const g = graph()
  const p = copyOf(g, ['lookup1', 'rule1'])
  const { ops, ids } = pasteOps(g, p, { x: 200, y: 400 })
  const next = applyOps(g, ops)
  assert.equal(ids.length, 2)
  assert.equal(new Set([...next.nodes.map((n) => n.id), ...next.edges.map((e) => e.id)]).size, next.nodes.length + next.edges.length)
  const [l, r] = ids.map((id) => next.nodes.find((n) => n.id === id))
  assert.equal(r.props.table, 'p_t1', 'the table is shared')
  assert.equal(next.tables.length, 1)
  assert.deepEqual([r.position.x - l.position.x, r.position.y - l.position.y], [200, 0], 'relative layout kept')
  assert.deepEqual(l.position, { x: 200, y: 400 }, 'top-left at the point')
  const added = next.edges.filter((e) => !g.edges.some((x) => x.id === e.id))
  assert.deepEqual(added.map((e) => [e.source, e.target]), [[l.id, r.id]])
  assert.equal(next.lookups.length, 1, 'lookups unchanged')
  assert.equal(JSON.stringify(g), JSON.stringify(graph()), 'the input graph is untouched')
})

test('a paste that lands on a block is pushed right and down in steps of 40 until it is clear', () => {
  const g = graph()
  const p = copyOf(g, ['rule1'])
  const { ops, ids } = pasteOps(g, p, { x: 400, y: 0 })
  assert.deepEqual(applyOps(g, ops).nodes.find((n) => n.id === ids[0]).position, { x: 520, y: 120 })
})

test('paste into another process adds the tables under new keys, renames on a clash, and adds the lookups', () => {
  const src = graph('p')
  const p = copyOf(src, ['lookup1', 'rule1'])
  const target = graph('q')
  target.lookups = []
  target.nodes = [node('start', 'start', 0)]
  target.edges = []
  target.tables = [table('q_t1', 't1', 'Luật A')]
  const { ops, ids } = pasteOps(target, p, { x: 0, y: 200 })
  const next = applyOps(target, ops)
  const rule = next.nodes.find((n) => n.id === ids[1])
  assert.equal(next.tables.length, 2)
  const added = next.tables.find((t) => t.key === rule.props.table)
  assert.notEqual(added.key, 'p_t1')
  assert.equal(added.name, 'Luật A (bản sao)')
  assert.notEqual(added.file, 't1')
  assert.deepEqual(next.lookups.map((l) => l.name), ['tc'])
})

test('paste into another process refuses a lookup that exists with another configuration', () => {
  const p = copyOf(graph('p'), ['lookup1'])
  const target = graph('q')
  target.lookups = [{ name: 'tc', view: 'other', from: 'initiator', order: 1 }]
  const r = pasteOps(target, p, { x: 0, y: 300 })
  assert.deepEqual([r.ops, r.ids], [[], []])
  assert.equal(r.error, 'Quy trình này đã có nguồn tra "tc" khác cấu hình')
})

test('a timer keeps its settings but its edge only if that edge was copied', () => {
  const g = graph()
  const lone = pasteOps(g, copyOf(g, ['approval1']), { x: 0, y: 300 })
  const a = applyOps(g, lone.ops).nodes.find((n) => n.id === lone.ids[0])
  assert.deepEqual([a.timer.duration, a.timer.edge], ['PT1H', null])
  assert.notEqual(a.timer.id, 'approval1Timer')
  assert.notEqual(a.parts.gateway, 'approval1Gw')
  const both = pasteOps(g, copyOf(g, ['approval1', 'end1']), { x: 0, y: 300 })
  const next = applyOps(g, both.ops)
  const b = next.nodes.find((n) => n.id === both.ids[0])
  assert.equal(next.edges.find((e) => e.id === b.timer.edge).port, 'timer')
})

test('the clipboard keeps the payload in memory and in localStorage; a broken value is ignored', () => {
  const store = {}
  globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = v }, removeItem: (k) => { delete store[k] } }
  try {
    clearClipboard()
    assert.equal(getClipboard(), null)
    const p = copyOf(graph(), ['rule1'])
    setClipboard(p)
    assert.deepEqual(JSON.parse(store['dxos.canvas.clipboard']), p)
    clearClipboard()
    store['dxos.canvas.clipboard'] = JSON.stringify(p)
    assert.deepEqual(getClipboard(), p, 'read back from storage')
    clearClipboard()
    store['dxos.canvas.clipboard'] = '{nope'
    assert.equal(getClipboard(), null)
    globalThis.localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } }
    setClipboard(p)
    assert.deepEqual(getClipboard(), p, 'in memory when storage throws')
  } finally {
    delete globalThis.localStorage
    clearClipboard()
  }
})

test('duplicate pastes beside the blocks and returns null for the start block alone', () => {
  const g = graph()
  const { ops, ids } = duplicateOps(g, ['end1'])
  const n = applyOps(g, ops).nodes.find((x) => x.id === ids[0])
  assert.deepEqual(n.position, { x: 936, y: 0 })
  assert.equal(duplicateOps(g, ['start']), null)
})

test('a collapsed group copies its members and comes back as a group; the pasted ids are new', () => {
  const g = graph()
  g.groups = [{ id: 'nhom1', name: 'Tra và kiểm', nodes: ['lookup1', 'rule1'], collapsed: true, auto: false }]
  const p = copyOf(g, ['group:nhom1'])
  assert.deepEqual(p.nodes.map((n) => n.id), ['lookup1', 'rule1'])
  assert.deepEqual(p.groups.map((x) => x.id), ['nhom1'])
  assert.equal(copyOf(g, ['lookup1']).groups, undefined, 'a group goes only when all its members do')
  const { ops, ids } = pasteOps(g, p, { x: 0, y: 300 })
  const next = applyOps(g, ops)
  assert.equal(next.groups.length, 2)
  assert.deepEqual(next.groups[1], { id: 'nhom2', name: 'Tra và kiểm', nodes: ids, collapsed: true, auto: false })
})
