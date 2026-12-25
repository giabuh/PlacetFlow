// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { countLine, evidenceLine, ruleState, askedBefore } from '../lessons.ts'

test('countLine: how often, how it ended and where most, in one sentence', () => {
  const kho = { code: 'kho', label: 'Phòng Kho', count: 8 }, hc = { code: 'hc', label: 'Phòng Hành chính', count: 3 }
  assert.equal(countLine({ count: 11, requests: 11, tuChoi: 7, boSung: 4, units: [kho, hc] }), '11 lần trong 12 tháng (7 lần từ chối, 4 lần yêu cầu bổ sung), nhiều nhất ở Phòng Kho.')
  assert.equal(countLine({ count: 3, requests: 3, tuChoi: 3, boSung: 0, units: [hc] }), '3 lần trong 12 tháng, đều là từ chối, đều ở Phòng Hành chính.')
  assert.equal(countLine({ count: 5, requests: 5, tuChoi: 0, boSung: 5, units: [hc] }), '5 lần trong 12 tháng, đều là yêu cầu bổ sung, nhiều nhất ở Phòng Hành chính.', 'two came from no unit')
  assert.equal(countLine({ count: 3, requests: 3, tuChoi: 0, boSung: 3, units: [] }), '3 lần trong 12 tháng, đều là yêu cầu bổ sung.')
})

test('evidenceLine: matched/hits from the proposal', () => {
  assert.equal(evidenceLine({ hits: 9, matched: 11 }), '9 trong 11 đề nghị như vậy trong 12 tháng đã bị trả về vì lý do này')
})

test('ruleState: applied rule, hidden, or nothing to say', () => {
  assert.equal(ruleState({ rule: { text: 't', version: 4 }, hidden: false })!.text, 'Đã có quy tắc từ bản 4')
  assert.equal(ruleState({ rule: null, hidden: true })!.text, 'Không nhắc người gửi')
  assert.equal(ruleState({ rule: null, hidden: false }), null)
})

const FORM = [{ id: 'hangMuc', name: 'Loại chi', writable: true, required: true }, { id: 'mstNcc', name: 'Nhà cung cấp (mã số thuế)', writable: true, required: true }, { id: 'note', name: 'Thuyết minh', writable: true }, { id: 'attachment', name: 'Báo giá', writable: true }]
const F = { category: 'hangMuc', amount: 'soTien' }
const GENERAL = [{ text: 'Thiếu báo giá', count: 48, categories: [] }, { text: 'Thuyết minh chưa rõ mục đích', count: 21, categories: [] }, { text: 'Hóa đơn ghi sai tên', count: 19, categories: [] }]

test('a reason things came back stands at the field it names; one about something the form does not have is left out', () => {
  assert.deepEqual(askedBefore(GENERAL, FORM, {}, F), { attachment: 'Không bắt buộc, nhưng người duyệt hay hỏi mục này: “Thiếu báo giá”.', note: 'Không bắt buộc, nhưng người duyệt hay hỏi mục này: “Thuyết minh chưa rõ mục đích”.' })
  assert.deepEqual(askedBefore([{ text: 'Chưa chọn nhà cung cấp', count: 4, categories: [] }], FORM, {}, F), { mstNcc: 'Người duyệt hay hỏi mục này: “Chưa chọn nhà cung cấp”.' })
})

test('it goes away when the field is filled', () => {
  assert.deepEqual(Object.keys(askedBefore(GENERAL, FORM, { attachment: 'a/bao-gia.pdf', note: '  ' }, F)), ['note'])
})

test('what is said of the chosen category counts only for it, and before the general reason', () => {
  const items = [...GENERAL, { text: 'Thiết bị cần có báo giá của hai nhà cung cấp', count: 9, categories: ['tb'] }]
  assert.match(askedBefore(items, FORM, { hangMuc: 'tb' }, F).attachment!, /của hai nhà cung cấp/)
  for (const [values, fields] of [[{ hangMuc: 'vp' }, F], [{}, F], [{ hangMuc: 'tb' }, null]] as const) assert.match(askedBefore(items, FORM, values, fields).attachment!, /“Thiếu báo giá”/)
  assert.deepEqual(askedBefore(undefined, FORM, {}, null), {})
})

test('canhBao mock honours the process: category field only on the tờ trình definition', async () => {
  const { canhBao } = await import('../../../../dev/fixtures.ts')
  assert.deepEqual(canhBao('duyet-to-trinh:1:7').fields, { category: 'hangMuc', amount: 'soTien' })
  assert.equal(canhBao('xac-nhan-sinh-vien:1:2').fields, null)
  assert.ok(canhBao('xac-nhan-sinh-vien:1:2').items.every((i) => !i.categories.length))
})
