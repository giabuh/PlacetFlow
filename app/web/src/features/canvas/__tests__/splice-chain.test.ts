// SPDX-License-Identifier: Apache-2.0
// Splicing a chain (a group, or blocks picked together) into an edge: the wiring, the heal, the room, the refusals, one undo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyOps } from '../model/ops.ts'
import { createGraphState } from '../model/graph-state.ts'
import { MULTI_WIRED, OWN_EDGE, spliceChainOps } from '../model/insert.ts'
import { NOT_CHAIN } from '../model/groups.ts'
import type { CanvasEdge, CanvasGraph, CanvasGroup, CanvasNode, NodeKind } from '../model/types.ts'

const node = (id: string, kind: NodeKind, x: number, y = 0, props: Record<string, unknown> = {}): CanvasNode => ({ id, kind, name: id, position: { x, y }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null } as CanvasNode)
const edge = ([id, source, port, target]: [string, string, string, string]): CanvasEdge => ({ id, source, port, target, label: '' })
// Main line start -> a -> b -> c -> fin (a, b, c a chain); a second line m -> n -> fin2; p -> q -> r float free.
function graph(extra: [string, string, string, string][] = [], groups: CanvasGroup[] = []): CanvasGraph {
  return {
    process: { key: 'p' }, lookups: [], tables: [], screening: null, document: null, notes: [], groups,
    nodes: [node('start', 'start', 0, 0, { fields: [] }), node('a', 'lookup', 320), node('b', 'lookup', 640), node('c', 'lookup', 960), node('fin', 'end', 1280, 0, { outcome: 'approved' }),
      node('m', 'lookup', 0, 400), node('n', 'lookup', 320, 400), node('fin2', 'end', 640, 400, { outcome: 'rejected' }),
      node('p', 'lookup', 0, 800), node('q', 'lookup', 320, 800), node('r', 'lookup', 640, 800), node('x', 'lookup', 0, 1200)],
    edges: ([['s', 'start', 'out', 'a'], ['ab', 'a', 'out', 'b'], ['bc', 'b', 'out', 'c'], ['cf', 'c', 'out', 'fin'], ['mn', 'm', 'out', 'n'], ['nf', 'n', 'out', 'fin2'], ...extra] as [string, string, string, string][]).map(edge),
  } as unknown as CanvasGraph
}
const group: CanvasGroup[] = [{ id: 'nhom1', name: 'Nhóm 1', nodes: ['a', 'b', 'c'], collapsed: true, auto: false }]
const wires = (g: CanvasGraph) => g.edges.map((e) => `${e.source}:${e.port}>${e.target}`).sort()
const at = (g: CanvasGraph, id: string) => g.nodes.find((n) => n.id === id)!.position

test('a group dropped on an edge is spliced in, its old place healed, the blocks after it pushed right by its width', () => {
  const g = graph([], group)
  const r = spliceChainOps(g, ['group:nhom1'], 'mn')
  assert.ok(r.ok)
  const next = applyOps(g, r.ops!)
  assert.deepEqual(wires(next), ['a:out>b', 'b:out>c', 'c:out>n', 'm:out>a', 'n:out>fin2', 'start:out>fin'])
  assert.deepEqual(at(next, 'a'), { x: 320, y: 400 }) // right of m, one gap off its body
  assert.deepEqual(at(next, 'c'), { x: 960, y: 400 })
  assert.deepEqual(at(next, 'n'), { x: 320 + 880 + 80, y: 400 }) // the chain is 880 wide: n and fin2 slide that far and a gap
  assert.deepEqual(at(next, 'fin2'), { x: 640 + 960, y: 400 })
  assert.deepEqual(at(next, 'start'), { x: 0, y: 0 })
})

test('three blocks picked together splice exactly like the group', () => {
  const r = spliceChainOps(graph(), ['c', 'a', 'b'], 'mn')
  assert.deepEqual(r.ops, spliceChainOps(graph([], group), ['group:nhom1'], 'mn').ops)
  assert.deepEqual(r.order, ['a', 'b', 'c'])
})

test('a chain with no wire outside has nothing to heal', () => {
  const g = graph([['pq', 'p', 'out', 'q'], ['qr', 'q', 'out', 'r']])
  const next = applyOps(g, spliceChainOps(g, ['p', 'q', 'r'], 'mn').ops!)
  assert.deepEqual(wires(next), ['a:out>b', 'b:out>c', 'c:out>fin', 'm:out>p', 'n:out>fin2', 'p:out>q', 'q:out>r', 'r:out>n', 'start:out>a'])
  assert.deepEqual(at(next, 'p'), { x: 320, y: 400 })
  assert.deepEqual(at(next, 'r'), { x: 960, y: 400 })
})

test('the last block carries on from its first port when it has several', () => {
  const g = graph([['pq', 'p', 'out', 'q']])
  ;(g.nodes.find((n) => n.id === 'q') as { kind: string }).kind = 'approval'
  ;(g.nodes.find((n) => n.id === 'q') as { props: Record<string, unknown> }).props = { decisions: ['duyet', 'tu-choi'] }
  const next = applyOps(g, spliceChainOps(g, ['p', 'q'], 'mn').ops!)
  assert.ok(next.edges.some((e) => e.source === 'q' && e.port === 'duyet' && e.target === 'n'))
  assert.equal(next.edges.filter((e) => e.source === 'q').length, 1)
})

test('refused: a loop back into the chain, one wire only, a wire back to the same block', () => {
  assert.deepEqual(spliceChainOps(graph([['loop', 'x', 'out', 'a']]), ['a', 'b', 'c'], 'mn'), { ok: false, reason: MULTI_WIRED })
  // a pair with only a wire in (nothing out), or one that is wired back to the block it came from, is refused
  const half = graph([['pq', 'p', 'out', 'q'], ['xp', 'x', 'out', 'p']])
  assert.equal(spliceChainOps(half, ['p', 'q'], 'mn').reason, MULTI_WIRED)
  const self = graph([['pq', 'p', 'out', 'q'], ['xp', 'x', 'out', 'p'], ['qx', 'q', 'out', 'x']])
  assert.equal(spliceChainOps(self, ['p', 'q'], 'mn').reason, MULTI_WIRED)
})

test('refused: the chain own edges and the ones next to it; blocks that are no chain', () => {
  const g = graph()
  for (const id of ['ab', 's', 'cf']) assert.deepEqual(spliceChainOps(g, ['a', 'b', 'c'], id), { ok: false, reason: OWN_EDGE })
  assert.equal(spliceChainOps(g, ['a', 'c'], 'mn').reason, NOT_CHAIN)
  assert.equal(spliceChainOps(g, ['a'], 'mn').ok, false)
  assert.throws(() => spliceChainOps(g, ['a', 'b'], 'nope'))
})

test('the splice is one undo step', () => {
  const g = graph([], group)
  const store = createGraphState({ graph: g })
  assert.ok(store.dispatch(spliceChainOps(g, ['group:nhom1'], 'mn').ops!))
  assert.notDeepEqual(store.get().graph, g)
  assert.ok(store.undo())
  assert.deepEqual(store.get().graph, g)
  assert.equal(store.get().canUndo, false)
})
