// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { speed } from '../compare.ts'

test('faster or slower than the period before, in words; nothing to compare is said, never shown as a result', () => {
  assert.equal(speed(18, 22, 30), 'nhanh hơn 4 giờ so với 30 ngày trước')
  assert.equal(speed(22.5, 18, 7), 'chậm hơn 4,5 giờ so với 7 ngày trước')
  assert.equal(speed(18, 18, 30), 'bằng 30 ngày trước')
  assert.equal(speed(18, null, 30), '30 ngày trước chưa có gì để so')
  assert.equal(speed(null, 18, 30), '')
})
