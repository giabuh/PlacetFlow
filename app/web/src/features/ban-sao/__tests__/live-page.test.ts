// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { pulseKeys, count, newCounters, tickerText, pushLine, throttle } from '../live-page.ts'

const known = new Set(['Process:mua-sam', 'Step:mua-sam:tpReview'])
const labels = new Map([['Process:mua-sam', 'Đề nghị mua sắm'], ['Step:mua-sam:tpReview', 'Trưởng phòng duyệt']])

test('pulse keys: process and step, unknown ignored', () => {
  assert.deepEqual(pulseKeys({ loai: 'gui', quyTrinh: 'mua-sam' }, known), ['Process:mua-sam'])
  assert.deepEqual(pulseKeys({ loai: 'quyet-dinh', quyTrinh: 'mua-sam', buoc: 'tpReview' }, known), ['Process:mua-sam', 'Step:mua-sam:tpReview'])
  assert.deepEqual(pulseKeys({ loai: 'quyet-dinh', quyTrinh: 'lạ', buoc: 'x' }, known), [])
  assert.deepEqual(pulseKeys({ loai: 'dong-bo' }, known), [])
})

test('counters and ticker lines', () => {
  let c = newCounters()
  for (const e of [{ loai: 'gui' }, { loai: 'quyet-dinh', ketQua: 'duyet' }, { loai: 'quyet-dinh', ketQua: 'tu-choi' }, { loai: 'quyet-dinh', ketQua: 'bo-sung' }, { loai: 'quyet-dinh' }, { loai: 'dong-bo' }]) c = count(c, e)
  assert.deepEqual(c, { gui: 1, duyet: 1, tuChoi: 1, boSung: 1 })
  assert.match(tickerText({ loai: 'gui', quyTrinh: 'mua-sam' }, labels)!, /^Có .+ mới: Đề nghị mua sắm$/)
  assert.equal(tickerText({ loai: 'quyet-dinh', quyTrinh: 'mua-sam', buoc: 'tpReview', ketQua: 'duyet' }, labels), 'Đề nghị mua sắm · Trưởng phòng duyệt: Duyệt')
  assert.equal(tickerText({ loai: 'quyet-dinh', quyTrinh: 'x', buoc: 'y' }, labels), 'Một quyết định: Đã xử lý')
  assert.equal(tickerText({ loai: 'quyet-dinh', quyTrinh: 'mua-sam', buoc: 'lạ', ketQua: 'tu-choi' }, labels), 'Đề nghị mua sắm: Từ chối')
  assert.match(tickerText({ loai: 'gui', quyTrinh: 'x' }, labels)!, /^Có .+ mới$/)
  assert.equal(tickerText({ loai: 'dong-bo' }, labels), 'Đồ thị vừa cập nhật')
  assert.equal(tickerText({ loai: 'chao' }, labels), null)
})

test('ticker keeps the newest 8', () => {
  let l: string[] = []
  for (let i = 0; i < 12; i++) l = pushLine(l, `l${i}`)
  assert.equal(l.length, 8)
  assert.equal(l[0], 'l11')
})

test('throttle: first at once, a burst inside the gap becomes one trailing run', () => {
  let time = 10000
  const timers: Array<[() => void, number]> = []
  let runs = 0
  const go = throttle(() => runs++, 2000, () => time, (fn, ms) => timers.push([fn, ms]))
  go(); go(); go()
  assert.equal(runs, 1)
  assert.equal(timers.length, 1)
  assert.equal(timers[0][1], 2000)
  time += 2000; timers[0][0]()
  assert.equal(runs, 2)
  time += 5000; go()
  assert.equal(runs, 3)
  time += 100; go(); go.cancel(); time += 5000; timers.at(-1)![0]()
  assert.equal(runs, 3) // cancelled: the trailing run never fires
})
