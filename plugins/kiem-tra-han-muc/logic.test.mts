// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'

const run = (soTienDeNghi: unknown, hanMucConLai: unknown) => handle({ inputs: { soTienDeNghi, hanMucConLai } })

test('trong hạn mức', () => assert.deepEqual(run(3000000, 10000000), { port: 'trongHanMuc', writes: { conLaiSauChi: 7000000, soTienVuot: 0 } }))
test('đúng bằng hạn mức vẫn trong hạn mức', () => assert.deepEqual(run(500, 500), { port: 'trongHanMuc', writes: { conLaiSauChi: 0, soTienVuot: 0 } }))
test('vượt hạn mức', () => assert.deepEqual(run(12000000, 10000000), { port: 'vuotHanMuc', writes: { conLaiSauChi: -2000000, soTienVuot: 2000000 } }))
test('hạn mức còn 0 thì mọi khoản đều vượt', () => assert.deepEqual(run(1, 0), { port: 'vuotHanMuc', writes: { conLaiSauChi: -1, soTienVuot: 1 } }))
test('không hợp lệ', () => {
  const bad = { port: 'khongHopLe', writes: { conLaiSauChi: 0, soTienVuot: 0 } }
  for (const [a, b] of [[0, 100], [-5, 100], [100, -1], [null, 100], [100, null], [1.5, 10], ['abc', 10]]) assert.deepEqual(run(a, b), bad)
})
