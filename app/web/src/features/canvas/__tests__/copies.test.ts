// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import test from 'node:test'
import assert from 'node:assert/strict'
import { baseOf, boxOf, copiesOf, copyId, deleteTarget, edgeOfCopy, isCopy, notePlaces, shownBoxes } from '../model/copies.ts'
import { bodySize, portLabelReserve, portOffset, COPY_D, COPY_GAP, LABEL_H } from '../model/geometry.ts'
import { PORT_LABEL } from '../model/blocks.ts'
import { opsFromKey } from '../model/board-events.ts'
import { splitGraph } from './split-graph.ts'

test('copy ids carry the end and the edge', () => {
  const id = copyId('end-rejected', 'no1')
  assert.equal(id, 'end-rejected#no1')
  assert.deepEqual([isCopy(id), baseOf(id), edgeOfCopy(id)], [true, 'end-rejected', 'no1'])
  assert.deepEqual([isCopy('a1'), baseOf('a1'), edgeOfCopy('a1')], [false, 'a1', null])
  assert.deepEqual([isCopy(null), baseOf(null), edgeOfCopy(undefined)], [false, null, null])
})

test('an end fed by two approvals gets a copy right of each source port, on its port y unless that is its lead edge\'s line', () => {
  const g = splitGraph()
  const copies = copiesOf(g)
  assert.deepEqual(copies.map((c) => [c.id, c.endId, c.edgeId, c.w, c.h]), [
    ['end-rejected#no1', 'end-rejected', 'no1', COPY_D, COPY_D], ['end-rejected#no2', 'end-rejected', 'no2', COPY_D, COPY_D]])
  const [a1, a2] = ['approval1', 'approval2'].map((id) => g.nodes.find((n) => n.id === id))
  for (const [c, src] of [[copies[0], a1], [copies[1], a2]]) assert.equal(c.x, src.position.x + bodySize(src).w + portLabelReserve(src, PORT_LABEL(src)) + COPY_GAP)
  // approval2's lead (Duyệt) runs left, so its copy keeps the port's y
  assert.equal(copies[1].y + COPY_D / 2, a2.position.y + portOffset(a2, 'tu-choi').y)
  // approval1's Duyệt runs from its top port down to approval2's input, over the Từ chối port: the copy drops below that
  // line by half a circle, and stays inside approval1's layout box (body + label area)
  const line = Math.max(a1.position.y + portOffset(a1, 'duyet').y, a2.position.y + portOffset(a2, 'in').y)
  assert.equal(copies[0].y, line + COPY_D / 2)
  assert.ok(copies[0].y + COPY_D <= a1.position.y + bodySize(a1).h + LABEL_H)
  assert.deepEqual([copies[0].x, copies[0].y], [200 + 96 + 72 + 48, 106]) // 'Từ chối' is 7 chars: 20 + 7.4 × 7 → 72
})

test('an end with one incoming edge has no copies, and 1 → 2 → 1 turns it into copies and back without writing a position', () => {
  const g = splitGraph()
  g.edges = g.edges.filter((e) => e.id !== 'no2')
  assert.deepEqual(copiesOf(g), [])
  const before = JSON.stringify(g.nodes)
  g.edges.push({ id: 'no2', source: 'approval2', port: 'tu-choi', target: 'end-rejected', label: '' })
  assert.equal(copiesOf(g).length, 2)
  g.edges.pop()
  assert.deepEqual(copiesOf(g), [])
  assert.equal(JSON.stringify(g.nodes), before)
})

test('a note on a split end stacks above its first copy\'s source, at the copy\'s x; drawn boxes swap the end for its copies', () => {
  const g = splitGraph()
  g.notes.push({ id: 'n1', text: '', position: { x: 0, y: 900 }, size: { w: 200, h: 90 }, attachedTo: 'end-rejected', linkId: null },
    { id: 'n2', text: '', position: { x: 0, y: 900 }, size: { w: 200, h: 50 }, attachedTo: 'end-rejected', linkId: null },
    { id: 'n3', text: '', position: { x: 7, y: 8 }, size: { w: 200, h: 50 }, attachedTo: null, linkId: null })
  const [c] = copiesOf(g)
  const top = g.nodes.find((n) => n.id === 'approval1').position.y // the copy sits below Duyệt's line, so the stack starts at its source's top
  assert.deepEqual(notePlaces(g), { n1: { x: c.x, y: top - 16 - 90 }, n2: { x: c.x, y: top - 16 - 90 - 16 - 50 } })
  const ids = shownBoxes(g).map((b) => b.id)
  assert.ok(!ids.includes('end-rejected'))
  assert.ok(ids.includes('end-rejected#no1') && ids.includes('end-rejected#no2') && ids.includes('end-approved'))
  assert.deepEqual(shownBoxes(g).find((b) => b.id === 'n3'), { id: 'n3', kind: 'note', x: 7, y: 8, w: 200, h: 50 })
  assert.deepEqual(boxOf(g, 'end-rejected'), { id: c.id, x: c.x, y: c.y, w: COPY_D, h: COPY_D })
  assert.equal(boxOf(g, 'approval1').id, 'approval1')
  assert.equal(boxOf(g, 'nope'), null)
})

test('Delete on a copy targets its edge only while its end is the selection and the copy is drawn', () => {
  const g = splitGraph()
  assert.equal(deleteTarget(g, 'end-rejected', 'end-rejected#no1'), 'no1')
  assert.equal(deleteTarget(g, 'approval1', 'end-rejected#no1'), 'approval1')
  assert.equal(deleteTarget(g, 'end-rejected', null), 'end-rejected')
  assert.equal(deleteTarget(g, null, 'end-rejected#no1'), null)
  // 2 → 1: once that Delete removed no2, the end is one block again and the next Delete removes the end
  g.edges = g.edges.filter((e) => e.id !== 'no2')
  assert.equal(deleteTarget(g, 'end-rejected', 'end-rejected#no2'), 'end-rejected')
})

test('with 3 incoming edges, Delete on a copy removes only its edge and a second Delete removes nothing', () => {
  const g = splitGraph()
  g.nodes.push({ ...structuredClone(g.nodes.find((n) => n.id === 'approval2')), id: 'approval3', position: { x: 500, y: 300 } })
  g.edges.push({ id: 'ok3', source: 'approval1', port: 'tu-choi', target: 'approval3', label: '' }, { id: 'no3', source: 'approval3', port: 'tu-choi', target: 'end-rejected', label: '' })
  assert.equal(copiesOf(g).length, 3)
  const del = { key: 'Delete' }
  assert.deepEqual(opsFromKey(g, 'end-rejected', del, 'end-rejected#no3'), [{ op: 'removeEdge', id: 'no3' }])
  g.edges = g.edges.filter((e) => e.id !== 'no3') // the op applied: two copies remain, the end is still split
  assert.equal(deleteTarget(g, 'end-rejected', 'end-rejected#no3'), null)
  assert.equal(opsFromKey(g, 'end-rejected', del, 'end-rejected#no3'), null)
})
