// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { NODE_KINDS, EDGE_KINDS, CONCEPTS, CONFLICT, CONCEPT_LABEL, KIND_LABEL, normalize, parseConcept, foldName, KEY, processScope, unitScope } from '../concepts.ts'
import { vnDate, daysBetween, addDays } from '../dates.ts'
import { highest, vnd, pct, day, month } from '../format.ts'
import { expenseConfig, requestFacts } from '../expense.ts'

const kindLists = (sql: string, re: RegExp) => [...sql.matchAll(re)].map((m) => [...m[1].matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1]))

test('node and edge kinds are exactly what the newest SQL CHECKs allow', () => {
  const sql = readFileSync(new URL('../../../sql/015_quy_che.sql', import.meta.url), 'utf8')
  // The node CHECK comes first in the file, then the edge CHECK.
  assert.deepEqual(kindLists(sql, /ADD CONSTRAINT \w+ CHECK \(kind IN \(([^)]*)\)\)/g), [NODE_KINDS, EDGE_KINDS])
  // 009 still holds the first lists, which 015 only extends.
  const first = kindLists(readFileSync(new URL('../../../sql/009_ekg.sql', import.meta.url), 'utf8'), /kind text NOT NULL CHECK \(kind IN \(([^)]*)\)\)/g)
  assert.deepEqual(first, [NODE_KINDS.slice(0, -2), EDGE_KINDS.slice(0, -2)])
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
  assert.equal(parseConcept('constructor.x'), null)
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
  assert.equal(expenseConfig({ fieldMeanings: 'donVi=unit', ledgerAmount: 'soTien', ledgerUnit: 'cb_don_vi' })!.unit, 'donVi', 'a tagged field wins over the ledger')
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
  assert.equal(requestFacts({ pid: 'p1', processKey: 'x', vars: { ...vars, mstNcc: 'Van Khe' }, startedAt: '2026-11-01T00:00:00Z' })!.vendorTaxCode, null)
})

test('the registry accepts exactly the entity kinds the vocabulary has', () => {
  const sql = readFileSync(new URL('../../../sql/009_ekg.sql', import.meta.url), 'utf8')
  const kinds = /thuc_the text NOT NULL CHECK \(thuc_the IN \(([^)]*)\)\)/.exec(sql)![1]
  assert.deepEqual([...kinds.matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1]), Object.keys(CONCEPTS))
})

test('asset dates normalize to ISO days; an impossible date is no value', () => {
  assert.equal(normalize('expiresAt', '2026-11-25'), '2026-11-25')
  assert.equal(normalize('expiresAt', '2026-11-25T00:00:00+07:00'), '2026-11-25')
  assert.equal(normalize('purchasedAt', '5/6/2026'), '2026-06-05')
  assert.equal(normalize('purchasedAt', '31/02/2026'), '')
  assert.equal(normalize('expiresAt', 'sắp hết'), '')
  assert.equal(normalize('vendorName', '  Phan mem Van Khe '), 'Phan mem Van Khe')
  assert.deepEqual(parseConcept('Asset.expiresAt'), { kind: 'Asset', concept: 'expiresAt' })
})

test('names fold to words without diacritics and without legal-form phrases', () => {
  assert.deepEqual(foldName('Công ty TNHH Phần mềm Vân Khê (mẫu)'), ['phan', 'mem', 'van', 'khe'])
  assert.deepEqual(foldName('CTY PM VAN KHE'), ['pm', 'van', 'khe'])
  assert.deepEqual(foldName('Công ty CP Thiết bị An Phát (mẫu)'), ['thiet', 'bi', 'an', 'phat'])
  assert.deepEqual(foldName('Công ty Cổ phần Phần mềm Đông Á'), ['phan', 'mem', 'dong', 'a'])
  assert.deepEqual(foldName('Phan mem Van Khe'), ['phan', 'mem', 'van', 'khe'], '"phan" alone is no legal form')
  assert.deepEqual(foldName('ABC JSC, Ltd.'), ['abc'])
  assert.deepEqual(foldName(null), [])
})

test('conflicts are checked on keys only; every concept and kind has a screen label', () => {
  assert.deepEqual(CONFLICT, { Vendor: ['taxCode', 'bankAccount'] })
  assert.equal(CONCEPT_LABEL.bankAccount, 'Số tài khoản')
  assert.equal(CONCEPT_LABEL.taxCode, 'Mã số thuế')
  for (const cs of Object.values(CONCEPTS)) for (const c of cs) assert.ok(CONCEPT_LABEL[c], c)
  for (const k of Object.keys(CONCEPTS)) assert.ok(KIND_LABEL[k], k)
  assert.deepEqual(EDGE_KINDS.slice(-3), ['suppliedBy', 'hasClause', 'enforcedBy'])
})

test('010 widens the CHECKs of an existing database to the same lists', () => {
  const sql = readFileSync(new URL('../../../sql/010_ekg_lien_thong.sql', import.meta.url), 'utf8')
  const list = (name: string) => [...new RegExp(`ADD CONSTRAINT ${name} CHECK \\((?:kind|thuc_the) IN \\(([^)]*)\\)\\)`).exec(sql)![1].matchAll(/'([A-Za-z]+)'/g)].map((x) => x[1])
  assert.deepEqual(list('edge_kind_check'), EDGE_KINDS.slice(0, -2))
  assert.deepEqual(list('ekg_nguon_thuc_the_check'), Object.keys(CONCEPTS))
})

test('regulation keys', () => {
  assert.equal(KEY.policy('qc-chi-tieu'), 'Policy:qc-chi-tieu')
  assert.equal(KEY.clause('qc-chi-tieu', 'Điều 4.2'), 'Clause:qc-chi-tieu:Điều 4.2')
})
