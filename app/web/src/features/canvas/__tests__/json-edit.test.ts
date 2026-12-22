// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { newGraph } from '../model/blocks.ts'
import { createGraphState } from '../model/graph-state.ts'
import { differences, newErrors, parseCandidate } from '../model/json-edit.ts'
import { detailMode, showDetail } from '../model/summary.ts'
import type { CanvasGraph } from '../model/types.ts'

test('JSON and visual edits share one undo history and change only intended fields', () => {
  const original = newGraph({ managers: [] })
  const state = createGraphState({ graph: original })
  state.dispatch([{ op: 'setProps', id: 'start', path: 'name', value: 'Edited' }])
  const visual = state.get().graph
  const next = parseCandidate(JSON.stringify(visual)) as CanvasGraph
  next.nodes[0].name = 'Imported'
  assert.deepEqual(differences(visual, next), [{ path: 'graph.nodes[0].name', before: '"Edited"', after: '"Imported"' }])
  state.swap(next)
  state.undo()
  assert.deepEqual(state.get().graph, visual)
  state.undo()
  assert.deepEqual(state.get().graph, original)
  state.redo()
  state.redo()
  assert.deepEqual(state.get().graph, next)
  assert.throws(() => parseCandidate('['))
  assert.throws(() => parseCandidate('null'))
  assert.throws(() => parseCandidate(JSON.stringify({ title: 'á'.repeat(300000) })))
})

test('existing draft problems survive while new occurrences and targets are rejected', () => {
  const f = { severity: 'error', message: 'missing', code: 'reference', node: 'a' } as const
  const next = { ...f, node: 'b' }
  assert.deepEqual(newErrors([f], [f, next, f]), [next, f])
})

test('the zoom threshold affects automatic detail only', () => {
  assert.equal(detailMode('unknown'), 'auto')
  assert.equal(showDetail('auto', 1), false)
  assert.equal(showDetail('auto', 1.2), true)
  assert.equal(showDetail('compact', 2), false)
  assert.equal(showDetail('detail', 0.2), true)
})

test('a step rename alone does not turn an unfinished field into a new reference error', () => {
  const original = newGraph({ managers: [] })
  const candidate = structuredClone(original)
  candidate.nodes[0].name = 'Intake'
  const f = { severity: 'error', code: 'field', node: 'start', message: 'Missing "' + original.nodes[0].name + '" field X' } as const
  const renamed = { ...f, message: 'Missing "Intake" field X' }
  assert.deepEqual(newErrors([f], [renamed], original, candidate), [])
  const other = { ...f, message: 'Missing "Intake" field Y' }
  assert.deepEqual(newErrors([f], [other], original, candidate), [other])
})
