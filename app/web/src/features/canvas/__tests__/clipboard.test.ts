// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyOps } from '../model/ops.ts'
import { copyOf, duplicateOps, getClipboard, pasteOps, setClipboard, clearClipboard, valid } from '../model/clipboard.ts'
import type { ApprovalNode, BranchNode, CanvasEdge, CanvasGraph, CanvasLookup, CanvasNode, CanvasTable, NodeKind, RuleNode } from '../model/types.ts'

const node = (id: string, kind: NodeKind, x: number, y = 0, over: Record<string, unknown> = {}): CanvasNode => ({ id, kind, name: id, position: { x, y }, size: { w: 96, h: 96 }, doc: '', props: {}, parts: {}, timer: null, ...over } as CanvasNode)
const table = (key: string, file: string, name: string): CanvasTable => ({ key, file, fileId: `P${file}`, fileName: name, name, hit: 'FIRST', role: 'value', inputs: [], outputs: [], rows: [] })
const edge = (id: string, source: string, port: string, target: string): CanvasEdge => ({ id, source, port, target, label: '' })
// start -> lookup1 -> rule1 -> approval1 (timer) -> end ; the approval's timer goes to end too
function graph(key = 'p'): CanvasGraph {
  return {
    process: { key }, lookups: [{ name: 'tc', view: 'v_tc', from: 'initiator', order: 1 }], tables: [{ ...table('p_t1', 't1', 'Luật A'), inputs: [{ name: 'tc_amount' }] }], screening: null, document: null, notes: [], groups: [],
    nodes: [
      node('start', 'start', 0),
      node('lookup1', 'lookup', 200),
      node('rule1', 'rule', 400, 0, { props: { table: 'p_t1' } }),
      node('approval1', 'approval', 600, 0, { props: { groups: null, groupFrom: null, decisions: ['duyet'], exceptionNote: false }, parts: { gateway: 'approval1Gw', doneFlow: 'approval1Done' }, timer: { id: 'approval1Timer', duration: 'PT1H', edge: 'f5' } }),
      node('end1', 'end', 800, 0, { props: { outcome: 'approved' } }),
    ],
    edges: [edge('f1', 'start', 'out', 'lookup1'), edge('f2', 'lookup1', 'out', 'rule1'), edge('f3', 'rule1', 'out', 'approval1'), edge('f4', 'approval1', 'duyet', 'end1'), edge('f5', 'approval1', 'timer', 'end1')],
  } as unknown as CanvasGraph
}

test('paste remaps field collisions, keeps operation pins and reports missing inputs', () => {
  const src = graph('source')
  const staff = node('staff1', 'staff', 0, 300, { props: { groups: null, groupFrom: null, fields: [{ id: 'studentCode', name: 'Mã', type: 'string', required: true }] } })
  const pin = { plugin: 'training-tools', major: 1, operation: 'checkCode', version: '1.0.0', inputs: { code: 'studentCode' }, config: { format: 'digits' } }
  src.nodes.push(node('plugin1', 'plugin', 200, 300, { props: pin, parts: { gateway: 'plugin1Gw', toFlow: 'plugin1Done', ports: ['valid', 'invalid'] } }), staff)
  const dest = graph('other')
  dest.nodes.push(structuredClone(staff))
  const payload = copyOf(src, ['staff1', 'plugin1'])!
  assert.equal(valid(payload), true)
  const copied = pasteOps(dest, payload, { x: 0, y: 600 })
  const after = applyOps(dest, copied.ops)
  const [plugin, person] = copied.ids.map((id) => after.nodes.find((n) => n.id === id)!)
  assert.equal(person.kind, 'staff')
  assert.equal(plugin.kind, 'plugin')
  const mapped = person.props.fields[0].id
  assert.notEqual(mapped, 'studentCode')
  assert.deepEqual(plugin.props, { ...pin, inputs: { code: mapped } })
  assert.equal(copied.unresolved, undefined)
  assert.deepEqual(pasteOps(graph('other'), copyOf(src, ['plugin1'])!, { x: 0, y: 0 }).unresolved, ['studentCode'])
  payload.nodes[0].props = {} as never
  assert.equal(valid(payload), false)
})

test('copyOf takes the blocks, the edges between them, their tables and the lookups; the start block is skipped', () => {
  const p = copyOf(graph(), ['start', 'lookup1', 'rule1'])!
  assert.equal(p.v, 1)
  assert.equal(p.from, 'p')
  assert.deepEqual(p.nodes.map((n) => n.id), ['lookup1', 'rule1'])
  assert.deepEqual(p.edges.map((e) => e.id), ['f2'])
  assert.deepEqual(p.tables.map((t) => t.key), ['p_t1'])
  assert.equal(p.lookups!.length, 1)
  assert.equal('lookups' in copyOf(graph(), ['rule1'])!, false)
  assert.equal(copyOf(graph(), ['start']), null)
})

test('paste in the same process: new ids, shared table, internal edges only, relative positions, one undo step', () => {
  const g = graph()
  const p = copyOf(g, ['lookup1', 'rule1'])!
  const { ops, ids } = pasteOps(g, p, { x: 200, y: 400 })
  const next = applyOps(g, ops)
  assert.equal(ids.length, 2)
  assert.equal(new Set([...next.nodes.map((n) => n.id), ...next.edges.map((e) => e.id)]).size, next.nodes.length + next.edges.length)
  const [l, r] = ids.map((id) => next.nodes.find((n) => n.id === id)!)
  assert.equal((r as RuleNode).props.table, 'p_t1', 'the table is shared')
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
  const p = copyOf(g, ['rule1'])!
  const { ops, ids } = pasteOps(g, p, { x: 400, y: 0 })
  assert.deepEqual(applyOps(g, ops).nodes.find((n) => n.id === ids[0])!.position, { x: 520, y: 120 })
})

test('paste into another process adds the tables under new keys, renames on a clash, and adds the lookups', () => {
  const src = graph('p')
  const p = copyOf(src, ['lookup1', 'rule1'])!
  const target = graph('q')
  target.lookups = []
  target.nodes = [node('start', 'start', 0)]
  target.edges = []
  target.tables = [table('q_t1', 't1', 'Luật A')]
  const { ops, ids } = pasteOps(target, p, { x: 0, y: 200 })
  const next = applyOps(target, ops)
  const rule = next.nodes.find((n) => n.id === ids[1]) as RuleNode
  assert.equal(next.tables.length, 2)
  const added = next.tables.find((t) => t.key === rule.props.table)!
  assert.notEqual(added.key, 'p_t1')
  assert.equal(added.name, 'Luật A (bản sao)')
  assert.notEqual(added.file, 't1')
  assert.deepEqual(next.lookups.map((l) => l.name), ['tc'])
})

test('paste into another process refuses a lookup that exists with another configuration', () => {
  const p = copyOf(graph('p'), ['lookup1', 'rule1'])!
  const target = graph('q')
  target.lookups = [{ name: 'tc', view: 'other', from: 'initiator', order: 1 } as CanvasLookup]
  const r = pasteOps(target, p, { x: 0, y: 300 })
  assert.deepEqual([r.ops, r.ids], [[], []])
  assert.equal(r.error, 'Quy trình này đã có nguồn tra "tc" khác cấu hình')
})

test('a timer keeps its settings but its edge only if that edge was copied', () => {
  const g = graph()
  const lone = pasteOps(g, copyOf(g, ['approval1'])!, { x: 0, y: 300 })
  const a = applyOps(g, lone.ops).nodes.find((n) => n.id === lone.ids[0]) as ApprovalNode
  assert.deepEqual([a.timer!.duration, a.timer!.edge], ['PT1H', null])
  assert.notEqual(a.timer!.id, 'approval1Timer')
  assert.notEqual(a.parts.gateway, 'approval1Gw')
  const both = pasteOps(g, copyOf(g, ['approval1', 'end1'])!, { x: 0, y: 300 })
  const next = applyOps(g, both.ops)
  const b = next.nodes.find((n) => n.id === both.ids[0])!
  assert.equal(next.edges.find((e) => e.id === b.timer!.edge)!.port, 'timer')
})

test('the clipboard keeps the payload in memory and in localStorage; a broken value is ignored', () => {
  const store: Record<string, string> = {}
  globalThis.localStorage = { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v }, removeItem: (k: string) => { delete store[k] } } as unknown as Storage
  try {
    clearClipboard()
    assert.equal(getClipboard(), null)
    const p = copyOf(graph(), ['rule1'])!
    setClipboard(p)
    assert.deepEqual(JSON.parse(store['placetflow.canvas.clipboard']), p)
    clearClipboard()
    store['placetflow.canvas.clipboard'] = JSON.stringify(p)
    assert.deepEqual(getClipboard(), p, 'read back from storage')
    clearClipboard()
    store['placetflow.canvas.clipboard'] = '{nope'
    assert.equal(getClipboard(), null)
    globalThis.localStorage = { getItem() { throw new Error('blocked') }, setItem() { throw new Error('blocked') }, removeItem() { throw new Error('blocked') } } as unknown as Storage
    setClipboard(p)
    assert.deepEqual(getClipboard(), p, 'in memory when storage throws')
  } finally {
    delete (globalThis as { localStorage?: Storage }).localStorage
    clearClipboard()
  }
})

test('duplicate pastes beside the blocks and returns null for the start block alone', () => {
  const g = graph()
  const { ops, ids } = duplicateOps(g, ['end1'])!
  const n = applyOps(g, ops).nodes.find((x) => x.id === ids[0])!
  assert.deepEqual(n.position, { x: 936, y: 0 })
  assert.equal(duplicateOps(g, ['start']), null)
})

test('copying all members of a manual group carries the group, and it comes back as a group; the pasted ids are new', () => {
  const g = graph()
  g.groups = [{ id: 'nhom1', name: 'Tra và kiểm', nodes: ['lookup1', 'rule1'], collapsed: true, auto: false }]
  const p = copyOf(g, ['lookup1', 'rule1'])!
  assert.deepEqual(p.nodes.map((n) => n.id), ['lookup1', 'rule1'])
  assert.deepEqual(p.groups!.map((x) => x.id), ['nhom1'])
  assert.equal(copyOf(g, ['lookup1'])!.groups, undefined, 'a group goes only when all its members do')
  const { ops, ids } = pasteOps(g, p, { x: 0, y: 300 })
  const next = applyOps(g, ops)
  assert.equal(next.groups!.length, 2)
  assert.deepEqual(next.groups![1], { id: 'nhom2', name: 'Tra và kiểm', nodes: ids, collapsed: true, auto: false })
})

const stored = (v: unknown) => {
  clearClipboard()
  const store: Record<string, string> = { 'placetflow.canvas.clipboard': typeof v === 'string' ? v : JSON.stringify(v) }
  globalThis.localStorage = { getItem: (k: string) => store[k] ?? null, setItem() {}, removeItem: (k: string) => { delete store[k] } } as unknown as Storage
  return store
}
const good = () => copyOf(graph(), ['lookup1', 'rule1', 'approval1', 'end1'])!

test('a stored payload is checked strictly; a bad one gives null and is dropped from storage', () => {
  try {
    assert.equal(valid(good()), true)
    const bad = {
      garbage: 'x', array: [], wrongVersion: { ...good(), v: 2 },
      noParts: (() => { const p = good(); delete (p.nodes[0] as { parts?: unknown }).parts; return p })(),
      startKind: (() => { const p = good(); (p.nodes[0] as { kind: string }).kind = 'start'; return p })(),
      unknownKind: (() => { const p = good(); (p.nodes[0] as { kind: string }).kind = 'edge'; return p })(),
      nanPosition: (() => { const p = good(); (p.nodes[0].position as { x: unknown }).x = null; return p })(),
      edgeToNowhere: (() => { const p = good(); p.edges[0].target = 'nope'; return p })(),
      badTimer: (() => { const p = good(); (p.nodes[2] as { timer: unknown }).timer = 'x'; return p })(),
      badLookup: { ...good(), lookups: [{ view: 'x' }] },
      groupOutside: { ...good(), groups: [{ id: 'g', nodes: ['lookup1', 'zzz'] }] },
      tooManyNodes: { ...good(), nodes: Array.from({ length: 501 }, (_, i) => ({ ...good().nodes[0], id: `n${i}` })) },
      duplicateId: (() => { const p = good(); p.nodes[1].id = p.nodes[0].id; return p })(),
    }
    for (const [name, p] of Object.entries(bad)) {
      assert.equal(valid(p), false, name)
      const store = stored(p)
      assert.equal(getClipboard(), null, name)
      assert.equal(store['placetflow.canvas.clipboard'], undefined, `${name} is dropped from storage`)
    }
    const store = stored('{broken')
    assert.equal(getClipboard(), null)
    assert.equal(store['placetflow.canvas.clipboard'], undefined)
    stored(good())
    assert.equal(getClipboard()!.nodes.length, 4, 'a good one is kept')
  } finally {
    delete (globalThis as { localStorage?: Storage }).localStorage
    clearClipboard()
  }
})

test('unsaved processes (key empty) count as different processes: the table is added, not shared', () => {
  const a = graph('')
  const p = copyOf(a, ['rule1'])!
  assert.equal(p.from, '')
  const b = graph('')
  b.tables = []
  b.nodes = [node('start', 'start', 0)]
  b.edges = []
  const { ops, ids } = pasteOps(b, p, { x: 0, y: 200 })
  const next = applyOps(b, ops)
  assert.equal(next.tables.length, 1, 'the table came along')
  assert.equal((next.nodes.find((n) => n.id === ids[0]) as RuleNode).props.table, next.tables[0].key)
})

test('the same process skips the lookup check, another process checks only the lookups the blocks read', () => {
  const g = graph('p')
  g.lookups = [{ name: 'tc', view: 'v_tc', from: 'initiator', order: 1 } as CanvasLookup, { name: 'zz', view: 'v_zz', from: 'initiator', order: 2 } as CanvasLookup]
  const p = copyOf(g, ['lookup1', 'rule1'])!
  const same = graph('p')
  same.lookups = [{ name: 'tc', view: 'changed', from: 'initiator', order: 1 } as CanvasLookup]
  assert.equal(pasteOps(same, p, { x: 0, y: 300 }).error, undefined, 'same process: no comparison')
  const other = graph('q')
  other.lookups = [{ name: 'zz', view: 'different', from: 'initiator', order: 1 } as CanvasLookup]
  const r = pasteOps(other, p, { x: 0, y: 300 })
  assert.equal(r.error, undefined, 'zz is not read by the copied blocks')
  assert.deepEqual(applyOps(other, r.ops).lookups.map((l) => l.name), ['zz', 'tc'])
})

test('pasting a branch with a decision table part does not repeat its task or flow id', () => {
  const g = graph()
  g.nodes.push(node('gw1', 'branch', 100, 200, { props: { rows: [], otherwise: true }, parts: { dmn: { task: 'gw1Dmn', table: 'hidden', flow: 'gw1DmnDone' } } }))
  const { ops, ids } = pasteOps(g, copyOf(g, ['gw1'])!, { x: 0, y: 500 })
  const next = applyOps(g, ops)
  const copy = next.nodes.find((n) => n.id === ids[0]) as BranchNode
  assert.equal(copy.parts.dmn, undefined)
  const all = next.nodes.flatMap((n) => [(n.parts as { dmn?: { task?: string; flow?: string } }).dmn?.task, (n.parts as { dmn?: { task?: string; flow?: string } }).dmn?.flow]).filter(Boolean)
  assert.equal(new Set(all).size, all.length)
})

test('pasting the same payload twice gives unique ids and no table collisions, also in another process', () => {
  const g = graph('p')
  const p = copyOf(g, ['lookup1', 'rule1', 'approval1', 'end1'])!
  for (const target of [graph('p'), Object.assign(graph('q'), { tables: [], nodes: [node('start', 'start', 0)], edges: [], lookups: [] })]) {
    let next = target
    for (let i = 0; i < 2; i++) next = applyOps(next, pasteOps(next, p, { x: 0, y: 300 }).ops)
    const ids = [...next.nodes.map((n) => n.id), ...next.edges.map((e) => e.id), ...next.nodes.flatMap((n) => [n.timer?.id, (n.parts as { gateway?: string }).gateway, (n.parts as { doneFlow?: string }).doneFlow].filter(Boolean))]
    assert.equal(new Set(ids).size, ids.length)
    assert.equal(new Set(next.tables.map((t) => t.key)).size, next.tables.length)
    assert.equal(new Set(next.tables.map((t) => t.file)).size, next.tables.length)
  }
})

test('a paste is a deep copy: changing the pasted props, parts or timer leaves the source and the payload alone', () => {
  const g = graph()
  const p = copyOf(g, ['approval1', 'end1'])!
  const before = JSON.stringify([g, p])
  const { ops, ids } = pasteOps(g, p, { x: 0, y: 300 })
  const next = applyOps(g, ops)
  const copy = next.nodes.find((n) => n.id === ids[0]) as ApprovalNode
  copy.props.decisions.push('tu-choi')
  copy.parts.gateway = 'x'
  copy.timer!.duration = 'PT9H'
  assert.equal(JSON.stringify([g, p]), before)
  const ops2 = pasteOps(g, p, { x: 0, y: 300 }).ops
  ;(ops2[0] as { node: ApprovalNode }).node.props.decisions.push('bo-sung')
  assert.deepEqual((p.nodes[0] as ApprovalNode).props.decisions, ['duyet'], 'the ops do not share the payload either')
})

test('a copied timer whose edge goes to a block outside the payload comes back with no edge', () => {
  const g = graph()
  const p = copyOf(g, ['approval1'])!
  assert.deepEqual(p.edges, [])
  const { ops, ids } = pasteOps(g, p, { x: 0, y: 300 })
  assert.equal(ops.some((o) => o.op === 'addEdge'), false)
  const copy = applyOps(g, ops).nodes.find((n) => n.id === ids[0])!
  assert.deepEqual([copy.timer!.edge, copy.timer!.duration], [null, 'PT1H'])
})
