// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layoutGraph, layoutFitting, NODE_W, NODE_H } from '../layout.js'

const finite = (r) => [...r.nodes.flatMap((n) => [n.x, n.y, n.w, n.h]), ...r.edges.flatMap((e) => e.points.flatMap((p) => [p.x, p.y])), r.width, r.height].every(Number.isFinite)
const make = (n) => ({ nodes: Array.from({ length: n }, (_, i) => ({ key: `N:${i}` })), edges: Array.from({ length: Math.max(0, n - 1) }, (_, i) => ({ src: `N:${Math.floor(i / 2)}`, dst: `N:${i + 1}`, kind: 'x' })) })

test('layout of 0, 1 and 150 nodes has no NaN', () => {
  for (const n of [0, 1, 150]) {
    const { nodes, edges } = make(n)
    const r = layoutGraph(nodes, edges)
    assert.equal(r.nodes.length, n)
    assert.ok(finite(r), String(n))
  }
  assert.deepEqual(layoutGraph([], []), { nodes: [], edges: [], width: 0, height: 0 })
})

test('left to right, deterministic, and edges to unknown or the same node are dropped', () => {
  const { nodes, edges } = make(20)
  const bad = [...edges, { src: 'N:0', dst: 'Z', kind: 'x' }, { src: 'N:1', dst: 'N:1', kind: 'x' }, edges[0]]
  const a = layoutGraph(nodes, bad)
  assert.deepEqual(a, layoutGraph(nodes, bad))
  assert.equal(a.edges.length, edges.length)
  const x = Object.fromEntries(a.nodes.map((n) => [n.key, n.x]))
  assert.ok(x['N:1'] > x['N:0'])
  assert.ok(a.nodes.every((n) => n.w === NODE_W && n.h === NODE_H))
  assert.ok(a.edges.every((e) => e.points.length >= 2))
})

test('nodes are 200 by 52; top to bottom puts a target below its source', () => {
  assert.deepEqual([NODE_W, NODE_H], [200, 52])
  const { nodes, edges } = make(5)
  const y = Object.fromEntries(layoutGraph(nodes, edges, { rankdir: 'TB' }).nodes.map((n) => [n.key, n.y]))
  assert.ok(y['N:1'] > y['N:0'])
})

test('the fitting layout is one of the two directions, the wider one for a wider frame', () => {
  const { nodes, edges } = make(30)
  const both = [layoutGraph(nodes, edges, { rankdir: 'LR' }), layoutGraph(nodes, edges, { rankdir: 'TB' })].map((l) => JSON.stringify(l))
  const shape = (l) => l.width / l.height
  const wide = layoutFitting(nodes, edges, 4)
  const tall = layoutFitting(nodes, edges, 0.25)
  assert.ok(both.includes(JSON.stringify(wide)) && both.includes(JSON.stringify(tall)))
  assert.ok(shape(wide) >= shape(tall))
  assert.equal(wide.nodes.length, 30)
  assert.deepEqual(layoutFitting([], [], 2), { nodes: [], edges: [], width: 0, height: 0 })
})
