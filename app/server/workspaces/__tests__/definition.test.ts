// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { test } from 'node:test'
import { graphToPackage, packageToGraph } from '../../canvas/codec.ts'
import type { CanvasGraph, StaffNode } from '../../canvas/types.ts'
import { flowOf } from '../../studio/app.ts'
import { instantiate } from '../../studio/solution.ts'
import { templates } from '../../studio/templates.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import { flowFromDefinition } from '../definition.ts'

const deployed = (g: CanvasGraph, rules?: Parameters<typeof graphToPackage>[2]) => parseXml(graphToPackage(g, { sources: SOURCES }, rules).bpmn)

for (const m of templates) test(m.id + ' reads back from its deployed definition as the workflow that was drawn', () => {
  const g = instantiate(m, 'quan-ly', 'nguoi-gui', m.steps.map(() => 'xu-ly'))
  assert.deepEqual(flowFromDefinition(deployed(g)), flowOf(g))
})

// Processes with approvals, supplements, rule tables, branches, screening and issuing: the blocks a template does not use.
for (const [dir, key] of [['../../../processes/', 'xac-nhan-sinh-vien'], ['../../../processes/', 'duyet-de-cuong'], ['../../../processes/', 'duyet-to-trinh'],
  ['../../../processes/doanh-nghiep/', 'mua-sam'], ['../../../processes/doanh-nghiep/', 'tam-ung'], ['../../../processes/doanh-nghiep/', 'thanh-toan'],
  ['../../../processes/doanh-nghiep/', 'dang-ky-nha-cung-cap']]) test(key + ' has the same steps on the canvas and in the engine', () => {
  const at = (name: string) => readFileSync(new URL(dir + name, import.meta.url), 'utf8')
  const dmns = readdirSync(new URL(dir, import.meta.url)).filter((f) => f.startsWith(key + '.') && f.endsWith('.dmn')).sort().map((name) => ({ name, xml: at(name) }))
  const bpmn = at(key + '.bpmn20.xml')
  const { graph } = packageToGraph({ bpmn, dmns }, { sources: SOURCES, templates: availableTemplates() })
  const flow = flowFromDefinition(parseXml(bpmn))
  assert.ok(flow.steps.length > 0 && flow.start.fields.length > 0)
  assert.deepEqual(flow, flowOf(graph))
})

test('device, choice and attachment fields keep their kind, and a read rule reaches the step it narrows', () => {
  const m = templates[1]
  const g = instantiate(m, 'quan-ly', 'nguoi-gui', m.steps.map(() => 'xu-ly'))
  const stage = g.nodes.find((n) => n.id === 'stage1') as StaffNode
  stage.props.fields.push({ id: 'photo', name: 'Ảnh', type: 'photo', required: false }, { id: 'attachment', name: 'Tệp', type: 'file', required: false },
    { id: 'grade', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a', name: 'Tốt' }] })
  const flow = flowFromDefinition(deployed(g, { stage2: { read: ['title'], write: ['bin'] } }))
  assert.deepEqual(flow.steps[0].fields.map((f) => f.type), ['long', 'photo', 'file', 'enum'])
  assert.deepEqual(flow.steps.map((s) => s.reads), [null, ['title']])

  // The read rule drawn on the Canvas is the one the deployed definition gives back.
  ;(g.nodes.find((n) => n.id === 'stage2') as StaffNode).props.reads = ['quantity', 'title']
  assert.deepEqual(flowFromDefinition(deployed(g)), flowOf(g))
})
