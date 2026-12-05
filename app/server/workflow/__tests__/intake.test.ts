// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { intake, intakeOrThrow, identityHash } from '../intake.ts'
import type { PersonalMap } from '../cong-khai.ts'

const SECRET = 'khoa-thu'
const NOW = new Date('2026-12-05T03:00:00Z')
const P: PersonalMap = { cccd: { mode: 'hash', kind: 'cccd', identity: true }, hoTen: { mode: 'mask' } }
const run = (values: Record<string, unknown>, personal = P, now = NOW) => intake(personal, values, { processKey: 'ho-tich', secret: SECRET, now })
const varOf = (r: ReturnType<typeof run>, name: string) => r.extra.find((v) => v.name === name)?.value

test('a CCCD is checked, hashed, masked and gives birth year, age and gender', () => {
  const r = run({ cccd: '079 075 001 234', hoTen: 'Nguyễn Văn An', lyDo: 'Khai sinh' })
  assert.deepEqual(r.errors, [])
  assert.equal(r.values.cccd, '*********234')
  assert.equal(r.values.hoTen, 'N. V. An')
  assert.equal(r.values.lyDo, 'Khai sinh')
  assert.match(String(varOf(r, 'cccd_bam')), /^[0-9a-f]{64}$/)
  assert.equal(r.identity, varOf(r, 'cccd_bam'))
  assert.equal(varOf(r, 'cccd_namSinh'), 1975)
  assert.equal(varOf(r, 'cccd_tuoi'), 51)
  assert.equal(varOf(r, 'cccd_gioiTinh'), 'Nam')
  assert.ok(!JSON.stringify(r).includes('079075001234') && !JSON.stringify(r).includes('075 001'), 'the raw number is nowhere in the result')
  assert.ok(!JSON.stringify(r).includes('Nguyễn'), 'the full name is nowhere in the result')
})

test('century digit and Vietnam-time year', () => {
  const r = run({ cccd: '001301012345' })
  assert.equal(varOf(r, 'cccd_namSinh'), 2001)
  assert.equal(varOf(r, 'cccd_gioiTinh'), 'Nữ')
  const newYear = run({ cccd: '079075001234' }, P, new Date('2026-12-31T17:30:00Z'))   // 00:30 on 1 January in Vietnam
  assert.equal(varOf(newYear, 'cccd_tuoi'), 52)
})

test('the same number typed with spaces, dots or dashes gives one hash; another process gives another', () => {
  const a = run({ cccd: '079075001234' }).identity
  assert.equal(run({ cccd: ' 079.075-001 234 ' }).identity, a)
  assert.equal(identityHash('ho-tich', '079 075 001 234', SECRET), a)
  assert.notEqual(intake(P, { cccd: '079075001234' }, { processKey: 'kham-benh', secret: SECRET, now: NOW }).identity, a)
})

test('a malformed value is an error on its field and is dropped from the result', () => {
  for (const bad of ['07907500123', '0790750012345', '07907500123a', '000075001234', '097075001234']) {
    const r = run({ cccd: bad, hoTen: 'An' })
    assert.deepEqual(r.errors.map((e) => e.field), ['cccd'], bad)
    assert.ok(!('cccd' in r.values) && !JSON.stringify(r).includes(bad), bad)
  }
  assert.deepEqual(run({ cccd: 12 as unknown as string }).errors.map((e) => e.field), ['cccd'])
})

test('an empty or absent personal value is left for the required-field check', () => {
  const r = run({ cccd: '', hoTen: null })
  assert.deepEqual(r.errors, [])
  assert.deepEqual(r.extra, [])
  assert.equal(r.identity, null)
})

test('masking: a name keeps its last word, a code keeps its tail, a short value never shows whole', () => {
  const m: PersonalMap = { a: { mode: 'mask' } }
  assert.equal(run({ a: '  trần   thị  bình ' }, m).values.a, 'T. T. bình')
  assert.equal(run({ a: 'AB123456' }, m).values.a, '*****456')
  assert.equal(run({ a: 'An' }, m).values.a, '*n')
  assert.equal(run({ a: 'A' }, m).values.a, '*')
})

test('format and extract: a health-insurance card gives its group code and stays hashed', () => {
  const m: PersonalMap = { bhyt: { mode: 'hash', format: { chars: 'alnum', min: 15, max: 15 }, extract: [{ id: 'nhomBhyt', from: 1, to: 2, type: 'string' }, { id: 'mucBhyt', from: 3, to: 3, type: 'long' }] } }
  const r = run({ bhyt: 'DN4797512345678' }, m)
  assert.equal(varOf(r, 'nhomBhyt'), 'DN')
  assert.equal(varOf(r, 'mucBhyt'), 4)
  assert.equal(r.values.bhyt, '************678')
  assert.equal(r.identity, null)
  assert.deepEqual(run({ bhyt: 'DN47975123456' }, m).errors.map((e) => e.field), ['bhyt'])
  assert.deepEqual(run({ bhyt: 'DNX797512345678' }, m).errors.map((e) => e.field), ['bhyt'], 'a long extract that is not a number')
})

test('hash mode without a secret refuses to run; intakeOrThrow turns a field error into a 400 with the field code', () => {
  assert.throws(() => intake(P, { cccd: '079075001234' }, { processKey: 'x', secret: undefined }), (e: { status?: number }) => e.status === 503)
  const cfg = { caNhan: JSON.stringify(P) }
  assert.throws(() => intakeOrThrow(cfg, 'ho-tich', { cccd: '123' }, SECRET), (e: { status?: number; code?: string }) => e.status === 400 && e.code === 'truong:cccd')
  assert.deepEqual(intakeOrThrow({}, 'ho-tich', { a: 1 }, SECRET), { values: { a: 1 }, extra: [], identity: null, errors: [] })
  assert.equal(intakeOrThrow(cfg, 'ho-tich', { cccd: '079075001234' }, SECRET).values.cccd, '*********234')
})

test('a whitespace-only personal value is absent: no hash, no identity, no error', () => {
  const r = run({ cccd: '   ', hoTen: ' \t ' }, { cccd: { mode: 'hash', identity: true }, hoTen: { mode: 'mask' } })
  assert.deepEqual(r.extra, [])
  assert.equal(r.identity, null)
  assert.deepEqual(r.errors, [])
})
