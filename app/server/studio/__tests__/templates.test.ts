// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkGraph } from '../../canvas/check.ts'
import { packageToGraph } from '../../canvas/read.ts'
import { graphToPackage } from '../../canvas/write.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { flowOf, resolveApp } from '../app.ts'
import { readPackage } from '../package.ts'
import { applicationTemplates, packages, templates } from '../templates.ts'

test('the gallery has every sequential template and two with an approval', () => {
  assert.deepEqual(applicationTemplates.map((t) => t.id), [...templates.map((t) => t.id), 'thiet-bi', 'nghi-phep'])
  for (const t of applicationTemplates) for (const s of [t.name, t.subject, t.summary]) assert.ok(s.trim())
})

for (const t of applicationTemplates) test(t.id + ' becomes a working application with the chosen groups', () => {
  const steps = t.steps.map((_, i) => 'nhom-' + i)
  const g = t.create({ manager: 'quan-ly', starter: 'nhan-vien', steps })
  assert.deepEqual([g.process.managers, g.process.starters], [['quan-ly'], ['nhan-vien']])
  assert.deepEqual(t.steps.map((s) => (g.nodes.find((n) => n.id === s.id)!.props as { groups: string[] }).groups), steps.map((s) => [s]))
  assert.deepEqual(t.steps.map((s) => s.name), t.steps.map((s) => g.nodes.find((n) => n.id === s.id)!.name))
  const roles = ['quan-ly', 'nhan-vien', ...steps]
  assert.deepEqual(checkGraph(g, { sources: {}, templates: [], plugins: new Map(), roles, callerGroups: ['quan-ly'], isNewKey: true }).findings.filter((f) => f.severity === 'error'), [])
  const { bpmn, dmns } = graphToPackage(g, { sources: {} })
  validatePackage({ bpmn, dmns: Object.values(dmns) }, {})
  assert.equal(packageToGraph({ bpmn, dmns: Object.entries(dmns).map(([name, xml]) => ({ name, xml })) }, { sources: {}, templates: [] }).graph.viewOnly, null)
  const app = resolveApp(flowOf(g), g.process.workspace)
  assert.deepEqual(app.findings, [])
  assert.equal(app.subject, t.subject)
  assert.throws(() => t.create({ manager: 'quan-ly', starter: 'nhan-vien', steps: [] }))
})

test('templates with an approval are ordinary packages anyone can share', () => {
  for (const p of packages) assert.deepEqual(readPackage(p), JSON.parse(JSON.stringify(p)))
  const kinds = (id: string) => packages.find((p) => p.id === id)!.graph.nodes.map((n) => n.kind)
  assert.ok(kinds('nghi-phep').includes('approval'))
  assert.ok(kinds('thiet-bi').includes('branch'))
})
