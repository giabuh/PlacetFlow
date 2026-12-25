// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { goiYOf, gon, theoGoiY } from '../goi-y.ts'
import type { ImpactFactor, ImpactLevel, ImpactPathNode } from '../types.ts'

const f = (code: string, dimension: string, level: ImpactLevel | null, facts: Record<string, unknown> = {}): ImpactFactor => ({ code, dimension, level, text: code, facts, path: [{ node: 'Request:x', label: 'Hồ sơ này' }], related: [] })
const BUDGET = { limit: 600e6, approved: 430e6, pending: 0, amount: 80e6, remaining: 90e6, runOut: null, yearEnd: '2026-12-31' }
const words = (s: string) => s.trim().split(/\s+/).length

test('short money: tỷ, tr, nghìn', () => {
  assert.equal(gon(9_900_000), '9,9 tr')
  assert.equal(gon(80_000_000), '80 tr')
  assert.equal(gon(1_135_600_186), '1,1 tỷ')
  assert.equal(gon(850_000), '850 nghìn')
  assert.equal(gon(-5_000_000), '-5 tr')
})

test('everything fine: "Có thể duyệt", approve first, one chip per dimension', () => {
  const g = goiYOf({ budget: BUDGET, price: null, factors: [f('budget.usage', 'budget', 'thap', { used: 85 }),
    f('precedent.similar', 'precedent', 'thap', { similar: 4, bad: 0 })] })
  assert.equal(g.muc, 'ok')
  assert.equal(g.ketLuan, 'Có thể duyệt')
  assert.equal(g.nut, 'duyet')
  assert.deepEqual(g.chips.map((c) => [c.ma, c.muc, c.nhan]), [
    ['budget.usage', 'ok', 'Ngân sách 85% sau khoản này'], ['precedent.similar', 'ok', '4/4 khoản tương tự duyệt ngay']])
  assert.deepEqual(g.nganSach, { han: 600e6, daDung: 430e6, khoanNay: 80e6, con: 90e6 })
})

test('a warning: "Xem lại <topic>", the worst chip first, at most 4 chips', () => {
  const g = goiYOf({ budget: BUDGET, price: { amounts: [69e6, 70e6, 72e6], median: 70e6, amount: 80e6, diff: 0.143 }, factors: [
    f('budget.usage', 'budget', 'thap', { used: 85 }), f('precedent.similar', 'precedent', 'thap', { similar: 4, bad: 0 }),
    f('anomaly.newVendor', 'anomaly', 'trung-binh'), f('knockon.recurring', 'knockon', 'thap')] })
  assert.equal(g.muc, 'luu-y')
  assert.equal(g.ketLuan, 'Xem lại giá')
  assert.equal(g.nut, 'duyet')
  assert.deepEqual(g.chips.map((c) => [c.ma, c.muc]), [['gia', 'luu-y'], ['anomaly.newVendor', 'luu-y'], ['budget.usage', 'ok'], ['knockon.recurring', 'ok']])
  assert.equal(g.chips[0].nhan, 'Giá cao hơn mức thường gặp 14%')
  assert.deepEqual(g.gia, { diem: [69e6, 70e6, 72e6], trungVi: 70e6, khoanNay: 80e6, chenh: 0.143 })
})

test('a blocking signal: "Nên yêu cầu bổ sung: …", the send-back button first', () => {
  const g = goiYOf({ budget: { ...BUDGET, remaining: -30e6 }, price: null, factors: [f('budget.usage', 'budget', 'nghiem-trong', { used: 105 }),
    f('anomaly.selfReview', 'anomaly', 'nghiem-trong')] })
  assert.equal(g.muc, 'chan')
  assert.equal(g.ketLuan, 'Nên yêu cầu bổ sung: ngân sách 105% sau khoản này')
  assert.equal(g.nut, 'tra-lai')
})

// What the reviewer is told and which button leads, by what weighs on the case.
test('a grave warning is never followed by the advice to approve, nor by a leading Duyệt', () => {
  const split = f('anomaly.split', 'anomaly', 'cao', { total: 55e6 }), account = f('anomaly.dataConflict', 'anomaly', 'cao', { concept: 'bankAccount' })
  const refused = f('precedent.similar', 'precedent', 'cao', { similar: 19, bad: 16 }), fresh = f('anomaly.newVendor', 'anomaly', 'trung-binh'), fine = f('budget.usage', 'budget', 'thap', { used: 40 })
  const own = f('anomaly.selfReview', 'anomaly', 'nghiem-trong')
  const table: Array<[string, ImpactFactor[], string, string]> = [
    ['none', [fine], 'Có thể duyệt', 'duyet'],
    ['light', [fresh, fine], 'Xem lại nhà cung cấp', 'duyet'],
    ['grave', [refused, fresh, fine], 'Cần xem kỹ: 16/19 khoản tương tự bị trả', 'xem'],
    ['two grave ones', [split, account, refused], 'Cần xem kỹ: có thể chia nhỏ, cộng lại 55 tr', 'xem'],
    ['two bank accounts', [account, fine], 'Cần xem kỹ: hai phòng ghi khác số tài khoản', 'xem'],
    ['own request', [own, split], 'Đề nghị này do bạn gửi, người khác phải duyệt', 'xem'],
  ]
  for (const [name, factors, ketLuan, nut] of table) {
    const g = goiYOf({ budget: null, price: null, factors })
    assert.deepEqual([g.ketLuan, g.nut], [ketLuan, nut], name)
  }
  // Old sources add nothing to a grave warning.
  assert.equal(goiYOf({ budget: null, price: null, factors: [refused] }, CU).nut, 'xem')
})

test('a price 30% above the median blocks', () => {
  const g = goiYOf({ budget: null, price: { amounts: [10e6, 10e6, 10e6], median: 10e6, amount: 13e6, diff: 0.3 }, factors: [] })
  assert.equal(g.muc, 'chan')
  assert.equal(g.ketLuan, 'Nên yêu cầu bổ sung: giá cao hơn mức thường gặp 30%')
})

test('from twice the usual price on it is told how many times that is, not a share', () => {
  const says = (diff: number) => goiYOf({ budget: null, price: { amounts: [1e6, 1e6, 1e6], median: 1e6, amount: (1 + diff) * 1e6, diff }, factors: [] }).ketLuan
  assert.equal(says(25.67), 'Nên yêu cầu bổ sung: giá gấp 26,7 lần mức thường gặp')
  assert.equal(says(1), 'Nên yêu cầu bổ sung: giá gấp 2 lần mức thường gặp')
  assert.equal(says(0.99), 'Nên yêu cầu bổ sung: giá cao hơn mức thường gặp 99%')
})

test('nothing known: grey, "Chưa đủ dữ liệu để gợi ý"', () => {
  for (const impact of [{ budget: null, price: null, factors: [] }, { budget: null, price: null, factors: [f('budget.none', 'budget', null), f('precedent.insufficient', 'precedent', null, { similar: 1 })] }]) {
    const g = goiYOf(impact)
    assert.equal(g.muc, 'chua-kiem-tra')
    assert.equal(g.ketLuan, 'Chưa đủ dữ liệu để gợi ý')
    assert.equal(g.nut, 'duyet')
  }
})

test('every verdict is at most 15 words and every chip names its proof', () => {
  const codes: Array<[string, string, Record<string, unknown>?]> = [['budget.usage', 'budget', { used: 105 }], ['budget.runOut', 'budget'], ['budget.nearThreshold', 'budget', { headThreshold: 50e6 }],
    ['knockon.pendingShortfall', 'knockon', { count: 2 }], ['knockon.recurring', 'knockon'], ['precedent.similar', 'precedent', { similar: 5, bad: 3 }],
    ['precedent.highAmount', 'precedent'], ['anomaly.split', 'anomaly', { total: 120e6 }], ['anomaly.sharedContact', 'anomaly'],
    ['anomaly.selfReview', 'anomaly'], ['anomaly.newVendor', 'anomaly'], ['anomaly.assetHeld', 'anomaly'], ['anomaly.dataConflict', 'anomaly'], ['khac.moi', 'anomaly']]
  for (const level of ['trung-binh', 'cao', 'nghiem-trong'] as const) {
    for (const [code, dim, facts] of codes) {
      const g = goiYOf({ budget: null, price: null, factors: [f(code, dim, level, facts)] })
      assert.ok(words(g.ketLuan) <= 15, `${code} ${level}: ${g.ketLuan}`)
      assert.ok(g.chips[0].nhan.length <= 40, `${code}: ${g.chips[0].nhan}`)
      assert.ok(Array.isArray(g.chips[0].canCu) && g.chips[0].canCu.length, code)
    }
  }
})

test('following the suggestion: ok means approve, chan means send back and not refuse, a second look and grey are not counted', () => {
  assert.equal(theoGoiY('ok', 'duyet'), true)
  assert.equal(theoGoiY('ok', 'bo-sung'), false)
  assert.equal(theoGoiY('luu-y', 'duyet'), null, 'it only asked for a second look')
  assert.equal(theoGoiY('chan', 'bo-sung'), true)
  assert.equal(theoGoiY('chan', 'tu-choi'), false, 'it advised to ask for more, not to refuse')
  assert.equal(theoGoiY('chan', 'duyet'), false)
  assert.equal(theoGoiY('chua-kiem-tra', 'duyet'), null)
  assert.equal(theoGoiY('xem-ky', 'duyet'), null, 'it advised neither')
  assert.equal(theoGoiY(undefined, 'duyet'), null)
})

const CU = [{ ten: 'Danh sách cán bộ', phongBan: 'HCTH', ngay: 60, loiTu: null }, { ten: 'Danh bạ NCC', phongBan: 'QTVT', ngay: 2, loiTu: '2026-11-11' }]

test('stale sources: "Có thể duyệt" becomes a second look, the chip lists each source, last', () => {
  const g = goiYOf({ budget: BUDGET, price: null, factors: [f('budget.usage', 'budget', 'thap', { used: 85 })] }, CU)
  assert.equal(g.muc, 'luu-y')
  assert.equal(g.ketLuan, 'Xem lại dữ liệu nguồn')
  assert.equal(g.nut, 'duyet')
  assert.deepEqual(g.chips.at(-1), { ma: 'nguon.cu', chieu: 'du-lieu', muc: 'luu-y', nhan: '2 nguồn dữ liệu cũ',
    canCu: [[{ fact: 'Danh sách cán bộ (HCTH): 60 ngày chưa cập nhật' }], [{ fact: 'Danh bạ NCC (QTVT): đọc lỗi từ 11/11/2026' }]], lienQuan: [] })
  assert.equal((goiYOf({ budget: null, price: null, factors: [] }, [{ ten: 'X', phongBan: 'Y', ngay: null, loiTu: null }]).chips[0].canCu[0] as ImpactPathNode[])[0].fact,
    'X (Y): chưa đọc được lần nào')
})

test('stale sources keep a block, a warning and "no data" as they are, and come on top of four chips', () => {
  const four = { budget: BUDGET, price: null, factors: [f('anomaly.split', 'anomaly', 'nghiem-trong', { total: 90e6 }),
    f('budget.usage', 'budget', 'thap', { used: 85 }), f('precedent.similar', 'precedent', 'thap', { similar: 4, bad: 0 }), f('knockon.recurring', 'knockon', null)] }
  const g = goiYOf(four, CU)
  assert.equal(g.muc, 'chan')
  assert.equal(g.ketLuan, goiYOf(four).ketLuan)
  assert.equal(g.chips.length, 5)
  const warn = { budget: BUDGET, price: null, factors: [f('anomaly.newVendor', 'anomaly', 'trung-binh')] }
  assert.equal(goiYOf(warn, CU).ketLuan, goiYOf(warn).ketLuan)
  const none = goiYOf({ budget: null, price: null, factors: [] }, CU)
  assert.deepEqual([none.muc, none.ketLuan, none.chips.length], ['chua-kiem-tra', 'Chưa đủ dữ liệu để gợi ý', 1])
})

test('no stale source: the same suggestion as before', () => {
  const i = { budget: BUDGET, price: null, factors: [f('budget.usage', 'budget', 'thap', { used: 85 })] }
  assert.deepEqual(goiYOf(i, []), goiYOf(i))
})
