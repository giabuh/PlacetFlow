// SPDX-License-Identifier: Apache-2.0
// The four public-service switches round-trip through BPMN (spec 2026-12-05 dich-vu-cong-khai, section 3).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { packageFiles } from '../../builder/build.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasCheckCtx, CanvasEdge, CanvasGraph, CanvasPackage, CanvasTable, StartNode } from '../types.ts'

const base = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [], isNewKey: false }
const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const edge = (id: string, source: string, port: string, target: string): CanvasEdge => ({ id, source, port, target, label: '' })
const write = (g: CanvasGraph) => graphToPackage(g, { sources: SOURCES })
const read = (pkg: CanvasPackage) => packageToGraph({ bpmn: pkg.bpmn, dmns: packageFiles(pkg.key, pkg).filter((f) => f.name.endsWith('.dmn')) }, base).graph

// minimal.json with a dispatched staff step before approval1, a CCCD field, and the public and retention settings.
function withSwitches(): CanvasGraph {
  const g = minimal()
  const start = g.nodes[0] as StartNode
  start.props.fields.push({ id: 'cccd', name: 'Số căn cước công dân', type: 'string', required: true, hint: '12 số trên thẻ căn cước', personal: { mode: 'hash', kind: 'cccd', identity: true } })
  start.props.fields.push({ id: 'hoTen', name: 'Họ và tên', type: 'string', required: true, hint: 'Họ và tên trên thẻ', personal: { mode: 'mask' } })
  g.nodes.push({ id: 'quay1', kind: 'staff', name: 'Phục vụ tại quầy', position: { x: 0, y: 200 }, size: { w: 240, h: 96 }, doc: '',
    props: { groups: ['quay-ho-tich'], groupFrom: null, fields: [], dispatch: true }, parts: {}, timer: null } as CanvasGraph['nodes'][number])
  g.edges.find((e) => e.id === 'f5')!.target = 'quay1'
  g.edges.push(edge('fq1', 'quay1', 'out', 'approval1'))
  g.process.starters = ['kiosk']
  g.process.congKhai = { ma: 'ho-tich', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }
  g.process.luuTru = 30
  return g
}

test('the four switches are written as two userTask attributes and four data objects', () => {
  const { bpmn } = write(withSwitches())
  assert.match(bpmn, /<userTask id="quay1"[^>]* flowable:priority="\$\{uuTien\}" flowable:category="hang-cho"/)
  for (const id of ['congKhai', 'hangCho', 'caNhan', 'luuTru']) assert.match(bpmn, new RegExp(`<dataObject id="${id}" name="${id}"`))
  assert.ok(!/personal/.test(bpmn), 'the form property carries no personal attribute')
})

test('graph to BPMN to graph keeps the switches, and a graph without them is written as before', () => {
  const kept = withSwitches()
  const g = withSwitches(); delete g.process.luuTru // retention beside an approval is a publish error, so the lossless round trip runs without it
  const back = read(write(g))
  assert.equal(back.viewOnly, null)
  assert.deepEqual(back.process.congKhai, g.process.congKhai)
  assert.equal(read(write(kept)).process.luuTru, 30)
  assert.equal((back.nodes.find((n) => n.id === 'quay1')!.props as { dispatch?: true }).dispatch, true)
  const fields = (back.nodes[0] as StartNode).props.fields
  assert.deepEqual(fields.find((f) => f.id === 'cccd')!.personal, { mode: 'hash', kind: 'cccd', identity: true })
  assert.deepEqual(fields.find((f) => f.id === 'hoTen')!.personal, { mode: 'mask' })
  assert.deepEqual(write(read(write(g))), write(g))
  const plain = write(minimal()).bpmn
  for (const word of ['congKhai', 'hangCho', 'caNhan', 'luuTru', 'flowable:priority', 'flowable:category']) assert.ok(!plain.includes(word), word)
  const again = read(write(minimal()))
  assert.ok(!('congKhai' in again.process) && !('luuTru' in again.process))
})

test('a half-marked step or a broken declaration makes the process view-only', () => {
  const half = write(withSwitches()).bpmn.replace(' flowable:category="hang-cho"', '')
  assert.ok(read({ ...write(withSwitches()), bpmn: half }).viewOnly?.reasons.some((r) => r.includes('gọi số')))
  const broken = write(withSwitches()).bpmn.replace(/(<dataObject id="congKhai"[\s\S]*?<flowable:value>)[^<]*/, '$1{')
  assert.ok(read({ ...write(withSwitches()), bpmn: broken }).viewOnly?.reasons.some((r) => r.includes('congKhai')))
})

test('the shape check accepts the new optional properties and refuses malformed ones', () => {
  assert.equal(checkGraphShape(withSwitches()).ok, true)
  assert.equal(checkGraphShape(minimal()).ok, true)
  const bad = withSwitches(); (bad.process as { luuTru?: unknown }).luuTru = '30'
  assert.equal(checkGraphShape(bad).ok, false)
  const bad2 = withSwitches(); (bad2.nodes.at(-1)!.props as { dispatch?: unknown }).dispatch = false
  assert.equal(checkGraphShape(bad2).ok, false)
})

const findings = (g: CanvasGraph) => checkGraph(g, { ...base, plugins: new Map() } as CanvasCheckCtx).findings
test('the canvas reports switch problems as findings and blocks on errors only', () => {
  const g = withSwitches()                       // has approval1 and retention: not allowed together
  assert.ok(findings(g).some((f) => f.code === 'luu-tru-khoi' && f.severity === 'error'))
  delete g.process.luuTru
  assert.ok(!findings(g).some((f) => f.severity === 'error' && /^(cong-khai|ca-nhan|hang-cho|luu-tru|ten-danh-rieng)/.test(f.code)))
  g.process.starters = null
  assert.ok(findings(g).some((f) => f.code === 'cong-khai-nhom'))
  const plain = minimal()
  assert.ok(!findings(plain).some((f) => /^(cong-khai|ca-nhan|hang-cho|luu-tru|ten-danh-rieng)/.test(f.code)))
})

test('the package validator accepts the declarations by exact value and refuses anything else', () => {
  const g = withSwitches(); delete g.process.luuTru
  const pkg = write(g)
  const check = (bpmn: string) => validatePackage({ bpmn, dmns: Object.values(pkg.dmns) }, SOURCES, undefined, new Map())
  assert.doesNotThrow(() => check(pkg.bpmn))
  assert.throws(() => check(pkg.bpmn.replace('flowable:priority="${uuTien}"', 'flowable:priority="${uuTien + 1}"')), /priority/)
  assert.throws(() => check(pkg.bpmn.replace('flowable:category="hang-cho"', 'flowable:category="khac"')), /category/)
  assert.throws(() => check(pkg.bpmn.replace(' flowable:category="hang-cho"', '')), /gọi số/)
  assert.throws(() => check(pkg.bpmn.replace(/flowable:candidateStarterGroups="[^"]*"/, '')), /nhóm được cấp số/)
  assert.throws(() => check(pkg.bpmn.replace(/<dataObject id="hangCho"[\s\S]*?<\/dataObject>/, '')), /hangCho/)
  assert.throws(() => check(pkg.bpmn.replace(/(<dataObject id="hangCho"[\s\S]*?)quay-ho-tich/, '$1khac-nhom')), /không khớp với nhóm xử lý/)
  assert.throws(() => check(pkg.bpmn.replace('<userTask id="approval1"', '<userTask id="approval1" flowable:priority="${uuTien}" flowable:category="hang-cho"')), /không đầy đủ/)
})

// withSwitches (no retention) with a rule table that reads the derived age and writes the priority, between the screening and the counter step.
function withRule(personal = true, required = true): CanvasGraph {
  const g = withSwitches(); delete g.process.luuTru
  if (!required) (g.nodes[0] as StartNode).props.fields.find((f) => f.id === 'cccd')!.required = false
  if (!personal) delete (g.nodes[0] as StartNode).props.fields.find((f) => f.id === 'cccd')!.personal
  const t: CanvasTable = { key: 'uuTienBang', file: 'uu-tien', fileId: 'uuTienBang', fileName: 'Ưu tiên', name: 'Ưu tiên', hit: 'FIRST', role: 'value',
    inputs: [{ var: 'cccd_tuoi', type: 'number', label: 'Tuổi' }], outputs: [{ name: 'uuTien', type: 'number', label: 'Ưu tiên' }],
    rows: [{ id: 'r1', cells: ['>= 75'], out: ['80'], note: '' }, { id: 'r2', cells: ['-'], out: ['50'], note: '' }] }
  g.tables.push(t)
  g.nodes.push({ id: 'rule2', kind: 'rule', name: 'Ưu tiên', position: { x: 0, y: 100 }, size: { w: 240, h: 96 }, doc: '', props: { table: 'uuTienBang' }, parts: {}, timer: null } as CanvasGraph['nodes'][number])
  g.edges.find((e) => e.id === 'f5')!.target = 'rule2'
  g.edges.push(edge('fr2', 'rule2', 'out', 'quay1'))
  return g
}

test('the variables a start creates are known to the canvas flow and the package reference check, but only when something creates them', () => {
  const g = withRule()
  assert.deepEqual(findings(g).filter((f) => f.severity === 'error'), [])
  const pkg = write(g)
  assert.doesNotThrow(() => validatePackage({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) }, SOURCES, undefined, new Map()))
  const bare = withRule(false)
  assert.ok(findings(bare).some((f) => f.code === 'undefined-var' && f.message.includes('Ưu tiên')), 'no personal setting, no derived age')
  const bare2 = write(bare)
  assert.throws(() => validatePackage({ bpmn: bare2.bpmn, dmns: Object.values(bare2.dmns) }, SOURCES, undefined, new Map()))
  // An optional personal field may be left blank, and then none of its derived variables exist.
  const optional = withRule(true, false)
  assert.ok(findings(optional).some((f) => f.code === 'undefined-var' && f.message.includes('Ưu tiên')), 'optional personal field: no derived age')
  const opt2 = write(optional)
  assert.throws(() => validatePackage({ bpmn: opt2.bpmn, dmns: Object.values(opt2.dmns) }, SOURCES, undefined, new Map()), /cccd_tuoi/)
})
