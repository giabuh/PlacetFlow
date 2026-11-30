// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { STATE, stateOf, changeLines, levelCount, readCount, LEVEL, rowOf, actorOf } from '../phieu.ts'

test('a ticket reads its state in words, late wins over waiting, and each column as old → new', () => {
  assert.deepEqual(stateOf({ trangThai: 'dang-ap-dung', quaHan: false }), STATE['dang-ap-dung'])
  assert.deepEqual(stateOf({ trangThai: 'cho-xac-nhan', quaHan: true }), { label: 'Quá hạn', tone: 'bad' })
  assert.deepEqual(stateOf({ trangThai: 'da-khop' }), { label: 'Đã khớp', tone: 'good' })
  assert.deepEqual(stateOf({ trangThai: 'la' }), { label: 'la', tone: 'neutral' })
  assert.deepEqual(changeLines({ thaoTac: 'sua', truong: [{ nhan: 'Số tài khoản', cu: '1', moi: '2' }, { nhan: 'Tên', cu: null, moi: 'An' }] }), ['Số tài khoản: 1 → 2', 'Tên: An'])
  assert.equal(rowOf({ ['kh' + 'oa']: { cot: 'ma_so_thue', nhan: 'Mã số thuế', giaTri: '0312' } } as Parameters<typeof rowOf>[0]), 'Mã số thuế = 0312')
  assert.equal(rowOf({ ['kh' + 'oa']: { cot: 'ma_so_thue', giaTri: '0312' } } as Parameters<typeof rowOf>[0]), 'ma_so_thue = 0312')
  assert.equal(actorOf('he-thong'), 'Hệ thống')
  assert.equal(actorOf('placetflow-bff'), 'Hệ thống')
  assert.equal(actorOf('tp.mh'), 'tp.mh')
  assert.deepEqual(changeLines({ thaoTac: 'them', truong: [{ nhan: 'Tên', cu: null, moi: 'An Phát' }] }), ['Tên: An Phát'])
})

test('mức 3 counts the sources that have a receive address; each level has its words', () => {
  assert.equal(levelCount([{ muc: 'ghi' }, { muc: 'tu-doc' }, { muc: 'ghi' }], 'ghi'), 2)
  assert.equal(levelCount([], 'ghi'), 0)
  assert.deepEqual(Object.keys(LEVEL), ['tep', 'tu-doc', 'ghi'])
})

test('mức 2 counts each read source once and leaves out the ones at mức 3', () => {
  const tickets = [{ view: 'ngoai_ncc', muc: 'ghi' }, { view: 'mh_ncc', muc: 'tu-doc' }]
  assert.equal(readCount(['mh_ncc', 'kt_doi_tuong', 'ngoai_ncc', 'mh_ncc'], tickets), 2)
  assert.equal(readCount(['mh_ncc'], []), 1)
})
