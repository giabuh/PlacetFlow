// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toVariables, HttpError } from './forms.js'

const props = [
  { id: 'title', name: 'Nội dung', type: 'string', writable: true, required: true },
  { id: 'quantity', name: 'Số lượng', type: 'long', writable: true, required: true },
  { id: 'decision', name: 'Quyết định', type: 'enum', writable: true, enumValues: [{ id: 'duyet' }] },
  { id: 'aiReview', name: 'AI', type: 'string', writable: false },
]

test('types values from the form definition and drops read-only fields', () => {
  const vars = toVariables(props, { title: ' Laptop ', quantity: '2', decision: 'duyet', aiReview: 'hack' })
  assert.deepEqual(vars, [
    { name: 'title', type: 'string', value: 'Laptop' },
    { name: 'quantity', type: 'long', value: 2 },
    { name: 'decision', type: 'string', value: 'duyet' },
  ])
})

test('rejects missing, non-integer and unknown enum values', () => {
  assert.throws(() => toVariables(props, { quantity: 1 }), HttpError)
  assert.throws(() => toVariables(props, { title: 'a', quantity: '1.5' }), /số nguyên/)
  assert.throws(() => toVariables(props, { title: 'a', quantity: 1, decision: 'tu-duyet' }), /không hợp lệ/)
})
