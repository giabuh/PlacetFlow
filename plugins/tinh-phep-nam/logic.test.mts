// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'
const NOW = new Date('2026-11-26T10:00:00+07:00')

const run = (ngayVaoLam: unknown, soNgayCoBan = '12') => handle({ config: { soNgayCoBan }, inputs: { ngayVaoLam } }, NOW)
const w = (thamNienNam: number, soThangLamViec: number, soNgayPhep: number) => ({ port: 'xong', writes: { thamNienNam, soThangLamViec, soNgayPhep } })
const bad = { port: 'khongHopLe', writes: { thamNienNam: 0, soThangLamViec: 0, soNgayPhep: 0 } }

test('vào làm hôm nay', () => assert.deepEqual(run('2026-11-26'), w(0, 0, 0)))
test('dưới 12 tháng, cơ bản 12', () => { assert.deepEqual(run('2026-05-26'), w(0, 6, 6)); assert.deepEqual(run('2026-05-27'), w(0, 5, 5)) })
test('dưới 12 tháng, làm tròn xuống', () => {
  assert.equal(run('2026-08-26', '14').writes.soNgayPhep, 3) // 3 * 14 / 12 = 3.5
  assert.equal(run('2026-02-26', '14').writes.soNgayPhep, 10) // 9 * 14 / 12 = 10.5
  assert.equal(run('2026-04-26', '16').writes.soNgayPhep, 9) // 7 * 16 / 12 = 9.33
})
test('đủ 12 tháng', () => { assert.deepEqual(run('2025-11-26'), w(1, 12, 12)); assert.deepEqual(run('2025-11-26', '16'), w(1, 12, 16)) })
test('đủ 5 năm thì cộng 1 ngày', () => { assert.deepEqual(run('2021-11-26'), w(5, 60, 13)); assert.deepEqual(run('2021-11-27'), w(4, 59, 12)) })
test('10 năm', () => { assert.equal(run('2016-11-26').writes.soNgayPhep, 14); assert.equal(run('2016-11-26', '16').writes.soNgayPhep, 18) })
test('không hợp lệ', () => {
  for (const s of ['2026-11-27', '2026-02-30', 'abc', '', null]) assert.deepEqual(run(s), bad)
  assert.deepEqual(run('2020-01-01', '13'), bad)
  assert.deepEqual(handle({ inputs: { ngayVaoLam: '2020-01-01' } }, NOW), bad)
})
