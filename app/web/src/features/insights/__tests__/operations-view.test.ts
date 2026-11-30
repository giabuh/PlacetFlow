// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { waitText, overdueDays, overdueText, pickProcessKey } from '../operations-view.ts'

test('waitText formats hours under 48 as hours, 48+ as days, and null as empty', () => {
  assert.equal(waitText(null), '')
  assert.equal(waitText(undefined), '')
  assert.equal(waitText(0), 'chờ 0 giờ')
  assert.equal(waitText(6), 'chờ 6 giờ')
  assert.equal(waitText(47), 'chờ 47 giờ')
  assert.equal(waitText(48), 'chờ 2 ngày')
  assert.equal(waitText(72), 'chờ 3 ngày')
  assert.equal(waitText(80), 'chờ 3 ngày')
})

test('overdueDays and overdueText derive the day threshold from overdueHours', () => {
  assert.equal(overdueDays(72), 3)
  assert.equal(overdueDays(), 3)
  assert.equal(overdueText(72), 'Quá 3 ngày')
})

test('pickProcessKey selects a matching query key or falls back to the first process', () => {
  const list = [{ key: 'xac-nhan-sinh-vien', name: 'A' }, { key: 'duyet-to-trinh', name: 'B' }]
  assert.equal(pickProcessKey(list, 'duyet-to-trinh'), 'duyet-to-trinh')
  assert.equal(pickProcessKey(list, 'khong-co'), 'xac-nhan-sinh-vien')
  assert.equal(pickProcessKey(list, ''), 'xac-nhan-sinh-vien')
  assert.equal(pickProcessKey([], 'duyet-to-trinh'), '')
})
