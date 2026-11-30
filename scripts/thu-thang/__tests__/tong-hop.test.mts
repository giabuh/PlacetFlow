// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { percentile, pathGroup, summarize, type LogEntry } from '../tong-hop.mts'

test('percentile is nearest-rank', () => {
  assert.equal(percentile([], 50), 0)
  assert.equal(percentile([5, 1, 3, 2, 4], 50), 3)
  assert.equal(percentile(Array.from({ length: 100 }, (_, i) => i + 1), 95), 95)
})

test('pathGroup collapses ids', () => {
  assert.equal(pathGroup('/tasks/12345'), '/tasks/:id')
  assert.equal(pathGroup('/requests/8f2c9a1e-1111-2222-3333-444455556666/timeline'), '/requests/:id/timeline')
  assert.equal(pathGroup('/requests'), '/requests')
})

test('summarize counts actions, lists 5xx and failures, separates skipped', () => {
  const e = (o: Partial<LogEntry>): LogEntry => ({ at: 'x', user: 'u', action: 'submit', method: 'POST', path: '/requests', status: 200, ms: 10, error: null, process: 'mua-sam', main: true, ...o })
  const md = summarize([e({}), e({ status: 502, error: 'Bad gateway', ms: 90 }), e({ status: 400, error: 'Thiếu "Số tiền"' }),
    e({ method: '', path: '', status: 0, ms: 0, error: 'bỏ qua: không có việc' })], 'T')
  assert.match(md, /\| submit \| mua-sam \| 4 \| 2 \|/)
  assert.match(md, /\| POST \/requests \| 1 \|/)
  assert.match(md, /Thiếu "Số tiền"/)
  assert.match(md, /\| bỏ qua: không có việc \| 1 \|/)
})
