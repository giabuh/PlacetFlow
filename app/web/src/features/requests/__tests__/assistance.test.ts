// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { keepValues } from '../assistance.ts'
import { apiError } from '../../../core/api-error.ts'

const f = (id, type = 'string', name = id) => ({ id, type, name })

test('a new version keeps values whose item still exists with the same type, and names what it dropped', () => {
  const { values, dropped } = keepValues({ a: 'x', b: '5', c: 'y', stray: 'z' }, [f('a'), f('b', 'long', 'Số'), f('c', 'string', 'Ghi chú')], [f('a'), f('b', 'string')])
  assert.deepEqual(values, { a: 'x' })
  assert.deepEqual(dropped, ['Số', 'Ghi chú'])
})

test('an item left empty is not reported as dropped', () => {
  assert.deepEqual(keepValues({ a: '' }, [f('a')], []).dropped, [])
})

test('an API error keeps the message, the status and the body', () => {
  const e = apiError(409, { message: 'Có bản mới', version: 7 })
  assert.deepEqual([e.message, e.status, e.body.version], ['Có bản mới', 409, 7])
  assert.equal(apiError(500, null).message, 'Lỗi 500')
})
