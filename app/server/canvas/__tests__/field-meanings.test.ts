// SPDX-License-Identifier: Apache-2.0
// What a start field means to the knowledge graph: only a start field holds one, of four; the writer puts them in one data
// object after the lookups, the reader puts them back, and the package still validates and rewrites to the same bytes.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { canonGraph, packageToGraph, graphToPackage } from '../codec.ts'
import { checkGraphShape } from '../check.ts'
import { packageFiles } from '../../builder/build.ts'
import { validatePackage, RESERVED } from '../../workflow/validate.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasDmnFile, CanvasGraph, CanvasPackage, StartNode } from '../types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const asInput = (pkg: CanvasPackage) => ({ bpmn: pkg.bpmn, dmns: (packageFiles(pkg.key, pkg) as CanvasDmnFile[]).filter((f) => f.name.endsWith('.dmn')) })
const meant = (g: CanvasGraph, pairs: [string, string][]): CanvasGraph => {
  const fields = g.nodes.find((n): n is StartNode => n.kind === 'start')!.props.fields
  for (const [id, m] of pairs) fields.find((f) => f.id === id)!.meaning = m
  return g
}
const messages = (g: CanvasGraph) => checkGraphShape(g).findings.map((f) => `${f.jsonPath}: ${f.message.split(': ').at(-1)}`)

test('only a start field holds a meaning, and only one of the four', () => {
  assert.deepEqual(checkGraphShape(meant(minimal(), [['soTien', 'amount'], ['title', 'category']])).findings, [])
  assert.deepEqual(messages(meant(minimal(), [['soTien', 'tien']])), ['nodes[0].props.fields[1].meaning: giá trị không được hỗ trợ'])
  const g = minimal()
  g.nodes.push({ id: 'staff1', kind: 'staff', name: 'Nhập', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', parts: {}, timer: null,
    props: { groups: ['phong-a'], groupFrom: null, fields: [{ id: 'ghiChu', name: 'Ghi chú', type: 'string', required: false, meaning: 'unit' }] } })
  assert.deepEqual(messages(g), ['nodes[8].props.fields[0].meaning: thuộc tính không được hỗ trợ'])
})

test('meanings are written after the lookups, read back onto their fields, and rewrite to the same bytes', () => {
  const g = meant(minimal(), [['soTien', 'amount'], ['title', 'category']])
  const W = graphToPackage(g, ctx)
  assert.match(W.bpmn, /<dataObject id="lookup_1_cb"[\s\S]*?<\/dataObject>\n {4}<dataObject id="fieldMeanings" name="fieldMeanings" itemSubjectRef="xsd:string">\n {6}<extensionElements><flowable:value>title=category, soTien=amount<\/flowable:value>/)
  assert.doesNotThrow(() => validatePackage({ bpmn: W.bpmn, dmns: Object.values(W.dmns) }, SOURCES))
  const back = packageToGraph(asInput(W), ctx).graph
  assert.deepEqual(back, canonGraph(g, ctx))
  assert.deepEqual((back.nodes[0] as StartNode).props.fields.map((f) => f.meaning ?? null), ['category', 'amount', null])
  assert.equal(graphToPackage(back, ctx).bpmn, W.bpmn)
})

test('a graph without meanings writes no fieldMeanings, and no form field may take its name', () => {
  assert.doesNotMatch(graphToPackage(minimal(), ctx).bpmn, /fieldMeanings/)
  assert.equal(RESERVED.test('fieldMeanings'), true)
})
