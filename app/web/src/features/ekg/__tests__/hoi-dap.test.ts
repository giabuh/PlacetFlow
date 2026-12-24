// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { errorText, nodeName } from '../hoi-dap.ts'

test('error wording: the server sentence, the 429 sentence, else a generic one', () => {
  assert.equal(errorText({ status: 400, body: { message: 'Hãy nhập câu hỏi từ 3 đến 500 ký tự' } }), 'Hãy nhập câu hỏi từ 3 đến 500 ký tự')
  assert.equal(errorText({ status: 429 }), 'Bạn hỏi hơi nhanh, hãy đợi một phút rồi hỏi tiếp.')
  assert.match(errorText(new Error('x')), /thử lại sau/)
})

test('a thing is named with its kind once, by its label or by the word of the link', () => {
  assert.equal(nodeName('Ngân sách', 'Ngân sách Kho vận 2026'), 'Ngân sách Kho vận 2026')
  assert.equal(nodeName('Ngân sách', 'Kho 2026'), 'Ngân sách: Kho 2026')
  assert.equal(nodeName('Nhà cung cấp', 'An Phát', ' ', 'Trả cho'), 'Nhà cung cấp An Phát')
  assert.equal(nodeName('Đề nghị', 'Mua kệ sắt', ' ', 'Đề nghị liên quan'), 'Mua kệ sắt')
  assert.equal(nodeName('Đơn vị', 'Đơn vịt', ' '), 'Đơn vị Đơn vịt', 'whole words only')
})
