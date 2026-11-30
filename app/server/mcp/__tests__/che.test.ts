// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KIND, kindOf, value, text, isId } from '../che.ts'
const digits = (s: string) => s.replace(/\D/g, '')

const row: Record<string, string | number> = { email: 'an.nguyen@truong.edu.vn', sdt: '0912345678', stk: '0071000123456', mst: '0312345678', cccd: '079201001234',
  mssv: '2152001234', soTien: 125000000, taskId: '1234567890', processInstanceId: '987654321012', docId: '202611250001', ma: '4f2a9c1e',
  ghiChu: 'Liên hệ 0987654321 hoặc a@b.vn, CCCD 079201009999' }
const labels: Record<string, string> = { email: 'Email', sdt: 'Số điện thoại', stk: 'Số tài khoản', mst: 'Mã số thuế', cccd: 'CCCD', mssv: 'MSSV' }

test('masks each kind per field, keeps amounts and ids whole', () => {
  const out = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, value(k, labels[k] ?? k, v)]))
  assert.equal(out.email, '….vn'); assert.equal(out.sdt, '…678'); assert.equal(out.stk, '…456'); assert.equal(out.mst, '…678')
  assert.equal(out.cccd, '…234'); assert.equal(out.mssv, '…1234'); assert.equal(out.soTien, 125000000)
  for (const k of ['taskId', 'processInstanceId', 'docId', 'ma']) assert.equal(out[k], row[k])
  assert.ok(!(out.ghiChu as string).includes('0987654321') && !(out.ghiChu as string).includes('a@b.vn') && !(out.ghiChu as string).includes('079201009999'))
})

test('input values stay whole; kind D is dropped', () => {
  assert.equal(value('sdt', 'Số điện thoại', '0912345678', { fromInput: true }), '0912345678')
  assert.equal(kindOf('secret', 'Client secret'), KIND.D); assert.equal(value('chuKy', 'Chữ ký', 'data:...', { concept: 'device' }), undefined)
  assert.equal(value('secret', 'Client secret', null), undefined)
})

test('graph keys and form fields named like ids', () => {
  const t = text('Vendor:mst:0312345678')
  assert.ok(!t.includes('0312345678'))
  assert.equal(value('ma', 'Mã số thuế', '0312345678', { field: true }), '…678')
  assert.ok(isId('taskId') && isId('ref') && !isId('ma'))
})

test('edge values never throw', () => {
  assert.equal(value('email', 'Email', null), null)
  assert.equal(value('email', 'Email', undefined), undefined)
  assert.deepEqual(value('x', 'X', { a: 1 }), { a: 1 })
  assert.equal(value('email', 'Email', 'a@b'), '…')
  assert.equal(value('mssv', 'MSSV', '123'), '…')
  assert.equal(text(null), null)
  assert.equal(kindOf('x', 'y'), null)
})

test('concepts are Kind.concept; device/secret are caller markers', () => {
  assert.notEqual(value('col', 'Cột 7', '19036612345016', { concept: 'Vendor.bankAccount' }), '19036612345016')
  assert.equal(value('col', 'Cột 7', '19036612345016', { concept: 'Vendor.bankAccount' }), '…016')
  assert.equal(value('c', 'C', '0912345678', { concept: 'Person.phone' }), '…678')
  assert.equal(value('c', 'C', '0312345678', { concept: 'Vendor.taxCode' }), '…678')
})

test('phone formats with separators and prefixes', () => {
  for (const p of ['0912 345 678', '0912.345.678', '091-234-5678', '+84 912 345 678', '(+84) 912-345-678', '84912345678', '028 3812 3456']) {
    const out = text('SĐT ' + p + ' nhé')
    assert.ok(digits(out).length < 5, p + ' -> ' + out)
  }
})

test('staffData is kind D despite the camelCase split', () => {
  assert.equal(value('staffData', 'staffData', 'x'), undefined)
  assert.equal(kindOf('staffData', 'staffData'), KIND.D)
})

test('recurses into arrays and plain objects', () => {
  assert.deepEqual(value('sdt', 'SĐT', ['0912345678', '0987654321']), ['…678', '…321'])
  assert.deepEqual(value('x', 'X', { email: 'a@b.vn', soTien: 5, n: { mst: '0312345678' } }), { email: '….vn', soTien: 5, n: { mst: '…678' } })
  assert.equal(value('secret', 'S', { a: 1 }), undefined)
  assert.deepEqual(value('x', 'X', [{ taskId: '123456' }]), [{ taskId: '123456' }])
})

test('id patterns', () => {
  for (const s of ['079 201 001 234', '079.201.001.234', 'CMND 123456789', 'CCCD: 123 456 789', '0312345678001', '0312345678-001']) {
    assert.ok(digits(text('số ' + s + ' hết')).length < 5, s + ' -> ' + text('số ' + s + ' hết'))
  }
})

test('more labels', () => {
  assert.equal(value('soTk', 'Số TK', '0071000123456'), '…456')
  assert.equal(value('x', 'Account number', '0071000123456'), '…456')
  assert.equal(value('msv', 'Mã SV', '2152001234'), '…1234')
  for (const [k, l] of [['dinhKem', 'Đính kèm'], ['x', 'Ảnh'], ['photo', 'p'], ['x', 'Chữ ký'], ['viTri', 'Vị trí'], ['location', 'l'], ['scan', 's']]) assert.equal(value(k, l, 'data'), undefined, k + l)
})

test('numbers: masked only for kind A/B', () => {
  assert.equal(value('sdt', 'SĐT', 912345678), '…678')
  assert.equal(value('mssv', 'MSSV', 2152001234), '…1234')
  assert.equal(value('soTien', 'Số tiền', 125000000), 125000000)
})

test('money and dates untouched', () => {
  const s = 'Tổng 125.000.000 đ ngày 2026-11-25 hoặc 25/11/2026'
  assert.equal(text(s), s)
})

test('cycles and deep nesting give a placeholder instead of throwing', () => {
  const a: Record<string, unknown> = { email: 'a@b.vn' }; a.self = a
  assert.deepEqual(value('x', 'X', a), { email: '….vn', self: '…' })
  const arr: unknown[] = ['0912345678']; arr.push(arr)
  assert.deepEqual(value('sdt', 'SĐT', arr), ['…678', '…'])
  let deep: Record<string, unknown> = { v: 1 }
  for (let i = 0; i < 20000; i++) deep = { n: deep }
  let out: unknown = value('x', 'X', deep), d = 0
  while (out && typeof out === 'object') { out = (out as Record<string, unknown>).n; d++ }
  assert.equal(out, '…'); assert.ok(d <= 51, String(d))
})

test('phone pattern spares ids and decimals in free text', () => {
  for (const s of ['id 8410bb2e-0123-4567-89ab-0123456789ab', 'price 0.12345678', 'ref ab-0912345678', 'v1.0912345678', 'x+0912345678']) assert.equal(text(s), s)
  for (const p of ['0912345678', '091 234 5678', '0912.345.678', '+84 912 345 678', '(+84) 912345678', '84912345678', '028 3822 1234']) {
    const out = text('Gọi ' + p + '.')
    assert.ok(digits(out).length < 5, p + ' -> ' + out)
  }
})

test('kind D keeps ordinary labels that share words with device fields', () => {
  assert.equal(value('viTriCongViec', 'Vị trí công việc', 'Kế toán'), 'Kế toán')
  assert.equal(value('tenAnhChi', 'Tên anh chị', 'An'), 'An')
  for (const l of ['Ảnh chân dung', 'Vị trí hiện tại', 'Hình ảnh', 'Ảnh thẻ', 'Tọa độ', 'GPS']) assert.equal(value('x', l, 'data'), undefined, l)
})
