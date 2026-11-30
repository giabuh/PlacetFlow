// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gon } from '../gon.ts'

test('gon formats short money like the server: tỷ, tr, nghìn and negative amounts', () => {
  assert.equal(gon(9_900_000), '9,9 tr')
  assert.equal(gon(80_000_000), '80 tr')
  assert.equal(gon(1_135_600_186), '1,1 tỷ')
  assert.equal(gon(850_000), '850 nghìn')
  assert.equal(gon(-5_000_000), '-5 tr')
})
