// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { futureRoles } from '../future-roles.ts'
import type { ParsedPack } from '../types.ts'

const pack = (p: Partial<ParsedPack>): ParsedPack => ({ org: null, units: [], people: [], budgets: [], sources: [], plugins: [], roles: [], description: '', packages: [], problems: [], warnings: [], ...p })
const unit = (ma: string, ten: string, truong = 'x') => ({ line: 1, ma, ten, truong })
const none = { roles: [], units: [] }

test('pack roles not yet present come back with their code, a role already there is left out', () => {
  const p = pack({ roles: [{ ma: 'quay-1', ten: 'Quầy 1' }, { ma: 'quay-2', ten: 'Quầy 2' }] })
  assert.deepEqual(futureRoles(p, { roles: ['quay-2'], units: [] }), [{ ma: 'quay-1', ten: 'Quầy 1', phong_ban: '' }])
})

test('a new unit with a head predicts its head group, a unit without one predicts nothing', () => {
  const p = pack({ units: [unit('kho', 'Kho hàng'), unit('ban-gd', 'Ban Giám đốc', '')] })
  assert.deepEqual(futureRoles(p, none), [{ ma: 'truong-kho', ten: 'Trưởng Kho hàng', phong_ban: 'Kho hàng' }])
})

test('an existing unit keeps its head group; one without a head group gets one predicted', () => {
  const p = pack({ units: [unit('abc', 'ABC'), unit('def', 'DEF')] })
  assert.deepEqual(futureRoles(p, { roles: [], units: [{ ma_dv: 'abc', nhom_truong: 'truong-abc-2' }, { ma_dv: 'def', nhom_truong: null }] }), [{ ma: 'truong-def', ten: 'Trưởng DEF', phong_ban: 'DEF' }])
})

test('codes that collide get -2 in file order, and a code already in the system is skipped', () => {
  const p = pack({ units: [unit('X', 'Một'), unit('x', 'Hai'), unit('y', 'Ba')] })
  assert.deepEqual(futureRoles(p, { roles: ['truong-y'], units: [] }).map((r) => r.ma), ['truong-x', 'truong-x-2', 'truong-y-2'])
})
