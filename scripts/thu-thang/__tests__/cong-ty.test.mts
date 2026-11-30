// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildCompany, nhanVienCsv, donViCsv, CAN_BO_COLUMNS, DON_VI_COLUMNS } from '../cong-ty.mts'

const c = buildCompany(2411)

test('60 people in 6 units with the roles of the spec', () => {
  assert.equal(c.units.length, 6)
  assert.equal(c.people.length, 60)
  const n = (r: string) => c.people.filter((p) => p.role === r).length
  assert.deepEqual([n('giam-doc'), n('truong-phong'), n('ke-toan'), n('nhan-su'), n('thu-kho'), n('it'), n('nhan-vien')], [1, 6, 3, 2, 2, 1, 45])
  const units = new Set(c.units.map((u) => u.ma_dv))
  for (const p of c.people) assert.ok(units.has(p.unit))
})

test('usernames are unique ASCII and the company is deterministic', () => {
  const names = c.people.map((p) => p.username)
  assert.equal(new Set(names).size, names.length)
  for (const u of names) assert.match(u, /^[a-z0-9.]+$/)
  assert.deepEqual(buildCompany(2411), c)
  assert.notDeepEqual(buildCompany(1).people.map((p) => p.hoTen), c.people.map((p) => p.hoTen))
})

test('every person has a manager who exists, except the director', () => {
  const names = new Set(c.people.map((p) => p.username))
  for (const p of c.people) assert.ok(p.role === 'giam-doc' ? p.manager === null : names.has(p.manager!), p.username)
})

test('CSV columns are the ones import-csv.sh takes (documented table of DEPLOY_FOR_ORGANIZATION.md)', () => {
  const doc = readFileSync(new URL('../../../docs/guides/DEPLOY_FOR_ORGANIZATION.md', import.meta.url), 'utf8')
  const row = (view: string) => doc.split('\n').find((l) => l.startsWith(`| \`${view}\``))!.split('|')[3]
  for (const col of CAN_BO_COLUMNS) assert.ok(row('ns_can_bo').includes(`\`${col}\``), col)
  for (const col of DON_VI_COLUMNS) assert.ok(row('ns_don_vi').includes(`\`${col}\``), col)
  const lines = nhanVienCsv(c).trim().split('\n')
  assert.equal(lines[0], CAN_BO_COLUMNS.join(','))
  assert.equal(lines.length, 61)
  assert.equal(donViCsv(c).trim().split('\n').length, 7)
})
