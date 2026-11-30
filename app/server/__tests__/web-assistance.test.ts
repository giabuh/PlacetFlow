// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mergeDraft } from '../../web/src/features/requests/assistance.ts'

test('AI drafting fills missing fields without replacing student-entered values', () => {
  const current = { docType: 'xe-buyt', title: 'Đi học tuyến 19', note: '' }
  assert.deepEqual(mergeDraft(current, { docType: 'vay-von', title: 'Vay vốn', note: 'Hạn nộp thứ Sáu' }), {
    docType: 'xe-buyt', title: 'Đi học tuyến 19', note: 'Hạn nộp thứ Sáu',
  })
  assert.deepEqual(current, { docType: 'xe-buyt', title: 'Đi học tuyến 19', note: '' })
})

test('drafting preserves zero and fills whitespace-only values', () => {
  assert.deepEqual(mergeDraft({ count: 0, title: '  ', note: null }, { count: 2, title: 'Đi xe buýt', note: 'Em cảm ơn' }), {
    count: 0, title: 'Đi xe buýt', note: 'Em cảm ơn',
  })
})
