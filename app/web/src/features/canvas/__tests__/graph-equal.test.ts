// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sameDraft, sameGraph } from '../model/graph-equal.ts'

const graph = () => ({ format: 'placetflow-canvas/1', process: { key: 'a', name: 'A' }, nodes: [{ id: 'n1', kind: 'start', position: { x: 0, y: 0 }, size: { w: 1, h: 1 }, props: { a: 1, b: 2 } }], edges: [], notes: [{ id: 'g1', text: 'x', position: { x: 5, y: 5 } }], tables: [], lookups: [] })

test('key order does not matter', () => {
  const b = graph()
  b.nodes[0].props = { b: 2, a: 1 }
  assert.equal(sameGraph(graph(), { nodes: b.nodes, ...Object.fromEntries(Object.entries(b).reverse()) }), true)
})

test('a moved or resized block or note is the same graph', () => {
  const b = graph()
  b.nodes[0].position = { x: 90, y: 40 }
  b.nodes[0].size = { w: 9, h: 9 }
  b.notes[0].position = { x: 1, y: 1 }
  assert.equal(sameGraph(graph(), b), true)
})

test('a real change is a different graph', () => {
  const b = graph()
  b.nodes[0].props.a = 2
  assert.equal(sameGraph(graph(), b), false)
  const c = graph()
  c.notes[0].text = 'y'
  assert.equal(sameGraph(graph(), c), false)
})

test('a draft is the same only with every block and note where it was; sizes and key order do not count', () => {
  const b = graph()
  b.nodes[0].size = { w: 9, h: 9 }
  b.nodes[0].props = { b: 2, a: 1 }
  assert.equal(sameDraft(graph(), b), true)
  const moved = graph()
  moved.nodes[0].position = { x: 90, y: 40 }
  assert.equal(sameDraft(graph(), moved), false)
  const note = graph()
  note.notes[0].position = { x: 1, y: 1 }
  assert.equal(sameDraft(graph(), note), false)
  const changed = graph()
  changed.nodes[0].props.a = 2
  assert.equal(sameDraft(graph(), changed), false)
})

test('sameDraft matches places by id whatever the list order, and a missing block is a difference', () => {
  const two = () => ({ ...graph(), nodes: [...graph().nodes, { ...graph().nodes[0], id: 'n2', position: { x: 7, y: 8 } }] })
  const reordered = two()
  reordered.nodes.reverse()
  assert.equal(sameDraft(two(), reordered), sameGraph(two(), reordered))
  const fewer = two()
  fewer.nodes.pop()
  assert.equal(sameDraft(two(), fewer), false)
})
