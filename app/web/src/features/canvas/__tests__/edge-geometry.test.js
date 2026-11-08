// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { insertSpot } from '../model/edge-geometry.js'

test('the ⊕ sits just before the target, not at the midpoint next to the label', () => {
  assert.deepEqual(insertSpot({ targetX: 100, targetY: 40, targetPosition: 'left' }), { x: 82, y: 40 })
  assert.deepEqual(insertSpot({ targetX: 100, targetY: 40, targetPosition: 'top' }), { x: 100, y: 22 })
})
