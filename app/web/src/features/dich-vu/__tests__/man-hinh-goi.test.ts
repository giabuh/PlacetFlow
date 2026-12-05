// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { dvTuDiaChi, goiMoi } from '../man-hinh-goi.ts'

const g = (so: string, luc: string, quay = 'Quầy 1') => ({ so, quay, luc })

test('a screen switched on at noon does not read out the morning', () => {
  assert.deepEqual(goiMoi(null, [g('A-002', '09:02'), g('A-001', '09:00')]), [])
})

test('new calls are announced oldest first; a repeat call (a newer time) is announced again', () => {
  const truoc = [g('A-002', '09:02'), g('A-001', '09:00')]
  const sau = [g('A-001', '09:05'), g('A-003', '09:04'), g('A-002', '09:02')]
  assert.deepEqual(goiMoi(truoc, sau).map((x) => x.so), ['A-003', 'A-001'])
  assert.deepEqual(goiMoi(sau, sau), [])
})

test('the services come from the address, and nothing odd gets through', () => {
  assert.deepEqual(dvTuDiaChi('?dv=ho-tich,tu-phap'), ['ho-tich', 'tu-phap'])
  assert.deepEqual(dvTuDiaChi('?dv=ho-tich,%3Cscript%3E, ,HO'), ['ho-tich'])
  assert.deepEqual(dvTuDiaChi(''), [])
})
