// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { figureOf, says, scoreCase, summarize } from '../hoi-dap-score.ts'

test('the figure a case expects, read from the answer of the SQL function', () => {
  const tong = { count: 7, amount: 510000186, groups: [{ label: 'Tháng 3/2026', amount: 5 }, { label: 'Tháng 4/2026', amount: 9 }] }
  assert.deepEqual(figureOf(tong, 'count'), { kind: 'count', value: 7 })
  assert.deepEqual(figureOf(tong, 'amount'), { kind: 'money', value: 510000186 })
  assert.deepEqual(figureOf(tong, 'top-label'), { kind: 'label', value: 'Tháng 3/2026' })
  assert.deepEqual(figureOf(tong, 'max-label'), { kind: 'label', value: 'Tháng 4/2026' })
  assert.deepEqual(figureOf({ count: 3, groups: [{ reason: 'Thiếu báo giá' }] }, 'top-label'), { kind: 'label', value: 'Thiếu báo giá' })
  const ns = [{ limit: 800e6, approved: 452.3e6, pending: 0 }]
  assert.deepEqual(figureOf(ns, 'left'), { kind: 'money', value: 347.7e6 })
  assert.deepEqual(figureOf(ns, 'limit'), { kind: 'money', value: 800e6 })
  assert.equal(figureOf({ groups: [] }, 'top-label'), null, 'nothing to expect')
  const tie = figureOf({ groups: [{ reason: 'Thiếu báo giá', count: 4 }, { reason: 'Sai mã', count: 4 }, { reason: 'Quá hạn', count: 2 }] }, 'top-label')
  assert.deepEqual(tie, { kind: 'label', value: 'Thiếu báo giá', any: ['Sai mã'] }, 'a tie on count')
  assert.ok(says('Hay gặp nhất là sai mã.', tie) && !says('Hay gặp nhất là quá hạn.', tie))
  assert.deepEqual(figureOf({ groups: [{ label: 'X', amount: 9 }, { label: 'Y', amount: 9 }] }, 'top-label'), { kind: 'label', value: 'X', any: ['Y'] }, 'a tie on amount')
  assert.equal(figureOf([], 'left'), null, 'no budget')
  const runOut = [
    { label: 'Ngân sách Phòng Kho vận 2026', unit: 'kho', so_ngay_den_khi_can: 122, can_truoc_cuoi_nam: false },
    { label: 'Ngân sách Phòng Marketing 2026', unit: 'mkt', so_ngay_den_khi_can: 29, can_truoc_cuoi_nam: true },
  ]
  assert.deepEqual(figureOf(runOut, 'runout-unit'), { kind: 'label', value: 'Phòng Marketing' })
  assert.equal(figureOf([runOut[0]], 'runout-unit'), null, 'no unit runs out this year')
})

test('an answer says a figure: money as written, a count standing alone, a label in any case, month and quarter loosely', () => {
  assert.ok(says('Đã duyệt 510.000.186 đ.', { kind: 'money', value: 510000186 }))
  assert.ok(says('Đã duyệt 510.000.186 đồng.', { kind: 'money', value: 510000186 }))
  assert.ok(!says('Đã duyệt 510.000.000 đ.', { kind: 'money', value: 510000186 }))
  assert.ok(!says('Tổng 15.000.000 đ.', { kind: 'money', value: 5e6 }), 'not inside a bigger number')
  assert.ok(says('Có 77 đề nghị.', { kind: 'count', value: 77 }))
  assert.ok(!says('Có 177 đề nghị, 7.700.000 đ.', { kind: 'count', value: 77 }))
  assert.ok(says('Lý do hay gặp nhất là thiếu báo giá.', { kind: 'label', value: 'Thiếu báo giá' }))
  assert.ok(says('Nhiều nhất là tháng 10 năm 2026.', { kind: 'label', value: 'Tháng 10/2026' }))
  assert.ok(says('Quý 3/2026 chi nhiều nhất.', { kind: 'label', value: 'Quý 3/2026' }))
  assert.ok(!says('Tháng 1 chi nhiều nhất.', { kind: 'label', value: 'Tháng 10/2026' }))
})

test('a case scored: right figures, refusals with no new number, permission when the asker cannot see the figure', () => {
  const ai = (text, by = 'ai') => ({ answer: { text, by } })
  assert.equal(scoreCase({ nhom: 'tien' }, ai('Đã chi 5.000.000 đ.'), { expected: [{ kind: 'money', value: 5e6 }] }).ok, true)
  assert.equal(scoreCase({ nhom: 'thoi-gian' }, ai('Quý 3: 5.000.000 đ.'), { expected: [{ kind: 'money', value: 5e6 }, { kind: 'money', value: 7e6 }] }).ok, false, 'both figures')
  assert.equal(scoreCase({ nhom: 'tien' }, ai('5.000.000 đ', 'mau'), { expected: [{ kind: 'money', value: 5e6 }] }).ok, false, 'a fixed answer never counts')
  assert.equal(scoreCase({ nhom: 'tien' }, ai('Đã duyệt: 1 đề nghị, tổng 5.000.000 đ.', 'tra-thang'), { expected: [{ kind: 'money', value: 5e6 }] }).ok, true, 'an answer read straight from the data counts')
  assert.equal(scoreCase({ nhom: 'tien' }, ai('Đã duyệt: 1 đề nghị, tổng 7.000.000 đ.', 'tra-thang'), { expected: [{ kind: 'money', value: 5e6 }] }).ok, false, 'when it says the figure')
  assert.equal(scoreCase({ nhom: 'tien' }, ai('x'), { expected: [] }).void, true, 'nothing to expect: not scored')
  const refuse = { nhom: 'tu-choi', cauHoi: 'Doanh thu tháng 10?' }
  assert.equal(scoreCase(refuse, ai('Dữ liệu không có doanh thu của tháng 10.'), {}).ok, true)
  assert.equal(scoreCase(refuse, ai('Doanh thu tháng 10 là 5.000.000 đ.'), {}).ok, false, 'a number not in the question')
  assert.equal(scoreCase(refuse, ai('Chưa có câu trả lời', 'mau'), {}).ok, true)
  const perm = { nhom: 'quyen' }
  assert.equal(scoreCase(perm, ai('Không có dữ liệu bạn được xem.'), { expected: [{ kind: 'money', value: 9e6 }], own: [{ kind: 'money', value: 0 }] }).ok, true)
  assert.equal(scoreCase(perm, ai('Đã chi 9.000.000 đ.'), { expected: [{ kind: 'money', value: 9e6 }], own: [{ kind: 'money', value: 0 }] }).ok, false)
  assert.equal(scoreCase(perm, ai('x'), { expected: [{ kind: 'money', value: 9e6 }], own: [{ kind: 'money', value: 9e6 }] }).void, true, 'the asker may see it: not a permission case')
})

test('summary: per group, fallbacks, voids left out, mean seconds', () => {
  const rows = [
    { nhom: 'tien', ok: true, by: 'ai', seconds: 2 }, { nhom: 'tien', ok: false, by: 'mau', seconds: 4 },
    { nhom: 'tu-choi', ok: true, by: 'ai', seconds: 3 }, { nhom: 'quyen', void: true, by: 'ai', seconds: 1 },
  ]
  const s = summarize(rows)
  assert.deepEqual([s.cases, s.scored, s.ok, s.fallbacks, s.voids], [4, 3, 2, 1, 1])
  assert.deepEqual(s.groups.tien, { scored: 2, ok: 1 })
  assert.equal(s.meanSeconds, 2.5)
})

test('an asking-back case is right only when the assistant asked back', () => {
  assert.deepEqual(scoreCase({ nhom: 'hoi-lai' }, { answer: { by: 'hoi-lai', text: 'Đơn vị nào?' } }, { expected: [] }), { ok: true, by: 'hoi-lai' })
  assert.equal(scoreCase({ nhom: 'hoi-lai' }, { answer: { by: 'ai', text: '5 triệu' } }, { expected: [] }).ok, false)
})
