// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { waitingLine } from '../waiting.ts'

const now = Date.parse('2026-11-24T05:00:00Z')

test('an open step says since when and how many days', () => {
  const line = waitingLine({ status: 'Trưởng đơn vị duyệt', waitingSince: '2026-11-20T03:00:00Z' }, now)
  assert.match(line, /^Đang chờ Trưởng đơn vị duyệt từ 20\/11\/2026 \d\d:\d\d \(4 ngày\)$/)
})

test('running says the system is checking; done or an unreadable time says nothing', () => {
  assert.equal(waitingLine({ running: true, status: 'x' }, now), 'Hệ thống đang kiểm tra hồ sơ')
  assert.equal(waitingLine({ done: true, status: 'Đã duyệt', waitingSince: null }, now), '')
  assert.equal(waitingLine({ status: 'x', waitingSince: null }, now), '')
  assert.equal(waitingLine({ status: 'x', waitingSince: 'bad' }, now), '')
  assert.equal(waitingLine(null, now), '')
})
