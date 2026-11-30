// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'
const NOW = new Date('2026-11-26T10:00:00+07:00')

const run = (ngayTinh: unknown, extra: Record<string, unknown> = {}) => handle({ inputs: { nguyenGia: 10000000, soThang: 12, ngayBatDau: '2026-01-15', ngayTinh, ...extra } }, NOW)
const w = (port: string, khauHaoThang: number, soThangDaKhauHao: number, luyKe: number, conLai: number) => ({ port, writes: { khauHaoThang, soThangDaKhauHao, luyKe, conLai } })
const bad = w('khongHopLe', 0, 0, 0, 0)

// 10,000,000 / 12 = 833,333 (rest 4).
test('cùng tháng bắt đầu là 1 tháng', () => assert.deepEqual(run('2026-01-31'), w('dangKhauHao', 833333, 1, 833333, 9166667)))
test('3 tháng', () => assert.deepEqual(run('2026-03-01'), w('dangKhauHao', 833333, 3, 2499999, 7500001)))
test('tháng 11', () => assert.deepEqual(run('2026-11-30'), w('dangKhauHao', 833333, 11, 9166663, 833337)))
test('tháng cuối nhận phần dư', () => assert.deepEqual(run('2026-12-05'), w('daHet', 833333, 12, 10000000, 0)))
test('quá hạn thì giữ ở mức soThang', () => assert.deepEqual(run('2030-01-01'), w('daHet', 833333, 12, 10000000, 0)))
test('trước tháng bắt đầu', () => assert.deepEqual(run('2025-12-31'), w('dangKhauHao', 833333, 0, 0, 10000000)))
test('để trống ngày tính thì lấy hôm nay (11/2026)', () => assert.deepEqual(run(''), w('dangKhauHao', 833333, 11, 9166663, 833337)))
test('ngày tính vắng mặt', () => assert.equal(run(undefined).writes.soThangDaKhauHao, 11))
test('soThang lớn hơn nguyên giá', () => assert.deepEqual(handle({ inputs: { nguyenGia: 5, soThang: 12, ngayBatDau: '2026-11-01', ngayTinh: '2026-11-30' } }, NOW), w('dangKhauHao', 0, 1, 0, 5)))
test('không hợp lệ', () => {
  for (const x of [{ nguyenGia: 0 }, { nguyenGia: -5 }, { nguyenGia: 1.5 }, { soThang: 0 }, { soThang: 601 }, { ngayBatDau: '2026-02-30' }, { ngayBatDau: '' }]) assert.deepEqual(run('2026-03-01', x), bad)
  assert.deepEqual(run('2026-02-30'), bad)
  assert.deepEqual(run('abc'), bad)
})
