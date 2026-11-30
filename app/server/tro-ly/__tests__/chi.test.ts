// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { goiYChi } from '../chi.ts'

const BUDGET = { limit: 600e6, approved: 300e6, pending: 50e6, headThreshold: 100e6 }
const words = (s) => s.trim().split(/\s+/).filter((w) => /[\p{L}\d]/u.test(w)).length

test('a laptop order above its usual price: the price chip warns, the budget and the approver are shown', () => {
  const g = goiYChi({ soTien: 80e6, budget: BUDGET, gia: [69e6, 71e6, 72e6, 15e6] })
  assert.equal(g.muc, 'luu-y')
  assert.equal(g.ketLuan, 'Gửi được, nhưng xem lại giá')
  assert.deepEqual(g.chips.map((c) => [c.ma, c.muc, c.nhan]), [
    ['gia', 'luu-y', 'Giá +13% so với 3 lần trước'],
    ['ngan-sach', 'luu-y', 'Ngân sách 72% sau khoản này'],
    ['tham-quyen', 'ok', 'Trưởng phòng duyệt (≤ 100 tr)'],
  ])
  assert.deepEqual(g.gia, { diem: [69e6, 71e6, 72e6], trungVi: 71e6, khoanNay: 80e6, chenh: 0.127 })
  assert.deepEqual(g.nganSach, { han: 600e6, daDung: 350e6, khoanNay: 80e6, con: 170e6 })
})

test('over the budget is the worst; above the head threshold needs the leaders; a frequent reason is a chip', () => {
  const g = goiYChi({ soTien: 300e6, budget: BUDGET, lyDo: [{ text: 'Thiếu báo giá so sánh của ít nhất ba nhà cung cấp', count: 4 }] })
  assert.equal(g.muc, 'chan')
  assert.equal(g.ketLuan, 'Nên cân nhắc: vượt ngân sách 50 tr')
  assert.ok(g.chips.some((c) => c.nhan === 'Cần Ban Giám đốc duyệt (> 100 tr)'))
  const reason = g.chips.find((c) => c.ma === 'ly-do')
  assert.ok(reason.nhan.length <= 40 && reason.nhan.startsWith('Hay bị trả vì: Thiếu báo giá'))
  assert.ok(words(g.ketLuan) <= 12)
})

test('fewer than three comparable amounts: no price chip; no budget: grey', () => {
  assert.equal(goiYChi({ soTien: 80e6, budget: BUDGET, gia: [70e6, 300e6, 5e6] }).gia, null)
  const g = goiYChi({ soTien: 80e6, budget: null })
  assert.deepEqual([g.muc, g.ketLuan, g.chips], ['chua-kiem-tra', 'Chưa đủ dữ liệu để gợi ý', []])
})

test('no amount: the budget left is shown', () => {
  const g = goiYChi({ soTien: null, budget: BUDGET })
  assert.deepEqual(g.chips.map((c) => c.nhan), ['Ngân sách còn 250 tr'])
  assert.equal(g.muc, 'ok')
})
