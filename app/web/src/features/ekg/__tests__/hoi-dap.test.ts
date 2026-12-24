// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { errorText } from '../hoi-dap.ts'

test('error wording: the server sentence, the 429 sentence, else a generic one', () => {
  assert.equal(errorText({ status: 400, body: { message: 'Hãy nhập câu hỏi từ 3 đến 500 ký tự' } }), 'Hãy nhập câu hỏi từ 3 đến 500 ký tự')
  assert.equal(errorText({ status: 429 }), 'Bạn hỏi hơi nhanh, hãy đợi một phút rồi hỏi tiếp.')
  assert.match(errorText(new Error('x')), /thử lại sau/)
})
