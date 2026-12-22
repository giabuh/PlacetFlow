// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { workbench, type WorkItem } from '../workbench.ts'
import { routeOf, parseRoute } from '../../../core/router.ts'

const item = (key: string, id: string) => ({ id, processKey: key, process: key, mode: 'review' }) as WorkItem
const assigned = [item('Mua', 'a'), item('Kho', 'b'), item('Kho', 'c'), item('Đào tạo', 'd')]
test('a dashboard references two independent workflows without duplicating or expanding its selection', () => {
  const selected = workbench(assigned, { mot: 'Kho', hai: 'Mua', kieu: 'dialog' })
  assert.deepEqual(selected.groups.map(g => g.items.map(r => r.id)), [['b','c'],['a']])
  assert.equal(selected.mode, 'dialog')
  assert.equal(workbench(assigned, { mot: 'Kho', hai: 'Kho' }).groups.length, 1)
  assert.equal(workbench(assigned, { mot: 'Kho' }).groups.length, 1)
  assert.equal(workbench(assigned, {}).groups.length, 3)
  assert.deepEqual(workbench(assigned, { hai: 'Mua' }).groups.map(g => g.key), ['Mua'])
  assert.deepEqual(workbench(assigned, { mot: 'Kho', viec: 'a' }).groups.flatMap(g => g.items.map(r => r.id)), ['b', 'c'])
})
test('stale links do not display another workflow and scheduled-only activity creates no human page', () => {
  const query = { mot: 'Mua', hai: 'Đào tạo', kieu: 'page', viec: 'a' }
  assert.deepEqual(parseRoute(routeOf('workbench', {}, query)).query, query)
  const revoked = workbench([item('Kho','b')], query)
  assert.ok(revoked.groups.every(group => group.items.length === 0))
  assert.equal(workbench([], {}).groups.length, 0)
  assert.equal(workbench(assigned, { kieu: 'other' }).mode, 'page')
})
test('the default opens focused work and keeps unkeyed assignments out of scoped workflows', () => {
  const rows = [...assigned, item('', 'legacy')]
  assert.equal(workbench(rows, {}).mode, 'page')
  assert.equal(workbench(rows, { kieu: 'panel' }).mode, 'panel')
  assert.equal(workbench(rows, {}).groups.flatMap(g => g.items).length, rows.length)
  assert.deepEqual(workbench(rows, { mot: 'Kho' }).groups.flatMap(g => g.items.map(r => r.id)), ['b', 'c'])
})
