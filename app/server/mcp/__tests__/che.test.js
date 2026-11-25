import { test } from 'node:test'
import assert from 'node:assert/strict'
import { KIND, kindOf, value, text, isId } from '../che.js'

const row = { email: 'an.nguyen@truong.edu.vn', sdt: '0912345678', stk: '0071000123456', mst: '0312345678', cccd: '079201001234',
  mssv: '2152001234', soTien: 125000000, taskId: '1234567890', processInstanceId: '987654321012', docId: '202611250001', ma: '4f2a9c1e',
  ghiChu: 'Liên hệ 0987654321 hoặc a@b.vn, CCCD 079201009999' }
const labels = { email: 'Email', sdt: 'Số điện thoại', stk: 'Số tài khoản', mst: 'Mã số thuế', cccd: 'CCCD', mssv: 'MSSV' }

test('masks each kind per field, keeps amounts and ids whole', () => {
  const out = Object.fromEntries(Object.entries(row).map(([k, v]) => [k, value(k, labels[k] ?? k, v)]))
  assert.equal(out.email, '….vn'); assert.equal(out.sdt, '…678'); assert.equal(out.stk, '…456'); assert.equal(out.mst, '…678')
  assert.equal(out.cccd, '…234'); assert.equal(out.mssv, '…1234'); assert.equal(out.soTien, 125000000)
  for (const k of ['taskId', 'processInstanceId', 'docId', 'ma']) assert.equal(out[k], row[k])
  assert.ok(!out.ghiChu.includes('0987654321') && !out.ghiChu.includes('a@b.vn') && !out.ghiChu.includes('079201009999'))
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
  assert.deepEqual(value('email', 'Email', { a: 1 }), { a: 1 })
  assert.equal(value('email', 'Email', 'a@b'), '…')
  assert.equal(value('mssv', 'MSSV', '123'), '…')
  assert.equal(text(null), null)
  assert.equal(kindOf('x', 'y'), null)
})
