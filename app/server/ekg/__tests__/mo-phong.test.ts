// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { leversOf, tableOf, variablesOf, resultOf, casesOf, summarize, moneyIn, moneyChange, formOf, pool } from '../mo-phong.ts'

const DMN = readFileSync(new URL('../../../processes/doanh-nghiep/mua-sam.cap-duyet.dmn', import.meta.url), 'utf8')

test('a rule row is simulated when it compares the amount with the head threshold or what is left', () => {
  assert.deepEqual(leversOf('Cấp duyệt Ngưỡng dm_nguong_truong_phong < soTien capDuyet ban-giam-doc'), ['nguong'])
  assert.deepEqual(leversOf('cap duyet con lai dm_con_lai < sotien'), ['hanMuc'])
  assert.deepEqual(leversOf('a dm_con_lai < soTien b dm_nguong_truong_phong < soTien'), ['hanMuc', 'nguong'])
  assert.deepEqual(leversOf('Tìm thấy dm dm_found == false'), [])
  assert.deepEqual(leversOf('dm_nguong_truong_phong > 0'), [], 'no amount, nothing to simulate')
  assert.deepEqual(leversOf(undefined), [])
})

test('the table: input expressions and output names in order', () => {
  assert.deepEqual(tableOf(DMN), { inputs: ['cb_found', 'dm_found', 'dm_con_lai', 'dm_nguong_truong_phong'], outputs: ['capDuyet', 'lyDoChuyenCap'] })
  assert.equal(tableOf('<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/"/>'), null)
})

test('variables: every input set, the budget lookup from the values, the others found; an unknown input stops it', () => {
  const inputs = ['cb_found', 'dm_found', 'dm_con_lai', 'dm_nguong_truong_phong']
  assert.deepEqual(variablesOf(inputs, { amount: 35e6, hasBudget: true, left: 90e6, head: 50e6 }),
    { soTien: 35e6, cb_found: true, dm_found: true, dm_con_lai: 90e6, dm_nguong_truong_phong: 50e6 })
  const none = variablesOf(inputs, { amount: 1, hasBudget: false, left: 0, head: 0 })!
  assert.deepEqual([none.dm_found, none.cb_found], [false, true])
  assert.equal(variablesOf(['soTien', 'dm_con_lai'], { amount: 1, hasBudget: true, left: 5, head: 0 })!.dm_con_lai, 5)
  assert.equal(variablesOf(['loaiChi'], { amount: 1, hasBudget: true, left: 0, head: 0 }), null)
})

test('a result: the first output is the level, the reason the last filled one after it', () => {
  const outputs = ['capDuyet', 'lyDoChuyenCap']
  assert.deepEqual(resultOf({ capDuyet: 'ban-giam-doc', lyDoChuyenCap: 'Vượt ngưỡng' }, outputs), { level: 'ban-giam-doc', reason: 'Vượt ngưỡng' })
  assert.deepEqual(resultOf({ capDuyet: 'truong-phong', lyDoChuyenCap: '' }, outputs), { level: 'truong-phong', reason: '' })
  assert.deepEqual(resultOf(undefined, outputs), { level: null, reason: '' })
})

test('a request with hidden figures is counted and not listed', () => {
  const at = (key: string, hidden?: boolean) => ({ case: { key, label: key, unit: 'mkt', day: '2026-05-01', amount: 5, now: { left: 9 }, then: { left: 9 }, hidden }, now: { level: 'truong-phong', reason: '' }, then: { level: 'ban-giam-doc', reason: '' } })
  const s = summarize([at('a'), at('b', true)])
  assert.deepEqual([s.doiCap, s.danhSach.map((r) => r.key)], [2, ['a']])
  const [c] = casesOf({ requests: [{ key: 'b', label: 'b', unit: 'mkt', process: 'p', amount: 5, submittedAt: '2026-05-01', hidden: true }], budgets: [], changes: [], processes: ['p'], today: '2026-06-01' })
  assert.equal(c.hidden, true)
})

const BUDGETS = [{ unit: 'mkt', label: 'Phòng Marketing', limit: 600e6, headThreshold: 50e6 }, { unit: 'kd', label: 'Phòng Kinh doanh', limit: 200e6, headThreshold: 20e6 }]
const REQ = (key: string, unit: string, day: string, amount: number | null, status = 'approved', process = 'mua-sam', decidedAt: string | null = day) => ({ key, label: key, unit, process, amount, status, submittedAt: day, decidedAt })

test('cases: what is left on the day of sending, approvals before that day only, rejections not counted, today the last day', () => {
  const requests = [REQ('a', 'mkt', '2026-01-10', 100e6), REQ('b', 'mkt', '2026-02-01', 30e6, 'rejected'), REQ('c', 'mkt', '2026-02-01', 40e6),
    REQ('d', 'mkt', '2026-03-05', 35e6, 'pending', 'mua-sam', null), REQ('e', 'kd', '2026-03-05', 5e6, 'approved', 'tam-ung'),
    REQ('f', 'mkt', '2026-12-30', 1e6), REQ('g', 'mkt', '2026-03-06', null), REQ('h', 'xx', '2026-03-07', 7e6)]
  const cases = casesOf({ requests, budgets: BUDGETS, changes: [{ donVi: 'mkt', nguong: 30e6, hanMuc: 500e6 }], processes: ['mua-sam'], today: '2026-11-09' })
  assert.deepEqual(cases.map((c) => c.key), ['a', 'b', 'c', 'd', 'h'], 'other processes, after today and without an amount are left out')
  const c = cases.find((x) => x.key === 'c')!
  assert.deepEqual(c.now, { hasBudget: true, left: 500e6, head: 50e6 }, 'a on 10/01 counts; b was rejected; c itself is not before its own day')
  assert.deepEqual(c.then, { hasBudget: true, left: 400e6, head: 30e6 })
  assert.equal(cases.find((x) => x.key === 'd')!.now.left, 460e6)
  assert.deepEqual(cases.find((x) => x.key === 'h')!.now, { hasBudget: false, left: 0, head: 0 }, 'a unit with no budget')
  const e = casesOf({ requests, budgets: BUDGETS, changes: [], processes: ['tam-ung'], today: '2026-11-09' })
  assert.deepEqual(e.map((x) => [x.key, x.now.head, x.then.head]), [['e', 20e6, 20e6]], 'an unchanged unit keeps its values')
})

test('summary: moved both ways, by month, money, over the limit, a capped list sorted by day', () => {
  const kase = (key: string, day: string, amount: number, nowLeft = 1e9, thenLeft = 1e9) => ({ key, label: `Khoản ${key}`, unit: 'mkt', day, amount, now: { left: nowLeft }, then: { left: thenLeft } })
  const tp = { level: 'truong-phong', reason: '' }
  const bgd = (reason: string) => ({ level: 'ban-giam-doc', reason })
  const pairs = [
    { case: kase('a', '2026-03-02', 35e6), now: tp, then: bgd('Vượt ngưỡng Trưởng phòng được duyệt') },
    { case: kase('b', '2026-01-20', 40e6, 1e9, 10e6), now: tp, then: bgd('Vượt định mức còn lại của đơn vị') },
    { case: kase('c', '2026-03-09', 10e6), now: tp, then: tp },
    { case: kase('d', '2026-03-15', 45e6), now: bgd('x'), then: tp },
  ]
  const s = summarize(pairs, new Map([['mkt', 'Phòng Marketing']]))
  assert.deepEqual([s.soDeNghi, s.doiCap, s.len, s.ve, s.tien, s.vuotDinhMuc], [4, 3, 2, 1, 120e6, 1])
  assert.deepEqual(s.theoThang, [{ thang: '2026-01', len: 1, ve: 0 }, { thang: '2026-03', len: 1, ve: 1 }])
  assert.deepEqual(s.danhSach.map((x) => x.key), ['b', 'a', 'd'])
  assert.deepEqual(s.danhSach[1], { key: 'a', ngay: '2026-03-02', donVi: 'Phòng Marketing', noiDung: 'Khoản a', soTien: 35e6, tu: 'truong-phong', den: 'ban-giam-doc', lyDo: 'Vượt ngưỡng Trưởng phòng được duyệt' })
  const many = Array.from({ length: 205 }, (_, i) => ({ case: kase(`k${String(i).padStart(3, '0')}`, '2026-02-01', 1), now: tp, then: bgd('') }))
  const big = summarize(many)
  assert.equal(big.doiCap, 205)
  assert.equal(big.danhSach.length, 200)
})

test('money in a clause, and the one amount a new version changed', () => {
  assert.deepEqual(moneyIn('Trưởng phòng duyệt đến 50 triệu; trên 1,5 tỷ thì họp; tạm ứng 50.000.000 đồng hoặc 200.000đ'), [50e6, 1.5e9, 50e6, 200e3])
  assert.deepEqual(moneyIn('Điều 4 có 3 khoản và 3 điều kiện, năm 2026'), [], 'numbers without money; "3 điều" is not 3 đ')
  assert.deepEqual(moneyChange('duyệt đến 50 triệu đồng, quỹ 2 tỷ', 'duyệt đến 30 triệu đồng, quỹ 2 tỷ'), { cu: 50e6, moi: 30e6 })
  // The demo's Điều 4: version 2 lowers the example and adds a sentence with an amount of its own.
  assert.deepEqual(moneyChange('của đơn vị mình, ví dụ 50 triệu đồng đối với Phòng Marketing. Đề nghị vượt ngưỡng thì Ban Giám đốc duyệt.',
    'của đơn vị mình, ví dụ 30 triệu đồng đối với Phòng Marketing. Đề nghị vượt ngưỡng thì Ban Giám đốc duyệt. Đề nghị từ 200 triệu đồng trở lên phải có ý kiến của Kế toán trưởng.'),
  { cu: 50e6, moi: 30e6 }, 'an added amount is not a change')
  assert.equal(moneyChange('đến 50 triệu', 'đến 50 triệu; từ 200 triệu thì họp'), null, 'only an amount added')
  assert.deepEqual(moneyChange('quỹ 5 triệu, quỹ 7 triệu', 'quỹ 5 triệu, quỹ 9 triệu'), { cu: 7e6, moi: 9e6 }, 'the same words twice pair in order')
  assert.equal(moneyChange('50 triệu và 2 tỷ', '30 triệu và 1 tỷ'), null, 'two amounts changed')
  assert.equal(moneyChange('50 triệu', 'năm mươi triệu'), null, 'a different number of amounts')
  assert.equal(moneyChange('50 triệu', 'đến 50 triệu đồng'), null, 'only words changed')
})

test('the form: current values, the changed amount suggested where the rows read it and the unit had the old value', () => {
  const rows = formOf(BUDGETS, ['nguong'], { cu: 50e6, moi: 30e6 })
  assert.deepEqual(rows[0], { donVi: 'mkt', ten: 'Phòng Marketing', nguong: 50e6, hanMuc: 600e6, goiY: { nguong: 30e6 } })
  assert.deepEqual(rows[1].goiY, {}, 'Kinh doanh had 20 triệu, not 50')
  assert.deepEqual(formOf(BUDGETS, ['hanMuc', 'nguong'], { cu: 50e6, moi: 30e6 })[0].goiY, {}, 'two levers: no guess')
  assert.deepEqual(formOf(BUDGETS, ['hanMuc'], { cu: 600e6, moi: 500e6 })[0].goiY, { hanMuc: 500e6 })
  assert.deepEqual(formOf(BUDGETS, ['nguong'], null)[0].goiY, {})
})

test('pool: in order, never more than n at once, the first failure rejects and stops new work', async () => {
  let now = 0
  let top = 0
  const out = await pool([1, 2, 3, 4, 5], 2, async (x) => { now++; top = Math.max(top, now); await new Promise((r) => setTimeout(r, 5)); now--; return x * 10 })
  assert.deepEqual(out, [10, 20, 30, 40, 50])
  assert.equal(top, 2)
  const seen: number[] = []
  await assert.rejects(pool([1, 2, 3, 4, 5, 6], 1, async (x) => { seen.push(x); if (x === 2) throw new Error('boom'); return x }), /boom/)
  assert.deepEqual(seen, [1, 2])
  assert.deepEqual(await pool([], 8, async () => 1), [])
})
