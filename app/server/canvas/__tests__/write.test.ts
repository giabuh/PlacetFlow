// SPDX-License-Identifier: Apache-2.0
// Tests for graphToPackage: the graph written as BPMN and DMN, byte-stable and accepted by validatePackage.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { dmnTable, dataObjectXml } from '../../builder/build.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { ApprovalNode, CanvasEdge, CanvasGraph, CanvasNode, CanvasPackage, NodeKind, RuleNode, StaffNode, StartNode } from '../types.ts'

const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const node = (id: string, kind: NodeKind, props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): CanvasNode => ({ id, kind, name: id, position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null, ...extra } as CanvasNode)
const edge = (id: string, source: string, port: string, target: string): CanvasEdge => ({ id, source, port, target, label: '' })
const write = (g: CanvasGraph) => graphToPackage(g, { sources: SOURCES })
const valid = (out: CanvasPackage) => validatePackage({ bpmn: out.bpmn, dmns: Object.values(out.dmns) }, SOURCES)
const at = (s: string, part: string) => { const i = s.indexOf(part); assert.ok(i >= 0, `missing ${part}`); return i }
const lineOf = (s: string, part: string) => s.split('\n').find((l) => l.includes(part))!

// screen1 -> gw1 -> approval1 (a, b) / end-rejected (otherwise), with hangMuc a required start field.
const withBranch = (reason = ''): CanvasGraph => {
  const g = minimal();
  (g.nodes[0] as StartNode).props.fields.push({ id: 'hangMuc', name: 'Hạng mục', type: 'string', required: true })
  g.nodes.push(node('gw1', 'branch', { rows: [
    { id: 'a', when: [{ var: 'hangMuc', op: '==', value: 'x' }], reason },
    { id: 'b', when: [{ var: 'soTien', op: '>=', value: 100 }], reason: '' },
  ], otherwise: true }))
  g.edges.find((e) => e.id === 'f5')!.target = 'gw1'
  g.edges.push(edge('f10', 'gw1', 'a', 'approval1'), edge('f11', 'gw1', 'b', 'approval1'), edge('f12', 'gw1', 'otherwise', 'end-rejected'))
  return g
}

test('the minimal graph writes a valid package and the builder rule table', () => {
  const out = write(minimal())
  assert.equal(out.key, 'mau-thu')
  assert.equal(valid(out).key, 'mau-thu')
  assert.deepEqual(Object.keys(out.dmns), ['dieu-kien'])
  assert.equal(out.dmns['dieu-kien'], dmnTable({ id: 'mauThuDk', name: 'Mẫu thử: điều kiện', decisionId: 'mauThu_dieuKien', hit: 'COLLECT',
    inputs: [{ label: 'Tìm thấy cb', typeRef: 'boolean', text: 'cb_found' }], outputs: [{ name: 'reason', typeRef: 'string' }],
    rows: [{ cells: ['== false'], out: ['"Không tìm thấy người gửi"'] }] }))
})

test('writing is deterministic and ignores node and edge order', () => {
  const a = write(minimal())
  assert.deepEqual(write(minimal()), a)
  const g = minimal()
  g.nodes.reverse()
  g.edges.reverse()
  assert.deepEqual(write(g), a)
})

test('elements come in the canonical order', () => {
  const { bpmn } = write(minimal())
  assert.ok(at(bpmn, '<dataObject') < at(bpmn, '<startEvent'))
  assert.ok(at(bpmn, '<startEvent') < at(bpmn, '<userTask id="approval1"'))
  assert.ok(at(bpmn, '<userTask id="approval1"') < at(bpmn, '<exclusiveGateway id="approval1Gw"'))
  assert.ok(at(bpmn, '<sequenceFlow') > bpmn.lastIndexOf('<serviceTask'))
  assert.ok(at(bpmn, '<sequenceFlow') > bpmn.lastIndexOf('<endEvent'))
  assert.match(bpmn, /<\/process>\n {2}<bpmndi:BPMNDiagram id="mau-thu_di">[\s\S]*<\/bpmndi:BPMNDiagram>\n<\/definitions>\n$/)
  assert.doesNotMatch(bpmn, /placetflow:spec|xmlns:placetflow/)
  // REUSE-IgnoreStart
  assert.match(bpmn, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<!-- SPDX-License-Identifier: Apache-2.0 -->\n<definitions /)
  // REUSE-IgnoreEnd
})

test('approval flows: the internal flow, then each decision', () => {
  const { bpmn } = write(minimal())
  assert.ok(at(bpmn, 'id="approval1Done" sourceRef="approval1" targetRef="approval1Gw"/>') < at(bpmn, 'id="f6"'))
  assert.ok(at(bpmn, 'id="f6"') < at(bpmn, 'id="f7"'))
  assert.match(lineOf(bpmn, 'id="f6"'), /sourceRef="approval1Gw" targetRef="issue1">.*\$\{decision == 'duyet'\}/)
  assert.match(lineOf(bpmn, 'id="f7"'), /\$\{decision == 'tu-choi'\}/)
  assert.equal(lineOf(bpmn, '<exclusiveGateway id="approval1Gw"').trim(), '<exclusiveGateway id="approval1Gw"/>')
})

test('issue gateway defaults to the failed edge', () => {
  const { bpmn } = write(minimal())
  assert.equal(lineOf(bpmn, '<exclusiveGateway id="issue1Gw"').trim(), '<exclusiveGateway id="issue1Gw" default="f9"/>')
  assert.match(lineOf(bpmn, 'id="f8"'), /sourceRef="issue1Gw".*\$\{issued == true\}/)
  assert.doesNotMatch(lineOf(bpmn, 'id="f9"'), /conditionExpression/)
  assert.match(lineOf(bpmn, 'id="issue1Done"'), /sourceRef="issue1" targetRef="issue1Gw"/)
})

test('a simple branch writes row conditions in port order and defaults to otherwise', () => {
  const { bpmn } = write(withBranch())
  assert.equal(lineOf(bpmn, '<exclusiveGateway id="gw1"').trim(), '<exclusiveGateway id="gw1" name="gw1" default="f12"/>')
  assert.ok(at(bpmn, 'id="f10"') < at(bpmn, 'id="f11"') && at(bpmn, 'id="f11"') < at(bpmn, 'id="f12"'))
  assert.match(lineOf(bpmn, 'id="f10"'), /\$\{hangMuc == 'x'\}/)
  assert.match(lineOf(bpmn, 'id="f11"'), /\$\{soTien &gt;= 100\}/)
  assert.doesNotMatch(lineOf(bpmn, 'id="f12"'), /conditionExpression/)
  assert.match(lineOf(bpmn, 'id="f5"'), /targetRef="gw1"/)
  assert.doesNotMatch(bpmn, /gw1Dmn/)
})

test('a hidden branch writes its dmn task, internal flow and table', () => {
  const out = write(withBranch('Cần xem lại'))
  const { bpmn, dmns } = out
  assert.match(bpmn, /<serviceTask id="gw1Dmn" name="gw1" flowable:type="dmn">[\s\S]*?<flowable:string>mauThu_nhanh1<\/flowable:string>/)
  assert.ok(at(bpmn, 'serviceTask id="gw1Dmn"') < at(bpmn, '<exclusiveGateway id="gw1"'))
  assert.match(lineOf(bpmn, 'id="gw1DmnDone"'), /sourceRef="gw1Dmn" targetRef="gw1"/)
  assert.match(lineOf(bpmn, 'id="f5"'), /targetRef="gw1Dmn"/)
  assert.match(lineOf(bpmn, 'id="f10"'), /\$\{nhanh1 == 'a'\}/)
  assert.match(lineOf(bpmn, 'id="f11"'), /\$\{nhanh1 == 'b'\}/)
  assert.ok(dmns.t1)
  assert.match(dmns.t1, /hitPolicy="FIRST"/)
  assert.match(dmns.t1, /name="lyDoChuyenCap"/)
  const rules = dmns.t1.split('\n').filter((l) => l.includes('<rule '))
  assert.match(rules.at(-1)!, /&quot;khac&quot;/)
  valid(out)
})

test('a timer is a boundary event its edge leaves', () => {
  const { bpmn } = write(minimal())
  assert.match(bpmn, / {4}<serviceTask id="screen1"[^\n]*\/>\n {4}<boundaryEvent id="screen1Timer" attachedToRef="screen1" cancelActivity="true">\n {6}<timerEventDefinition><timeDuration>PT2M<\/timeDuration><\/timerEventDefinition>\n {4}<\/boundaryEvent>/)
  assert.match(lineOf(bpmn, 'id="f4"'), /sourceRef="screen1Timer" targetRef="approval1"/)
})

test('exceptionNote is written when an issue is reachable, whatever the prop says', () => {
  const g = minimal();
  (g.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.exceptionNote = false
  assert.match(write(g).bpmn, /<flowable:formProperty id="exceptionNote" name="Lý do duyệt ngoại lệ" type="string"\/>/)
})

test('an end whose id does not match its outcome is renamed', () => {
  const g = minimal()
  g.nodes.push(node('end3', 'end', { outcome: 'approved' }, { name: 'Xong' }))
  const { bpmn } = write(g)
  assert.match(bpmn, /<endEvent id="end-approved-2" name="Xong"\/>/)
  assert.doesNotMatch(bpmn, /end3/)
})

test('a licence is written in the BPMN and every DMN', () => {
  const g = minimal()
  g.process.licence = { id: 'MIT', copyright: ['2026 Trường X'] }
  const out = write(g)
  // REUSE-IgnoreStart
  const head = '<!-- SPDX-License-Identifier: MIT -->\n<!-- SPDX-FileCopyrightText: 2026 Trường X -->\n<definitions '
  // REUSE-IgnoreEnd
  assert.ok(out.bpmn.includes(head))
  for (const xml of Object.values(out.dmns)) assert.ok(xml.includes(head))
  assert.doesNotMatch(out.bpmn, /Apache/)
})

test('notes write an annotation and an association', () => {
  const g = minimal()
  g.notes.push({ id: 'note1', text: 'Chú ý <a> & "b"', position: { x: 300, y: 160 }, size: { w: 200, h: 90 }, attachedTo: 'approval1', linkId: 'note1Link' })
  const out = write(g)
  assert.match(out.bpmn, / {4}<textAnnotation id="note1"><text>Chú ý &lt;a&gt; &amp; &quot;b&quot;<\/text><\/textAnnotation>\n {4}<association id="note1Link" sourceRef="approval1" targetRef="note1"\/>\n {2}<\/process>/)
  assert.match(out.bpmn, /<bpmndi:BPMNShape id="note1_di" bpmnElement="note1"><dc:Bounds x="300" y="160" width="200" height="90"\/>/)
  valid(out)
})

test('DI: integer bounds, a shape per head and an edge per flow', () => {
  const g = minimal()
  g.nodes.find((n) => n.id === 'approval1')!.position = { x: 10.4, y: 20.6 }
  const { bpmn } = write(g)
  assert.match(bpmn, /<bpmndi:BPMNShape id="approval1_di" bpmnElement="approval1"><dc:Bounds x="10" y="21" width="240" height="96"\/><\/bpmndi:BPMNShape>/)
  assert.match(bpmn, /<bpmndi:BPMNShape id="approval1Gw_di" bpmnElement="approval1Gw"><dc:Bounds x="210" y="49" width="40" height="40"\/>/)
  assert.match(bpmn, /<bpmndi:BPMNShape id="screen1Timer_di" bpmnElement="screen1Timer"><dc:Bounds x="2144" y="78" width="36" height="36"\/>/)
  assert.match(bpmn, /<bpmndi:BPMNEdge id="f6_di" bpmnElement="f6"><di:waypoint x="250" y="69"\/><di:waypoint x="1120" y="48"\/><\/bpmndi:BPMNEdge>/)
  for (const n of minimal().nodes) assert.match(bpmn, new RegExp(`<bpmndi:BPMNShape id="${n.id}_di" bpmnElement="${n.id}">`))
  const flows = [...bpmn.matchAll(/<sequenceFlow id="([^"]+)"/g)].map((m) => m[1])
  assert.equal(flows.length, 11)
  for (const f of flows) assert.match(bpmn, new RegExp(`<bpmndi:BPMNEdge id="${f}_di" bpmnElement="${f}"><di:waypoint x="\\d+" y="\\d+"/><di:waypoint x="\\d+" y="\\d+"/></bpmndi:BPMNEdge>`))
  assert.doesNotMatch(bpmn.slice(bpmn.indexOf('<bpmndi:BPMNDiagram')), /="-?\d+\.\d+"/)
})

test('staff writes its groups and form, self-closing without fields', () => {
  const g = minimal()
  g.nodes.push(node('staff1', 'staff', { groups: ['phong-a'], groupFrom: null, fields: [{ id: 'ghiChuPhong', name: 'Ghi chú phòng', type: 'string', required: false }] }, { name: 'Phòng A xử lý' }))
  g.edges.find((e) => e.id === 'f5')!.target = 'staff1'
  g.edges.push(edge('f10', 'staff1', 'out', 'approval1'))
  const out = write(g)
  assert.match(out.bpmn, / {4}<userTask id="staff1" name="Phòng A xử lý" flowable:candidateGroups="phong-a">\n {6}<extensionElements>\n {8}<flowable:formProperty id="ghiChuPhong" name="Ghi chú phòng" type="string"\/>\n {6}<\/extensionElements>\n {4}<\/userTask>/)
  valid(out);
  (g.nodes.at(-1) as StaffNode).props.fields = [];
  (g.nodes.at(-1) as StaffNode).props.groups = null;
  (g.nodes.at(-1) as StaffNode).props.groupFrom = 'cb_nhom_truong_don_vi'
  const bare = write(g)
  assert.match(bare.bpmn, / {4}<userTask id="staff1" name="Phòng A xử lý" flowable:candidateGroups="\$\{cb_nhom_truong_don_vi\}"\/>/)
  valid(bare)
})

test('a node doc opens a self-closing element', () => {
  const g = minimal()
  g.process.doc = 'Quy trình mẫu'
  g.nodes.find((n) => n.id === 'end-rejected')!.doc = 'Kết thúc'
  const out = write(g)
  assert.match(out.bpmn, / {4}<endEvent id="end-rejected" name="Từ chối">\n {6}<documentation>Kết thúc<\/documentation>\n {4}<\/endEvent>/)
  assert.match(out.bpmn, /isExecutable="true">\n {4}<documentation>Quy trình mẫu<\/documentation>\n {4}<dataObject/)
  valid(out)
})

test('two tables in one file write one DMN with two decisions', () => {
  const g = minimal()
  g.tables.push({ key: 'mauThu_t1', file: 'dieu-kien', fileId: 'other', fileName: 'other', name: 'Mức độ', hit: 'FIRST', role: 'value',
    inputs: [{ var: 'cb_found', type: 'boolean', label: 'Tìm thấy cb' }], outputs: [{ name: 'mucDo', type: 'string', label: 'Mức độ' }],
    rows: [{ id: 'r1', cells: ['== true'], out: ['"cao"'], note: 'Ghi chú' }] })
  g.nodes.push(node('rule2', 'rule', { table: 'mauThu_t1' }))
  g.edges.find((e) => e.id === 'f3')!.target = 'rule2'
  g.edges.push(edge('f10', 'rule2', 'out', 'screen1'))
  const out = write(g)
  assert.deepEqual(Object.keys(out.dmns), ['dieu-kien'])
  const xml = out.dmns['dieu-kien']
  assert.equal(xml.match(/<decision /g)!.length, 2)
  assert.match(xml, /id="mauThuDk" name="Mẫu thử: điều kiện"/)
  assert.match(xml, /<decision id="mauThu_t1" name="Mức độ">/)
  assert.match(xml, /<output id="d2o1" label="Mức độ" name="mucDo" typeRef="string"\/>/)
  assert.match(xml, /<rule id="d2r1"><description>Ghi chú<\/description>/)
  valid(out)
})

test('a graph it cannot write throws a codec error', () => {
  const badPort = minimal()
  badPort.edges.push(edge('f10', 'lookup1', 'issued', 'rule1'))
  assert.throws(() => write(badPort), /^Error: codec: /)
  const badTable = minimal();
  (badTable.nodes.find((n) => n.id === 'rule1') as RuleNode).props.table = 'mauThu_t9'
  assert.throws(() => write(badTable), /^Error: codec: /)
  const badTarget = minimal()
  badTarget.edges[0].target = 'nowhere'
  assert.throws(() => write(badTarget), /^Error: codec: /)
})

test('more codec errors: a second edge on a port, a licence comment, a missing template, no groups', () => {
  const twice = minimal()
  twice.edges.push(edge('f10', 'lookup1', 'out', 'screen1'))
  assert.throws(() => write(twice), /^Error: codec: two edges on port out of lookup1/)
  for (const line of ['2026 a--b', '2026 a-']) {
    const g = minimal()
    g.process.licence = { id: 'MIT', copyright: [line] }
    assert.throws(() => write(g), /^Error: codec: a licence line/)
  }
  const noTemplate = minimal()
  noTemplate.document!.template = null
  assert.throws(() => write(noTemplate), /^Error: codec: the document has no template/)
  const noGroups = minimal();
  (noGroups.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.groups = []
  assert.throws(() => write(noGroups), /^Error: codec: approval1 has no groups/)
})

test('an approval timer comes after the head and its gateway', () => {
  const g = minimal()
  g.nodes.find((n) => n.id === 'approval1')!.timer = { id: 'approval1Timer', duration: 'P2D', edge: null }
  g.edges.push(edge('f10', 'approval1', 'timer', 'end-rejected'))
  const out = write(g)
  assert.match(out.bpmn, /<\/userTask>\n {4}<exclusiveGateway id="approval1Gw"\/>\n {4}<boundaryEvent id="approval1Timer" attachedToRef="approval1" cancelActivity="true">/)
  assert.ok(at(out.bpmn, 'id="f7"') < at(out.bpmn, 'id="f10" sourceRef="approval1Timer"'))
  valid(out)
})

test('lookup data objects follow builder bytes and are numbered by order', () => {
  const g = minimal()
  g.lookups = [{ ...g.lookups[0], order: 5, name: 'bb' }, { ...g.lookups[0], order: 2 }]
  const out = write(g)
  const expected = dataObjectXml({ description: '', department: '', managers: ['phong-a'], document: g.document, ai: null,
    lookups: [g.lookups[1], g.lookups[0]] }, 'mauThu_dieuKien').join('\n')
  assert.ok(out.bpmn.includes(`isExecutable="true">\n${expected}\n\n`))
  assert.ok(at(out.bpmn, 'id="lookup_1_cb"') < at(out.bpmn, 'id="lookup_2_bb"'))
  valid(out)
})
