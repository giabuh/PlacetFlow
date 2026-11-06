// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NODE_KINDS, EDGE_KINDS, normalize, parseConcept, KEY, processScope, unitScope } from '../concepts.js'
import { vnDate, daysBetween, addDays } from '../dates.js'
import { highest, vnd, pct, day, month } from '../format.js'
import { expenseConfig, requestFacts } from '../expense.js'

test('node and edge kinds are exactly what the SQL CHECKs allow', () => {
  const sql = readFileSync(new URL('../../../sql/009_ekg.sql', import.meta.url), 'utf8')
  // The node CHECK comes first in the file, then the edge CHECK.
  assert.deepEqual([...sql.matchAll(/kind text NOT NULL CHECK \(kind IN \(([^)]*)\)\)/g)].map((m) => [...m[1].matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1])), [NODE_KINDS, EDGE_KINDS])
})

test('keys are normalized the same way in every department', () => {
  assert.equal(normalize('phone', '+84 908 123 456'), '0908123456')
  assert.equal(normalize('phone', '0908.123.456'), '0908123456')
  assert.equal(normalize('phone', '123'), '', 'too short to be a phone')
  assert.equal(normalize('taxCode', '0312-345-678'), '0312345678')
  assert.equal(normalize('bankAccount', '1903 5555 0001'), '190355550001')
  assert.equal(normalize('email', ' Thu.Tran@Example.VN '), 'thu.tran@example.vn')
  assert.equal(normalize('email', 'not an email'), '')
  assert.equal(normalize('name', '  Vân Khê  '), 'Vân Khê')
  assert.deepEqual(parseConcept('Vendor.taxCode'), { kind: 'Vendor', concept: 'taxCode' })
  assert.equal(parseConcept('Vendor.shoeSize'), null)
})

test('node keys and scopes; a malformed code can never widen who reads', () => {
  assert.equal(KEY.vendorTax('9900100001'), 'Vendor:mst:9900100001')
  assert.equal(KEY.request('abc'), 'Request:pi:abc')
  assert.equal(KEY.budget('mkt', 2026), 'Budget:mkt:2026')
  assert.equal(processScope('mua-sam'), 'process:mua-sam')
  assert.equal(processScope('Mua Sắm'), 'restricted')
  assert.equal(unitScope(''), 'restricted')
})

test('Vietnam dates', () => {
  assert.equal(vnDate('2026-10-31T18:00:00Z'), '2026-11-01')
  assert.equal(vnDate('2026-10-31T16:59:59Z'), '2026-10-31')
  assert.equal(daysBetween('2025-11-25', '2026-09-14'), 293)
  assert.equal(addDays('2026-11-01', 292), '2027-08-20')
})

test('money, percent, dates and levels as the screens show them', () => {
  assert.equal(vnd(45000000), '45.000.000 đ')
  assert.equal(vnd(-1500), '-1.500 đ')
  assert.equal(vnd(0), '0 đ')
  assert.equal(pct(0.925), '92%')
  assert.equal(pct(1.2), '120%')
  assert.equal(day('2026-11-17'), '17/11/2026')
  assert.equal(month('2027-08-20'), '08/2027')
  assert.equal(highest(['thap', null, 'cao', 'trung-binh']), 'cao')
  assert.equal(highest([null, null]), null)
})

test('an expense process has an amount and a charged unit, from field meanings or its ledger', () => {
  assert.deepEqual(expenseConfig({ ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi' }), { amount: 'soTien', unit: 'cb_don_vi', category: null, vendor: null })
  assert.deepEqual(expenseConfig({ fieldMeanings: 'soTien=amount, loaiChi=category, mstNcc=vendor', ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi' }),
    { amount: 'soTien', unit: 'cb_don_vi', category: 'loaiChi', vendor: 'mstNcc' })
  assert.equal(expenseConfig({ fieldMeanings: 'donVi=unit', ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi' }).unit, 'donVi', 'a tagged field wins over the ledger')
  assert.equal(expenseConfig({ fieldMeanings: 'soTien=amount' }), null, 'an amount without a charged unit is not enough')
  assert.equal(expenseConfig({}), null)
})

test('a request\'s facts come from its variables (data objects are process variables too)', () => {
  const vars = { fieldMeanings: 'soTien=amount, loaiChi=category, mstNcc=vendor', ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi',
    soTien: 45000000, cb_don_vi: 'mkt', loaiChi: 'phan-mem', mstNcc: '9900 100 001', initiator: 'nv.mkt', title: 'Mua bản quyền phần mềm thiết kế' }
  assert.deepEqual(requestFacts({ pid: 'p1', processKey: 'mua-sam', vars, startedAt: '2026-10-31T18:30:00Z' }), {
    key: 'Request:pi:p1', label: 'Mua bản quyền phần mềm thiết kế', amount: 45000000, unit: 'mkt', year: 2026, submitter: 'nv.mkt',
    process: 'mua-sam', category: 'phan-mem', vendorTaxCode: '9900100001', submittedAt: '2026-11-01',
  })
  assert.equal(requestFacts({ pid: 'p1', processKey: 'mua-sam', vars: { ...vars, soTien: 0 }, startedAt: '2026-11-01T00:00:00Z' }), null)
  assert.equal(requestFacts({ pid: 'p1', processKey: 'mua-sam', vars: { ...vars, cb_don_vi: '' }, startedAt: '2026-11-01T00:00:00Z' }), null)
  assert.equal(requestFacts({ pid: 'p1', processKey: 'x', vars: { ...vars, mstNcc: 'Van Khe' }, startedAt: '2026-11-01T00:00:00Z' }).vendorTaxCode, null)
})
