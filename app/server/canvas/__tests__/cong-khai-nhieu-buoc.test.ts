// SPDX-License-Identifier: Apache-2.0
// A called-in-line flow of several steps (spec 2026-12-05 dich-vu-cong-khai, sections 12 and 20): what a staff member answers
// at one step drives a later rule table and a branch, the priority is set again on the way, and two steps take their group
// from one variable. fixtures/goi-so-nhieu-buoc.json is that flow; the packs in app/goi are held to the same checks.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { checkGraph } from '../check.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { packageFiles } from '../../builder/build.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { BASE_SOURCES } from '../../../test/support/test-sources.ts'
import { dataObjects, parseXml } from '../../workflow/bpmn.ts'
import { hangChoOf } from '../../workflow/cong-khai.ts'
import { groupsNamedBy } from '../output-values.ts'
import type { CanvasGraph, StaffNode } from '../types.ts'

const templates = availableTemplates(false)
const graph = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/goi-so-nhieu-buoc.json', import.meta.url), 'utf8'))
const errors = (g: CanvasGraph): string[] => checkGraph(g, { sources: BASE_SOURCES, templates, plugins: new Map(), roles: null, callerGroups: g.process.managers, isNewKey: true })
  .findings.filter((f) => f.severity === 'error').map((f) => f.code)
const staff = (g: CanvasGraph, id: string): StaffNode => g.nodes.find((n) => n.id === id) as StaffNode
const edge = (g: CanvasGraph, id: string) => g.edges.find((e) => e.id === id)!

test('a staff answer feeds a rule table and a branch, and the priority is set a second time, without an error', () => {
  assert.deepEqual(errors(graph()), [])
})

test('the package validator takes the same flow and it reads back as the same graph', () => {
  const pkg = graphToPackage(graph(), { sources: BASE_SOURCES })
  const dmns = packageFiles(pkg.key, pkg).filter((f) => f.name.endsWith('.dmn'))
  assert.equal(validatePackage({ bpmn: pkg.bpmn, dmns: dmns.map((f) => f.xml) }, BASE_SOURCES, templates).key, 'kham-thu')
  const back = packageToGraph({ bpmn: pkg.bpmn, dmns }, { sources: BASE_SOURCES, templates }).graph
  assert.equal(back.viewOnly, null)
  assert.deepEqual(graphToPackage(back, { sources: BASE_SOURCES }), pkg)
})

test('the order still counts: a table placed before the step that answers its input is an error', () => {
  const g = graph()                      // start, rule1, tiepDon, rule2 (room), kham ... becomes start, rule1, rule2, tiepDon, kham
  edge(g, 'f2').target = 'rule2'
  Object.assign(edge(g, 'f3'), { source: 'rule2', target: 'tiepDon' })
  edge(g, 'f4').source = 'tiepDon'
  assert.deepEqual(errors(g), ['undefined-var'])
})

test('an answer that may be left blank is not an input: the table would read nothing', () => {
  const room = graph(); staff(room, 'tiepDon').props.fields[0].required = false
  assert.deepEqual(errors(room), ['undefined-var'])
  const test = graph(); staff(test, 'kham').props.fields[0].required = false
  assert.ok(errors(test).includes('branch-not-compilable'), JSON.stringify(errors(test)))
})

test('two tables may both set uuTien; any other result set twice is still an error', () => {
  const g = graph()
  g.tables.find((t) => t.key === 'khamThu_sauXetNghiem')!.outputs[0] = { name: 'phong', type: 'number', label: 'Phòng' }
  assert.ok(errors(g).includes('output-twice'), JSON.stringify(errors(g)))
})

test('a step that takes its group from a rule table names its rooms in the declaration; a looked-up column names none', () => {
  const steps = hangChoOf(dataObjects(parseXml(graphToPackage(graph(), { sources: BASE_SOURCES }).bpmn)))
  const rooms = { from: 'phong', among: ['phong-kham-ngoai', 'phong-kham-noi'] }
  assert.deepEqual(steps, { kham: rooms, khamLai: rooms, tiepDon: { groups: ['tiep-don'] }, xetNghiemBuoc: { groups: ['xet-nghiem'] } })
  assert.deepEqual(groupsNamedBy(graph().tables, 'cb_nhom_truong_don_vi'), [])
})
