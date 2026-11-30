// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { applyOps } from '../model/ops.ts'
import { insertOnEdgeOps, insertOnPortOps } from '../model/insert.ts'
import { dropTarget, pathPoints, placeHits, shiftFor, snap } from '../model/drop-hint.ts'
import type { CanvasGraph, CanvasNode, CanvasNote, CanvasPoint, GraphOp, NodeKind } from '../model/types.ts'

const node = (id: string, kind: NodeKind, x: number, y = 0): CanvasNode => ({ id, kind, name: id, position: { x, y }, size: { w: 96, h: 96 }, doc: '', props: kind === 'end' ? { outcome: 'approved' } : {}, parts: {}, timer: null } as CanvasNode)
const graph = (nodes: CanvasNode[], edges: [string, string, string, string][] = []): CanvasGraph => ({
  process: { key: 'p' }, lookups: [], tables: [], screening: null, document: null, notes: [],
  nodes, edges: edges.map(([id, source, port, target]) => ({ id, source, port, target, label: '' })),
} as unknown as CanvasGraph)
// A → B on f1 (a straight route at y 48); C has its output free, at (96, 348).
const g = graph([node('A', 'lookup', 0), node('B', 'lookup', 176), node('C', 'lookup', 0, 300)], [['f1', 'A', 'out', 'B']])
const routes = { f1: { path: 'M96 48L176 48' } }
const moves = (ops: GraphOp[], from = g) => Object.fromEntries(ops.filter((o): o is Extract<GraphOp, { op: 'setProps' }> => o.op === 'setProps' && o.path === 'position').map((o) => {
  const n = from.nodes.find((x) => x.id === o.id)!
  return [o.id, { dx: (o.value as CanvasPoint).x - n.position.x, dy: (o.value as CanvasPoint).y - n.position.y }]
}))

test('a path is sampled along its lines and curves', () => {
  const pts = pathPoints('M0 0L10 0Q20 0 20 10C20 20 30 20 40 20', 4)
  assert.deepEqual(pts[0], { x: 0, y: 0 })
  assert.deepEqual(pts[1], { x: 10, y: 0 })
  assert.deepEqual(pts.at(-1), { x: 40, y: 20 })
  assert.equal(pts.length, 1 + 1 + 4 + 4)
})

test('a drop aims at an edge near its route, else a free port near it, else nothing', () => {
  assert.equal(dropTarget(g, { x: 130, y: 60 }, { routes })!.edge, 'f1')
  assert.deepEqual(dropTarget(g, { x: 130, y: 60 }, { routes })!.at, { x: 130, y: 48 })
  assert.deepEqual(dropTarget(g, { x: 110, y: 360 }, { routes })!.port, { source: 'C', port: 'out' })
  assert.equal(dropTarget(g, { x: 700, y: 700 }, { routes }), null)
  // a connected port is no target
  assert.equal(dropTarget(g, { x: 100, y: 48 }, { routes: {} }), null)
})

test('an edge wins over a port it passes near', () => {
  const near = graph([node('A', 'lookup', 0), node('B', 'lookup', 400), node('C', 'lookup', 0, 30)], [['f1', 'A', 'out', 'B']])
  assert.equal(dropTarget(near, { x: 110, y: 60 }, { routes: { f1: { path: 'M96 48L400 48' } } })!.edge, 'f1')
  assert.ok(dropTarget(near, { x: 110, y: 60 }, { routes: {} })!.port)
})

test('the thresholds are screen px, so they grow in flow units as the board zooms out', () => {
  assert.equal(dropTarget(g, { x: 130, y: 78 }, { routes }), null)
  assert.equal(dropTarget(g, { x: 130, y: 78 }, { routes, zoom: 0.5 })!.edge, 'f1')
  assert.equal(dropTarget(g, { x: 96, y: 388 }, { routes }), null)
  assert.ok(dropTarget(g, { x: 96, y: 388 }, { routes, zoom: 0.5 })!.port)
})

test('the look-ahead shift is the room the insert itself makes', () => {
  const edge = shiftFor(g, 'lookup', { edge: 'f1' })
  assert.deepEqual(edge, moves(insertOnEdgeOps(g, 'f1', 'lookup').ops))
  assert.deepEqual(edge, { B: { dx: 176, dy: 0 } })
  const blocked = graph([...g.nodes, node('D', 'lookup', 176, 300)], g.edges.map((e) => [e.id, e.source, e.port, e.target]))
  assert.deepEqual(shiftFor(blocked, 'approval', { port: { source: 'C', port: 'out' } }), moves(insertOnPortOps(blocked, { source: 'C', port: 'out' }, 'approval').ops, blocked))
  assert.ok(shiftFor(blocked, 'approval', { port: { source: 'C', port: 'out' } }).D)
  assert.deepEqual(shiftFor(g, 'lookup', null), {})
  // the preview's moves land where the drop's do
  const after = applyOps(g, insertOnEdgeOps(g, 'f1', 'lookup').ops)
  assert.equal(after.nodes.find((n) => n.id === 'B')!.position.x, 176 + edge.B.dx)
})

test('the landing spot snaps to 16px and is red over a block body', () => {
  assert.deepEqual(snap({ x: 23, y: -9 }), { x: 16, y: -16 })
  assert.deepEqual(snap({ x: 23, y: 9 }, 10), { x: 20, y: 10 })
  assert.equal(placeHits(g, { x: 150, y: 50, w: 96, h: 96 }), true)
  assert.equal(placeHits(g, { x: 400, y: 0, w: 96, h: 96 }), false)
  assert.equal(placeHits(g, { x: 272, y: 0, w: 96, h: 96 }), false) // touching is not covering
  const noted = { ...g, notes: [{ id: 'n1', text: '', position: { x: 400, y: 0 }, size: { w: 200, h: 90 }, attachedTo: null } as unknown as CanvasNote] }
  assert.equal(placeHits(noted, { x: 400, y: 0, w: 96, h: 96 }), false) // notes are not blocks
})
