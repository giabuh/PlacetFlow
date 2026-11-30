// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'
const NOW = new Date('2026-11-26T10:00:00+07:00')

const run = (hanChot: unknown, soNgayCanhBao: unknown = 3, now = NOW) => handle({ config: { soNgayCanhBao }, inputs: { hanChot } }, now)
const bad = { port: 'khongHopLe', writes: { soNgayConLai: 0 } }

test('hôm nay là hạn', () => assert.deepEqual(run('2026-11-26'), { port: 'sapDenHan', writes: { soNgayConLai: 0 } }))
test('đúng ngưỡng cảnh báo', () => assert.deepEqual(run('2026-11-29'), { port: 'sapDenHan', writes: { soNgayConLai: 3 } }))
test('còn hạn', () => assert.deepEqual(run('2026-11-30'), { port: 'conHan', writes: { soNgayConLai: 4 } }))
test('quá hạn', () => assert.deepEqual(run('2026-11-25'), { port: 'quaHan', writes: { soNgayConLai: -1 } }))
test('cảnh báo 0 ngày', () => { assert.equal(run('2026-11-26', 0).port, 'sapDenHan'); assert.equal(run('2026-11-27', 0).port, 'conHan') })
test('qua năm', () => assert.equal(run('2027-01-01', 3).writes.soNgayConLai, 36))
test('hôm nay theo giờ Việt Nam', () => {
  // 18:00 UTC on 25/11 is already 26/11 in Vietnam.
  assert.equal(run('2026-11-26', 3, new Date('2026-11-25T18:00:00Z')).writes.soNgayConLai, 0)
  assert.equal(run('2026-11-26', 3, new Date('2026-11-25T16:59:00Z')).writes.soNgayConLai, 1)
})
test('không hợp lệ', () => {
  for (const h of ['2026-02-30', 'xyz', '', null, '26/11/2026']) assert.deepEqual(run(h), bad)
  assert.deepEqual(run('2026-11-30', -1), bad)
  assert.deepEqual(run('2026-11-30', null), bad)
  assert.deepEqual(handle({ inputs: { hanChot: '2026-11-30' } }, NOW), bad)
})
