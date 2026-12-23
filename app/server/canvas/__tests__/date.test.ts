// SPDX-License-Identifier: Apache-2.0
// The date field: a string property for the engine, told apart by the dateFields data object, and a real calendar day everywhere else.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { canonGraph } from '../codec.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { canvasVariables } from '../try.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { parseXml, dateFieldsOf, deviceFieldsOf } from '../../workflow/bpmn.ts'
import { build, packageFiles } from '../../builder/build.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { validateSpec } from '../../builder/spec.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasField, CanvasFieldType, CanvasGraph, CanvasPackage, ReviseNode, StaffNode, StartNode } from '../types.ts'

const base = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [], isNewKey: false }
const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const field = (id: string, type: CanvasFieldType, required = false): CanvasField => ({ id, name: id, type, required })
const write = (g: CanvasGraph) => graphToPackage(g, { sources: SOURCES })
const read = (pkg: CanvasPackage) => packageToGraph({ bpmn: pkg.bpmn, dmns: packageFiles(pkg.key, pkg).filter((f) => f.name.endsWith('.dmn')) }, base).graph
const codes = (g: CanvasGraph) => checkGraph(g, base).findings.map((f) => f.code)
const check = (g: CanvasGraph, fn: (bpmn: string) => string = (x) => x) => {
  const pkg = write(g)
  return validatePackage({ bpmn: fn(pkg.bpmn), dmns: Object.values(pkg.dmns) }, SOURCES)
}

function withDates(): CanvasGraph {
  const g = minimal();
  (g.nodes[0] as StartNode).props.fields.push(field('hanGiao', 'date', true))
  g.nodes.push({ id: 'staff1', kind: 'staff', name: 'Nhập', position: { x: 0, y: 200 }, size: { w: 240, h: 96 }, doc: '',
    props: { groups: ['phong-a'], groupFrom: null, fields: [field('ngayNhan', 'date')] }, parts: {}, timer: null })
  g.edges.find((e) => e.id === 'f5')!.target = 'staff1'
  g.edges.push({ id: 'fs1', source: 'staff1', port: 'out', target: 'approval1', label: '' })
  return g
}
const declare = (value: string) => (x: string) => x.replace(/(id="dateFields"[^>]*>\s*<extensionElements><flowable:value>)[^<]*/, (_m, p) => p + value)

test('a date round-trips on start and staff steps as a string property, and is no device field', () => {
  const g = withDates(), pkg = write(g)
  assert.match(pkg.bpmn, /formProperty id="hanGiao" name="hanGiao" type="string" required="true"/)
  assert.deepEqual(dateFieldsOf(parseXml(pkg.bpmn)), ['hanGiao', 'ngayNhan'])
  assert.deepEqual(deviceFieldsOf(parseXml(pkg.bpmn)), {})
  const back = read(pkg)
  assert.equal(back.viewOnly, null)
  assert.deepEqual(back, canonGraph(g, base))
  assert.doesNotMatch(write(minimal()).bpmn, /dateFields/)
})

test('a supplement step keeps the date it copies, listed once', () => {
  const g = withDates()
  g.nodes.push({ id: 'revise1', kind: 'revise', name: 'Sửa', position: { x: 0, y: 400 }, size: { w: 240, h: 96 }, doc: '', props: { fields: [field('hanGiao', 'date')] }, parts: {}, timer: null })
  g.edges.find((e) => e.id === 'f7')!.target = 'revise1'
  g.edges.push({ id: 'fr1', source: 'revise1', port: 'out', target: 'approval1', label: '' })
  const pkg = write(g)
  assert.deepEqual(dateFieldsOf(parseXml(pkg.bpmn)), ['hanGiao', 'ngayNhan'])
  assert.equal((read(pkg).nodes.find((n) => n.id === 'revise1') as ReviseNode).props.fields[0].type, 'date')
})

test('the canvas and the package check accept a date and refuse a broken declaration', () => {
  const g = withDates()
  assert.equal(checkGraphShape(g).ok, true)
  assert.doesNotThrow(() => check(g))
  for (const [value, why] of [['["ghost"]', /ghost/], ['{}', /dateFields/], ['["hanGiao","hanGiao"]', /hai lần/], ['["title"]', /dành riêng/]] as const)
    assert.throws(() => check(g, declare(value)), why)
  const reasons = (v: string) => { const pkg = write(g); return (read({ ...pkg, bpmn: declare(v)(pkg.bpmn) }).viewOnly?.reasons ?? []).join() }
  assert.match(reasons('["ghost"]'), /ghost/)
  assert.match(reasons('{nope'), /dateFields/)
})

test('one id has one kind: the declaration is by id, so text at one step and a date at another cannot both hold', () => {
  const g = withDates()
  g.nodes.push({ id: 'staff2', kind: 'staff', name: 'Nhập lại', position: { x: 0, y: 500 }, size: { w: 240, h: 96 }, doc: '',
    props: { groups: ['phong-a'], groupFrom: null, fields: [field('ngayNhan', 'string')] }, parts: {}, timer: null })
  g.edges.find((e) => e.id === 'fs1')!.target = 'staff2'
  g.edges.push({ id: 'fs2', source: 'staff2', port: 'out', target: 'approval1', label: '' })
  assert.ok(codes(g).includes('device-field-kind'))
  assert.ok(!codes(withDates()).includes('device-field-kind'))
})

test('a try-run takes a real day and names the field when it is not one', () => {
  const run = (hanGiao: string) => canvasVariables(withDates(), SOURCES as never, { values: { title: 'x', hanGiao } })
  assert.deepEqual(run('2028-02-29').variables.find((v) => v.name === 'hanGiao'), { name: 'hanGiao', type: 'string', value: '2028-02-29' })
  assert.match(run('2026-02-30').errors.map((e) => e.message).join(), /hanGiao phải là một ngày/)
})

test('a proposal or spec with a date builds a package the canvas reads as a date', () => {
  const spec = normalizeSpec(JSON.parse(readFileSync(new URL('../../../processes/specs/xac-nhan-sinh-vien.json', import.meta.url), 'utf8')))
  spec.fields.push({ id: 'hanNop', name: 'Hạn nộp', type: 'date', required: true })
  assert.deepEqual(validateSpec(spec as never, SOURCES as never).filter((e) => JSON.stringify(e).includes('hanNop')), [])
  const built = build(spec, SOURCES)
  assert.doesNotThrow(() => validatePackage({ bpmn: built.bpmn, dmns: Object.values(built.dmns) }, SOURCES))
  const start = read(built as never).nodes.find((n) => n.kind === 'start') as StartNode
  assert.equal(start.props.fields.find((f) => f.id === 'hanNop')?.type, 'date')
})
