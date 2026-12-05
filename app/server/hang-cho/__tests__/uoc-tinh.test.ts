// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createLichSu, uocTinhPhut } from '../uoc-tinh.ts'

const NOW = Date.parse('2026-12-07T02:00:00Z')
const done = (minutesAgo: number, tookMinutes: number, nguoi = 'a') => ({ nhan: NOW - (minutesAgo + tookMinutes) * 60_000, xong: NOW - minutesAgo * 60_000, nguoi })

test('no estimate until three people were served today, and none for the person who is next', () => {
  assert.equal(uocTinhPhut(4, [done(1, 6), done(9, 6)], ['a'], NOW), undefined)
  assert.equal(uocTinhPhut(0, [done(1, 6), done(9, 6), done(20, 6)], ['a'], NOW), undefined)
})

test('people ahead times the mean service time, divided by the counters at work, rounded up to five minutes', () => {
  const three = [done(1, 6), done(9, 6), done(20, 6)]
  assert.equal(uocTinhPhut(4, three, ['a'], NOW), 25)            // 4 x 6 = 24
  assert.equal(uocTinhPhut(4, three, ['a', 'b'], NOW), 15)       // 24 / 2 = 12
  assert.equal(uocTinhPhut(1, three, [], NOW), 10)               // nobody is calling, but "a" finished a minute ago: one counter
  assert.equal(uocTinhPhut(1, [done(30, 6), done(40, 6), done(50, 6)], [], NOW), 10, 'no counter in the last 15 minutes still counts as one')
  assert.equal(uocTinhPhut(6, [done(1, 4, 'a'), done(2, 8, 'b'), done(3, 6, 'c')], ['a'], NOW), 15)   // 6 x 6 / 3 counters = 12
})

test('the history of the day is asked with a date Flowable accepts (no fractions of a second) and keeps only served tasks', async () => {
  const urls: string[] = []
  const gw = async (_t: string, path: string) => {
    urls.push(path)
    return { data: [
      { claimTime: '2026-12-07T01:00:00.000Z', endTime: '2026-12-07T01:05:00.000Z', assignee: 'a', deleteReason: null },
      { claimTime: '2026-12-07T01:10:00.000Z', endTime: '2026-12-07T01:11:00.000Z', assignee: 'b', deleteReason: 'vang' },
    ] }
  }
  const rows = await createLichSu({ gw, bffToken: async () => 'svc', now: () => NOW }).cua('ho-tich', 'quay1')
  const q = new URLSearchParams(urls[0].split('?')[1])
  assert.equal(q.get('taskCompletedAfter'), '2026-12-06T17:00:00Z')
  assert.equal(q.get('sort'), 'endTime')
  assert.deepEqual(rows, [{ nhan: Date.parse('2026-12-07T01:00:00Z'), xong: Date.parse('2026-12-07T01:05:00Z'), nguoi: 'a' }])
})
