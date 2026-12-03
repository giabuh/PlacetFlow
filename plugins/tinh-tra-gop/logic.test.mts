// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (soTienVay: unknown, laiSuatNam: unknown, soThang: unknown, cachTinh: unknown) => handle({ config: { cachTinh }, inputs: { soTienVay, laiSuatNam, soThang } })
const w = (traThangDau: number, tongLai: number, tongPhaiTra: number) => ({ port: 'xong', writes: { traThangDau, tongLai, tongPhaiTra } })
const bad = { port: 'khongHopLe', writes: { traThangDau: 0, tongLai: 0, tongPhaiTra: 0 } }

// 12%/year = 1% a month.
test('gốc đều', () => assert.deepEqual(run(12000000, 1200, 12, 'goc-deu'), w(1120000, 780000, 12780000))) // 1,000,000 + 120,000; 0.01 * 12,000,000 * 13 / 2
test('gốc đều 3 tháng', () => assert.deepEqual(run(3000000, 1200, 3, 'goc-deu'), w(1030000, 60000, 3060000))) // 30,000 + 20,000 + 10,000
test('gốc đều làm tròn', () => assert.deepEqual(run(1000000, 1200, 3, 'goc-deu'), w(343333, 20000, 1020000))) // 333,333.33 + 10,000
test('trả đều lãi 0', () => assert.deepEqual(run(12000000, 0, 12, 'tra-deu'), w(1000000, 0, 12000000)))
test('trả đều 1 tháng', () => assert.deepEqual(run(1000000, 1200, 1, 'tra-deu'), w(1010000, 10000, 1010000)))
test('trả đều 2 tháng', () => assert.deepEqual(run(1000000, 1200, 2, 'tra-deu'), w(507512, 15025, 1015025))) // 10,201 / 0.0201 = 507,512.44
test('gốc đều lãi 0', () => assert.deepEqual(run(1200, 0, 12, 'goc-deu'), w(100, 0, 1200)))
test('lãi suất lẻ 10,5%', () => assert.deepEqual(run(1200000, 1050, 1, 'goc-deu'), w(1200000 + 10500, 10500, 1210500))) // 1,200,000 * 0.00875
test('không hợp lệ', () => {
  for (const a of [[0, 1200, 12], [-1, 1200, 12], [1000, -1, 12], [1000, 10001, 12], [1000, 1200, 0], [1000, 1200, 601], [1000, 12.5, 12], [null, 1200, 12]] as [unknown, unknown, unknown][]) assert.deepEqual(run(...a, 'goc-deu'), bad)
  assert.deepEqual(run(1000, 1200, 12, 'khac'), bad)
  assert.deepEqual(handle({ inputs: { soTienVay: 1000, laiSuatNam: 1200, soThang: 12 } }), bad)
})
