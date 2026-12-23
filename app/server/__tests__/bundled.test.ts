// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { build, packageFiles } from '../builder/build.ts'
import { normalizeSpec } from '../builder/spec-normalize.ts'
import { formatMeanings, withMeanings } from '../workflow/meanings.ts'
import { validateSpec } from '../builder/spec.ts'
import { validatePackage } from '../workflow/validate.ts'
import { parseXml, byTag, NS, dataObjects } from '../workflow/bpmn.ts'
import { SOURCES } from '../../test/support/test-sources.ts'

const dir = new URL('../../processes/', import.meta.url)
const KEYS = ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']
const specOf = (key: string) => JSON.parse(readFileSync(new URL(`specs/${key}.json`, dir), 'utf8'))
// What the fields mean lives beside the spec, as scripts/build-bundled.mts reads it.
const meantOf = (key: string): Record<string, string> => { const at = new URL(`specs/${key}.meanings.json`, dir); return existsSync(at) ? JSON.parse(readFileSync(at, 'utf8')) : {} }

for (const key of KEYS) {
  test(`${key}: regenerating from its spec gives the committed bytes`, () => {
    const spec = normalizeSpec(specOf(key))
    const meanings = formatMeanings(spec.fields.map((f) => ({ id: f.id, meaning: meantOf(key)[f.id] })))
    for (const { name, xml } of packageFiles(key, build(spec, SOURCES))) assert.equal(name.endsWith('.bpmn20.xml') ? withMeanings(xml, meanings) : xml, readFileSync(new URL(name, dir), 'utf8'), name)
    const committed = readdirSync(dir).filter((f) => f.startsWith(`${key}.`))
    assert.deepEqual(committed.sort(), packageFiles(key, build(spec, SOURCES)).map((f) => f.name).sort(), 'no extra file in app/processes')
  })

  test(`${key}: its spec is stable through normalizeSpec and the schema, and embedded in the BPMN`, () => {
    const raw = specOf(key)
    const spec = normalizeSpec(raw)
    assert.deepEqual(spec, raw)
    assert.deepEqual(validateSpec(spec, { sources: SOURCES }), [])
    assert.deepEqual(JSON.parse(byTag(parseXml(readFileSync(new URL(`${key}.bpmn20.xml`, dir), 'utf8')), NS.spec, 'spec')[0].textContent), spec)
  })
}

// Everything that enters the screening prompt, read from the files themselves (spec §6.8); prompt-freeze pins the result.
test('the lookup names the prompt reads are frozen', () => {
  const names = (key: string) => Object.keys(dataObjects(parseXml(readFileSync(new URL(`${key}.bpmn20.xml`, dir), 'utf8')))).filter((k) => k.startsWith('lookup_'))
  assert.deepEqual(names('xac-nhan-sinh-vien'), ['lookup_1_sv', 'lookup_2_hm'])
  assert.deepEqual(names('duyet-de-cuong'), ['lookup_1_cb', 'lookup_2_hp'])
  assert.deepEqual(names('duyet-to-trinh'), ['lookup_1_cb', 'lookup_2_dm'])
})

// A refusal here would reach a person as "báo quản trị hệ thống". Each variant is a shape the form can produce.
test('no valid spec reaches a validator refusal', () => {
  const company = () => JSON.parse(readFileSync(new URL('../../examples/specs/company.json', import.meta.url), 'utf8'))
  const minimal = () => JSON.parse(readFileSync(new URL('../../examples/specs/minimal.json', import.meta.url), 'utf8'))
  const variants = [...KEYS.map(specOf), company(), minimal(),
    { ...minimal(), starterGroups: [], openToAll: true },
    { ...minimal(), description: '', department: '' },
    { ...minimal(), ai: { criteria: ['Nhóm một'], fields: [], context: [] } },
    { ...company(), ai: { criteria: ['Có "dấu nháy" & <ký tự> đặc biệt'], normal: ['Bình thường'], fields: ['title', 'muc1'], context: ['cb'] } },
    { ...minimal(), fields: [...minimal().fields, { id: 'attachment', name: 'Tệp', type: 'file', required: true }], ai: { criteria: ['Nhóm một'], fields: ['title'], context: [], attachment: true } },
    { ...minimal(), fields: [...minimal().fields, { id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a-1', name: 'A' }] }], rules: [{ when: [{ var: 'loai', op: '==', value: 'a-1' }], reason: 'Lý do "x"'.replace(/"/g, '') }] },
    { ...company(), rules: [{ when: [{ var: 'initiator', op: '!=', ref: 'cb_ma_cb' }], reason: 'Khác' }, { when: [{ var: 'cb_found', op: '==', value: false }], reason: 'Không có' }] },
    { ...company(), name: 'Tên có "ngoặc" & <thẻ>', fields: [{ id: 'title', name: 'Mục <1> & "x"', type: 'string', required: true }, { id: 'muc1', name: 'Số', type: 'long', required: true }] },
  ]
  for (const raw of variants) {
    const spec = normalizeSpec(raw)
    assert.deepEqual(validateSpec(spec, { sources: SOURCES }), [], raw.name)
    const { bpmn, dmns } = build(spec, SOURCES)
    assert.doesNotThrow(() => validatePackage({ bpmn, dmns: Object.values(dmns) }, SOURCES), raw.name)
  }
})
