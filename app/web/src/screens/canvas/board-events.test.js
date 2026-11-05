// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { newGraph } from './blocks.js'
import { applyOps } from './ops.js'
import { withoutRemovals, attachAt, isBlockKind, opsFromLayout, opsFromConnect, opsFromEdgeChanges, opsFromKey, opsFromNodeChanges } from './board-events.js'
import { checkGraphShape } from '../../../../server/canvas-shape.js'

const graph = () => {
  const g = newGraph({ managers: [] })
  g.edges.push({ id: 'f1', source: 'start', port: 'out', target: 'end1', label: '' })
  return g
}
const ok = (g, ops) => assert.equal(checkGraphShape(applyOps(g, ops)).ok, true)

test('a drag in progress emits nothing, a drag end (no position, as Vue Flow sends it) takes the board copy', () => {
  const g = graph()
  const local = [{ id: 'end1', position: { x: 600.4, y: 10.6 } }]
  assert.equal(opsFromNodeChanges(g, [{ id: 'end1', type: 'position', dragging: true, position: { x: 600, y: 10 } }], local), null)
  const ops = opsFromNodeChanges(g, [{ id: 'end1', type: 'position', dragging: false, from: { x: 560, y: 0 } }], local)
  assert.deepEqual(ops, [{ op: 'setProps', id: 'end1', path: 'position', value: { x: 600, y: 11 } }])
  ok(g, ops)
})

test('a drag end that moved nothing, and select changes, emit nothing', () => {
  const g = graph()
  const still = [{ id: 'end1', position: { x: 560, y: 0 } }]
  assert.equal(opsFromNodeChanges(g, [{ id: 'end1', type: 'position', dragging: false }], still), null)
  assert.equal(opsFromNodeChanges(g, [{ id: 'end1', type: 'position', dragging: false }]), null)
  assert.equal(opsFromNodeChanges(g, [{ id: 'end1', type: 'select', selected: true }]), null)
})

test('removing a block removes its edges, removing the start does nothing', () => {
  const g = graph()
  const ops = opsFromNodeChanges(g, [{ id: 'end1', type: 'remove' }])
  assert.deepEqual(ops, [{ op: 'removeNode', id: 'end1' }])
  ok(g, ops)
  assert.equal(opsFromNodeChanges(g, [{ id: 'start', type: 'remove' }]), null)
})

test('removing an edge', () => {
  const g = graph()
  const ops = opsFromEdgeChanges(g, [{ id: 'f1', type: 'remove' }, { id: 'f1', type: 'select', selected: true }])
  assert.deepEqual(ops, [{ op: 'removeEdge', id: 'f1' }])
  ok(g, ops)
  assert.equal(opsFromEdgeChanges(g, [{ id: 'f1', type: 'select', selected: true }]), null)
})

test('connect replaces the edge on the same port, refuses loops', () => {
  const g = newGraph({ managers: [] })
  g.edges.push({ id: 'f1', source: 'start', port: 'out', target: 'end1', label: '' })
  g.nodes.push({ ...g.nodes[1], id: 'end2' })
  const ops = opsFromConnect(g, { source: 'start', sourceHandle: 'out', target: 'end2', targetHandle: 'in' })
  assert.equal(ops[0].op, 'removeEdge')
  assert.equal(ops[1].edge.target, 'end2')
  ok(g, ops)
  assert.equal(opsFromConnect(g, { source: 'start', sourceHandle: 'out', target: 'start' }), null)
})

test('key map', () => {
  const g = graph()
  const key = (k, o = {}) => opsFromKey(g, 'end1', { key: k, ...o })
  assert.deepEqual(key('ArrowRight'), [{ op: 'setProps', id: 'end1', path: 'position', value: { x: 580, y: 0 } }])
  assert.deepEqual(key('ArrowUp')[0].value, { x: 560, y: -20 })
  assert.deepEqual(key('Delete'), [{ op: 'removeNode', id: 'end1' }])
  assert.equal(opsFromKey(g, 'start', { key: 'Delete' }), null)
  assert.equal(key('z', { ctrlKey: true }), 'undo')
  assert.equal(key('Z', { ctrlKey: true, shiftKey: true }), 'redo')
  assert.equal(key('a'), null)
  assert.equal(opsFromKey(g, null, { key: 'ArrowLeft' }), null)
  assert.equal(opsFromKey(g, 'gone', { key: 'Delete' }), null)
  assert.deepEqual(opsFromKey(g, 'f1', { key: 'Delete' }), [{ op: 'removeEdge', id: 'f1' }])
  assert.deepEqual(opsFromKey(g, 'f1', { key: 'Backspace' }), [{ op: 'removeEdge', id: 'f1' }])
  assert.equal(opsFromKey(g, 'f1', { key: 'ArrowUp' }), null)
})

test('removals are held back from the Vue Flow store', () => {
  const changes = [{ id: 'a', type: 'position', dragging: true }, { id: 'b', type: 'remove' }]
  assert.deepEqual(withoutRemovals(changes), [changes[0]])
})

test('Tự xếp emits only blocks that move, and nothing when none does', () => {
  const g = graph()
  const same = { start: { x: 0, y: 0 }, end1: { x: 560, y: 0 } }
  assert.equal(opsFromLayout(g, same), null)
  assert.deepEqual(opsFromLayout(g, { ...same, end1: { x: 300, y: 0 } }), [{ op: 'setProps', id: 'end1', path: 'position', value: { x: 300, y: 0 } }])
})

test('attach placement is right of the block, null when the block is gone; drops accept real kinds only', () => {
  const g = graph()
  assert.deepEqual(attachAt(g, { node: 'start', port: 'out' }), { x: 320, y: 0 })
  assert.equal(attachAt(g, { node: 'gone', port: 'out' }), null)
  assert.equal(isBlockKind('approval'), true)
  for (const k of ['', null, 'nope', undefined]) assert.equal(isBlockKind(k), false)
})
