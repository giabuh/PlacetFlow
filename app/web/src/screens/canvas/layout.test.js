// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { autoLayout } from './layout.js'
import { newGraph } from './blocks.js'

const graph = () => {
  const g = newGraph({ managers: [] })
  g.edges.push({ id: 'f1', source: 'start', port: 'out', target: 'end1', label: '' })
  return g
}

test('autoLayout gives integer positions, left-to-right edges, and is stable', () => {
  const g = graph()
  const a = autoLayout(g)
  assert.deepEqual(autoLayout(g), a)
  for (const p of Object.values(a)) assert.ok(Number.isInteger(p.x) && Number.isInteger(p.y))
  assert.deepEqual(Object.keys(a).sort(), ['end1', 'start'])
  assert.ok(a.start.x < a.end1.x)
})
