// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { ackKey, browserFix, MANAGER_CODES } from '../model/fixes.ts'
import { CATALOG } from './test-catalog.ts'
import { newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import type { CanvasFix } from '../model/types.ts'

const g = newGraph({ managers: [] })
const mine = { userRoles: ['hanh-chinh'], catalogRoles: CATALOG.roles }

test('browserFix: a manager finding gets the person\'s own group, and the ops leave a valid graph', () => {
  for (const code of MANAGER_CODES) {
    const fix = browserFix({ severity: 'error', code, message: 'x' } as { code: string }, g, mine)
    assert.deepEqual(fix, { id: 'managers', label: 'Giao cho nhóm của tôi', ops: [{ op: 'setProcess', path: 'process.managers', value: ['hanh-chinh'] }] })
    assert.deepEqual(checkGraphShape(applyOps(g, fix!.ops)).findings.filter((f) => f.code.startsWith('managers')), [])
  }
})

test('browserFix: none when the server made one, for another code, or when the person holds no group', () => {
  assert.equal(browserFix({ code: 'managers-empty', fix: { id: 'a' } as CanvasFix }, g, mine), null)
  assert.equal(browserFix({ code: 'no-end' }, g, mine), null)
  assert.equal(browserFix({ code: 'managers-empty' }, g, { userRoles: [], catalogRoles: CATALOG.roles }), null)
})

test('ackKey joins code, block and variable', () => {
  assert.equal(ackKey({ code: 'not-found-unhandled', node: 'rule1', var: 'cb_found' }), 'not-found-unhandled|rule1|cb_found')
  assert.equal(ackKey({ code: 'x' }), 'x||')
})
