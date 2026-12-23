// SPDX-License-Identifier: Apache-2.0
// What the check of a request is called, and who found it, also for cases screened before that was kept.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verdictBy, verdictLabel } from '../verdict.ts'

test('a request that passed is told as the result of rules unless a model read it', () => {
  assert.equal(verdictLabel('hop-le'), 'Đạt quy tắc')
  assert.equal(verdictLabel('hop-le', 'luat'), 'Đạt quy tắc')
  assert.equal(verdictLabel('hop-le', 'ai'), 'Không thấy vấn đề')
  assert.deepEqual(['can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung', '', undefined].map((v) => verdictLabel(v)),
    ['Cần xem kỹ', 'Không đủ điều kiện', 'Chưa có nhận xét', 'chưa kiểm tra', 'chưa kiểm tra'])
})

test('a case screened before aiBoi was kept is read from the sentence the worker wrote', () => {
  const by = (aiVerdict: string, aiReview: string) => verdictBy({ aiVerdict, aiReview })
  assert.equal(by('hop-le', 'Đủ điều kiện theo luật của quy trình.'), 'luat')
  assert.equal(by('hop-le', 'Đủ điều kiện theo luật; AI không thấy điểm cần lưu ý.'), 'ai')
  assert.equal(by('can-luu-y', 'Cần lưu ý: khác loại giấy'), 'ai')
  assert.equal(by('can-luu-y', 'Cần lưu ý: Nội dung gửi kèm có câu nhắm vào hệ thống/AI'), 'luat')
  assert.equal(by('khong-du-dieu-kien', 'Không đủ điều kiện: x.'), 'luat')
  assert.equal(verdictBy({ aiVerdict: 'can-luu-y', aiReview: 'x', aiBoi: 'luat' }), 'luat', 'what the worker kept wins')
})
