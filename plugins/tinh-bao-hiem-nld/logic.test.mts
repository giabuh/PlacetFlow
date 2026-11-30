// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

// Test figures only, not legal values.
const cfg = { tyLeBhxh: 800, tyLeBhyt: 150, tyLeBhtn: 100, mucTranBhxhBhyt: 36000000, mucTranBhtn: 90000000 }
const run = (luongDongBh: unknown, over: Record<string, unknown> = {}) => handle({ config: { ...cfg, ...over }, inputs: { luongDongBh } })

test('lương 10 triệu', () => assert.deepEqual(run(10000000), { port: 'xong', writes: { bhxh: 800000, bhyt: 150000, bhtn: 100000, tongTru: 1050000 } }))
test('lương vượt trần BHXH/BHYT nhưng chưa vượt trần BHTN', () =>
  assert.deepEqual(run(50000000), { port: 'xong', writes: { bhxh: 2880000, bhyt: 540000, bhtn: 500000, tongTru: 3920000 } }))
test('vượt cả hai trần', () => assert.deepEqual(run(200000000).writes, { bhxh: 2880000, bhyt: 540000, bhtn: 900000, tongTru: 4320000 }))
test('làm tròn đến đồng', () => assert.deepEqual(run(1234567).writes, { bhxh: 98765, bhyt: 18519, bhtn: 12346, tongTru: 129630 })) // 98765.36, 18518.505, 12345.67
test('lương 0', () => assert.deepEqual(run(0), { port: 'xong', writes: { bhxh: 0, bhyt: 0, bhtn: 0, tongTru: 0 } }))
test('tỷ lệ 0 là hợp lệ, cấu hình dạng chữ', () => assert.equal(run(1000000, { tyLeBhtn: '0' }).writes.bhtn, 0))
test('không hợp lệ', () => {
  const bad = { port: 'khongHopLe', writes: { bhxh: 0, bhyt: 0, bhtn: 0, tongTru: 0 } }
  assert.deepEqual(run(-1), bad)
  assert.deepEqual(run(1.5), bad)
  assert.deepEqual(run(null), bad)
  assert.deepEqual(run(100, { tyLeBhxh: -1 }), bad)
  assert.deepEqual(run(100, { tyLeBhyt: 10001 }), bad)
  assert.deepEqual(run(100, { mucTranBhtn: 0 }), bad)
  assert.deepEqual(run(100, { mucTranBhxhBhyt: undefined }), bad)
  assert.deepEqual(handle({ inputs: { luongDongBh: 100 } }), bad)
})
