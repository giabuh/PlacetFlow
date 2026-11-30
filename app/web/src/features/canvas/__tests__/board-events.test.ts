// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { newGraph, newBlockOps, PALETTE } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { clipboardKey, withoutRemovals, dropOps, isBlockKind, opsFromLayout, opsFromConnect, opsFromEdgeChanges, opsFromKey, opsFromNodeChanges, isPan, isStepKey, READABLE_ZOOM, revealShift, startViewport, viewCentre, type EdgeChangeLike, type NodeChangeLike } from '../model/board-events.ts'
import { checkGraphShape } from '../../../../../server/canvas/shape.ts'
import { splitGraph } from './split-graph.ts'
import type { CanvasGraph, CanvasNode, GraphOp } from '../model/types.ts'

// A second end, so deleting the first is allowed.
const withEnd = (g: CanvasGraph) => { g.nodes.push({ ...g.nodes[1], id: 'end-extra' }); return g }
const graph = () => {
  const g = newGraph({ managers: [] })
  g.nodes.pop()
  g.edges.push({ id: 'f1', source: 'start', port: 'out', target: 'end-approved', label: '' })
  return g
}
const ok = (g: CanvasGraph, ops: GraphOp[] | string | null) => assert.equal(checkGraphShape(applyOps(g, ops as GraphOp[])).ok, true)

test('a drag in progress emits nothing, a drag end (no position, as Vue Flow sends it) takes the board copy', () => {
  const g = graph()
  const local = [{ id: 'end-approved', position: { x: 600.4, y: 10.6 } }]
  assert.equal(opsFromNodeChanges(g, [{ id: 'end-approved', type: 'position', dragging: true, position: { x: 600, y: 10 } }], local), null)
  const ops = opsFromNodeChanges(g, [{ id: 'end-approved', type: 'position', dragging: false, from: { x: 560, y: 0 } } as NodeChangeLike], local)
  assert.deepEqual(ops, [{ op: 'setProps', id: 'end-approved', path: 'position', value: { x: 600, y: 11 } }])
  ok(g, ops)
})

test('a drag end that moved nothing, and select changes, emit nothing', () => {
  const g = graph()
  const still = [{ id: 'end-approved', position: { x: 560, y: 0 } }]
  assert.equal(opsFromNodeChanges(g, [{ id: 'end-approved', type: 'position', dragging: false }], still), null)
  assert.equal(opsFromNodeChanges(g, [{ id: 'end-approved', type: 'position', dragging: false }]), null)
  assert.equal(opsFromNodeChanges(g, [{ id: 'end-approved', type: 'select', selected: true } as NodeChangeLike]), null)
})

test('removing a block removes its edges, removing the start does nothing', () => {
  const g = withEnd(graph())
  const ops = opsFromNodeChanges(g, [{ id: 'end-approved', type: 'remove' }])
  assert.deepEqual(ops, [{ op: 'removeNode', id: 'end-approved' }])
  ok(g, ops)
  assert.equal(opsFromNodeChanges(g, [{ id: 'start', type: 'remove' }]), null)
})

test('removing an edge', () => {
  const g = graph()
  const ops = opsFromEdgeChanges(g, [{ id: 'f1', type: 'remove' }, { id: 'f1', type: 'select', selected: true } as EdgeChangeLike])
  assert.deepEqual(ops, [{ op: 'removeEdge', id: 'f1' }])
  ok(g, ops)
  assert.equal(opsFromEdgeChanges(g, [{ id: 'f1', type: 'select', selected: true } as EdgeChangeLike]), null)
})

test('connect replaces the edge on the same port, refuses loops', () => {
  const g = newGraph({ managers: [] })
  g.nodes.pop()
  g.edges.push({ id: 'f1', source: 'start', port: 'out', target: 'end-approved', label: '' })
  g.nodes.push({ ...g.nodes[1], id: 'end2' })
  const ops = opsFromConnect(g, { source: 'start', sourceHandle: 'out', target: 'end2', targetHandle: 'in' } as Parameters<typeof opsFromConnect>[1])!
  assert.equal(ops[0].op, 'removeEdge')
  assert.equal((ops[1] as { edge: { target: string } }).edge.target, 'end2')
  ok(g, ops)
  assert.equal(opsFromConnect(g, { source: 'start', sourceHandle: 'out', target: 'start' }), null)
})

test('key map', () => {
  const g = withEnd(graph())
  const key = (k: string, o: Record<string, unknown> = {}) => opsFromKey(g, 'end-approved', { key: k, ...o })
  assert.deepEqual(key('ArrowRight'), [{ op: 'setProps', id: 'end-approved', path: 'position', value: { x: 580, y: 0 } }])
  assert.deepEqual((key('ArrowUp') as { value: unknown }[])[0].value, { x: 560, y: -20 })
  assert.deepEqual(key('Delete'), [{ op: 'removeNode', id: 'end-approved' }])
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
  const same = { start: { x: 0, y: 0 }, 'end-approved': { x: 560, y: 0 } }
  assert.equal(opsFromLayout(g, same), null)
  assert.deepEqual(opsFromLayout(g, { ...same, 'end-approved': { x: 300, y: 0 } }), [{ op: 'setProps', id: 'end-approved', path: 'position', value: { x: 300, y: 0 } }])
})

test('a drop near an edge inserts on it, near a free port connects from it, elsewhere is a plain block', () => {
  const base = graph()
  const a = newBlockOps(base, 'approval', { x: 0, y: 400 })
  const g = applyOps(base, a.ops)
  const edgePaths = { f1: [{ x: 240, y: 60 }, { x: 560, y: 60 }] }
  const portPoints = { [`${a.id}:duyet`]: { x: 240, y: 440 }, [`${a.id}:tu-choi`]: { x: 240, y: 470 } }
  const near = dropOps(g, 'approval', { x: 400, y: 70 }, { edgePaths, portPoints })
  assert.ok(near.some((o) => o.op === 'removeEdge' && (o as { id: string }).id === 'f1'), 'edge removed and re-wired')
  const port = dropOps(g, 'approval', { x: 270, y: 440 }, { edgePaths, portPoints })
  assert.ok(port.some((o) => o.op === 'addEdge' && (o as { edge: { source: string; port: string } }).edge.source === a.id && (o as { edge: { source: string; port: string } }).edge.port === 'duyet'))
  assert.ok(!port.some((o) => o.op === 'removeEdge'))
  const far = dropOps(g, 'approval', { x: 900, y: 900 }, { edgePaths, portPoints })
  assert.ok(!far.some((o) => o.op === 'addEdge' || o.op === 'removeEdge'))
  assert.equal((far.find((o) => o.op === 'addNode') as { node: CanvasNode }).node.position.x, 900 - 48)
  ok(g, near); ok(g, port); ok(g, far)
})

test('drops accept real kinds only', () => {
  const g = graph()
  assert.equal(isBlockKind('approval'), true)
  for (const k of ['', null, 'nope', undefined]) assert.equal(isBlockKind(k as string), false)
})

const withNote = () => {
  const g = graph()
  g.notes.push({ id: 'note1', text: 'x', position: { x: 0, y: 200 }, size: { w: 200, h: 90 }, attachedTo: 'end-approved', linkId: 'note1Link' })
  g.notes.push({ id: 'note2', text: '', position: { x: 300, y: 200 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null })
  return g
}

test('a note moves with setProps position, goes with setProcess notes, and the shape stays valid', () => {
  const g = withNote()
  const moved = opsFromNodeChanges(g, [{ id: 'note1', type: 'position', dragging: false }], [{ id: 'note1', position: { x: 40.2, y: 210 } }])
  assert.deepEqual(moved, [{ op: 'setProps', id: 'note1', path: 'position', value: { x: 40, y: 210 } }])
  ok(g, moved)
  const gone = opsFromNodeChanges(g, [{ id: 'note1', type: 'remove' }])
  assert.deepEqual(gone, [{ op: 'setProcess', path: 'notes', value: [g.notes[1]] }])
  ok(g, gone)
  const key = opsFromKey(g, 'note2', { key: 'Delete' })
  assert.deepEqual(key, [{ op: 'setProcess', path: 'notes', value: [g.notes[0]] }])
  ok(g, key)
  assert.deepEqual(opsFromKey(g, 'note2', { key: 'ArrowDown' }), [{ op: 'setProps', id: 'note2', path: 'position', value: { x: 300, y: 220 } }])
  assert.equal(opsFromNodeChanges(g, [{ id: 'nope', type: 'remove' }]), null)
})

test('a block removed together with its attached note keeps one valid op list', () => {
  const g = withEnd(withNote())
  const ops = opsFromNodeChanges(g, [{ id: 'end-approved', type: 'remove' }, { id: 'note1', type: 'remove' }])!
  ok(g, ops)
  assert.equal(applyOps(g, ops).notes.length, 1)
})

test('revealShift pans only when the block is not fully in view, leaving room for the inspector', () => {
  const view = { x: 0, y: 0, zoom: 1 }
  const size = { width: 1000, height: 600 }
  const node = (x: number, y: number) => ({ x, y, w: 240, h: 96 })
  assert.equal(revealShift({ node: node(100, 100), viewport: view, size }), null)
  assert.deepEqual(revealShift({ node: node(600, 100), viewport: view, size }), { dx: -216, dy: 0 })
  assert.deepEqual(revealShift({ node: node(-100, 100), viewport: view, size }), { dx: 116, dy: 0 })
  assert.deepEqual(revealShift({ node: node(100, 560), viewport: view, size }), { dx: 0, dy: -72 })
  // zoom is kept in the maths: at 2x the block spans 250..730, past the 624 limit
  assert.deepEqual(revealShift({ node: node(100, 100), viewport: { x: 50, y: 0, zoom: 2 }, size }), { dx: -106, dy: 0 })
})

test('a drop accepts no kind of a disabled palette group', () => {
  const disabled = PALETTE().filter((g) => g.disabled).flatMap((g) => g.blocks.map((b) => b.kind))
  assert.ok(disabled.length > 0)
  for (const k of disabled) assert.equal(isBlockKind(k as string), false)
})

test('removing a block and its attached note together leaves no link back, whatever the change order', () => {
  const g = withEnd(withNote())
  for (const changes of [[{ id: 'end-approved', type: 'remove' }, { id: 'note1', type: 'remove' }], [{ id: 'note1', type: 'remove' }, { id: 'end-approved', type: 'remove' }]]) {
    const after = applyOps(g, opsFromNodeChanges(g, changes)!)
    assert.deepEqual(after.notes.map((n) => n.id), ['note2'])
    assert.equal(checkGraphShape(after).ok, true)
  }
  const del = applyOps(g, opsFromKey(g, 'note1', { key: 'Delete' }) as GraphOp[])
  assert.equal(checkGraphShape(del).ok, true)
  // the block alone: its note stays, unlinked
  const alone = applyOps(g, opsFromNodeChanges(g, [{ id: 'end-approved', type: 'remove' }])!)
  assert.deepEqual(alone.notes.map((n) => [n.id, n.attachedTo, n.linkId]), [['note1', null, null], ['note2', null, null]])
})

test('viewCentre is the middle of the visible board in flow coordinates', () => {
  const size = { width: 1000, height: 600 }
  assert.deepEqual(viewCentre({ x: 0, y: 0, zoom: 1 }, size), { x: 500, y: 300 })
  assert.deepEqual(viewCentre({ x: -200, y: 50, zoom: 2 }, size), { x: 350, y: 125 })
  assert.deepEqual(viewCentre({ x: 0, y: 0, zoom: 0.3 }, size), { x: 1667, y: 1000 })
})

test('opsFromLayout moves notes too, and skips ones already in place', () => {
  const g = withNote()
  const at = { start: { x: 0, y: 0 }, 'end-approved': { x: 560, y: 0 }, note1: { x: 560, y: -106 }, note2: { x: 300, y: 200 } }
  const ops = opsFromLayout(g, at)
  assert.deepEqual(ops, [{ op: 'setProps', id: 'note1', path: 'position', value: { x: 560, y: -106 } }])
  ok(g, ops)
})

test('startViewport centres a compact graph and clamps wide ones to a readable zoom anchored on Start', () => {
  const g = graph()
  const size = { width: 1152, height: 720 }
  assert.equal(startViewport(g, { width: 0, height: 0 }), null)
  assert.equal(startViewport({ nodes: [], edges: [], notes: [] } as unknown as CanvasGraph, size), null)
  // 800x96 graph fits comfortably at zoom 1, centred
  assert.deepEqual(startViewport(g, size), { x: 248, y: 312, zoom: 1 })
  // Wide process (e.g. 2400px across): stays at READABLE_ZOOM (>= 0.75) and puts Start at the left pad, vertically centred
  const wide = graph()
  wide.nodes[0].position = { x: 100, y: 50 }
  wide.nodes[1].position = { x: 2260, y: 400 }
  const v = startViewport(wide, size)!
  assert.equal(v.zoom, READABLE_ZOOM)
  assert.ok(v.zoom >= 0.75)
  assert.equal(Math.round(wide.nodes[0].position.x * v.zoom + v.x), 64)
  assert.equal(Math.round((wide.nodes[0].position.y + wide.nodes[0].size.h / 2) * v.zoom + v.y), 360)
})

test('the explicit fit (minZoom 0.2) shows a wide graph whole, where the opening view clamps', () => {
  const size = { width: 1152, height: 720 }
  const wide = graph()
  wide.nodes[0].position = { x: 100, y: 50 }
  wide.nodes[1].position = { x: 2260, y: 400 }
  const v = startViewport(wide, size, { minZoom: 0.2 })!
  assert.ok(v.zoom < READABLE_ZOOM && v.zoom >= 0.2)
  for (const n of wide.nodes) {
    assert.ok(n.position.x * v.zoom + v.x >= 0 && (n.position.x + n.size.w) * v.zoom + v.x <= size.width)
    assert.ok(n.position.y * v.zoom + v.y >= 0 && (n.position.y + n.size.h) * v.zoom + v.y <= size.height)
  }
})

test('outcome copies: a removal removes only its edge, a connect onto one targets its end, Delete on one removes its edge', () => {
  const g = splitGraph()
  const removeNo1: GraphOp[] = [{ op: 'removeEdge', id: 'no1' }]
  assert.deepEqual(opsFromNodeChanges(g, [{ id: 'end-rejected#no1', type: 'remove' }]), removeNo1)
  assert.equal(opsFromNodeChanges(g, [{ id: 'end-rejected#no1', type: 'position', dragging: false, position: { x: 1, y: 1 } }]), null)
  const ops = opsFromConnect(g, { source: 'approval1', sourceHandle: 'duyet', target: 'end-rejected#no2' })!
  assert.deepEqual([ops.at(-1)!.op, (ops.at(-1) as { edge: { target: string } }).edge.target], ['addEdge', 'end-rejected'])
  ok(g, ops)
  const del = { key: 'Delete' }
  assert.deepEqual(opsFromKey(g, 'end-rejected', del, 'end-rejected#no1'), removeNo1)
  ok(g, removeNo1)
  assert.deepEqual(opsFromKey(g, 'end-rejected', del), [{ op: 'removeNode', id: 'end-rejected' }])
  // a split end is not drawn, so the arrow keys leave it where it is
  assert.equal(opsFromKey(g, 'end-rejected', { key: 'ArrowLeft' }, 'end-rejected#no1'), null)
  g.notes.push({ id: 'n1', text: '', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: 'end-rejected', linkId: null })
  assert.equal(opsFromKey(g, 'n1', { key: 'ArrowLeft' }), null)
})

test('startViewport bounds take the copies and leave a split end out', () => {
  const g = splitGraph()
  const size = { width: 1152, height: 720 }
  const at = (x: number, y: number) => { const h = structuredClone(g); h.nodes.find((n) => n.id === 'end-rejected')!.position = { x, y }; return startViewport(h, size)! }
  assert.deepEqual(at(9000, 9000), at(-9000, -9000)) // the hidden end never stretches the bounds
  // the second copy (500 + 96 + 72 + 48 + 36 = 752) is the right edge, past end-approved (560 + 96)
  const plain = structuredClone(g)
  plain.edges = plain.edges.filter((e) => e.id !== 'no2')
  plain.nodes.find((n) => n.id === 'end-rejected')!.position = { x: 0, y: 0 }
  const v = at(0, 0)
  assert.equal(v.x, Math.round((size.width - 752) / 2))
  assert.notDeepEqual(v, startViewport(plain, size))
})

test('step keys: → and Space from the board or its pane, never from a button, link or field', () => {
  const root = { closest: () => null }
  const pane = { closest: (q: string) => (q.includes('.vue-flow') && !q.includes('button') ? {} : null) }
  const inside = (q?: string) => ({ closest: (sel: string) => (sel.includes('button') ? {} : sel === '.vue-flow' ? {} : null) })
  assert.equal(isStepKey({ key: 'ArrowRight', target: root }, root), true)
  assert.equal(isStepKey({ key: ' ', target: pane }, root), true)
  assert.equal(isStepKey({ key: 'ArrowLeft', target: root }, root), false)
  assert.equal(isStepKey({ key: ' ', target: inside() }, root), false, 'a focused button keeps its own Space')
  assert.equal(isStepKey({ key: ' ', target: { closest: () => null } }, root), false, 'something outside the board')
})

test('a pan is a pointer that moved more than 4px while down', () => {
  assert.equal(isPan(null, { clientX: 9, clientY: 9 }), false)
  assert.equal(isPan({ x: 0, y: 0 }, { clientX: 2, clientY: 2 }), false)
  assert.equal(isPan({ x: 0, y: 0 }, { clientX: 5, clientY: 1 }), true)
})

test('a list selection: Delete removes every block, an arrow moves every block', () => {
  const g = withEnd(graph())
  const ids = ['end-approved', 'end-extra']
  assert.deepEqual(opsFromKey(g, ids, { key: 'Delete' }), [{ op: 'removeNode', id: 'end-extra' }], 'the first end stays')
  assert.deepEqual((opsFromKey(g, ids, { key: 'ArrowDown' }) as { id: string }[]).map((o) => o.id), ids)
  assert.equal(opsFromKey(g, [], { key: 'Delete' }), null)
  assert.deepEqual(opsFromKey(g, ['end-approved'], { key: 'Delete' }), [{ op: 'removeNode', id: 'end-approved' }])
})

test('clipboard keys: Ctrl/Cmd + C, V, D; ignored in fields, with a dialog open, or with other modifiers', () => {
  const doc = (open: boolean) => ({ querySelector: () => (open ? {} : null) })
  const press = (key: string, o: Record<string, unknown> = {}, d = doc(false)) => clipboardKey({ key, target: { closest: () => null }, ...o }, d)
  assert.equal(press('c', { ctrlKey: true }), 'copy')
  assert.equal(press('V', { metaKey: true }), 'paste')
  assert.equal(press('d', { ctrlKey: true }), 'duplicate')
  assert.equal(press('c'), null)
  assert.equal(press('x', { ctrlKey: true }), null)
  assert.equal(press('c', { ctrlKey: true, shiftKey: true }), null)
  assert.equal(press('c', { ctrlKey: true, target: { closest: (q: string) => (q.includes('input') ? {} : null) } }), null, 'typing in a field')
  assert.equal(press('c', { ctrlKey: true }, doc(true)), null, 'a dialog is open')
  assert.equal(clipboardKey({ key: 'c', ctrlKey: true, target: { closest: () => null } }, doc(false), 'some text'), null, 'a text is selected: the browser copies it')
  assert.equal(clipboardKey({ key: 'v', ctrlKey: true, target: { closest: () => null } }, doc(false), 'some text'), 'paste')
  for (const q of ['[contenteditable=""]', '[contenteditable="plaintext-only"]', '[contenteditable="true"]']) {
    assert.equal(clipboardKey({ key: 'v', ctrlKey: true, target: { closest: (sel: string) => (sel.includes(q) ? {} : null) } }, doc(false), ''), null, q)
  }
})
