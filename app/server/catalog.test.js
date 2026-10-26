// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canStart } from './catalog.js'

test('canStart: open process, matching group, no matching group', () => {
  assert.equal(canStart([], ['sinh-vien']), true)
  assert.equal(canStart([{ type: 'candidate', group: 'nhan-vien' }], ['nhan-vien']), true)
  assert.equal(canStart([{ type: 'candidate', group: 'nhan-vien' }], ['sinh-vien']), false)
})
