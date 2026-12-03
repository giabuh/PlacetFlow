// SPDX-License-Identifier: Apache-2.0
// Field hints (goiYMuc): written from the canvas, accepted by the validator, read back onto the fields.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { checkGraphShape } from '../shape.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { fieldHints, dataObjects, parseXml } from '../../workflow/bpmn.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasGraph, StartNode } from '../types.ts'

const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const ctx = { sources: SOURCES, templates: [...availableTemplates()] }
const hinted = (): CanvasGraph => {
  const g = minimal()
  const soTien = (g.nodes[0] as StartNode).props.fields.find((f) => f.id === 'soTien')!
  soTien.hint = 'Số tiền trước VAT, đơn vị đồng; ví dụ 1500000 = 1,5 triệu'
  return g
}

test('a hint is written as goiYMuc, passes the validator and reads back onto its field', () => {
  const out = graphToPackage(hinted(), ctx)
  assert.match(out.bpmn, /<dataObject id="goiYMuc"/)
  validatePackage({ bpmn: out.bpmn, dmns: Object.values(out.dmns) }, SOURCES)
  // The hint may hold "=": only the first one separates the field id.
  assert.deepEqual([...fieldHints(dataObjects(parseXml(out.bpmn)))], [['soTien', 'Số tiền trước VAT, đơn vị đồng; ví dụ 1500000 = 1,5 triệu']])
  const back = packageToGraph({ bpmn: out.bpmn, dmns: Object.entries(out.dmns).map(([name, xml]) => ({ name, xml })) }, ctx).graph
  const fields = back.nodes.find((n): n is StartNode => n.kind === 'start')!.props.fields
  assert.equal(fields.find((f) => f.id === 'soTien')!.hint, 'Số tiền trước VAT, đơn vị đồng; ví dụ 1500000 = 1,5 triệu')
  assert.equal('hint' in fields.find((f) => f.id === 'note')!, false)
  // Written again, the same bytes.
  assert.equal(graphToPackage(back, ctx).bpmn, out.bpmn)
})

test('no hint, no goiYMuc: an existing process writes the same bytes as before', () => {
  assert.doesNotMatch(graphToPackage(minimal(), ctx).bpmn, /goiYMuc/)
})

test('the shape takes a trimmed one-line hint of at most 200 characters', () => {
  const at = (hint: unknown) => {
    const g = minimal();
    (g.nodes[0] as StartNode).props.fields[1].hint = hint as string
    return checkGraphShape(g).findings
  }
  assert.deepEqual(at('Ghi số tiền'), [])
  for (const bad of ['', '  ', ' Ghi', 'Ghi\nhai dòng', 'x'.repeat(201), 3]) assert.ok(at(bad).length, JSON.stringify(bad))
})
