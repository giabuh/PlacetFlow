// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { eventText, moreText, throttle, tilesOf, TILES } from '../live-page.ts'

test('an event reads as a new request or as its result and step', () => {
  assert.equal(eventText({ buoc: null, ketQua: null }), 'Đề nghị mới')
  assert.equal(eventText({ buoc: 'Trưởng phòng duyệt', ketQua: 'duyet' }), 'Duyệt · Trưởng phòng duyệt')
  assert.equal(eventText({ buoc: null, ketQua: 'bo-sung' }), 'Yêu cầu bổ sung')
  assert.equal(eventText({ buoc: null, ketQua: 'lạ' }), 'Đã xử lý')
})

test('the busiest applications get a tile, the others are counted', () => {
  const app = (i: number, dangChay: number, xong = 0) => ({ key: `k${i}`, name: `App ${i}`, dangChay, xong })
  const { shown, more } = tilesOf([...Array.from({ length: TILES }, (_, i) => app(i, 0)), app(20, 5), app(21, 0, 3)])
  assert.deepEqual([shown.length, shown[0]!.key, shown[1]!.key, more], [TILES, 'k20', 'k21', 2])
  assert.equal(moreText(2), 'và 2 ứng dụng khác, ít hồ sơ hơn')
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
