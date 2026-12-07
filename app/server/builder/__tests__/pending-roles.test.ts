// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readPendingRoles } from '../pending-roles.ts'

const ok = { ma: 'truong-kho', ten: 'Trưởng Kho', phong_ban: 'Kho' }
test('absent is empty; a valid list passes through with duplicates by ma dropped', () => {
  assert.deepEqual(readPendingRoles(undefined), [])
  assert.deepEqual(readPendingRoles(null), [])
  assert.deepEqual(readPendingRoles([ok, { ma: 'ke-toan', ten: 'Kế toán' }, { ...ok, ten: 'Khác' }]), [ok, { ma: 'ke-toan', ten: 'Kế toán' }])
})
test('anything else is a 400', () => {
  const bad: unknown[] = ['x', {}, [{ ma: 'admin', ten: 'A' }], [{ ma: 'Bad Code', ten: 'A' }], Array.from({ length: 201 }, (_, i) => ({ ma: `g${i}`, ten: 'G' })),
    [{ ma: 'g', ten: 'a\u0007b' }], [{ ma: 'g', ten: '' }], [{ ma: 'g', ten: 'x'.repeat(101) }], [{ ma: 'g', ten: 'G', phong_ban: 'x'.repeat(81) }], [{ ma: 'g', ten: 'G', phong_ban: 3 }], [null]]
  for (const b of bad) assert.throws(() => readPendingRoles(b), (e: { status?: number }) => e.status === 400, JSON.stringify(b).slice(0, 40))
})
