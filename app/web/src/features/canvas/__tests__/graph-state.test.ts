// SPDX-License-Identifier: Apache-2.0
// graph-state: history, view-only refusal, adopt and replace, and the committed flag.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createGraphState, type GraphState, type GraphStateSnapshot } from '../model/graph-state.ts'
import type { CanvasDataMap, CanvasDiagram, CanvasFinding, CanvasGraph, CanvasNode, CanvasViewOnly, GraphOp } from '../model/types.ts'

const node = (id: string): CanvasNode => ({ id, kind: 'start', name: id, doc: '', position: { x: 0, y: 0 }, size: null, props: {}, timer: null, parts: {} } as unknown as CanvasNode)
const graph = (): CanvasGraph => ({
  process: { key: 'p' }, lookups: [], screening: null, document: null, layout: null,
  nodes: [node('start1')], edges: [], notes: [], tables: [],
} as unknown as CanvasGraph)
const add = (id: string): GraphOp[] => [{ op: 'addNode', node: node(id) }]
const ids = (st: GraphState) => st.get().graph.nodes.map((n) => n.id)

test('dispatch, undo and redo round trip', () => {
  const st = createGraphState({ graph: graph() })
  assert.equal(st.dispatch(add('a1')), true)
  assert.deepEqual(ids(st), ['start1', 'a1'])
  assert.equal(st.get().canUndo, true)
  assert.equal(st.undo(), true)
  assert.deepEqual(ids(st), ['start1'])
  assert.equal(st.get().canRedo, true)
  assert.equal(st.redo(), true)
  assert.deepEqual(ids(st), ['start1', 'a1'])
  assert.equal(st.redo(), false)
})

test('undo and redo with nothing to do return false', () => {
  const st = createGraphState({ graph: graph() })
  let n = 0
  st.onChange(() => n++)
  assert.equal(st.undo(), false)
  assert.equal(st.redo(), false)
  assert.equal(n, 0)
})

test('history keeps 100 snapshots', () => {
  const st = createGraphState({ graph: graph() })
  for (let i = 1; i <= 105; i++) st.dispatch(add(`a${i}`))
  let undone = 0
  while (st.undo()) undone++
  assert.equal(undone, 100)
  assert.equal(ids(st).length, 1 + 5)
})

test('a new dispatch after undo clears redo', () => {
  const st = createGraphState({ graph: graph() })
  st.dispatch(add('a1'))
  st.undo()
  st.dispatch(add('b1'))
  assert.equal(st.get().canRedo, false)
  assert.equal(st.redo(), false)
})

test('view-only refuses dispatch', () => {
  const st = createGraphState({ graph: graph(), viewOnly: ['reason'] as unknown as CanvasViewOnly, diagram: { x: 1 } as unknown as CanvasDiagram })
  assert.equal(st.dispatch(add('a1')), false)
  assert.deepEqual(ids(st), ['start1'])
  assert.equal(st.get().canUndo, false)
})

test('a failed op changes nothing', (t) => {
  t.mock.method(console, 'warn', () => {})
  const st = createGraphState({ graph: graph() })
  st.dispatch(add('a1'))
  let n = 0
  st.onChange(() => n++)
  assert.equal(st.dispatch([...add('b1'), { op: 'removeNode', id: 'nope' }]), false)
  assert.deepEqual(ids(st), ['start1', 'a1'])
  assert.equal(n, 0)
  st.undo()
  assert.deepEqual(ids(st), ['start1'])
})

test('selection is cleared when its node is removed, by dispatch, undo and redo', () => {
  const st = createGraphState({ graph: graph() })
  st.dispatch(add('a1'))
  st.select('a1')
  st.dispatch([{ op: 'removeNode', id: 'a1' }])
  assert.deepEqual(st.get().selection, [])
  st.undo()
  st.select('a1')
  st.redo()
  assert.deepEqual(st.get().selection, [])
})

test('adopt keeps history and selection and is not committed', () => {
  const st = createGraphState({ graph: graph() })
  st.dispatch(add('a1'))
  st.select('a1')
  const seen: boolean[] = []
  st.onChange((snap, meta) => seen.push(meta.committed))
  const g = structuredClone(st.get().graph)
  g.process.key = 'server'
  st.adopt(g)
  assert.equal(st.get().graph.process.key, 'server')
  assert.deepEqual(st.get().selection, ['a1'])
  assert.equal(st.get().canUndo, true)
  assert.deepEqual(seen, [false])
  st.adopt(graph())
  assert.deepEqual(st.get().selection, [])
})

test('replace clears history, selection and answer', () => {
  const st = createGraphState({ graph: graph() })
  st.dispatch(add('a1'))
  st.select('a1')
  st.setAnswer({ findings: [{ id: 1 }] as unknown as CanvasFinding[], dataMap: { m: 1 } as unknown as CanvasDataMap })
  assert.deepEqual(st.get().findings, [{ id: 1 }] as unknown as CanvasFinding[])
  st.replace({ graph: graph(), viewOnly: ['r'] as unknown as CanvasViewOnly, diagram: { d: 1 } as unknown as CanvasDiagram })
  const v = st.get()
  assert.deepEqual([v.selection, v.canUndo, v.canRedo, v.findings, v.dataMap, v.viewOnly, v.diagram], [[], false, false, [], null, ['r'], { d: 1 }])
})

test('committed is true only for dispatch, undo and redo; snapshots are frozen and fresh', () => {
  const st = createGraphState({ graph: graph() })
  const seen: [GraphStateSnapshot, boolean][] = []
  const off = st.onChange((snap, meta) => seen.push([snap, meta.committed]))
  st.dispatch(add('a1'))
  st.undo()
  st.redo()
  st.select('a1')
  st.adopt(structuredClone(st.get().graph))
  st.setAnswer({ findings: [], dataMap: null })
  st.replace({ graph: graph() })
  assert.deepEqual(seen.map((x) => x[1]), [true, true, true, false, false, false, false])
  assert.ok(Object.isFrozen(seen[0][0]))
  assert.notEqual(seen[0][0], seen[1][0])
  off()
  st.select(null)
  assert.equal(seen.length, 7)
})

test('an empty op list is no edit: no undo step and no change emitted', () => {
  const st = createGraphState({ graph: graph() })
  let calls = 0
  st.onChange(() => { calls++ })
  const before = st.get()
  assert.equal(st.dispatch([]), false)
  assert.equal(st.dispatch(undefined), false)
  assert.equal(calls, 0)
  assert.equal(st.get(), before)
  assert.equal(st.get().canUndo, false)
})

test('swap replaces the graph as one committed undo entry', () => {
  const st = createGraphState({ graph: graph() })
  const seen: boolean[] = []
  st.onChange((_, { committed }) => seen.push(committed))
  st.select('start1')
  const next = { ...graph(), nodes: [node('other1')] }
  assert.equal(st.swap(next), true)
  assert.deepEqual(seen, [false, true])
  assert.equal(st.get().graph, next)
  assert.deepEqual(st.get().selection, [], 'a selection the new graph lacks is dropped')
  assert.equal(st.undo(), true)
  assert.deepEqual(ids(st), ['start1'])
  assert.equal(st.redo(), true)
  assert.deepEqual(ids(st), ['other1'])
  const frozen = createGraphState({ graph: graph(), viewOnly: { reasons: ['x'] } })
  assert.equal(frozen.swap(next), false)
})

test('selection is a list: select, toggle, selectMany and clear; ids the graph lacks drop out', () => {
  const st = createGraphState({ graph: graph() })
  st.dispatch(add('a1'))
  st.dispatch(add('a2'))
  st.select('a1')
  assert.deepEqual(st.get().selection, ['a1'])
  st.toggle('a2')
  assert.deepEqual(st.get().selection, ['a1', 'a2'])
  st.toggle('a1')
  assert.deepEqual(st.get().selection, ['a2'])
  st.selectMany(['a1', 'a2', 'a1'])
  assert.deepEqual(st.get().selection, ['a1', 'a2'])
  st.dispatch([{ op: 'removeNode', id: 'a1' }])
  assert.deepEqual(st.get().selection, ['a2'])
  st.select(null)
  assert.deepEqual(st.get().selection, [])
  st.selectMany(['a2'])
  st.clear()
  assert.deepEqual(st.get().selection, [])
})

test('what was found about a step goes with the step, by dispatch, redo and swap; everything else stays', () => {
  const st = createGraphState({ graph: graph() })
  const found = (...nodes: (string | undefined)[]) => st.setAnswer({ findings: nodes.map((n) => ({ severity: 'error', code: 'x', message: 'x', ...(n && { node: n }) }) as CanvasFinding), dataMap: null })
  const left = () => st.get().findings.map((f) => f.node)
  st.dispatch(add('a1'))
  found('a1', 'start1', undefined, 'the-server-knows')
  st.dispatch([{ op: 'removeNode', id: 'a1' }])
  assert.deepEqual(left(), ['start1', undefined, 'the-server-knows'])
  st.undo()
  found('a1', 'start1')
  st.redo()
  assert.deepEqual(left(), ['start1'])
  st.undo()
  found('a1')
  st.swap(graph())
  assert.deepEqual(left(), [])
})
