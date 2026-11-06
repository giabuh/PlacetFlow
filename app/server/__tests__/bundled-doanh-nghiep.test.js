// SPDX-License-Identifier: Apache-2.0
// The enterprise's bundled processes (app/processes/doanh-nghiep/): committed packages are what their specs build, they pass
// the deploy validation and read back on the canvas, and their expense categories are Kế toán's codes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { normalizeSpec } from '../builder/spec-normalize.js'
import { build, packageFiles } from '../builder/build.js'
import { validatePackage } from '../workflow/validate.js'
import { packageToGraph } from '../canvas/read.js'
import { availableTemplates } from '../workflow/templates.js'
import { SOURCES } from '../../test/support/test-sources.js'
import { CATEGORIES } from '../../data/doanh-nghiep/seed.mjs'

const dir = new URL('../../processes/doanh-nghiep/', import.meta.url)
const read = (name) => readFileSync(new URL(name, dir), 'utf8')
const specFiles = readdirSync(new URL('specs/', dir)).filter((f) => /^[a-z-]+\.json$/.test(f)).sort()

test('the enterprise bundles three expense processes', () => {
  assert.deepEqual(specFiles, ['mua-sam.json', 'tam-ung.json', 'thanh-toan.json'])
})

for (const file of specFiles) {
  const spec = normalizeSpec(JSON.parse(read(`specs/${file}`)))
  const files = packageFiles(spec.key, build(spec, SOURCES))
  test(`${spec.key}: committed files are what the spec builds (run node scripts/build-bundled.mjs app/processes/doanh-nghiep/)`, () => {
    for (const { name, xml } of files) assert.equal(read(name), xml, name)
  })
  test(`${spec.key}: passes the deploy validation and reads back on the canvas`, () => {
    const bpmn = files.find((f) => f.name.endsWith('.bpmn20.xml')).xml
    const dmns = files.filter((f) => f.name.endsWith('.dmn'))
    assert.equal(validatePackage({ bpmn, dmns: dmns.map((f) => f.xml) }, SOURCES).key, spec.key)
    assert.equal(packageToGraph({ bpmn, dmns }, { sources: SOURCES, templates: availableTemplates() }).graph.viewOnly, null)
  })
  test(`${spec.key}: issues an approval slip charged to the sender's unit`, () => {
    assert.deepEqual(spec.document.ledger, { amount: 'soTien', unit: 'cb_don_vi' })
    assert.equal(spec.document.template, 'phieu-phe-duyet')
  })
  test(`${spec.key}: expense categories are Kế toán's codes`, () => {
    const cat = spec.fields.find((f) => f.id === 'loaiChi')
    if (cat) assert.deepEqual(cat.values.map((v) => v.id).sort(), CATEGORIES.map((c) => c.ma).sort())
    if (cat) assert.ok(cat.values.every((v) => CATEGORIES.some((c) => c.ma === v.id && c.ten === v.name)))
  })
}
