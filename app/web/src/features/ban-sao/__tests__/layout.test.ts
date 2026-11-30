// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { layoutGraph, layoutFitting, NODE_W, NODE_H, type LayoutBox, type LayoutResult } from '../layout.ts'

const finite = (r: LayoutResult) => [...r.nodes.flatMap((n) => [n.x, n.y, n.w, n.h]), ...r.edges.flatMap((e) => e.points.flatMap((p) => [p.x, p.y])), r.width, r.height].every(Number.isFinite)
const make = (n: number) => ({ nodes: Array.from({ length: n }, (_, i) => ({ key: `N:${i}` })), edges: Array.from({ length: Math.max(0, n - 1) }, (_, i) => ({ src: `N:${Math.floor(i / 2)}`, dst: `N:${i + 1}`, kind: 'x' })) })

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

test('nodes are 200 by 52', () => {
  assert.deepEqual([NODE_W, NODE_H], [200, 52])
})

// The twin's shape: many people, roles and budgets around a few units, so one rank holds most of the nodes.
const star = (leaves: number, hubs = 3) => ({
  nodes: [...Array.from({ length: hubs }, (_, i) => ({ key: `H:${i}` })), ...Array.from({ length: leaves }, (_, i) => ({ key: `L:${i}` }))],
  edges: Array.from({ length: leaves }, (_, i) => ({ src: `L:${i}`, dst: `H:${i % hubs}` })),
})
const overlap = (a: LayoutBox, b: LayoutBox) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

test('the fitting layout folds a crowded rank into columns until the drawing has about the frame\'s shape', () => {
  const { nodes, edges } = star(60)
  const tall = layoutGraph(nodes, edges)
  assert.ok(tall.height / tall.width > 5, 'one rank of 60 is a tall strip')
  for (const aspect of [16 / 9, 2.5, 1]) {
    const l = layoutFitting(nodes, edges, aspect)
    const shape = l.width / l.height
    assert.ok(shape > aspect / 2 && shape < aspect * 2, `${aspect}: ${shape}`)
    assert.equal(l.nodes.length, 63)
    assert.equal(l.edges.length, 60)
    assert.ok(finite(l))
    for (const a of l.nodes) {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= l.width && a.y + a.h <= l.height, 'inside')
      for (const b of l.nodes) if (a !== b) assert.ok(!overlap(a, b), `${a.key} / ${b.key}`)
    }
  }
})

test('the fitting layout: hubs right of their leaves, an edge from the right edge of its left end, deterministic, empty stays empty', () => {
  const { nodes, edges } = star(12)
  const l = layoutFitting(nodes, edges, 16 / 9)
  assert.deepEqual(l, layoutFitting(nodes, edges, 16 / 9))
  const at = Object.fromEntries(l.nodes.map((n) => [n.key, n]))
  assert.ok(at['H:0'].x > at['L:0'].x + NODE_W)
  const e = l.edges.find((x) => x.src === 'L:0')!
  assert.deepEqual(e.points[0], { x: at['L:0'].x + NODE_W, y: at['L:0'].y + NODE_H / 2 })
  assert.deepEqual(e.points.at(-1), { x: at['H:0'].x, y: at['H:0'].y + NODE_H / 2 })
  assert.ok(e.d.startsWith('M'))
  assert.deepEqual(layoutFitting([], [], 2), { nodes: [], edges: [], width: 0, height: 0 })
  assert.equal(layoutFitting([{ key: 'A' }], [], 2).nodes.length, 1)
})
