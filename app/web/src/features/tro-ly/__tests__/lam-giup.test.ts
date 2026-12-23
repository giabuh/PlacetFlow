// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { daChon, ketQuaDuyetNhanh, ketQuaText, nhanXacNhan, theoThuTu, yeuCau, type ActionCardLike } from '../lam-giup.ts'

const troLy = { viec: 'duyet-nhanh', cau: 'duyệt giúp các hồ sơ hợp lệ dưới 5tr' }
const DUYET: ActionCardLike = { viec: 'duyet-nhanh', troLy, muc: [{ id: 'a', dong: 'Mua mực in · 2.000.000 đ', href: '#/viec/a', soTien: 2e6 }, { id: 'f', dong: 'Tạm ứng · 4.500.000 đ', href: '#/viec/f', soTien: 4.5e6 }, { id: 'g', dong: 'Mua giấy in · 1.000.000 đ', href: '#/viec/g', soTien: 1e6 }],
  xacNhan: { nhan: 'Duyệt 3 hồ sơ (tổng 7.500.000 đ)', cach: 'mot-lan', url: '/api/tasks/batch', truongId: 'ids', body: { values: { decision: 'duyet' } } } }
const GIAO: ActionCardLike = { viec: 'giao-tam', troLy: { viec: 'giao-tam', cau: 'giao tạm cho Quân' }, muc: [{ id: 't1' }, { id: 't2' }],
  xacNhan: { nhan: 'Giao tạm cho Đỗ Minh Quân', cach: 'mot-lan', url: '/api/ban-tin/giao-tam', truongId: 'viec',
    body: { key: 'overdue:a', username: 'gd.khang', viec: [], lyDo: '' }, canLyDo: true } }

test('unticked rows leave the call and the button recounts them', () => {
  assert.deepEqual(daChon(DUYET, { a: false }).map((m) => m.id), ['f', 'g'])
  assert.equal(nhanXacNhan(DUYET), 'Duyệt 3 hồ sơ (tổng 7.500.000 đ)')
  assert.equal(nhanXacNhan(DUYET, { f: false, g: false }), 'Duyệt 1 hồ sơ (tổng 2.000.000 đ)')
  assert.equal(nhanXacNhan(GIAO, { t2: false }), 'Giao tạm 1 hồ sơ')
  assert.equal(nhanXacNhan({ viec: 'xep-viec', xacNhan: { nhan: 'Sắp danh sách việc theo thứ tự này' } }), 'Sắp danh sách việc theo thứ tự này')
})

test('a quick approval calls the batch route with the ticked ids and the assistant mark', () => {
  assert.deepEqual(yeuCau(DUYET, { a: false, g: false }), { path: '/tasks/batch', body: { values: { decision: 'duyet' }, ids: ['f'], troLy } })
  assert.deepEqual(yeuCau(DUYET, { a: false, f: false, g: false }), { loi: 'Hãy chọn ít nhất một hồ sơ.' })
})

test('a hand-over needs its reason and takes no assistant mark', () => {
  assert.deepEqual(yeuCau(GIAO, {}, ' x '), { loi: 'Hãy nêu lý do (3–500 ký tự).' })
  assert.deepEqual(yeuCau(GIAO, { t1: false }, ' trưởng phòng nghỉ '),
    { path: '/ban-tin/giao-tam', body: { key: 'overdue:a', username: 'gd.khang', viec: ['t2'], lyDo: 'trưởng phòng nghỉ' } })
})

test('ketQuaDuyetNhanh reflects done/selected denominator across all 3 states, hides closed links, and guides inbox refresh', () => {
  // 1) All 3/3
  const all = ketQuaDuyetNhanh(DUYET, DUYET.muc, { done: ['a', 'f', 'g'], skipped: [] })
  assert.equal(all.trangThai, 'het')
  assert.equal(all.text, 'Đã duyệt 3/3 hồ sơ.')
  assert.deepEqual(all.boQuaChiTiet, [])
  assert.equal(all.canLamMoi, false)

  // 2) Partial 2/3 (3 selected, 1 skipped due to Cao)
  const partial = ketQuaDuyetNhanh(DUYET, DUYET.muc, { done: ['a', 'g'], skipped: [{ id: 'f', message: 'Mức tác động Cao, hãy xem từng hồ sơ' }] })
  assert.equal(partial.trangThai, 'mot-phan')
  assert.equal(partial.daDuyet, 2)
  assert.equal(partial.daChon, 3)
  assert.equal(partial.text, 'Đã duyệt 2/3 hồ sơ.')
  assert.deepEqual(partial.boQuaChiTiet, [{ id: 'f', ten: 'Tạm ứng · 4.500.000 đ', lyDo: 'Mức tác động Cao, hãy xem từng hồ sơ', daXuLy: false, href: '#/viec/f' }])
  assert.equal(partial.canLamMoi, false)

  // 3) Denominator is actually ticked count (2 of 3 ticked, 1 handled by someone else -> 1/2, hides stale link, guides refresh)
  const tickedTwo = daChon(DUYET, { g: false })
  const concurrent = ketQuaDuyetNhanh(DUYET, tickedTwo, { done: ['a'], skipped: [{ id: 'f', message: 'Việc này đã được xử lý hoặc không còn chờ duyệt', closed: true }] })
  assert.equal(concurrent.trangThai, 'mot-phan')
  assert.equal(concurrent.daDuyet, 1)
  assert.equal(concurrent.daChon, 2)
  assert.equal(concurrent.text, 'Đã duyệt 1/2 hồ sơ.')
  assert.equal(concurrent.canLamMoi, true)
  assert.equal(concurrent.boQuaChiTiet[0].daXuLy, true)
  assert.equal(concurrent.boQuaChiTiet[0].href, null)

  // 4) Zero approved -> "Chưa duyệt được hồ sơ nào."
  const zero = ketQuaDuyetNhanh(DUYET, tickedTwo, { done: [], skipped: [{ id: 'a', message: 'Việc này đã được xử lý hoặc không còn chờ duyệt', closed: true }] })
  assert.equal(zero.trangThai, 'khong')
  assert.equal(zero.daDuyet, 0)
  assert.equal(zero.daChon, 2)
  assert.equal(zero.text, 'Chưa duyệt được hồ sơ nào.')
  assert.equal(zero.canLamMoi, true)

  // Compatibility wrapper ketQuaText still works cleanly
  assert.equal(ketQuaText(GIAO, {}), 'Đã giao tạm. Người nhận thấy hồ sơ trong Việc cần làm của họ.')
})

test('ketQuaDuyetNhanh represents per-item unconfirmed outcomes in mixed and single batches without losing confirmed count', () => {
  const tickedTwo = daChon(DUYET, { g: false })
  const mixed = ketQuaDuyetNhanh(DUYET, tickedTwo, {
    done: ['a'],
    skipped: [],
    unconfirmed: [{ id: 'f', message: 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.' }],
  })
  assert.equal(mixed.trangThai, 'chua-ro')
  assert.equal(mixed.daDuyet, 1)
  assert.equal(mixed.daChon, 2)
  assert.equal(mixed.canLamMoi, true)
  assert.deepEqual(mixed.doneIds, ['a'])
  assert.deepEqual(mixed.chuaRoIds, ['f'])
  assert.equal(mixed.text, 'Đã xác nhận duyệt 1/2 hồ sơ. Một hồ sơ cần làm mới Việc cần làm để kiểm tra.')
  assert.equal(mixed.chuaRoChiTiet.length, 1)
  assert.equal(mixed.chuaRoChiTiet[0].ten, 'Tạm ứng · 4.500.000 đ')

  const twoUnconfirmed = ketQuaDuyetNhanh(DUYET, DUYET.muc, {
    done: ['a'],
    skipped: [],
    unconfirmed: [
      { id: 'f', message: 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.' },
      { id: 'g', message: 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.' },
    ],
  })
  assert.equal(twoUnconfirmed.trangThai, 'chua-ro')
  assert.equal(twoUnconfirmed.text, 'Đã xác nhận duyệt 1/3 hồ sơ. 2 hồ sơ cần làm mới Việc cần làm để kiểm tra.')

  const onlyUnconfirmed = ketQuaDuyetNhanh(DUYET, [DUYET.muc![0]], {
    done: [],
    skipped: [],
    unconfirmed: [{ id: 'a', message: 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.' }],
  })
  assert.equal(onlyUnconfirmed.trangThai, 'chua-ro')
  assert.equal(onlyUnconfirmed.text, 'Chưa xác nhận được kết quả. Hãy làm mới Việc cần làm để kiểm tra.')
})

test('the suggested order puts its ids first and keeps the rest', () => {
  const tasks = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'new' }]
  assert.deepEqual(theoThuTu(tasks, ['c', 'a', 'b']).map((t) => t.id), ['c', 'a', 'b', 'new'])
  assert.equal(theoThuTu(tasks, null), tasks)
})
