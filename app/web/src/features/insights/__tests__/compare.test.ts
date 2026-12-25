// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { overallSpeed, speed } from '../compare.ts'

test('faster or slower than the period before, in words; nothing to compare is said, never shown as a result', () => {
  assert.equal(speed(18, 22, 30), 'nhanh hơn 4 giờ so với 30 ngày trước')
  assert.equal(speed(22.5, 18, 7), 'chậm hơn 4,5 giờ so với 7 ngày trước')
  assert.equal(speed(18, 18, 30), 'bằng 30 ngày trước')
  assert.equal(speed(18, null, 30), '30 ngày trước chưa có gì để so')
  assert.equal(speed(null, 18, 30), '')
})

test('the whole organization is compared from five finished cases in each period on, else it says what is missing', () => {
  assert.equal(overallSpeed({ avgHours: 18, before: 22, count: 64, countBefore: 62 }, 30), 'Tính chung mọi ứng dụng, một hồ sơ xử lý trung bình 18 giờ, nhanh hơn 4 giờ so với 30 ngày trước (64 hồ sơ kỳ này, 62 kỳ trước).')
  assert.equal(overallSpeed({ avgHours: 18, before: 18, count: 5, countBefore: 5 }, 7), 'Tính chung mọi ứng dụng, một hồ sơ xử lý trung bình 18 giờ, bằng 7 ngày trước (5 hồ sơ kỳ này, 5 kỳ trước).')
  assert.equal(overallSpeed({ avgHours: 7, before: null, count: 3, countBefore: 0 }, 30), 'Chưa đủ hồ sơ để so nhanh hay chậm với 30 ngày trước: kỳ này xong 3, kỳ trước xong 0, cần ít nhất 5 mỗi kỳ.')
  assert.match(overallSpeed({ avgHours: 7, before: null, count: 900, countBefore: null }, 30), /^Chưa so được .* chưa đọc được hết/)
})
