// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { daChon, ketQuaText, nhanXacNhan, theoThuTu, yeuCau } from '../lam-giup.js'

const troLy = { viec: 'duyet-nhanh', cau: 'duyệt giúp các hồ sơ hợp lệ dưới 5tr' }
const DUYET = { viec: 'duyet-nhanh', troLy, muc: [{ id: 'a', soTien: 2e6 }, { id: 'f', soTien: 4.5e6 }],
  xacNhan: { nhan: 'Duyệt 2 hồ sơ (tổng 6.500.000 đ)', cach: 'mot-lan', url: '/api/tasks/batch', truongId: 'ids', body: { values: { decision: 'duyet' } } } }
const GIAO = { viec: 'giao-tam', troLy: { viec: 'giao-tam', cau: 'giao tạm cho Quân' }, muc: [{ id: 't1' }, { id: 't2' }],
  xacNhan: { nhan: 'Giao tạm cho Đỗ Minh Quân', cach: 'mot-lan', url: '/api/ban-tin/giao-tam', truongId: 'viec',
    body: { key: 'overdue:a', username: 'gd.khang', viec: [], lyDo: '' }, canLyDo: true } }

test('unticked rows leave the call and the button recounts them', () => {
  assert.deepEqual(daChon(DUYET, { a: false }).map((m) => m.id), ['f'])
  assert.equal(nhanXacNhan(DUYET), 'Duyệt 2 hồ sơ (tổng 6.500.000 đ)')
  assert.equal(nhanXacNhan(DUYET, { f: false }), 'Duyệt 1 hồ sơ (tổng 2.000.000 đ)')
  assert.equal(nhanXacNhan(GIAO, { t2: false }), 'Giao tạm 1 hồ sơ')
  assert.equal(nhanXacNhan({ viec: 'xep-viec', xacNhan: { nhan: 'Sắp hộp việc theo thứ tự này' } }), 'Sắp hộp việc theo thứ tự này')
})

test('a quick approval calls the batch route with the ticked ids and the assistant mark', () => {
  assert.deepEqual(yeuCau(DUYET, { a: false }), { path: '/tasks/batch', body: { values: { decision: 'duyet' }, ids: ['f'], troLy } })
  assert.deepEqual(yeuCau(DUYET, { a: false, f: false }), { loi: 'Hãy chọn ít nhất một hồ sơ.' })
})

test('a hand-over needs its reason and takes no assistant mark', () => {
  assert.deepEqual(yeuCau(GIAO, {}, ' x '), { loi: 'Hãy nêu lý do (3–500 ký tự).' })
  assert.deepEqual(yeuCau(GIAO, { t1: false }, ' trưởng phòng nghỉ '),
    { path: '/ban-tin/giao-tam', body: { key: 'overdue:a', username: 'gd.khang', viec: ['t2'], lyDo: 'trưởng phòng nghỉ' } })
})

test('the result says what the server did, skipped ones with their reason', () => {
  assert.equal(ketQuaText(DUYET, { done: ['a', 'f'], skipped: [] }), 'Đã duyệt 2 hồ sơ.')
  assert.equal(ketQuaText(DUYET, { done: ['a'], skipped: [{ id: 'f', message: 'Mức tác động Cao, hãy xem từng hồ sơ' }] }),
    'Đã duyệt 1 hồ sơ. 1 hồ sơ không duyệt: Mức tác động Cao, hãy xem từng hồ sơ.')
})

test('the suggested order puts its ids first and keeps the rest', () => {
  const tasks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'new' }]
  assert.deepEqual(theoThuTu(tasks, ['c', 'a', 'b']).map((t) => t.id), ['c', 'a', 'b', 'new'])
  assert.equal(theoThuTu(tasks, null), tasks)
})
