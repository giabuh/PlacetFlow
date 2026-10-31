// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toneOf, VERDICT_LABEL, DOCUMENT_LABEL } from './status.js'

test('request tone', () => {
  assert.equal(toneOf('request', { done: true, status: 'Đã duyệt' }), 'good')
  assert.equal(toneOf('request', { done: true, status: 'Từ chối' }), 'bad')
  assert.equal(toneOf('request', { done: false, status: 'Phòng CTSV duyệt' }), 'wait')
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
