// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { theoGoiY } from '../theo-goi-y.ts'
import { theoGoiY as server } from '../../../../../server/tro-ly/goi-y.ts'

test('the screen counts "followed" exactly as the server does', () => {
  for (const muc of ['ok', 'luu-y', 'chan', 'chua-kiem-tra', undefined]) {
    for (const d of ['duyet', 'bo-sung', 'tu-choi']) assert.equal(theoGoiY(muc, d), server(muc, d), `${muc} ${d}`)
  }
})
