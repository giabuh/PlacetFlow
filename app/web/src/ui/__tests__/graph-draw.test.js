// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { curvePath, sCurve, sideCurve, focusSet } from '../graph-draw.js'

test('a path through points: nothing, a line, then curves that pass through the first and the last point', () => {
  assert.equal(curvePath([]), '')
  assert.equal(curvePath(undefined), '')
  assert.equal(curvePath([{ x: 0, y: 0 }, { x: 10, y: 5 }]), 'M0 0 L10 5')
  const d = curvePath([{ x: 0, y: 0 }, { x: 50, y: 0 }, { x: 100, y: 40 }])
  assert.ok(d.startsWith('M0 0 C'))
  assert.equal(d.match(/C/g).length, 2)
  assert.ok(d.endsWith(' 100 40'))
  assert.doesNotMatch(d, /NaN/)
})

test('an S between side by side boxes and a loop on the right of one column', () => {
  assert.equal(sCurve({ x: 0, y: 0 }, { x: 100, y: 50 }), 'M0 0 C50 0 50 50 100 50')
  assert.equal(sideCurve({ x: 10, y: 0 }, { x: 10, y: 80 }), 'M10 0 C70 0 70 80 10 80')
})

test('focus: the node and its direct neighbours either way, nothing without a key', () => {
  const edges = [{ src: 'a', dst: 'b' }, { src: 'c', dst: 'a' }, { src: 'b', dst: 'd' }]
  assert.deepEqual([...focusSet(edges, 'a')].sort(), ['a', 'b', 'c'])
  assert.deepEqual([...focusSet(edges, 'z')], ['z'])
  assert.equal(focusSet(edges, null), null)
})
