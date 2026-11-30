// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { processHealth } from '../admin-health.ts'

const health = (deadLetters: number, oldestReviewDays: number | null = null) => processHealth({ health: { deadLetters, oldestReviewDays } })

test('a failed read says không rõ, stuck jobs come first, and a review is marked only when older than 3 days', () => {
  assert.deepEqual(processHealth({ health: null }), { tone: 'neutral', text: 'Không rõ' })
  assert.deepEqual([health(2, 9).tone, health(0, 3).tone, health(0, null).tone, health(0, 4).tone], ['bad', 'good', 'good', 'wait'])
  assert.match(health(2, 9).text, /2 việc tự động bị kẹt/)
  assert.match(health(0, 4).text, /4 ngày/)
})
