// SPDX-License-Identifier: Apache-2.0
// The enterprise's bundled processes (app/processes/doanh-nghiep/): committed packages are what their specs build, they pass
// the deploy validation and read back on the canvas, and their expense categories are Kế toán's codes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { normalizeSpec } from '../builder/spec-normalize.ts'
import type { ProcessSpec } from '../builder/types.ts'
import { build, packageFiles } from '../builder/build.ts'
import { validatePackage } from '../workflow/validate.ts'
import { packageToGraph } from '../canvas/read.ts'
import type { CanvasGraph } from '../canvas/types.ts'
import { availableTemplates } from '../workflow/templates.ts'
import { ENTERPRISE_SOURCES as SOURCES } from '../../test/support/test-sources.ts'
import { formatMeanings, parseMeanings, withMeanings } from '../workflow/meanings.ts'
import { expenseConfig } from '../ekg/expense.ts'
import { processOf } from '../ekg/sources.ts'
import { CATEGORIES } from '../../data/doanh-nghiep/seed.mts'

const dir = new URL('../../processes/doanh-nghiep/', import.meta.url)
const read = (name: string): string => readFileSync(new URL(name, dir), 'utf8')
const specFiles = readdirSync(new URL('specs/', dir)).filter((f) => /^[a-z-]+\.json$/.test(f)).sort()

// The knowledge graph's meanings live beside each spec (the frozen spec format has no place for them), as scripts/build-bundled.mts reads them.
const meantOf = (key: string): Record<string, string> => (existsSync(new URL(`specs/${key}.meanings.json`, dir)) ? JSON.parse(read(`specs/${key}.meanings.json`)) : {})
const meaningsOf = (spec: ProcessSpec): string => formatMeanings(spec.fields.map((f) => ({ id: f.id, meaning: meantOf(spec.key)[f.id] })))
const EXPENSE: Record<string, { amount: string; unit: string; category: string | null; vendor: string | null }> = {
  'mua-sam': { amount: 'soTien', unit: 'cb_don_vi', category: 'loaiChi', vendor: 'mstNcc' },
  'thanh-toan': { amount: 'soTien', unit: 'cb_don_vi', category: 'loaiChi', vendor: 'mstNcc' },
  'tam-ung': { amount: 'soTien', unit: 'cb_don_vi', category: null, vendor: null },
}

test('the enterprise bundles three expense processes', () => {
  assert.deepEqual(specFiles, ['mua-sam.json', 'tam-ung.json', 'thanh-toan.json'])
})

for (const file of specFiles) {
  const spec = normalizeSpec(JSON.parse(read(`specs/${file}`)))
  const files = packageFiles(spec.key, build(spec, SOURCES))
    .map((f) => (f.name.endsWith('.bpmn20.xml') ? { ...f, xml: withMeanings(f.xml, meaningsOf(spec)) } : f))
  test(`${spec.key}: committed files are what the spec builds (run node scripts/build-bundled.mts app/processes/doanh-nghiep/)`, () => {
    for (const { name, xml } of files) assert.equal(read(name), xml, name)
  })
  test(`${spec.key}: its field meanings reach the graph and the canvas`, () => {
    assert.deepEqual(parseMeanings(meaningsOf(spec)), meantOf(spec.key), 'every meaning names a start field')
    const bpmn = files.find((f) => f.name.endsWith('.bpmn20.xml'))!.xml
    assert.deepEqual(expenseConfig(processOf({ id: `${spec.key}:1:1`, key: spec.key, name: spec.name, version: 1 }, bpmn).objects), EXPENSE[spec.key])
    const dmns = files.filter((f) => f.name.endsWith('.dmn')).map((f) => ({ name: f.name, xml: f.xml }))
    const start = packageToGraph({ bpmn, dmns }, { sources: SOURCES, templates: availableTemplates() }).graph.nodes.find((n) => n.kind === 'start')!
    assert.deepEqual(Object.fromEntries((start.props as { fields: { id: string; meaning?: string }[] }).fields.filter((f) => f.meaning).map((f) => [f.id, f.meaning])), meantOf(spec.key))
  })
  test(`${spec.key}: passes the deploy validation and reads back on the canvas`, () => {
    const bpmn = files.find((f) => f.name.endsWith('.bpmn20.xml'))!.xml
    const dmns = files.filter((f) => f.name.endsWith('.dmn'))
    assert.equal(validatePackage({ bpmn, dmns: dmns.map((f) => f.xml) }, SOURCES).key, spec.key)
    assert.equal(packageToGraph({ bpmn, dmns }, { sources: SOURCES, templates: availableTemplates() }).graph.viewOnly, null)
  })
  test(`${spec.key}: issues an approval slip charged to the sender's unit`, () => {
    assert.deepEqual(spec.document!.ledger, { amount: 'soTien', unit: 'cb_don_vi' })
    assert.equal(spec.document!.template, 'phieu-phe-duyet')
  })
  test(`${spec.key}: expense categories are Kế toán's codes`, () => {
    const cat = spec.fields.find((f) => f.id === 'loaiChi')
    if (cat) assert.deepEqual(cat.values!.map((v) => v.id).sort(), CATEGORIES.map((c) => c.ma).sort())
    if (cat) assert.ok(cat.values!.every((v) => CATEGORIES.some((c) => c.ma === v.id && c.ten === v.name)))
  })
}

// Drawn on the canvas, not specified: scripts/build-bundled.mts writes its package from processes/doanh-nghiep/canvas/.
test('the supplier registration template writes an approved supplier into Phòng Mua hàng\'s list, keyed by tax code', async () => {
  const { graphToPackage } = await import('../canvas/write.ts')
  const { parseWrites, parseXml, dataObjects } = await import('../workflow/bpmn.ts')
  const xml = read('dang-ky-nha-cung-cap.bpmn20.xml')
  const canvas = JSON.parse(read('canvas/dang-ky-nha-cung-cap.json')) as CanvasGraph
  assert.equal(xml, graphToPackage(canvas, { sources: SOURCES }).bpmn, 'run node scripts/build-bundled.mts app/processes/doanh-nghiep/')
  const writeNode = canvas.nodes.find((n) => n.id === 'write1')!
  const rejectedNode = canvas.nodes.find((n) => n.id === 'end-rejected')!
  assert.ok(rejectedNode.position.y >= writeNode.position.y + 220, 'rejected end clears the 5-line write block')
  const [w] = parseWrites(dataObjects(parseXml(xml)))
  assert.deepEqual([w.task, w.view, w.op, w.key], ['write1', 'ngoai_nha_cung_cap', 'them', { column: 'ma_so_thue', from: 'maSoThue' }])
  assert.deepEqual(w.fields.map((f) => [f.column, f.from]), [['ten_nha_cung_cap', 'title'], ['so_tai_khoan', 'soTaiKhoan'], ['ngan_hang', 'nganHang']])
  const sources = { ...SOURCES, ngoai_nha_cung_cap: { view: 'ngoai_nha_cung_cap', nhan: 'Nhà cung cấp (phần mềm Mua hàng)', phong_ban: 'Phòng Mua hàng', ca_nhan: false, cot_nhom_duyet: [],
    cot: { ma_so_thue: { kieu: 'text', thu_tu: 1 }, ten_nha_cung_cap: { kieu: 'text', thu_tu: 2 }, so_tai_khoan: { kieu: 'text', thu_tu: 3 }, ngan_hang: { kieu: 'text', thu_tu: 4 } } } }
  assert.equal(validatePackage({ bpmn: xml, dmns: [] }, sources).key, 'dang-ky-nha-cung-cap')
  assert.throws(() => validatePackage({ bpmn: xml, dmns: [] }, SOURCES), /ngoai_nha_cung_cap/, 'without its source it waits, as deployBundled logs')
  assert.equal(packageToGraph({ bpmn: xml, dmns: [] }, { sources, templates: availableTemplates() }).graph.viewOnly, null)
})
