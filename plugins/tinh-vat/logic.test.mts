// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (soTien: unknown, cachTinh: string, thueSuat: string) => handle({ config: { cachTinh, thueSuat }, inputs: { soTien } })
const w = (g: number, t: number, c: number) => ({ port: 'xong', writes: { giaChuaThue: g, tienThue: t, tongCong: c } })

test('chưa gồm thuế 10%', () => assert.deepEqual(run(1000000, 'chuaThue', '10'), w(1000000, 100000, 1100000)))
test('đã gồm thuế 10%', () => assert.deepEqual(run(1100000, 'daGomThue', '10'), w(1000000, 100000, 1100000)))
test('đã gồm thuế 8% làm tròn (100/1,08 = 92,59)', () => assert.deepEqual(run(100, 'daGomThue', '8'), w(93, 7, 100)))
test('chưa gồm thuế 5% làm tròn xuống (50,25)', () => assert.deepEqual(run(1005, 'chuaThue', '5'), w(1005, 50, 1055)))
test('làm tròn nửa lên (0,5 thành 1)', () => assert.deepEqual(run(10, 'chuaThue', '5'), w(10, 1, 11)))
test('8% chưa gồm thuế (987,6 thành 988)', () => assert.deepEqual(run(12345, 'chuaThue', '8'), w(12345, 988, 13333)))
test('thuế suất 0% và số 0', () => { assert.deepEqual(run(500, 'daGomThue', '0'), w(500, 0, 500)); assert.deepEqual(run(0, 'chuaThue', '10'), w(0, 0, 0)) })
test('luôn khớp giaChuaThue + tienThue = tongCong', () => {
  for (const n of [1, 7, 99, 1234567, 987654321]) for (const c of ['chuaThue', 'daGomThue']) for (const r of ['5', '8', '10']) {
    const x = run(n, c, r).writes
    assert.equal(x.giaChuaThue + x.tienThue, x.tongCong)
  }
})
test('không hợp lệ', () => {
  const bad = { port: 'khongHopLe', writes: { giaChuaThue: 0, tienThue: 0, tongCong: 0 } }
  for (const v of [-1, 1.5, null, 'x']) assert.deepEqual(run(v, 'chuaThue', '10'), bad)
  assert.deepEqual(run(100, 'chuaThue', '7'), bad)
  assert.deepEqual(run(100, 'khac', '10'), bad)
  assert.deepEqual(run(Number.MAX_SAFE_INTEGER, 'chuaThue', '10'), bad)
})
