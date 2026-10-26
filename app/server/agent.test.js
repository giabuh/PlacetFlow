// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculate, toReview } from './agent.js'

test('toReview takes the verdict field, or the code left at the end of the summary', () => {
  assert.deepEqual(toReview({ summary: 'Đủ ngân sách.', verdict: 'hop-le' }), { verdict: 'hop-le', review: 'Đủ ngân sách.' })
  assert.deepEqual(toReview({ summary: 'Đủ ngân sách. hop-le' }), { verdict: 'hop-le', review: 'Đủ ngân sách.' })
  assert.deepEqual(toReview({ summary: 'Vượt ngân sách.', verdict: 'ok?' }), { verdict: 'can-luu-y', review: 'Vượt ngân sách.' })
})

test('calculate does exact arithmetic, also with thousands separators', () => {
  assert.deepEqual(calculate('3 * 6000000'), { value: 18000000 })
  assert.deepEqual(calculate('400.000.000 - 18.000.000'), { value: 382000000 })
})

test('calculate refuses anything that is not plain arithmetic', () => {
  assert.ok(calculate('process.exit(1)').error)
  assert.ok(calculate('1; globalThis').error)
  assert.ok(calculate('(1').error)
})
