// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { conditionsHold, deviceOf, shows, widthOf } from '../layout.ts'

test('a condition reads the open case: equal, greater, smaller, filled, empty', () => {
  const values = { so: '12', ngay: '2026-03-10', ten: 'Kho A', trong: ' ', khong: null, bat: true }
  const on = (field: string, op: 'eq' | 'ne' | 'gt' | 'lt' | 'filled' | 'empty', value?: string | number) => conditionsHold([{ field, op, value }], values)
  assert.deepEqual([on('so', 'eq', 12), on('so', 'gt', 9), on('so', 'lt', 9), on('ten', 'eq', 'Kho A'), on('ten', 'ne', 'Kho B')], [true, true, false, true, true])
  assert.deepEqual([on('ngay', 'gt', '2026-02-28'), on('ngay', 'lt', '2026-02-28')], [true, false])
  assert.deepEqual([on('trong', 'empty'), on('khong', 'filled'), on('chuaCo', 'empty'), on('bat', 'eq', 'true')], [true, false, true, true])
  assert.deepEqual([on('khong', 'gt', 1), on('khong', 'lt', 1), on('khong', 'eq', 0)], [false, false, false], 'a missing value is never 0')
})

test('every condition must hold, and none means the block shows', () => {
  const two = [{ field: 'a', op: 'eq' as const, value: 1 }, { field: 'b', op: 'filled' as const }]
  assert.equal(conditionsHold(two, { a: 1, b: 'x' }), true)
  assert.equal(conditionsHold(two, { a: 1 }), false)
  assert.equal(conditionsHold(undefined), true)
  assert.equal(conditionsHold([{ field: 'constructor', op: 'filled' }], {}), false)
})

test('hideOn hides a block on that device only', () => {
  assert.equal(shows({ hideOn: ['phone'] }, 'phone'), false)
  assert.equal(shows({ hideOn: ['phone'] }, 'desktop'), true)
})

test('a phone takes the full row unless its own width is set; a tablet follows the desktop', () => {
  const block = { width: { desktop: 4 as const } }
  assert.deepEqual([widthOf(block, 'desktop'), widthOf(block, 'tablet'), widthOf(block, 'phone')], [4, 4, 12])
  assert.equal(widthOf({ width: { phone: 6, desktop: 4 } }, 'phone'), 6)
})

test('blocks in columns share the row', () => {
  assert.deepEqual([1, 2, 3, 4].map((n) => widthOf({}, 'desktop', n)), [12, 6, 4, 3])
  assert.deepEqual([widthOf({}, 'tablet', 3), widthOf({}, 'phone', 3)], [6, 12])
})

test('the device follows the breakpoints of the theme', () => {
  assert.deepEqual([390, 759, 760, 1099, 1100].map(deviceOf), ['phone', 'phone', 'tablet', 'tablet', 'desktop'])
})
