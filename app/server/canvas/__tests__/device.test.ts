// SPDX-License-Identifier: Apache-2.0
// Device fields (photo, signature, location, scan) and passkey approval steps: BPMN round trip, read problems, checks, package rules, try samples.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { canonGraph } from '../codec.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { canvasVariables } from '../try.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { parseXml, deviceFieldsOf, passkeyStepsOf } from '../../workflow/bpmn.ts'
import { validateSpec } from '../../builder/spec.ts'
import { packageFiles } from '../../builder/build.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { ProcessSpec } from '../../builder/types.ts'
import type { ApprovalNode, ApprovalTaskNode, CanvasField, CanvasFieldType, CanvasGraph, CanvasPackage, DeviceKind, ReviseNode, StaffNode, StartNode } from '../types.ts'

const base = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [], isNewKey: false }
const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const field = (id: string, type: CanvasFieldType): CanvasField => ({ id, name: id, type, required: false })
const write = (g: CanvasGraph) => graphToPackage(g, { sources: SOURCES })
const read = (pkg: CanvasPackage) => packageToGraph({ bpmn: pkg.bpmn, dmns: packageFiles(pkg.key, pkg).filter((f) => f.name.endsWith('.dmn')) }, base).graph
const codes = (g: CanvasGraph) => checkGraph(g, base).findings.map((f) => f.code)
const KINDS: DeviceKind[] = ['photo', 'signature', 'location', 'scan']

// start: one field per kind; staff step (before approval1) with its own scan field; revise-able fields are start copies.
function withDevice(): CanvasGraph {
  const g = minimal()
  for (const k of KINDS) (g.nodes[0] as StartNode).props.fields.push(field(`d_${k}`, k))
  g.nodes.push({ id: 'staff1', kind: 'staff', name: 'Nhập', position: { x: 0, y: 200 }, size: { w: 240, h: 96 }, doc: '',
    props: { groups: ['phong-a'], groupFrom: null, fields: [field('s_photo', 'photo')] }, parts: {}, timer: null })
  g.edges.find((e) => e.id === 'f5')!.target = 'staff1'
  g.edges.push({ id: 'fs1', source: 'staff1', port: 'out', target: 'approval1', label: '' })
  return g
}
const doc = (g: CanvasGraph) => parseXml(write(g).bpmn)
const reasons = (pkg: CanvasPackage) => read(pkg).viewOnly?.reasons ?? []
const edited = (g: CanvasGraph, fn: (bpmn: string) => string): CanvasPackage => { const pkg = write(g); return { ...pkg, bpmn: fn(pkg.bpmn) } }

test('every device kind round-trips on start and staff steps as a string property plus deviceFields', () => {
  const g = withDevice()
  const pkg = write(g)
  assert.match(pkg.bpmn, /formProperty id="d_photo" name="d_photo" type="string"/)
  assert.deepEqual(deviceFieldsOf(parseXml(pkg.bpmn)), { d_photo: 'photo', d_signature: 'signature', d_location: 'location', d_scan: 'scan', s_photo: 'photo' })
  const back = read(pkg)
  assert.equal(back.viewOnly, null)
  assert.deepEqual(back, canonGraph(g, base))
  assert.equal((back.nodes.find((n) => n.id === 'staff1') as StaffNode).props.fields[0].type, 'photo')
})

test('no device field means no deviceFields or passkeySteps object', () => {
  const { bpmn } = write(minimal())
  assert.doesNotMatch(bpmn, /deviceFields|passkeySteps/)
  assert.deepEqual(deviceFieldsOf(parseXml(bpmn)), {})
  assert.deepEqual(passkeyStepsOf(parseXml(bpmn)), [])
})

test('a revise step keeps device fields it copies from the start form', () => {
  const g = withDevice()
  g.nodes.push({ id: 'revise1', kind: 'revise', name: 'Sửa', position: { x: 0, y: 400 }, size: { w: 240, h: 96 }, doc: '', props: { fields: [field('d_photo', 'photo')] }, parts: {}, timer: null })
  g.edges.find((e) => e.id === 'f7')!.target = 'revise1'
  g.edges.push({ id: 'fr1', source: 'revise1', port: 'out', target: 'approval1', label: '' })
  const back = read(write(g))
  assert.equal(back.viewOnly, null)
  assert.equal((back.nodes.find((n) => n.id === 'revise1') as ReviseNode).props.fields[0].type, 'photo')
})

test('confirm passkey round-trips on approval and approvalTask, and is listed in passkeySteps', () => {
  const g = minimal();
  (g.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.confirm = 'passkey'
  const pkg = write(g)
  assert.deepEqual(passkeyStepsOf(parseXml(pkg.bpmn)), ['approval1'])
  const back = read(pkg)
  assert.equal((back.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.confirm, 'passkey')
  assert.deepEqual(back, canonGraph(g, base))
  assert.equal((read(write(minimal())).nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.confirm, null)
  // approvalTask: a single-exit approval
  const t = minimal()
  const a = t.nodes.find((n) => n.id === 'approval1') as ApprovalNode | ApprovalTaskNode
  a.kind = 'approvalTask'; a.parts = {}; a.props.confirm = 'passkey'; a.props.decisions = ['duyet']
  t.edges = t.edges.filter((e) => e.id !== 'f7').map((e) => (e.source === 'approval1' ? { ...e, port: 'out' } : e))
  const tp = write(t)
  assert.deepEqual(passkeyStepsOf(parseXml(tp.bpmn)), ['approval1'])
  assert.equal((read(tp).nodes.find((n) => n.id === 'approval1') as ApprovalTaskNode).props.confirm, 'passkey')
})

test('read problems: orphan deviceFields key, unknown kind, bad JSON, passkeySteps id that is not an approval', () => {
  const g = withDevice()
  const dev = (fn: () => string) => edited(g, (x) => x.replace(/(id="deviceFields"[^>]*>\s*<extensionElements><flowable:value>)[^<]*/, (_m, p) => p + fn()))
  assert.match(reasons(dev(() => JSON.stringify({ ghost: 'photo' }))).join(' '), /ghost/)
  assert.match(reasons(dev(() => JSON.stringify({ d_photo: 'video' }))).join(' '), /video/)
  assert.match(reasons(dev(() => '{nope')).join(' '), /deviceFields/)
  const pk = edited(minimal(), (x) => x.replace('</process>', '<dataObject id="passkeySteps" name="passkeySteps" itemSubjectRef="xsd:string"><extensionElements><flowable:value>[&quot;start&quot;]</flowable:value></extensionElements></dataObject></process>'))
  assert.match(reasons(pk).join(' '), /start/)
  // malformed JSON never throws in the readers
  assert.deepEqual(deviceFieldsOf(parseXml(dev(() => '{nope').bpmn)), {})
})

test('shape: staff accepts a device field but not file; start accepts file; an AI spec rejects a device type', () => {
  const ok = withDevice()
  assert.equal(checkGraphShape(ok).ok, true)
  const bad = withDevice();
  (bad.nodes.find((n) => n.id === 'staff1') as StaffNode).props.fields.push(field('f', 'file'))
  assert.equal(checkGraphShape(bad).ok, false)
  const confirm = withDevice();
  (confirm.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.confirm = 'sms' as 'passkey'
  assert.equal(checkGraphShape(confirm).ok, false)
  const spec = { fields: [{ id: 'anh', name: 'Ảnh', type: 'photo', required: false }] } as unknown as ProcessSpec
  assert.ok(validateSpec(spec, { sources: SOURCES }).some((e) => e.field.endsWith('.type') && /Kiểu của mục/.test(e.message)))
})

test('structure findings: attachment id, one id two kinds, plugin input from a device field', () => {
  const a = withDevice();
  (a.nodes[0] as StartNode).props.fields.push(field('attachment', 'photo'))
  assert.ok(codes(a).includes('device-field-id'))
  const b = withDevice();
  (b.nodes.find((n) => n.id === 'staff1') as StaffNode).props.fields.push(field('d_scan', 'photo'))
  assert.ok(codes(b).includes('device-field-kind'))
  assert.ok(!codes(withDevice()).includes('device-field-kind'))
  const c = withDevice();
  (c.nodes.find((n) => n.id === 'staff1') as StaffNode).props.fields.push(field('d_scan2', 'scan'))
  c.nodes.push({ id: 'plugin1', kind: 'plugin', name: 'Kiểm', position: { x: 0, y: 300 }, size: { w: 240, h: 96 }, doc: '',
    props: { plugin: 'mst-check', major: 1, config: {}, inputs: { taxCode: 'd_scan' } }, parts: { gateway: 'plugin1Gw', toFlow: 'plugin1Done', ports: ['valid', 'invalid'] }, timer: null })
  const m = JSON.parse(readFileSync(new URL('../../plugins/__tests__/fixtures/mst-check.json', import.meta.url), 'utf8'))
  const found = checkGraph(c, { ...base, plugins: new Map([[`plugin.${m.id}.v1`, m]]) }).findings
  assert.ok(found.some((f) => f.code === 'plugin-input-device'), found.map((f) => f.code).join())
})

test('a draft saved before confirm existed still passes the shape gate', () => {
  const g = minimal()
  delete (g.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.confirm
  assert.equal(checkGraphShape(g).ok, true)
})

test('rules finding: screeningFields cannot pick a device field', () => {
  const g = withDevice()
  g.screening = { criteria: ['x'], normal: [], fields: ['d_photo'], context: [], attachment: false }
  assert.ok(codes(g).includes('screening-device'))
})

test('validatePackage accepts a good package and rejects each bad shape', () => {
  const g = withDevice();
  (g.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.confirm = 'passkey'
  const check = (pkg: CanvasPackage) => validatePackage({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) }, SOURCES)
  assert.doesNotThrow(() => check(write(g)))
  const set = (name: string, text: string) => (x: string) => x.replace(new RegExp(`(id="${name}"[^>]*>\\s*<extensionElements><flowable:value>)[^<]*`), (_m, p) => p + text)
  const q = (v: unknown) => JSON.stringify(v).replace(/"/g, '&quot;')
  for (const [fn, why] of [
    [set('deviceFields', '{nope'), 'bad json'],
    [set('deviceFields', q(['photo'])), 'array'],
    [set('deviceFields', q({ d_photo: 'video' })), 'kind'],
    [set('deviceFields', q({ ghost: 'photo' })), 'orphan'],
    [set('deviceFields', q({ soTien: 'photo' })), 'long property'],
    [set('deviceFields', q(Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`f${i}`, 'scan'])))), '51 entries'],
    [set('deviceFields', q({ attachment: 'photo' })), 'attachment id'],
    [(x: string) => (/id="screeningFields"/.test(x) ? set('screeningFields', 'd_location')(x) : x.replace('</process>', '<dataObject id="screeningFields" name="screeningFields" itemSubjectRef="xsd:string"><extensionElements><flowable:value>d_location</flowable:value></extensionElements></dataObject></process>')), 'screening picks a device field'],
    [set('passkeySteps', q({ a: 1 })), 'not array'],
    [set('passkeySteps', q(['nope'])), 'unknown task'],
    [set('passkeySteps', q(['approval1', 'approval1'])), 'duplicate'],
  ] as [(x: string) => string, string][]) assert.throws(() => check(edited(g, fn)), Error, why)
})

test('validatePackage: a device field that screening reads by default is refused', () => {
  const g = withDevice()
  g.screening = { criteria: ['x'], normal: [], fields: [], context: [], attachment: false }
  const pkg = write(g)
  assert.doesNotThrow(() => validatePackage({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) }, SOURCES))
  const bad = { ...pkg, bpmn: pkg.bpmn.replace(/(id="deviceFields"[^>]*>\s*<extensionElements><flowable:value>)[^<]*/, '$1{&quot;title&quot;:&quot;scan&quot;}') }
  assert.throws(() => validatePackage({ bpmn: bad.bpmn, dmns: Object.values(bad.dmns) }, SOURCES), /title/)
})

test('try-run gives device fields their sample values', () => {
  const g = withDevice();
  (g.nodes[0] as StartNode).props.fields.forEach((f) => { if (KINDS.includes(f.type as DeviceKind)) f.required = true })
  const r = canvasVariables(g, SOURCES, { values: { title: 'a', soTien: 1 }, looked: {}, username: 'u' })
  assert.deepEqual(r.errors.filter((e) => e.field.startsWith('values.d_')), [])
  const v = Object.fromEntries(r.variables.map((x) => [x.name, x.value]))
  assert.equal(v.d_photo, '["00000000-0000-4000-8000-000000000000/anh-mau.jpg"]')
  assert.equal(v.d_signature, '00000000-0000-4000-8000-000000000000/chu-ky-mau.png')
  assert.equal(v.d_location, '{"lat":10.7769,"lng":106.7009,"acc":20,"at":"2026-01-01T00:00:00Z"}')
  assert.equal(v.d_scan, 'MA-THU-123')
})
