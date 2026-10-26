// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ruleBlock, errorMessage } from './issuing.js'

test('an ineligible request is issued only with an exception note', () => {
  assert.equal(ruleBlock({ ok: true, reasons: [] }, ''), null)
  assert.equal(ruleBlock({ ok: false, reasons: ['Sinh viên đang bị kỷ luật'] }, 'Có quyết định xóa kỷ luật'), null)
  assert.match(ruleBlock({ ok: false, reasons: ['Sinh viên đang bị kỷ luật'] }, ''), /^Không còn đủ điều kiện: Sinh viên đang bị kỷ luật\./)
})

test('quota errors get their own message, everything else the generic one', () => {
  assert.match(errorMessage({ detail: 'POST /data/rpc/issue_document -> 400 {"code":"P0001","message":"quota: sinh viên 1 đã có giấy"}' }), /tối đa 1 giấy/)
  assert.equal(errorMessage(new Error('S3 put: HTTP 500')), 'Lỗi hệ thống khi cấp giấy, vui lòng duyệt lại')
})
