// SPDX-License-Identifier: Apache-2.0
// "Báo cho" on a result (D62) and a number counted from two dates: written, read back, checked, shared and compared like the rest of a process.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { canonGraph } from '../codec.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { importUnresolved, remapGraph } from '../import.ts'
import { orgFindings } from '../org.ts'
import { changedSentences, sentencesOf } from '../sentences.ts'
import { wordsFrom } from '../../org/terms.ts'
import { pack, slotUses } from '../../studio/package.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { packageFiles } from '../../builder/build.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasField, CanvasFieldType, CanvasGraph, CanvasPackage, EndNode, ReviseNode, StartNode } from '../types.ts'

const base = { sources: SOURCES, templates: availableTemplates(), roles: null as string[] | null, callerGroups: [], isNewKey: false }
const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const field = (id: string, type: CanvasFieldType, more: Partial<CanvasField> = {}): CanvasField => ({ id, name: id, type, required: true, ...more })
const write = (g: CanvasGraph) => graphToPackage(g, { sources: SOURCES })
const read = (pkg: CanvasPackage) => packageToGraph({ bpmn: pkg.bpmn, dmns: packageFiles(pkg.key, pkg).filter((f) => f.name.endsWith('.dmn')) }, base).graph
const check = (g: CanvasGraph, fn: (bpmn: string) => string = (x) => x) => { const pkg = write(g); return validatePackage({ bpmn: fn(pkg.bpmn), dmns: Object.values(pkg.dmns) }, SOURCES) }
const declare = (id: string, value: string) => (x: string) => x.replace(new RegExp(`(id="${id}"[^>]*>\\s*<extensionElements><flowable:value>)[^<]*`), (_m, p) => p + value.replaceAll('"', '&quot;'))
const startOf = (g: CanvasGraph) => g.nodes.find((n): n is StartNode => n.kind === 'start')!
const endOf = (g: CanvasGraph) => g.nodes.find((n): n is EndNode => n.kind === 'end' && n.props.outcome === 'approved')!
const words = { sources: SOURCES, roles: [{ ma: 'ke-toan', ten: 'Kế toán' }, { ma: 'nhan-su', ten: 'Phòng Nhân sự' }], words: wordsFrom() }

const told = (...groups: string[]): CanvasGraph => { const g = minimal(); endOf(g).props.tell = groups; return g }
const counted = (): CanvasGraph => {
  const g = minimal()
  startOf(g).props.fields.push(field('tuNgay', 'date'), field('denNgay', 'date'), field('soNgay', 'long', { count: { from: 'tuNgay', to: 'denNgay' } }))
  return g
}

test('both are written, pass the package check and read back the same; a process without them writes neither', () => {
  for (const g of [told('ke-toan', 'nhan-su'), counted()]) {
    assert.deepEqual(checkGraphShape(g).findings, [])
    assert.doesNotThrow(() => check(g))
    const back = read(write(g))
    assert.equal(back.viewOnly, null)
    assert.deepEqual(back, canonGraph(g, base))
    assert.equal(write(back).bpmn, write(g).bpmn)
  }
  assert.doesNotMatch(write(minimal()).bpmn, /toldGroups|countedFields/)
})

test('a supplement copies the counted number with its two dates', () => {
  const g = counted()
  g.nodes.push({ id: 'revise1', kind: 'revise', name: 'Sửa', position: { x: 0, y: 400 }, size: { w: 240, h: 96 }, doc: '', props: { fields: startOf(g).props.fields.slice(-3) }, parts: {}, timer: null })
  g.edges.find((e) => e.id === 'f7')!.target = 'revise1'
  g.edges.push({ id: 'fr1', source: 'revise1', port: 'out', target: 'approval1', label: '' })
  assert.deepEqual(checkGraphShape(g).findings, [])
  assert.deepEqual((read(write(g)).nodes.find((n) => n.id === 'revise1') as ReviseNode).props.fields.at(-1)!.count, { from: 'tuNgay', to: 'denNgay' })
})

test('the package check refuses a broken declaration, and the canvas only shows such a process', () => {
  for (const [value, why] of [['{"ghost":["ke-toan"]}', /ghost/], ['{"end-approved":[]}', /1 đến 20/], ['{"end-approved":["ke-toan","ke-toan"]}', /1 đến 20/], ['{"end-approved":["${x}"]}', /./], ['[]', /toldGroups/]] as const)
    assert.throws(() => check(told('ke-toan'), declare('toldGroups', value)), why, value)
  for (const [value, why] of [['{"title":{"from":"tuNgay","to":"denNgay"}}', /mục số/], ['{"soNgay":{"from":"tuNgay","to":"tuNgay"}}', /khác nhau/], ['{"soNgay":{"from":"tuNgay","to":"title"}}', /hai mục ngày/], ['{"soNgay":7}', /hai mục ngày/]] as const)
    assert.throws(() => check(counted(), declare('countedFields', value)), why, value)
  for (const [g, id, value] of [[told('ke-toan'), 'toldGroups', '{"ghost":["ke-toan"]}'], [told('ke-toan'), 'toldGroups', 'x'], [counted(), 'countedFields', '{"ghost":{"from":"a","to":"b"}}']] as const) {
    const pkg = write(g)
    assert.match((read({ ...pkg, bpmn: declare(id, value)(pkg.bpmn) }).viewOnly?.reasons ?? []).join(), new RegExp(id), value)
  }
})

test('a group that is not in the organization stops the process; one without people is said', () => {
  const codes = (g: CanvasGraph) => checkGraph(g, { ...base, roles: ['ke-toan', 'nhom-duyet'] }).findings.filter((f) => f.node === endOf(g).id).map((f) => f.code)
  assert.deepEqual([codes(told('ke-toan')), codes(told('ke-toan', 'da-xoa'))], [[], ['group-unknown']])
  const org = { roles: [{ ma: 'ke-toan', ten: 'Kế toán' }], holders: { 'ke-toan': 0 }, units: [], usersWithoutUnit: 0 }
  assert.match(orgFindings(told('ke-toan'), org, words).map((f) => f.message).join(), /"Kế toán" chưa có ai giữ: không ai được báo/)
})

test('a number counted from a date that is no longer in the form is an error on that number', () => {
  const g = counted(), { fields } = startOf(g).props
  assert.ok(!checkGraph(g, base).findings.some((f) => f.code === 'count-dates'))
  startOf(g).props.fields = fields.filter((f) => f.id !== 'denNgay')
  assert.deepEqual(checkGraph(g, base).findings.filter((f) => f.code === 'count-dates').map((f) => f.field), ['soNgay'])
})

test('a group of another organization is asked for on import and replaced', () => {
  const g = importUnresolved(told('phong-la'), { roles: ['ke-toan'], callerRoles: [], keyStatus: 'yours', sources: SOURCES })
  const u = g.imports!.unresolved.find((x) => x.value === 'phong-la')!
  assert.deepEqual(u.uses, [{ node: endOf(g).id, path: 'props.tell' }])
  assert.deepEqual(endOf(remapGraph(g, { [u.id]: 'ke-toan' })).props.tell, ['ke-toan'])
})

test('a shared application holds a place for the group, never its code', () => {
  const g = told('ke-toan-hutech'), shared = pack(g, { id: 'thu', version: '1.0.0' })
  assert.ok('slots' in shared, JSON.stringify(shared))
  assert.doesNotMatch(JSON.stringify(shared), /ke-toan-hutech/)
  const slot = endOf(shared.graph as CanvasGraph).props.tell![0]!
  assert.match(slotUses(shared.graph as CanvasGraph).get(slot)!.join(), /Được báo khi/)
})

test('the sentences name who is told and what they read, and a new version says the difference', () => {
  const said = sentencesOf(told('ke-toan', 'nhan-su'), words).find((s) => s.kind === 'end' && s.detail)!
  assert.match(said.text, /^Khi kết quả là “.+”: báo cho Kế toán và Phòng Nhân sự\.$/)
  assert.match(said.detail, /đọc được những gì người gửi đã điền và kết quả/)
  assert.deepEqual(changedSentences(minimal(), told('ke-toan'), words).map((c) => [/không báo cho nhóm nào/.test(c.before!), /báo cho Kế toán\.$/.test(c.after!)]), [[true, true]])
  assert.deepEqual(changedSentences(told('ke-toan'), told('ke-toan'), words), [])
  assert.match(sentencesOf(counted(), words)[0]!.detail, /soNgay \(số ngày, tính từ tuNgay đến denNgay\)/)
})
