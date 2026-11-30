// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (ngayBatDau: unknown, soNgay: unknown, config: Record<string, unknown> = { nghiThuBay: 'khong' }) => handle({ config, inputs: { ngayBatDau, soNgay } })
const ok = (d: string) => ({ port: 'xong', writes: { ngayDenHan: d } })
const bad = { port: 'khongHopLe', writes: { ngayDenHan: '' } }

// 2026-11-26 is a Thursday.
test('thứ Bảy làm việc', () => { assert.deepEqual(run('2026-11-26', 1), ok('2026-11-27')); assert.deepEqual(run('2026-11-26', 2), ok('2026-11-28')) })
test('bỏ Chủ nhật', () => assert.deepEqual(run('2026-11-26', 3), ok('2026-11-30')))
test('nghỉ thứ Bảy', () => { const c = { nghiThuBay: 'co' }; assert.deepEqual(run('2026-11-26', 2, c), ok('2026-11-30')); assert.deepEqual(run('2026-11-26', 3, c), ok('2026-12-01')) })
// 2026-04-28 is a Tuesday; 30/4 and 1/5 are holidays.
test('bỏ lễ 30/4 và 1/5', () => { assert.deepEqual(run('2026-04-28', 2), ok('2026-05-02')); assert.deepEqual(run('2026-04-28', 2, { nghiThuBay: 'co' }), ok('2026-05-04')) })
test('ngày nghỉ thêm', () => assert.deepEqual(run('2026-04-28', 1, { nghiThuBay: 'khong', ngayNghiThem: ' 2026-04-29 ,' }), ok('2026-05-02')))
test('qua năm, lễ 1/1', () => assert.deepEqual(run('2026-12-31', 1), ok('2027-01-02')))
test('năm nhuận', () => assert.deepEqual(run('2028-02-28', 1), ok('2028-02-29')))
test('không hợp lệ', () => {
  for (const [d, n] of [['2026-02-30', 1], ['abc', 1], [null, 1], ['2026-11-26', 0], ['2026-11-26', 367], ['2026-11-26', 1.5], ['2026-11-26', null]]) assert.deepEqual(run(d, n), bad)
  assert.deepEqual(run('2026-11-26', 1, { nghiThuBay: 'co', ngayNghiThem: '2026-13-01' }), bad)
  assert.deepEqual(run('2026-11-26', 1, { ngayNghiThem: '' }), bad)
  assert.deepEqual(handle({}), bad)
})
