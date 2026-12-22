// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import test from 'node:test'
import { imported } from '../application.ts'
import { migrationPreview } from '../migration.ts'
import { example } from '../manifest.ts'

test('mapping preserves task identity through layout changes and blocks role, field and step changes', () => {
  const before = imported(example())
  const step = before.graph.nodes.find(n => n.id === 'placement')
  assert.ok(step?.kind === 'staff')
  step.props.groups = ['teachers']
  const after = structuredClone(before)
  after.page.heading = 'Nhận lớp'
  after.page.order.reverse()
  const compare = () => migrationPreview(before,after,['placement','placement'])
  assert.equal(compare().blocked,false)
  assert.equal(compare().rows[0].count,2)
  assert.equal(compare().rows[0].target,'Nhận lớp')
  assert.equal(migrationPreview(before,after,['other']).blocked,true)
  const order = after.page.order
  order.pop()
  assert.equal(compare().blocked,true)
  after.page.order = [...before.page.order]
  step.props.groups = ['other']
  assert.match(compare().rows[0].reason ?? '',/nhóm/)
  assert.deepEqual(migrationPreview(before,after,[]),{total:0,blocked:false,rows:[]})
})
