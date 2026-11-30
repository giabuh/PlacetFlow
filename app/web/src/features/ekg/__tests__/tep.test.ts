// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fileProblem, EXCEL_HINT, stateOf, age, changeText } from '../tep.ts'

test('the drop zone takes a CSV under 3 MB and says how to save an Excel file as one', () => {
  assert.equal(fileProblem({ name: 'Quà tặng.CSV', size: 10 }), '')
  assert.equal(fileProblem({ name: 'qua.xlsx', size: 10 }), EXCEL_HINT)
  assert.equal(fileProblem({ name: 'qua.pdf', size: 10 }), 'Chỉ nhận tệp .csv.')
  assert.match(fileProblem({ name: 'a.csv', size: 4 * 1024 * 1024 }), /3 MB/)
})

test('a state in words, an unknown one as not registered; data is stale from 30 days', () => {
  assert.equal(stateOf('hoat-dong').tone, 'good')
  assert.equal(stateOf(undefined).label, 'Chưa đăng ký')
  const now = Date.parse('2026-11-10T00:00:00Z')
  assert.deepEqual(age('2026-10-11T00:00:00Z', now), { days: 30, stale: true })
  assert.deepEqual(age('2026-11-09T12:00:00Z', now), { days: 0, stale: false })
})

test('a version counts only what changed', () => {
  assert.equal(changeText({ them: 3, bot: 0, sua: 2 }), '+3 · ~2')
  assert.equal(changeText({ them: 0, bot: 0, sua: 0 }), 'không đổi')
})
