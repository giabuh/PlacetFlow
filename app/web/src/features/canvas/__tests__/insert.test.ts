// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { newBlockOps } from '../model/blocks.ts'
import { applyOps, connectOps } from '../model/ops.ts'
import { insertExistingOnEdgeOps, insertOnEdgeOps, insertOnPortOps, makeRoomOps, nearestEdge, nearestFreePort, freePorts } from '../model/insert.ts'
import type { CanvasGraph, CanvasNode, EndNode, NodeKind } from '../model/types.ts'

const node = (id: string, kind: NodeKind, x: number, y = 0, props: Record<string, unknown> = {}): CanvasNode => ({ id, kind, name: id, position: { x, y }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null } as CanvasNode)
const base = (nodes: CanvasNode[], edges: [string, string, string, string][] = []): CanvasGraph => ({
  process: { key: 'p' }, lookups: [], tables: [], screening: null, document: null, notes: [],
  nodes, edges: edges.map(([id, source, port, target]) => ({ id, source, port, target, label: '' })),
} as unknown as CanvasGraph)
const add = (g: CanvasGraph, kind: NodeKind, x: number, y = 0): [CanvasGraph, string] => { const { id, ops } = newBlockOps(g, kind, { x, y }); return [applyOps(g, ops), id] }
const edgeOf = (g: CanvasGraph, source: string, port: string) => g.edges.find((e) => e.source === source && e.port === port)!
const posOf = (g: CanvasGraph, id: string) => g.nodes.find((n) => n.id === id)!.position

test('insert on an edge splits it and leaves the other ports free', () => {
  const g = base([node('start', 'start', 0, 0, { fields: [] }), node('fin', 'end', 320, 0, { outcome: 'approved' })], [['f1', 'start', 'out', 'fin']])
  const { id, ops } = insertOnEdgeOps(g, 'f1', 'approval')
  const next = applyOps(g, ops)
  assert.equal(edgeOf(next, 'start', 'out').target, id)
  assert.equal(edgeOf(next, id, 'duyet').target, 'fin')
  assert.ok(!next.edges.some((e) => e.source === 'start' && e.target === 'fin'))
  assert.deepEqual(freePorts(next), [{ source: id, port: 'tu-choi' }])
})

test('insert on an edge keeps the source port', () => {
  let g = base([node('start', 'start', 0, 0, { fields: [] }), node('fin', 'end', 640, 200, { outcome: 'rejected' })])
  let ap: string
  ;[g, ap] = add(g, 'approval', 320)
  g = applyOps(g, connectOps(g, { source: 'start', port: 'out', target: ap }))
  g = applyOps(g, connectOps(g, { source: ap, port: 'tu-choi', target: 'fin' }))
  const { id, ops } = insertOnEdgeOps(g, edgeOf(g, ap, 'tu-choi').id, 'lookup')
  const next = applyOps(g, ops)
  assert.equal(edgeOf(next, ap, 'tu-choi').target, id)
  assert.equal(edgeOf(next, id, 'out').target, 'fin')
})

test('a branch downstream attaches to otherwise', () => {
  const g = base([node('start', 'start', 0, 0, { fields: [] }), node('fin', 'end', 320, 0, { outcome: 'approved' })], [['f1', 'start', 'out', 'fin']])
  const { id, ops } = insertOnEdgeOps(g, 'f1', 'branch')
  assert.equal(edgeOf(applyOps(g, ops), id, 'otherwise').target, 'fin')
})

test('make room shifts the chain downstream and nothing else', () => {
  const g = base([node('A', 'lookup', 0), node('B', 'lookup', 320), node('C', 'end', 640, 0, { outcome: 'approved' }), node('D', 'lookup', 320, 400)],
    [['f1', 'A', 'out', 'B'], ['f2', 'B', 'out', 'C']])
  const next = applyOps(g, insertOnEdgeOps(g, 'f1', 'lookup').ops)
  assert.deepEqual(posOf(next, 'B'), { x: 496, y: 0 })
  assert.deepEqual(posOf(next, 'C'), { x: 816, y: 0 })
  assert.deepEqual(posOf(next, 'A'), { x: 0, y: 0 })
  assert.deepEqual(posOf(next, 'D'), { x: 320, y: 400 })
})

test('a shifted block keeps its free + button clear of a nearby end', () => {
  const g = base([node('A', 'lookup', 0), node('B', 'lookup', 320), node('C', 'end', 752, 0, { outcome: 'approved' })], [['f1', 'A', 'out', 'B']])
  const next = applyOps(g, insertOnEdgeOps(g, 'f1', 'lookup').ops)
  assert.equal(posOf(next, 'B').x, 496)
  assert.ok(posOf(next, 'C').x >= 496 + 240 + 56)
})

test('make room leaves a block that is already clear', () => {
  const g = base([node('A', 'lookup', 0), node('B', 'lookup', 900)], [['f1', 'A', 'out', 'B']])
  assert.deepEqual(posOf(applyOps(g, insertOnEdgeOps(g, 'f1', 'lookup').ops), 'B'), { x: 900, y: 0 })
  assert.deepEqual(makeRoomOps(base([node('A', 'lookup', 0)]), 'A'), [])
})

test('make room also shifts an unconnected block and a note at the insertion spot, not unrelated clear ones', () => {
  const g = { ...base([node('A', 'lookup', 0), node('lone', 'lookup', 320), node('far', 'lookup', 320, 600)]), notes: [{ id: 'n1', text: '', position: { x: 330, y: 20 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null }] }
  const { id, ops } = insertOnPortOps(g, { source: 'A', port: 'out' }, 'lookup')
  const next = applyOps(g, ops)
  assert.equal(id !== 'lone', true)
  assert.deepEqual(posOf(next, 'lone'), { x: 496, y: 0 })
  assert.deepEqual(next.notes[0].position, { x: 506, y: 20 })
  assert.deepEqual(posOf(next, 'far'), { x: 320, y: 600 })
})

test('insert on a port adds an end block with no ports', () => {
  const g = base([node('start', 'start', 0, 0, { fields: [] })])
  const { id, ops } = insertOnPortOps(g, { source: 'start', port: 'out' }, 'end')
  const next = applyOps(g, ops)
  const added = next.nodes.find((n) => n.id === id) as EndNode
  assert.equal(added.props.outcome, 'approved')
  assert.deepEqual(added.position, { x: 320, y: 0 })
  assert.equal(edgeOf(next, 'start', 'out').target, id)
  assert.deepEqual(freePorts(next), [])
})

test('nearestEdge honours the tolerance', () => {
  const paths = { f1: [{ x: 0, y: 0 }, { x: 100, y: 0 }], f2: [{ x: 0, y: 50 }, { x: 100, y: 50 }] }
  assert.equal(nearestEdge(base([]), { x: 50, y: 16 }, paths), 'f1')
  assert.equal(nearestEdge(base([]), { x: 50, y: 17 }, paths), null)
  assert.equal(nearestEdge(base([]), { x: 50, y: 40 }, paths), 'f2')
})

test('nearestFreePort ignores ports that have an edge', () => {
  const g = base([node('A', 'lookup', 0), node('B', 'lookup', 320)], [['f1', 'A', 'out', 'B']])
  const pts = { 'A:out': { x: 0, y: 0 }, 'B:out': { x: 200, y: 0 } }
  assert.equal(nearestFreePort(g, { x: 1, y: 0 }, pts), null)
  assert.deepEqual(nearestFreePort(g, { x: 190, y: 0 }, pts), { source: 'B', port: 'out' })
  assert.equal(nearestFreePort(g, { x: 100, y: 0 }, pts), null)
})

test('an unconnected block dropped on an edge splits it, moves next to the source and makes room', () => {
  const g = base([node('A', 'lookup', 0), node('B', 'lookup', 320), node('N', 'approval', 0, 500, { decisions: ['duyet', 'tu-choi'] })], [['f1', 'A', 'out', 'B']])
  const next = applyOps(g, insertExistingOnEdgeOps(g, 'N', 'f1'))
  assert.equal(edgeOf(next, 'A', 'out').target, 'N')
  assert.equal(edgeOf(next, 'N', 'duyet').target, 'B')
  assert.ok(!next.edges.some((e) => e.source === 'A' && e.target === 'B'))
  assert.deepEqual(posOf(next, 'N'), { x: 320, y: 0 })
  assert.deepEqual(posOf(next, 'B'), { x: 712, y: 0 }, 'includes the 72px reserved for the decision label')
  assert.equal(next.nodes.length, 3)
})

test('only an unconnected block with an input and an output can be inserted that way', () => {
  const g = base([node('A', 'lookup', 0), node('B', 'lookup', 320), node('C', 'lookup', 0, 300), node('D', 'lookup', 320, 300), node('fin', 'end', 0, 600, { outcome: 'approved' })],
    [['f1', 'A', 'out', 'B'], ['f2', 'C', 'out', 'D']])
  assert.throws(() => insertExistingOnEdgeOps(g, 'C', 'f1'), /connected/)
  assert.throws(() => insertExistingOnEdgeOps(g, 'D', 'f1'), /connected/)
  assert.throws(() => insertExistingOnEdgeOps(g, 'fin', 'f1'), /no output/)
  assert.throws(() => insertExistingOnEdgeOps(g, 'A', 'nope'), /no edge/)
})

test('plus, connection drop, keyboard and palette share one preview and one undo entry', async () => {
  const { continuation, chooseContinuation, insertionTarget } = await import('../model/insert.ts')
  const { dropOps } = await import('../model/board-events.ts')
  const { createGraphState } = await import('../model/graph-state.ts')
  const g = base([node('start', 'start', 0, 0, { fields: [] }), node('fin', 'end', 320, 0, { outcome: 'approved' })], [['f1', 'start', 'out', 'fin']])
  const plus = insertOnEdgeOps(g, 'f1', 'approval')
  const connection = insertionTarget(g, 'start', 'out')
  const keyboard = insertionTarget(g, 'f1')
  assert.deepEqual(connection, { edge: 'f1' })
  assert.deepEqual(keyboard, connection)
  assert.equal(insertionTarget(g, 'fin'), null)
  const palette = dropOps(g, 'approval', { x: 150, y: 20 }, { target: { edge: 'f1' } })
  assert.deepEqual(palette, plus.ops)
  const plan = continuation(g, palette)!
  assert.deepEqual(plan.ports, ['duyet', 'tu-choi'])
  assert.equal(plan.to, 'fin')
  assert.throws(() => chooseContinuation(g, palette, 'other'))
  const store = createGraphState({ graph: g })
  assert.equal(store.get().canUndo, false)
  store.dispatch(chooseContinuation(g, palette, 'tu-choi'))
  assert.equal(edgeOf(store.get().graph, plus.id, 'tu-choi').target, 'fin')
  const placed = store.get().graph
  const block = placed.nodes.find((n) => n.id === plus.id)!
  assert.ok(posOf(placed, 'fin').x - block.position.x - block.size.w > 100, 'reserve space for the other outcome and its + button')
  assert.ok(freePorts(store.get().graph).some((p) => p.source === plus.id && p.port === 'duyet'))
  store.undo()
  assert.deepEqual(store.get().graph, g)
  assert.equal(store.get().canUndo, false)
})

test('an end picked after a way out is the one with that outcome that nothing leads to yet, else a new one', () => {
  const g = base([node('a', 'approval', 0, 0, { decisions: ['duyet', 'tu-choi'] }), node('ok', 'end', 320, 0, { outcome: 'approved' }), node('no', 'end', 320, 200, { outcome: 'rejected' })])
  const joined = applyOps(g, insertOnPortOps(g, { source: 'a', port: 'tu-choi' }, 'end:rejected').ops)
  assert.equal(edgeOf(joined, 'a', 'tu-choi').target, 'no')
  assert.equal(joined.nodes.length, 3)
  const { id, ops } = insertOnPortOps(joined, { source: 'a', port: 'duyet' }, 'end:rejected')
  const second = applyOps(joined, ops)
  assert.equal(edgeOf(second, 'a', 'duyet').target, id)
  assert.equal((second.nodes.find((n) => n.id === id) as EndNode).props.outcome, 'rejected')
})
