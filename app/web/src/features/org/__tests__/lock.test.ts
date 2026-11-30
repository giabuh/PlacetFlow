// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dangDuyet, lockWarning } from '../lock.ts'

test('only the DANG_DUYET conflict is a warning', () => {
  assert.deepEqual(dangDuyet({ status: 409, body: { code: 'DANG_DUYET', units: [{ id: 'a', name: 'A' }], openTasks: 3 } }), { units: [{ id: 'a', name: 'A' }], openTasks: 3, more: false })
  assert.equal(dangDuyet({ status: 409, body: { message: 'x' } }), null)
  assert.equal(dangDuyet({ status: 400, body: { code: 'DANG_DUYET' } }), null)
  assert.equal(dangDuyet(null), null)
})

test('the warning names units and tasks, or says the count failed', () => {
  const units = [{ id: 'a', name: 'Phòng A' }, { id: 'b', name: 'Phòng B' }]
  const full = lockWarning({ units, openTasks: 81 }, 'tp.muahang')
  assert.match(full, /là người duyệt của đơn vị Phòng A, Phòng B và còn 81 việc đang chờ/)
  assert.match(lockWarning({ units: [], openTasks: 2 }, 'x'), /^x còn 2 việc đang chờ\./)
  assert.match(lockWarning({ units, openTasks: null }, 'x'), /chưa đếm được số việc/)
  assert.match(lockWarning({ units: [], openTasks: 100, more: true }, 'x'), /còn hơn 100 việc đang chờ/)
})
