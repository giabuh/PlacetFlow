// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { valueTicks, dayTicks } from '../chart-scale.ts'

test('value marks are whole, start at 0 and reach a round top at or above the peak', () => {
  assert.deepEqual(valueTicks(3), [0, 1, 2, 3])
  assert.deepEqual(valueTicks(4), [0, 1, 2, 3, 4])
  assert.deepEqual(valueTicks(7), [0, 2, 4, 6, 8])
  assert.deepEqual(valueTicks(37), [0, 10, 20, 30, 40])
  assert.deepEqual(valueTicks(0), [0, 1])
})

test('a short period names every day; a long one about seven, the last always, never two side by side', () => {
  assert.deepEqual(dayTicks(7), [0, 1, 2, 3, 4, 5, 6])
  assert.deepEqual(dayTicks(30), [0, 5, 10, 15, 20, 25, 29])
  const ninety = dayTicks(90)
  assert.equal(ninety.at(-1), 89)
  assert.ok(ninety.every((d, i) => i === 0 || d - ninety[i - 1] >= 7), ninety.join())
})
