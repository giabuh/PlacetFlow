// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canStart } from '../catalog.ts'

test('canStart: open process, matching group, no matching group', () => {
  assert.equal(canStart([], ['sinh-vien']), true)
  assert.equal(canStart([{ type: 'candidate', group: 'ctsv' }], ['ctsv']), true)
  assert.equal(canStart([{ type: 'candidate', group: 'ctsv' }], ['sinh-vien']), false)
})
