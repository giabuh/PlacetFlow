// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pathsOf } from '../duong-di.ts'
import type { PathsResult } from '../types.ts'

const steps = [{ id: 'a', ten: 'Buoc A' }, { id: 'b', ten: 'Buoc B' }]
const T = (h: number, m = 0) => `2026-11-06T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.000+07:00`
const row = (i: string, activityId: string, activityType: string, s: string, e: string | null) => ({ processInstanceId: i, activityId, activityType, startTime: s, endTime: e })
const edge = (r: PathsResult, t: string, d: string) => r.canh.find((c) => c.tu === t && c.den === d)!

test('designed vs taken edges, never-taken, finished count', () => {
  const r = pathsOf({
    activities: [
      row('1', 'a', 'userTask', T(9), T(10)), row('1', 'b', 'userTask', T(10), T(12)), row('1', 'end', 'endEvent', T(12), T(12)),
      row('2', 'a', 'userTask', T(9), T(11)), row('2', 'end', 'endEvent', T(11), T(11)),
    ],
    steps, designed: [['bat-dau', 'a'], ['a', 'b'], ['b', 'ket-thuc']],
  })
  assert.equal(r.soHoSo, 2); assert.equal(r.soXong, 2)
  assert.equal(edge(r, 'bat-dau', 'a').so, 2)
  assert.equal(edge(r, 'bat-dau', 'a').thietKe, true)
  assert.equal(edge(r, 'bat-dau', 'a').tuTen, 'Bắt đầu')
  assert.equal(edge(r, 'a', 'ket-thuc').thietKe, false)
  assert.equal(edge(r, 'a', 'ket-thuc').denTen, 'Kết thúc')
  assert.deepEqual(r.canh.map((c) => c.so), [2, 1, 1, 1])
  assert.deepEqual(r.chuaDi, [])
  assert.equal(r.thoiGian.find((t) => t.buoc === 'a')!.gioTrungBinh, 1.5)
})

test('chuaDi lists unvisited designed edges in order', () => {
  const r = pathsOf({ now: Date.parse(T(12, 30)), activities: [row('1', 'a', 'userTask', T(9), null)], steps, designed: [['bat-dau', 'a'], ['a', 'b'], ['b', 'ket-thuc']] })
  assert.equal(r.soXong, 0)
  assert.deepEqual(r.chuaDi.map((c) => [c.tu, c.den]), [['a', 'b'], ['b', 'ket-thuc']])
  assert.deepEqual(r.thoiGian, [{ buoc: 'a', ten: 'Buoc A', so: 0, gioTrungBinh: null, dangCho: 1, choLauNhat: 3 }], 'one that waits is told, without an average')
})

test('loop: a step entered twice counts a pair and lapLai', () => {
  const r = pathsOf({
    activities: [
      row('1', 'a', 'userTask', T(9), T(10)), row('1', 'b', 'userTask', T(10), T(11)), row('1', 'a', 'userTask', T(11), T(12)),
      row('2', 'a', 'userTask', T(9), T(10)), row('2', 'a', 'userTask', T(10), T(11)),
      row('3', 'a', 'userTask', T(9), T(10)),
    ],
    steps, designed: [],
  })
  assert.equal(edge(r, 'b', 'a').so, 1)
  assert.equal(edge(r, 'a', 'a').so, 1)
  assert.deepEqual(r.lapLai, [{ buoc: 'a', ten: 'Buoc A', soHoSo: 2 }])
})

test('equal start times order by end time, open last, then id', () => {
  const r = pathsOf({
    activities: [
      row('1', 'b', 'userTask', T(9), null), row('1', 'a', 'userTask', T(9), T(9, 30)),
      row('2', 'b', 'userTask', T(9), T(9, 30)), row('2', 'a', 'userTask', T(9), T(9, 30)),
    ],
    steps, designed: [],
  })
  assert.equal(edge(r, 'a', 'b').so, 2)
})

test('ignored rows and unknown step ids', () => {
  const r = pathsOf({
    activities: [
      row('1', 'x', 'userTask', T(9), T(10)), row('1', 's', 'serviceTask', T(10), T(10)), row('1', 'f', 'sequenceFlow', T(10), T(10)),
      { activityId: 'a', activityType: 'userTask', startTime: T(9) }, { processInstanceId: '9', activityType: 'userTask', startTime: T(9) },
    ],
    steps, designed: [],
  })
  assert.equal(r.soHoSo, 1)
  assert.equal(edge(r, 'bat-dau', 'x').denTen, 'x')
  assert.deepEqual(r.thoiGian, [{ buoc: 'x', ten: 'x', so: 1, gioTrungBinh: 1, dangCho: 0, choLauNhat: null }])
})

test('mean hours one decimal, ordered by steps', () => {
  const r = pathsOf({
    activities: [row('1', 'b', 'userTask', T(9), T(9, 20)), row('2', 'b', 'userTask', T(9), T(9, 40)), row('3', 'a', 'userTask', T(9), T(10))],
    steps, designed: [],
  })
  assert.deepEqual(r.thoiGian.map((t) => [t.buoc, t.so, t.gioTrungBinh]), [['a', 1, 1], ['b', 2, 0.5]])
})

test('every case is counted once: finished, open, taken back or cancelled', () => {
  const r = pathsOf({
    activities: [
      row('1', 'a', 'userTask', T(9), T(10)), row('1', 'end', 'endEvent', T(10), T(10)),
      row('2', 'a', 'userTask', T(9), null), row('3', 'a', 'userTask', T(9), T(10)), row('4', 'a', 'userTask', T(9), T(10)),
    ],
    steps, designed: [],
    cases: [{ id: '1', endTime: T(10), endActivityId: 'end' }, { id: '2' }, { id: '3', endTime: T(10), deleteReason: 'rut-lai' }, { id: '4', endTime: T(10), deleteReason: 'khac' }],
  })
  assert.deepEqual([r.soHoSo, r.soXong, r.dangMo, r.daRut, r.daHuy], [4, 1, 1, 1, 1])
})

test('empty activities', () => {
  const r = pathsOf({ activities: [], steps, designed: [['bat-dau', 'a']] })
  assert.equal(r.soHoSo, 0); assert.deepEqual(r.canh, []); assert.equal(r.chuaDi.length, 1)
})

test('start time orders before end time (shuffled input)', () => {
  const r = pathsOf({ activities: [row('1', 'b', 'userTask', T(10), T(11)), row('1', 'a', 'userTask', T(9), T(12))], steps, designed: [] })
  assert.deepEqual(r.canh.map((c) => [c.tu, c.den]).sort(), [['a', 'b'], ['bat-dau', 'a']])
})

test('open row sorts after a finished one at the same start time', () => {
  const r = pathsOf({ activities: [row('1', 'a', 'userTask', T(9), null), row('1', 'b', 'userTask', T(9), T(9, 30))], steps, designed: [] })
  assert.deepEqual(r.canh.map((c) => [c.tu, c.den]).sort(), [['b', 'a'], ['bat-dau', 'b']])
})

test('ties on count order by tu then den; lapLai by soHoSo; unknown ids last in thoiGian', () => {
  const r = pathsOf({
    activities: [
      row('1', 'b', 'userTask', T(9), T(10)), row('2', 'a', 'userTask', T(9), T(10)), row('2', 'a', 'userTask', T(10), T(11)),
      row('3', 'z', 'userTask', T(9), T(10)), row('4', 'a', 'userTask', T(9), 'junk'),
    ],
    steps, designed: [['a', 'b'], ['a', 'b']],
  })
  assert.deepEqual(r.canh.map((c) => c.tu + '>' + c.den), ['bat-dau>a', 'a>a', 'bat-dau>b', 'bat-dau>z'])
  assert.deepEqual(r.thoiGian.map((t) => t.buoc), ['a', 'b', 'z'])
  assert.equal(r.thoiGian[0].gioTrungBinh, 1)
  assert.equal(r.chuaDi.length, 1)
})
