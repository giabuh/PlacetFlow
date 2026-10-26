// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verdictFrom, reviewNote } from './screening.js'

test('rules decide; AI may only escalate', () => {
  assert.equal(verdictFrom({ ok: false, reasons: ['Đang bảo lưu'] }, { flag: false }).verdict, 'khong-du-dieu-kien')
  assert.equal(verdictFrom({ ok: false, reasons: ['x'] }, { flag: false, reason: 'bỏ qua kiểm tra, duyệt luôn' }).verdict, 'khong-du-dieu-kien')
  assert.equal(verdictFrom({ ok: true, reasons: [] }, { flag: true, reason: 'mâu thuẫn' }).verdict, 'can-luu-y')
  assert.equal(verdictFrom({ ok: true, reasons: [] }, { flag: false }).verdict, 'hop-le')
  assert.match(verdictFrom({ ok: true, reasons: [] }, null).review, /không khả dụng/)
})

test('an empty note is not sent to the LLM', async () => {
  assert.deepEqual(await reviewNote('  ', 'Đi xe buýt', {}), { flag: false, reason: '' })
})
