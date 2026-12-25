// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { correction, isLienThong, fetchProposal, shapeText, decisionValues } from '../lien-thong.ts'

test('a confirmation task is known by its process key; its proposal loads, a failure says so', async () => {
  assert.equal(isLienThong({ processKey: 'xac-nhan-lien-thong' }), true)
  assert.equal(isLienThong({ processKey: 'mua-sam' }), false)
  assert.equal(isLienThong({}), false)
  const asked: string[] = []
  assert.deepEqual(await fetchProposal(async (path) => { asked.push(path); return { id: 7 } }, { id: 't 1' }), { proposal: { id: 7 }, error: '' })
  assert.deepEqual(asked, ['/tasks/t%201/lien-thong'])
  assert.deepEqual(await fetchProposal(async () => { throw Object.assign(new Error('Không còn nội dung cần xác nhận cho việc này'), { status: 404 }) }, { id: 't' }),
    { proposal: null, error: 'Không còn nội dung cần xác nhận cho việc này' })
})

test('a value shape reads as words, from counts and booleans only', () => {
  assert.equal(shapeText({ empty: 0, digits: { min: 10, max: 10 }, email: false, date: false, accents: false, distinct: 1 }), '10 chữ số · 100% giá trị khác nhau')
  assert.equal(shapeText({ empty: 0.25, digits: null, email: false, date: true, accents: false, distinct: 0.5 }), '25% trống · dạng ngày · 50% giá trị khác nhau')
  assert.equal(shapeText({ empty: 0, digits: { min: 9, max: 12 }, email: false, date: false, accents: false, distinct: 1 }), '9–12 chữ số · 100% giá trị khác nhau')
  assert.equal(shapeText({ empty: 0, digits: null, email: true, date: false, accents: true, distinct: 0.8 }), 'dạng email · chữ có dấu · 80% giá trị khác nhau')
  assert.equal(shapeText({ empty: 1, digits: null, email: false, date: false, accents: false, distinct: 0 }), 'Toàn bộ trống')
  assert.equal(shapeText(null), '')
})

test('a confirmation decision sends the chosen vendor only with dong-y; other tasks send their values unchanged', () => {
  const values = { decision: 'dong-y', ungVien: 'ncc-1', comment: 'ok' }
  assert.deepEqual(decisionValues(values, true), values)
  assert.deepEqual(decisionValues({ ...values, decision: 'khong-phai' }, true), { decision: 'khong-phai', ungVien: undefined, comment: 'ok' })
  const review = { decision: 'duyet', ungVien: 'x' }
  assert.equal(decisionValues(review, false), review)
})

test('a conflict sends the chosen value only to fix by it, a reason only with the decisions that ask for one', () => {
  assert.deepEqual(decisionValues({ decision: 'da-sua', giaTriDung: '1903', lyDo: 'x' }, true), { decision: 'da-sua', giaTriDung: '1903', lyDo: undefined })
  assert.deepEqual(decisionValues({ decision: 'chap-nhan', giaTriDung: '1903', lyDo: 'Đúng' }, true), { decision: 'chap-nhan', giaTriDung: undefined, lyDo: 'Đúng' })
  assert.deepEqual(decisionValues({ decision: 'tu-choi', lyDo: 'Sai mã' }, true), { decision: 'tu-choi', lyDo: 'Sai mã' })
  assert.deepEqual(decisionValues({ decision: 'ap-dung', lyDo: 'gõ nhầm' }, true), { decision: 'ap-dung', lyDo: undefined })
  assert.deepEqual(decisionValues({ decision: 'da-sua' }, true), { decision: 'da-sua' })
})

test('who corrects a value is said before the press and in the answer; only what the product sends settles by itself (D75)', () => {
  const own = correction({ muc: 'tu-doc', nguon: 'Đối tượng thanh toán', phongBan: 'Phòng Kế toán' }), all = JSON.stringify(own)
  assert.match(own.before, /không tự sửa được.*bạn sửa ở “Đối tượng thanh toán” trong phần mềm của Phòng Kế toán.*Việc cần làm/)
  assert.deepEqual([own.press, own.said.title], ['Đồng ý, tôi sẽ sửa', 'Đã đồng ý, dữ liệu chưa đổi'])
  assert.doesNotMatch(all, /tự xong/)
  assert.match(correction({ muc: 'tep', nguon: 'Quà tặng', phongBan: 'x', them: true }).said.message, /tự thêm trong tệp “Quà tặng”, rồi tải bản mới lên/)
  assert.deepEqual(correction({ nguon: 'Đối tượng thanh toán', phongBan: 'Phòng Kế toán' }), own, 'an unknown way promises nothing')
  assert.match(correction({ muc: 'ghi', nguon: 'x', phongBan: 'Phòng Kế toán' }).before, /PlacetFlow gửi giá trị mới.*tự xong/)
})
