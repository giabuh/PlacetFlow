// SPDX-License-Identifier: Apache-2.0
// A paper is issued and a department's data is changed only when the last approval on the way was answered "duyet". Every shape is
// put to the canvas check and, as the BPMN it is written to, to the package validator: an uploaded file never met the canvas.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { checkGraph } from '../check.ts'
import { placeWarnings, validatePackage } from '../../workflow/validate.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES as BASE } from '../../../test/support/test-sources.ts'
import type { CanvasCondition, CanvasDecision, CanvasEdge, CanvasGraph, CanvasNode, StartNode } from '../types.ts'

const SOURCES = { ...BASE, ngoai: { view: 'ngoai', nhan: 'Nguồn', phong_ban: 'Phòng A', ca_nhan: false, cot_nhom_duyet: [], cot: { ma: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, ten: { nhan: 'Tên', kieu: 'text', thu_tu: 2 } } } }
const ctx = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [], isNewKey: false }
const node = (id: string, kind: string, name: string, props: object, parts: object = {}): CanvasNode => ({ id, kind, name, position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props, parts, timer: null }) as unknown as CanvasNode
const approval = (id: string, name: string, decisions: CanvasDecision[] = ['duyet', 'tu-choi'], timer = false): CanvasNode => ({ ...node(id, 'approval', name, { groups: ['phong-a'], groupFrom: null, decisions, exceptionNote: false, confirm: null }, { gateway: id + 'Gw', doneFlow: id + 'Done' }),
  timer: timer ? { id: id + 'Timer', duration: 'P1D', edge: null } : null }) as CanvasNode
const task = (id: string, name: string, decisions: CanvasDecision[] = ['duyet', 'tu-choi'], timer = false): CanvasNode => ({ ...approval(id, name, decisions, timer), kind: 'approvalTask', parts: {} }) as CanvasNode
const branch = (id: string, rows: CanvasCondition[]): CanvasNode => node(id, 'branch', 'Rẽ', { rows: rows.map((c, i) => ({ id: `${id}r${i}`, when: [c], reason: '' })), otherwise: true })
const is = (value: string, op: '==' | '!=' = '=='): CanvasCondition => ({ var: 'decision', op, value }) as CanvasCondition
const staff = node('staff1', 'staff', 'Nhập', { groups: ['phong-a'], groupFrom: null, fields: [{ id: 'soLuong', name: 'Số lượng', type: 'long', required: true }] })
const revise = (name = 'Sửa lại', timer = false): CanvasNode => ({ ...node('sua', 'revise', name, { fields: [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }] }), timer: timer ? { id: 'suaTimer', duration: 'P1D', edge: null } : null }) as CanvasNode
const staffStep = (id: string, name: string, field = 'soLuong', label = 'Số lượng'): CanvasNode => ({ ...node(id, 'staff', name, { groups: ['phong-a'], groupFrom: null, fields: [{ id: field, name: label, type: 'long', required: true }] }) }) as CanvasNode
const last = { write: node('last', 'write', 'Ghi dữ liệu', { view: 'ngoai', op: 'them', key: { column: 'ma', from: 'title' }, fields: [{ column: 'ten', from: 'title', value: null }] }), issue: node('last', 'issueTask', 'Cấp giấy', {}) }

// "a.port>b" wires; the last step is always wired to the approved end.
function graph(kind: keyof typeof last, steps: CanvasNode[], wires: string): CanvasGraph {
  const g = JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8')) as CanvasGraph
  const kept = g.nodes.filter((n) => n.kind === 'start' || n.kind === 'end')
  ;(kept.find((n) => n.kind === 'start') as StartNode).props.fields = [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }]
  g.nodes = structuredClone([...kept, ...steps, last[kind]])
  g.edges = `${wires} last.out>end-approved`.split(/\s+/).map((w, i): CanvasEdge => {
    const [, source, port, target] = /^([\w-]+)\.([\w-]+)>([\w-]+)$/.exec(w)!
    const at = g.nodes.find((n) => n.id === source)!
    if (port === 'timer') at.timer!.edge = `e${i}`
    return { id: `e${i}`, source: source!, port: port!, target: target!, label: '' }
  })
  Object.assign(g, { tables: [], lookups: [], screening: null, notes: [], groups: [] })
  if (kind === 'write') g.document = null
  return g
}
const CODE = { write: 'write-path', issue: 'issue-path' }
function verdicts(kind: keyof typeof last, steps: CanvasNode[], wires: string) {
  const g = graph(kind, steps, wires)
  const canvas = checkGraph(g, ctx).findings.filter((f) => f.code === CODE[kind])
  const pkg = graphToPackage(g, { sources: SOURCES })
  let upload = ''
  try { validatePackage({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) }, SOURCES) } catch (e) { upload = (e as Error).message }
  return { g, pkg, canvas, upload }
}

const REFUSED: [string, CanvasNode[], string, RegExp][] = [
  ['the timer of an approval', [approval('a', 'Duyệt một', undefined, true)], 'start.out>a a.duyet>end-approved a.tu-choi>end-rejected a.timer>last', /Hết giờ.*Duyệt một/],
  ['a refusal', [approval('a', 'Duyệt một')], 'start.out>a a.duyet>end-approved a.tu-choi>last', /Từ chối.*Duyệt một/],
  ['a request for more', [approval('a', 'Duyệt một', ['duyet', 'bo-sung'])], 'start.out>a a.duyet>end-approved a.bo-sung>last', /Yêu cầu bổ sung.*Duyệt một/],
  ['a refusal hidden behind another step', [approval('a', 'Duyệt một'), staff], 'start.out>a a.duyet>end-approved a.tu-choi>staff1 staff1.out>last', /Từ chối.*Duyệt một/],
  ['a branch that mixes the answers of a plain approval', [approval('a', 'Duyệt một'), staff, branch('b', [{ var: 'soLuong', op: '>', value: 5 } as CanvasCondition])], 'start.out>staff1 staff1.out>a a.duyet>b a.tu-choi>b b.br0>last b.otherwise>end-approved', /Từ chối.*Duyệt một/],
  ['the timer of a second approval', [approval('a', 'Duyệt một'), approval('c', 'Duyệt hai', undefined, true)], 'start.out>a a.duyet>c a.tu-choi>end-rejected c.duyet>last c.tu-choi>end-rejected c.timer>last', /Hết giờ.*Duyệt hai/],
  ['a one-way approval with no branch', [task('a', 'Duyệt một')], 'start.out>a a.out>last', /Từ chối.*Duyệt một/],
  ['a one-way approval whose branch lets a refusal by', [task('a', 'Duyệt một', ['duyet', 'tu-choi', 'bo-sung']), branch('b', [is('bo-sung')])], 'start.out>a a.out>b b.br0>end-rejected b.otherwise>last', /Từ chối.*Duyệt một/],
  // The answer of the earlier approval is still in the variable the branch reads.
  ['the timer of a one-way approval into a branch on the answer', [approval('a', 'Duyệt một'), task('c', 'Duyệt hai', undefined, true), branch('b', [is('duyet')])], 'start.out>a a.duyet>c a.tu-choi>end-rejected c.out>b c.timer>b b.br0>last b.otherwise>end-rejected', /Hết giờ.*Duyệt hai/],
  // The sender may change every value after the decision.
  ['a step where the sender edits after the approval', [approval('a', 'Duyệt một'), revise()], 'start.out>a a.duyet>sua a.tu-choi>end-rejected sua.out>last', /Người gửi.*Sửa lại.*duyệt lại/],
  ['the sender editing after a request for more', [approval('a', 'Duyệt một', ['duyet', 'bo-sung']), revise()], 'start.out>a a.duyet>end-approved a.bo-sung>sua sua.out>last', /Người gửi.*Sửa lại.*duyệt lại/],
  ['the sender editing, then a staff step', [approval('a', 'Duyệt một'), revise(), staff], 'start.out>a a.duyet>sua a.tu-choi>end-rejected sua.out>staff1 staff1.out>last', /Người gửi.*Sửa lại.*duyệt lại/],
]
const FINE: [string, CanvasNode[], string][] = [
  ['the approved way', [approval('a', 'Duyệt một')], 'start.out>a a.duyet>last a.tu-choi>end-rejected'],
  ['a timer that goes to a higher approval', [approval('a', 'Duyệt một', undefined, true), approval('c', 'Duyệt hai')], 'start.out>a a.duyet>last a.tu-choi>end-rejected a.timer>c c.duyet>last c.tu-choi>end-rejected'],
  ['a timer that ends the case', [approval('a', 'Duyệt một', undefined, true)], 'start.out>a a.duyet>last a.tu-choi>end-rejected a.timer>end-rejected'],
  ['a refusal that is looked at again', [approval('a', 'Duyệt một'), approval('c', 'Duyệt hai')], 'start.out>a a.duyet>last a.tu-choi>c c.duyet>last c.tu-choi>end-rejected'],
  ['a one-way approval behind a branch on the answer', [task('a', 'Duyệt một', ['duyet', 'tu-choi', 'bo-sung']), branch('b', [is('bo-sung'), is('tu-choi')])], 'start.out>a a.out>b b.br0>end-rejected b.br1>end-rejected b.otherwise>last'],
  ['a branch that says "not refused"', [task('a', 'Duyệt một'), branch('b', [is('tu-choi', '!=')])], 'start.out>a a.out>b b.br0>last b.otherwise>end-rejected'],
  ['the sender editing before a new approval', [approval('a', 'Duyệt một'), revise(), approval('c', 'Duyệt hai')], 'start.out>a a.duyet>sua a.tu-choi>end-rejected sua.out>c c.duyet>last c.tu-choi>end-rejected'],
  ['the sender sent back to the same approval', [approval('a', 'Duyệt một', ['duyet', 'bo-sung']), revise()], 'start.out>a a.duyet>last a.bo-sung>sua sua.out>a'],
  ['the time of the sender running out: nothing was changed', [approval('a', 'Duyệt một'), revise('Sửa lại', true), approval('c', 'Duyệt hai')], 'start.out>a a.duyet>sua a.tu-choi>end-rejected sua.out>c sua.timer>last c.duyet>last c.tu-choi>end-rejected'],
  ['the timer of a staff step after the approval', [approval('a', 'Duyệt một'), { ...staff, timer: { id: 'staff1Timer', duration: 'P1D', edge: null } } as CanvasNode], 'start.out>a a.duyet>staff1 a.tu-choi>end-rejected staff1.out>last staff1.timer>last'],
]

for (const kind of ['write', 'issue'] as const) {
  for (const [name, steps, wires, says] of REFUSED) test(`${kind}: refused on ${name}`, () => {
    const { canvas, upload, g, pkg } = verdicts(kind, steps, wires)
    assert.equal(canvas.length, 1, JSON.stringify(canvas))
    assert.deepEqual([canvas[0]!.severity, canvas[0]!.node, canvas[0]!.path?.[0], canvas[0]!.path?.at(-1)], ['error', 'last', 'start', 'last'])
    assert.match(canvas[0]!.message, says)
    assert.match(upload, says)
    // An older definition of this shape still opens to be corrected, with the same finding.
    const back = packageToGraph({ bpmn: pkg.bpmn, dmns: [] }, ctx).graph
    assert.equal(back.viewOnly, null)
    assert.deepEqual(checkGraph(back, ctx).findings.filter((f) => f.code === CODE[kind]).map((f) => f.message), [canvas[0]!.message], g.process.name)
  })
  for (const [name, steps, wires] of FINE) test(`${kind}: allowed on ${name}`, () => {
    const { canvas, upload } = verdicts(kind, steps, wires)
    assert.deepEqual([canvas, upload], [[], ''])
  })
  test(`${kind}: refused without any approval, and each way that is wrong is named`, () => {
    const none = verdicts(kind, [staff], 'start.out>staff1 staff1.out>last')
    assert.equal(none.canvas.length, 1)
    assert.notEqual(none.upload, '')
    const two = verdicts(kind, [approval('a', 'Duyệt một', ['duyet', 'tu-choi'], true)], 'start.out>a a.duyet>last a.tu-choi>last a.timer>last')
    assert.deepEqual(two.canvas.map((f) => /Hết giờ|Từ chối/.exec(f.message)![0]).sort(), ['Hết giờ', 'Từ chối'])
  })
}

// A staff step behind the approval that asks again for a value that was approved: a warning, the case may be meant that way.
const changed = (kind: keyof typeof last, steps: CanvasNode[], wires: string, tweak: (g: CanvasGraph) => void = () => {}) => {
  const g = graph(kind, steps, wires)
  tweak(g)
  const pkg = graphToPackage(g, { sources: SOURCES })
  return { canvas: checkGraph(g, ctx).findings.filter((f) => f.code === 'approved-change'), upload: placeWarnings(parseXml(pkg.bpmn)) }
}
const useAmount = (g: CanvasGraph): void => { const n = g.nodes.find((x) => x.id === 'last')!; if (n.kind === 'write') n.props.fields[0]!.from = 'soLuong' }
const AFTER = 'start.out>s1 s1.out>a a.duyet>s2 a.tu-choi>end-rejected s2.out>last'
for (const kind of ['write', 'issue'] as const) {
  test(`${kind}: a staff step that can change an approved value is warned about, with the name of the field`, () => {
    const { canvas, upload } = changed(kind, [staffStep('s1', 'Nhập'), approval('a', 'Duyệt một'), staffStep('s2', 'Nhập lại')], AFTER, useAmount)
    assert.deepEqual(canvas.map((f) => [f.severity, f.node, f.field]), [['warning', 's2', 'soLuong']])
    assert.match(canvas[0]!.message, /Nhập lại.*Số lượng.*Duyệt một/)
    assert.deepEqual(upload, [canvas[0]!.message])
  })
  test(`${kind}: a new value, a value approved again and a step before the approval are normal`, () => {
    const fine = (steps: CanvasNode[], wires: string) => assert.deepEqual(changed(kind, steps, wires, useAmount), { canvas: [], upload: [] })
    fine([staffStep('s1', 'Nhập'), approval('a', 'Duyệt một'), staffStep('s2', 'Nhập thêm', 'soKhac', 'Số khác')], AFTER)
    fine([staffStep('s1', 'Nhập'), approval('a', 'Duyệt một'), staffStep('s2', 'Nhập lại'), approval('c', 'Duyệt hai')], 'start.out>s1 s1.out>a a.duyet>s2 a.tu-choi>end-rejected s2.out>c c.duyet>last c.tu-choi>end-rejected')
    fine([staffStep('s1', 'Nhập'), staffStep('s2', 'Nhập lại'), approval('a', 'Duyệt một')], 'start.out>s1 s1.out>s2 s2.out>a a.duyet>last a.tu-choi>end-rejected')
  })
}
test('a write is not concerned by a changed value it does not use', () => {
  assert.deepEqual(changed('write', [staffStep('s1', 'Nhập'), approval('a', 'Duyệt một'), staffStep('s2', 'Nhập lại')], AFTER), { canvas: [], upload: [] })
})
test('a write that uses looked-up data is concerned by the value it was looked up with', () => {
  const { canvas } = changed('write', [staffStep('s1', 'Nhập'), approval('a', 'Duyệt một'), staffStep('s2', 'Nhập lại')], AFTER, (g) => {
    g.lookups = [{ order: 1, name: 'nguon', view: 'ngoai', column: 'ma', from: 'soLuong' }] as unknown as CanvasGraph['lookups']
    const n = g.nodes.find((x) => x.id === 'last')!
    if (n.kind === 'write') n.props.fields[0]!.from = 'nguon_ten'
  })
  assert.deepEqual(canvas.map((f) => f.field), ['soLuong'])
})
test('an uploaded staff form that holds a field of the sender is warned about too', () => {
  const g = graph('issue', [approval('a', 'Duyệt một'), staffStep('s2', 'Nhập lại')], 'start.out>a a.duyet>s2 a.tu-choi>end-rejected s2.out>last')
  const xml = graphToPackage(g, { sources: SOURCES }).bpmn.replaceAll('id="soLuong"', 'id="title"').replace(/(name="Số lượng"[^>]*)type="long"/, '$1type="string"')
  assert.match(placeWarnings(parseXml(xml)).join(), /Nhập lại.*Số lượng.*Duyệt một/)
})
