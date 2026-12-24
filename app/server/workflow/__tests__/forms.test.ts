// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { HttpError } from '../../errors.ts'
import { toVariables, describe, shownValue, processName, leftEmpty } from '../forms.ts'

const props = [
  { id: 'title', name: 'Nội dung', type: 'string', writable: true, required: true },
  { id: 'quantity', name: 'Số lượng', type: 'long', writable: true, required: true },
  { id: 'decision', name: 'Quyết định', type: 'enum', writable: true, enumValues: [{ id: 'duyet' }] },
  { id: 'aiReview', name: 'AI', type: 'string', writable: false },
]

test('what the sender left empty is named; what the process speaks of is marked for whoever decides', () => {
  const start = [{ id: 'title', name: 'Nội dung', type: 'string', required: true, writable: true }, { id: 'note', name: 'Thuyết minh', type: 'string', writable: true }, { id: 'attachment', name: 'Báo giá', type: 'string', writable: true },
    { id: 'anh', name: 'Ảnh', type: 'string', device: 'photo' as const, writable: true }, { id: 'tra', name: 'Đơn giá chuẩn', type: 'string', writable: false }]
  const marked = (values: Record<string, unknown>, hints: [string, string][] = [], money = false) => leftEmpty(start, values, { hints: new Map(hints), money }).map((f) => f.id + (f.asked ? '!' : ''))
  assert.deepEqual(marked({ title: 'Mua ghế', note: ' ', anh: '[]' }), ['note', 'attachment', 'anh'], 'a file nobody speaks of may be missing')
  assert.deepEqual(marked({ title: 'Mua ghế', anh: '["a/b.jpg"]' }, [], true), ['note', 'attachment!'], 'money without the paper that says the price')
  assert.deepEqual(marked({ title: 'Mua ghế' }, [['anh', 'Chụp chỗ hỏng'], ['note', 'Nếu cần']]), ['note', 'attachment', 'anh!'], 'a file the form explains; an explained text is still optional')
  assert.deepEqual(marked({ note: 'x', attachment: 'f/a.pdf', anh: '["a"]' }), ['title!'], 'an earlier version did not require it')
})

test('a supplier from the list, or the name of one who is not in it: either answers the question', () => {
  const start = [{ id: 'mst', name: 'Nhà cung cấp', type: 'string', writable: true }, { id: 'ten', name: 'Tên nhà cung cấp', type: 'string', writable: true }]
  const left = (values: Record<string, unknown>) => leftEmpty(start, values, { hints: new Map(), money: true, meanings: { mst: 'vendor', ten: 'vendorName' } }).map((f) => f.id)
  assert.deepEqual([left({ mst: '9900100003' }), left({ ten: 'Cửa hàng Minh' }), left({})], [[], [], ['mst', 'ten']])
})

test('types values from the form definition and drops read-only fields', () => {
  const vars = toVariables(props, { title: ' Laptop ', quantity: '2', decision: 'duyet', aiReview: 'hack' })
  assert.deepEqual(vars, [
    { name: 'title', type: 'string', value: 'Laptop' },
    { name: 'quantity', type: 'long', value: 2 },
    { name: 'decision', type: 'string', value: 'duyet' },
  ])
})

test('a whole number is read as people write it, wherever it was typed', () => {
  for (const [typed, value] of [['12.000', 12000], ['12.500.000', 12500000], [12000, 12000]] as const)
    assert.deepEqual(toVariables(props, { title: 'a', quantity: typed })[1], { name: 'quantity', type: 'long', value }, String(typed))
})

test('rejects missing, non-integer and unknown enum values', () => {
  assert.throws(() => toVariables(props, { quantity: 1 }), HttpError)
  assert.throws(() => toVariables(props, { title: 'a', quantity: '1.5' }), /số nguyên/)
  for (const bad of ['1,5', 12.125, ' ', '0x10', '1e3']) assert.throws(() => toVariables(props, { title: 'a', quantity: bad }), /số nguyên/, String(bad))
  assert.throws(() => toVariables(props, { title: 'a', quantity: 1, decision: 'tu-duyet' }), /không hợp lệ/)
})

test('describe shows enum labels and vi-VN numbers in form order; text and file keys stay as they are', () => {
  const start = [
    { id: 'hangMuc', name: 'Hạng mục', type: 'enum', enumValues: [{ id: 'thiet-bi', name: 'Mua sắm thiết bị' }] },
    { id: 'soTien', name: 'Số tiền (đồng)', type: 'long' },
    { id: 'title', name: 'Nội dung', type: 'string' },
    { id: 'attachment', name: 'Báo giá', type: 'string' },
    { id: 'note', name: 'Ghi chú', type: 'string' },
  ]
  const vars = [{ name: 'attachment', value: 'f1/bao-gia.pdf' }, { name: 'soTien', value: 12500000 }, { name: 'title', value: '1000000' },
    { name: 'hangMuc', value: 'thiet-bi' }, { name: 'initiator', value: 'nv1' }]
  assert.deepEqual(describe(start, vars), [
    { id: 'hangMuc', name: 'Hạng mục', value: 'Mua sắm thiết bị' },
    { id: 'soTien', name: 'Số tiền (đồng)', value: '12.500.000' },
    { id: 'title', name: 'Nội dung', value: '1000000' },
    { id: 'attachment', name: 'Báo giá', value: 'f1/bao-gia.pdf' },
  ])
  // A number stored as text (Flowable form-data) is formatted too; a value with no label or not a number is shown as stored.
  assert.deepEqual(describe(start.slice(0, 2), [{ name: 'hangMuc', value: 'cu' }, { name: 'soTien', value: '3' }]).map((d) => d.value), ['cu', '3'])
  assert.deepEqual(describe(start.slice(1, 2), [{ name: 'soTien', value: 'abc' }]).map((d) => d.value), ['abc'])
  assert.deepEqual(describe(start.slice(1, 2), [{ name: 'soTien', value: '1234567' }]).map((d) => d.value), ['1.234.567'])
})

test('one field formatter for details and supplement changes; a process without a name is called by its key', () => {
  const hangMuc = { id: 'hangMuc', type: 'enum', enumValues: [{ id: 'thiet-bi', name: 'Mua sắm thiết bị' }] }
  assert.equal(shownValue(hangMuc, 'thiet-bi'), 'Mua sắm thiết bị')
  assert.equal(shownValue({ id: 'soTien', type: 'long' }, '9000000'), '9.000.000')
  assert.equal(shownValue({ id: 'soTien', type: 'long' }, ''), '')
  assert.equal(processName({ key: 'k', name: null }), 'k')
  assert.equal(processName({ key: 'k', name: 'Tên' }), 'Tên')
})
