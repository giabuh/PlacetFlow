// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toneOf, ruleVerdict, requestStatus, VERDICT_LABEL, DOCUMENT_LABEL } from './status.js'

test('request tone', () => {
  assert.equal(toneOf('request', { done: true, status: 'Đã duyệt' }), 'good')
  assert.equal(toneOf('request', { done: true, status: 'Từ chối' }), 'bad')
  assert.equal(toneOf('request', { done: false, status: 'Phòng CTSV duyệt' }), 'wait')
})

test('request status line', () => {
  assert.equal(requestStatus({ done: false, status: 'Phòng CTSV duyệt' }), 'Đang chờ Phòng CTSV duyệt')
  assert.equal(requestStatus({ done: false, status: 'Bổ sung hồ sơ', taskId: 'task-1' }), 'Đang chờ bạn: Bổ sung hồ sơ')
  assert.equal(requestStatus({ done: false, running: true, status: 'Hồ sơ đang được xử lý' }), 'Hồ sơ đang được xử lý')
  assert.equal(requestStatus({ done: false, running: true, status: 'Hồ sơ đang được xử lý', taskId: 'task-1' }), 'Hồ sơ đang được xử lý')
  assert.equal(requestStatus({ done: true, status: 'Đã duyệt' }), 'Đã duyệt')
  assert.equal(requestStatus({ done: true, status: 'Từ chối', taskId: null }), 'Từ chối')
})

test('verdict and document tone', () => {
  assert.deepEqual(['hop-le', 'can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung', undefined].map((v) => toneOf('verdict', v)),
    ['good', 'wait', 'bad', 'neutral', 'neutral'])
  assert.deepEqual(['hop-le', 'het-han', 'da-thu-hoi', 'la'].map((v) => toneOf('document', v)), ['good', 'wait', 'bad', 'neutral'])
})

test('labels', () => {
  assert.equal(VERDICT_LABEL['khong-kha-dung'], 'AI không khả dụng')
  assert.equal(DOCUMENT_LABEL['da-thu-hoi'], 'Đã thu hồi')
})

test('rule verdict', () => {
  assert.equal(ruleVerdict(null), null)
  assert.equal(ruleVerdict(undefined), null)
  assert.deepEqual(ruleVerdict({ ok: true, reasons: [] }), { tone: 'good', label: 'Đạt', reasons: [] })
  assert.deepEqual(ruleVerdict({ ok: false, reasons: ['Vượt định mức'] }), { tone: 'bad', label: 'Không đạt', reasons: ['Vượt định mức'] })
  // A failed check without a reason is not a verdict yet.
  assert.deepEqual(ruleVerdict({ ok: false, reasons: [] }), { tone: 'neutral', label: 'Chưa có kết quả', reasons: [] })
  assert.deepEqual(ruleVerdict({ ok: false }), { tone: 'neutral', label: 'Chưa có kết quả', reasons: [] })
})
