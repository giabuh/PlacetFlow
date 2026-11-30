// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { normalizeSpec } from '../../../../../server/builder/spec-normalize.ts'
import { validateSpec } from '../../../../../server/builder/spec.ts'
import { SOURCES } from '../../../../../test/support/test-sources.ts'
import { parseValue } from '../model/values.ts'
const emptySpec = () => ({ specVersion: 1, name: '', description: '', department: '', managers: [], starterGroups: [], fields: [], lookups: [], rules: [], approvals: [], document: { template: '' } })

test('condition values: thousands separators are read, what is not a whole number stays as typed for the schema to name', () => {
  for (const [raw, value] of [['50.000.000', 50000000], ['50,000', 50000], ['1 000', 1000], ['-5', -5], ['1,5', '1,5'], ['abc', 'abc']]) assert.equal(parseValue('number', raw), value)
  assert.equal(parseValue('text', '50.000'), '50.000')
})

const base = (over = {}) => ({ ...emptySpec(), name: 'Đề nghị', ...over })
const TITLE = { id: 'title', name: 'A', type: 'string', required: true }

test('a whole number too large to hold exactly stays as typed, and the schema reports it on the condition', () => {
  assert.equal(parseValue('number', '9007199254740991'), Number.MAX_SAFE_INTEGER)
  assert.equal(parseValue('number', '9.007.199.254.740.991'), Number.MAX_SAFE_INTEGER)
  for (const raw of ['9007199254740992', '-9007199254740992', '12345678901234567890', '12.345.678.901.234.567.890']) assert.equal(parseValue('number', raw), raw)
  const spec = normalizeSpec(base({ fields: [TITLE, { id: 'tien', name: 'Tiền', type: 'long', required: true }], rules: [{ when: [{ var: 'tien', op: '>', value: parseValue('number', '12345678901234567890') }], reason: 'R' }] }))
  assert.ok(validateSpec(spec, { sources: SOURCES }).some((e) => e.step === 4 && e.field === 'rules.0.when.0.value'))
})

