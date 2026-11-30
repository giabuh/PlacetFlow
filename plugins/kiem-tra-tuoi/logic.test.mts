// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { handle } from './logic.mts'
const NOW = new Date('2026-11-26T10:00:00+07:00')

const run = (ngaySinh: unknown, tuoiToiThieu: unknown = 18, now = NOW) => handle({ config: { tuoiToiThieu }, inputs: { ngaySinh } }, now)
const bad = { port: 'khongHopLe', writes: { tuoi: 0 } }

test('đúng sinh nhật hôm nay', () => assert.deepEqual(run('2000-11-26'), { port: 'duTuoi', writes: { tuoi: 26 } }))
test('mai mới sinh nhật', () => assert.equal(run('2000-11-27').writes.tuoi, 25))
test('đã qua sinh nhật', () => assert.equal(run('2000-01-01').writes.tuoi, 26))
test('đủ 18 tuổi hôm nay', () => assert.deepEqual(run('2008-11-26'), { port: 'duTuoi', writes: { tuoi: 18 } }))
test('thiếu một ngày', () => assert.deepEqual(run('2008-11-27'), { port: 'chuaDuTuoi', writes: { tuoi: 17 } }))
test('sinh hôm nay', () => assert.deepEqual(run('2026-11-26', 0), { port: 'duTuoi', writes: { tuoi: 0 } }))
test('sinh ngày 29/2', () => {
  const at = (s: string) => new Date(s + 'T12:00:00+07:00')
  assert.equal(run('2000-02-29', 18, at('2027-02-28')).writes.tuoi, 26)
  assert.equal(run('2000-02-29', 18, at('2027-03-01')).writes.tuoi, 27)
  assert.equal(run('2000-02-29', 18, at('2028-02-29')).writes.tuoi, 28)
})
test('ngày sinh ở tương lai và đầu vào sai', () => {
  for (const s of ['2026-11-27', '2026-02-30', 'abc', '', null]) assert.deepEqual(run(s), bad)
  assert.deepEqual(run('2000-01-01', -1), bad)
  assert.deepEqual(run('2000-01-01', 'x'), bad)
})
