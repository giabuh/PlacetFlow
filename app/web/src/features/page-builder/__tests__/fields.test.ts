// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { FlowField } from '../../../../../server/studio/app.ts'
import type { FieldRule } from '../../../../../server/studio/workspace.ts'
import { fieldRows, hideField, moveField, relabelField } from '../fields.ts'

const offered: FlowField[] = ['ma', 'ten', 'so', 'ngay'].map((id) => ({ id, name: id.toUpperCase(), type: 'string', required: id === 'ma' }))
const ids = (rule?: FieldRule) => fieldRows(offered, rule).map((r) => r.id + (r.hidden ? '-' : ''))

test('without a rule every field follows the workflow', () => {
  assert.deepEqual(fieldRows(offered).map((r) => [r.id, r.name, r.follows]), [['ma', 'MA', true], ['ten', 'TEN', true], ['so', 'SO', true], ['ngay', 'NGAY', true]])
})

test('moving a field pins only what the move needs, so the rest keeps the order of the workflow', () => {
  assert.deepEqual(moveField(offered, undefined, 'so', 0), { order: ['so'] })
  assert.deepEqual(moveField(offered, undefined, 'ma', 1), { order: ['ten'] })
  assert.deepEqual(ids(moveField(offered, { order: ['so'] }, 'ngay', 1)), ['so', 'ngay', 'ma', 'ten'])
  assert.deepEqual(fieldRows(offered, { order: ['so'] }).map((r) => r.follows), [false, true, true, true])
})

test('moving a field back to its place in the workflow leaves no rule behind', () => {
  assert.equal(moveField(offered, { order: ['so'] }, 'so', 2), undefined)
})

test('a hidden field stays in the list so it can come back', () => {
  const hidden = hideField({ labels: { ten: 'Tên hàng' } }, 'ten', true)
  assert.deepEqual(hidden, { labels: { ten: 'Tên hàng' }, hide: ['ten'] })
  assert.deepEqual(ids(hidden), ['ma', 'ten-', 'so', 'ngay'])
  assert.deepEqual(hideField(hidden, 'ten', false), { labels: { ten: 'Tên hàng' } })
  assert.equal(hideField({ hide: ['ten'] }, 'ten', false), undefined)
})

test('a field can have its own label here; an empty label returns to the name in the workflow', () => {
  const rule = relabelField(undefined, 'ten', ' Tên hàng ')
  assert.deepEqual(rule, { labels: { ten: 'Tên hàng' } })
  assert.deepEqual(fieldRows(offered, rule)[1], { id: 'ten', name: 'TEN', label: 'Tên hàng', required: false, hidden: false, follows: false })
  assert.equal(relabelField(rule, 'ten', ' '), undefined)
})
