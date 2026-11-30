// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('model/output-values.js is a byte-identical, import-free copy of server/canvas/output-values.ts', () => {
  const web = readFileSync(new URL('../model/output-values.ts', import.meta.url), 'utf8')
  const server = readFileSync(new URL('../../../../../server/canvas/output-values.ts', import.meta.url), 'utf8')
  assert.equal(web, server)
  assert.ok(!/^\s*import\s/m.test(web))
})
