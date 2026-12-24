// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { packageToGraph } from '../read.ts'
import { pinDecisions } from '../../workflow/deploy.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { HttpError } from '../../errors.ts'
import type { BranchNode, CanvasDmnFile, CanvasEdge, CanvasGraph, CanvasNode, NodeKind, ReviseNode, RuleNode, StaffNode } from '../types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const read = (dir: string, names: string[]) => names.map((name) => ({ name, xml: readFileSync(new URL(`${dir}${name}`, import.meta.url), 'utf8') }))
const pkgOf = (dir: string, key: string, parts: string[]) => {
  const [bpmn, ...dmns] = read(dir, [`${key}.bpmn20.xml`, ...parts.map((p) => `${key}.${p}.dmn`)])
  return { bpmn: bpmn.xml, dmns }
}
const TO_TRINH = pkgOf('../../../processes/', 'duyet-to-trinh', ['cap-duyet', 'dieu-kien'])
const CHUNG = pkgOf('../../../examples/de-nghi-chung/', 'de-nghi-chung', ['dieu-kien'])
const node = (g: CanvasGraph, id: string): CanvasNode => g.nodes.find((n) => n.id === id)!
const edge = (g: CanvasGraph, id: string): CanvasEdge => g.edges.find((e) => e.id === id)!
const kinds = (g: CanvasGraph, kind: NodeKind) => g.nodes.filter((n) => n.kind === kind).map((n) => n.id)

const HEAD = `<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:flowable="http://flowable.org/bpmn"
             xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI" xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
             xmlns:di="http://www.omg.org/spec/DD/20100524/DI" targetNamespace="https://placetflow.local/processes">`
const bpmnOf = (body: string, after = '') => `${HEAD}
  <process id="mau-thu" name="Mẫu thử" isExecutable="true">
${body}
  </process>${after}
</definitions>
`
const graphOf = (body: string, after?: string, dmns: CanvasDmnFile[] = []) => packageToGraph({ bpmn: bpmnOf(body, after), dmns }, ctx).graph
const STAFF = (id: string) => `<userTask id="${id}" name="Làm" flowable:candidateGroups="phong-a"/>`
const flow = (id: string, from: string, to: string, cond?: string, extra = '') => (cond
  ? `<sequenceFlow id="${id}"${extra} sourceRef="${from}" targetRef="${to}"><conditionExpression xsi:type="tFormalExpression">${cond}</conditionExpression></sequenceFlow>`
  : `<sequenceFlow id="${id}"${extra} sourceRef="${from}" targetRef="${to}"/>`)
const TIMER = (id: string, on: string, cancel = 'true') => `<boundaryEvent id="${id}" attachedToRef="${on}" cancelActivity="${cancel}"><timerEventDefinition><timeDuration>PT1H</timeDuration></timerEventDefinition></boundaryEvent>`
const START = '<startEvent id="start"/>'
const END = '<endEvent id="end-approved" name="Xong"/>'
const approvalForm = (duyet = 'Duyệt') => `<extensionElements>
  <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true"><flowable:value id="duyet" name="${duyet}"/><flowable:value id="tu-choi" name="Từ chối"/></flowable:formProperty>
  <flowable:formProperty id="comment" name="Ý kiến" type="string"/>
</extensionElements>`

test('duyet-to-trinh folds approvals, issue, branches, timer and revise', () => {
  const { graph: g, diagram } = packageToGraph(TO_TRINH, ctx)
  assert.equal(g.format, 'placetflow-canvas/1')
  assert.equal(g.viewOnly, null)
  assert.equal(g.imports, null)
  assert.equal(g.layout, 'auto')
  assert.deepEqual(g.process.licence, { id: 'Apache-2.0', copyright: [] })
  assert.equal(g.process.key, 'duyet-to-trinh')
  assert.equal(g.process.keySource, 'imported')
  assert.deepEqual(g.process.starters, ['nhan-vien'])
  assert.deepEqual(g.process.managers, ['ban-giam-doc'])
  assert.ok(g.dropped.includes('Bản đặc tả nhúng'))
  assert.equal(g.dropped.filter((d) => d.startsWith('Chú thích:')).length, 0)

  assert.deepEqual(kinds(g, 'approval').sort(), ['bgdReview', 'tpReview'])
  assert.deepEqual(node(g, 'tpReview').parts, { gateway: 'gwDecisionTp', doneFlow: 'doneTp' })
  assert.deepEqual(node(g, 'bgdReview').parts, { gateway: 'gwDecisionBgd', doneFlow: 'doneBgd' })
  assert.deepEqual(node(g, 'tpReview').props, { groups: null, groupFrom: 'cb_nhom_truong_don_vi', decisions: ['duyet', 'tu-choi', 'bo-sung'], exceptionNote: true, confirm: null })
  assert.deepEqual(edge(g, 'approvedTp'), { id: 'approvedTp', source: 'tpReview', port: 'duyet', target: 'recheckLookup', label: 'Duyệt' })

  assert.deepEqual(kinds(g, 'issue'), ['issue'])
  assert.deepEqual(node(g, 'issue').parts, { gateway: 'gwIssued', toFlow: 'toIssued' })
  assert.deepEqual(edge(g, 'issuedOk'), { id: 'issuedOk', source: 'issue', port: 'issued', target: 'end-approved', label: 'Đã cấp' })
  assert.deepEqual(edge(g, 'notIssued'), { id: 'notIssued', source: 'issue', port: 'failed', target: 'bgdReview', label: 'Cấp lỗi' })

  assert.deepEqual(node(g, 'gwEntryTp').props, { rows: [{ id: 'r1', when: [{ var: 'capDuyet', op: '==', value: 'truong-phong' }], reason: '' }], otherwise: true })
  assert.deepEqual(edge(g, 'skipTp'), { id: 'skipTp', source: 'gwEntryTp', port: 'otherwise', target: 'bgdReview', label: 'Không' })
  assert.equal(node(g, 'gwAfterTp').kind, 'branch')
  assert.deepEqual(node(g, 'gwAfterTp').parts, {})

  assert.deepEqual(node(g, 'screen').timer, { id: 'screenTimeout', duration: 'PT2M', edge: 'screenLate' })
  assert.deepEqual(edge(g, 'screenLate'), { id: 'screenLate', source: 'screen', port: 'timer', target: 'gwEntryTp', label: '' })

  const supplement = node(g, 'supplement') as ReviseNode
  assert.equal(supplement.kind, 'revise')
  assert.deepEqual(supplement.props.fields.map((f) => [f.id, f.type, f.required]),
    [['title', 'string', true], ['hangMuc', 'enum', true], ['soTien', 'long', true], ['note', 'string', false], ['attachment', 'file', false]])
  assert.equal(supplement.props.fields[1].values!.length, 4)
  assert.equal('values' in supplement.props.fields[0], false)

  assert.deepEqual(g.tables.map((t) => [t.key, t.role, t.hit, t.file]),
    [['duyetToTrinh_capDuyet', 'value', 'FIRST', 'cap-duyet'], ['duyetToTrinh_dieuKien', 'reasons', 'COLLECT', 'dieu-kien']])
  assert.deepEqual(g.tables[0].rows[0], { id: 'r1', cells: ['== false', '-', '-', '-'], out: ['"ban-giam-doc"', '"Không xác định được đơn vị của người gửi"'], note: '' })
  assert.deepEqual(g.tables[0].outputs[0], { name: 'capDuyet', type: 'string', label: '',
    values: [{ from: 'group', code: 'ban-giam-doc', label: '' }, { from: 'custom', code: 'truong-phong', label: 'Trưởng phòng duyệt' }] })
  assert.equal((node(g, 'route') as RuleNode).props.table, 'duyetToTrinh_capDuyet')
  assert.deepEqual(g.document, { template: 'phieu-phe-duyet', ledger: { amount: 'soTien', unit: 'cb_don_vi' } })
  assert.deepEqual(g.screening!.fields, ['title', 'hangMuc', 'soTien', 'note'])
  assert.equal(g.screening!.criteria.length, 4)
  assert.equal(g.lookups.length, 2)
  assert.equal(g.nodes[0].kind, 'start')
  assert.deepEqual(g.nodes.map((n) => n.position), g.nodes.map((_, i) => ({ x: 280 * i, y: 0 })))
  assert.equal(diagram.start, 'start')
  assert.ok(diagram.nodes.some((n) => n.id === 'gwDecisionTp'))
})

test('de-nghi-chung opens as 2 approval tasks, 2 branches and 1 issue', () => {
  const { graph: g } = packageToGraph(CHUNG, ctx)
  assert.equal(g.viewOnly, null)
  assert.deepEqual(kinds(g, 'approvalTask').sort(), ['review', 'reviewLeader'])
  assert.deepEqual(kinds(g, 'approval'), [])
  assert.deepEqual(node(g, 'gwReview').props, { rows: ['duyet', 'tu-choi', 'bo-sung'].map((v, i) => ({ id: `r${i + 1}`, when: [{ var: 'decision', op: '==', value: v }], reason: '' })), otherwise: false })
  assert.deepEqual(node(g, 'gwApprover').props, { rows: [{ id: 'r1', when: [{ var: 'cb_found', op: '==', value: false }], reason: '' }], otherwise: true })
  assert.equal(g.edges.find((e) => e.source === 'gwApprover' && e.port === 'r1')!.target, 'reviewLeader')
  assert.equal(g.edges.find((e) => e.source === 'gwApprover' && e.port === 'otherwise')!.target, 'review')
  assert.deepEqual(edge(g, 'reviewDone'), { id: 'reviewDone', source: 'review', port: 'out', target: 'gwReview', label: '' })
  assert.deepEqual(kinds(g, 'issue'), ['issue'])
  assert.equal(g.dropped.filter((d) => d.startsWith('Chú thích:')).length, 2)
  assert.ok(!g.dropped.includes('Bản đặc tả nhúng'))
  assert.ok(g.dropped.every((d) => d.length <= 'Chú thích: '.length + 81))
  assert.equal(g.process.doc, '')
  assert.equal(g.screening, null)
  assert.deepEqual(g.document, { template: 'phieu-xac-nhan-chung', ledger: null })
})

test('a pinned package reads back with unpinned keys, as the unpinned one', () => {
  const pinned = pinDecisions(TO_TRINH.bpmn, TO_TRINH.dmns)
  assert.notEqual(pinned.bpmn, TO_TRINH.bpmn)
  const g = packageToGraph({ bpmn: pinned.bpmn, dmns: pinned.dmns.map(({ name, xml }) => ({ name, xml })) }, ctx).graph
  assert.deepEqual(g, packageToGraph(TO_TRINH, ctx).graph)
})

test('an unregistered lookup view gives one grouped source entry, not view-only', () => {
  const g = packageToGraph({ ...CHUNG, bpmn: CHUNG.bpmn.replace('can_bo:ma_cb', 'can_bo_x:ma_cb') }, ctx).graph
  assert.equal(g.viewOnly, null)
  assert.equal(g.imports!.unresolved.length, 1)
  const [u] = g.imports!.unresolved
  assert.deepEqual([u.id, u.kind, u.value, u.lookup, u.mappedTo], ['u1', 'source', 'can_bo_x', 'cb', null])
  assert.equal(u.uses[0].path, 'lookups[0].view')
  assert.deepEqual(u.uses, [{ node: null, path: 'lookups[0].view' }, { node: 'review', path: 'props.groupFrom' },
    { node: null, path: 'tables[deNghiChung_dieuKien].inputs' }])
  assert.ok(g.nodes.length > 0)
})

test('a view-only package keeps its unresolved entries without node references', () => {
  const bpmn = CHUNG.bpmn.replace('can_bo:ma_cb', 'can_bo_x:ma_cb').replace('targetRef="end-rejected"', 'targetRef="nope"')
  const g = packageToGraph({ ...CHUNG, bpmn }, ctx).graph
  assert.deepEqual(g.viewOnly, { reasons: ['Một luồng nối tới phần tử không có'] })
  assert.ok(g.imports!.unresolved[0].uses.every((u) => u.node === null))
})

test('a process without a start event reads without one', () => {
  const g = graphOf(`${STAFF('s1')}${END}${flow('f1', 's1', 'end-approved')}`)
  assert.equal(g.viewOnly, null)
  assert.deepEqual(kinds(g, 'start'), [])
})

test('a language failure is view-only with the validator message and no nodes', () => {
  const g = graphOf(`${START}<scriptTask id="s1"/>${END}`)
  assert.deepEqual(g.viewOnly, { reasons: ['Phần tử không được phép: <scriptTask id="s1">'] })
  assert.deepEqual([g.nodes, g.edges, g.notes], [[], [], []])
  assert.equal(g.process.key, 'mau-thu')
})

test('an unreadable file throws a 400 naming it', () => {
  assert.throws(() => packageToGraph({ bpmn: TO_TRINH.bpmn, dmns: [{ name: 'x.t1.dmn', xml: '<definitions' }] }, ctx),
    (e) => (e as HttpError).status === 400 && (e as HttpError).message === 'Tệp x.t1.dmn không đọc được')
})

const CONSTRUCTS = [
  ['a flow to a missing element', `${START}${flow('f1', 'start', 'nope')}`, 'Một luồng nối tới phần tử không có'],
  ['a condition off a non-gateway', `${START}${END}${flow('f1', 'start', 'end-approved', '${a == 1}')}`,
    'Một luồng nối có điều kiện nhưng không đi ra từ một bước chia trường hợp'],
  ['an unreadable condition', `${START}<exclusiveGateway id="gw" default="f3"/>${END}${flow('f1', 'start', 'gw')}${flow('f2', 'gw', 'end-approved', 'true')}${flow('f3', 'gw', 'end-approved')}`,
    'Một luồng nối có điều kiện chưa đọc được ở đây'],
  ['an implicit fork', `${START}${END}<endEvent id="end-rejected"/>${flow('f1', 'start', 'end-approved')}${flow('f2', 'start', 'end-rejected')}`,
    'Một bước có nhiều luồng ra không điều kiện'],
  ['a gateway with two plain flows', `${START}<exclusiveGateway id="gw"/>${END}<endEvent id="end-rejected"/>${flow('f1', 'start', 'gw')}${flow('f2', 'gw', 'end-approved')}${flow('f3', 'gw', 'end-rejected')}`,
    'Một bước chia trường hợp có nhiều luồng ra không điều kiện'],
  ['a non-interrupting timer', `${START}${STAFF('s1')}${TIMER('t1', 's1', 'false')}${END}${flow('f1', 'start', 's1')}${flow('f2', 's1', 'end-approved')}${flow('f3', 't1', 'end-approved')}`,
    'Một sự kiện kèm theo bước không phải hẹn giờ ngắt được hỗ trợ'],
  ['two timers on a task', `${START}${STAFF('s1')}${TIMER('t1', 's1')}${TIMER('t2', 's1')}${END}${flow('f1', 'start', 's1')}${flow('f2', 's1', 'end-approved')}${flow('f3', 't1', 'end-approved')}${flow('f4', 't2', 'end-approved')}`,
    'Bước "Làm" có hai hẹn giờ'],
  ['a default the gateway does not own', `${START}<exclusiveGateway id="gw" default="f1"/>${END}${flow('f1', 'start', 'gw')}${flow('f2', 'gw', 'end-approved')}`,
    'Một bước chia trường hợp có luồng mặc định không thuộc về nó'],
  ['an approval form with an extra field', `${START}<userTask id="u1" name="Duyệt" flowable:candidateGroups="phong-a">${approvalForm().replace('</extensionElements>', '<flowable:formProperty id="x" name="X" type="string"/></extensionElements>')}</userTask>${END}${flow('f1', 'start', 'u1')}${flow('f2', 'u1', 'end-approved')}`,
    'Bước "Duyệt" có biểu mẫu chưa hiện được ở đây'],
  ['a plain flow ahead of a conditional one', `${START}<exclusiveGateway id="gw"/>${END}<endEvent id="end-rejected"/>${flow('f1', 'start', 'gw')}${flow('f2', 'gw', 'end-approved')}${flow('f3', 'gw', 'end-rejected', '${a == 1}')}`,
    'Một bước chia trường hợp có luồng không điều kiện đứng trước luồng có điều kiện'],
  ['a locked form field', `${START}<userTask id="s1" flowable:candidateGroups="phong-a"><extensionElements><flowable:formProperty id="x" name="X" type="string" writable="false"/></extensionElements></userTask>${END}${flow('f1', 'start', 's1')}${flow('f2', 's1', 'end-approved')}`,
    'Một bước có biểu mẫu chưa hiện được ở đây'],
  ['a requester step with candidate groups', `${START}<userTask id="u1" flowable:assignee="\${initiator}" flowable:candidateGroups="phong-a"/>${END}${flow('f1', 'start', 'u1')}${flow('f2', 'u1', 'end-approved')}`,
    'Một bước chưa có loại khối tương ứng'],
  ['a revise field missing from the start form', `${START}<userTask id="u1" flowable:assignee="\${initiator}"><extensionElements><flowable:formProperty id="x" name="X" type="string"/></extensionElements></userTask>${END}${flow('f1', 'start', 'u1')}${flow('f2', 'u1', 'end-approved')}`,
    'Một bước có biểu mẫu chưa hiện được ở đây'],
  ['a staff form with an attachment', `${START}<userTask id="s1" flowable:candidateGroups="phong-a"><extensionElements><flowable:formProperty id="attachment" name="Tệp" type="string"/></extensionElements></userTask>${END}${flow('f1', 'start', 's1')}${flow('f2', 's1', 'end-approved')}`,
    'Một bước có biểu mẫu chưa hiện được ở đây'],
  ['a user task of no kind', `${START}<userTask id="u1" name="Ai đó"/>${END}${flow('f1', 'start', 'u1')}${flow('f2', 'u1', 'end-approved')}`,
    'Bước "Ai đó" chưa có loại khối tương ứng'],
]
for (const [what, body, reason] of CONSTRUCTS) {
  test(`view-only: ${what}`, () => {
    const g = graphOf(body)
    assert.deepEqual(g.viewOnly, { reasons: [reason] })
    assert.deepEqual([g.nodes, g.edges, g.notes], [[], [], []])
  })
}

test('language errors such as two starts stay editable', () => {
  const g = graphOf(`${START}<startEvent id="start2"/>${END}${flow('f1', 'start', 'end-approved')}${flow('f2', 'start2', 'end-approved')}`)
  assert.equal(g.viewOnly, null)
  assert.deepEqual(kinds(g, 'start').sort(), ['start', 'start2'])
})

const shape = (el: string, x: number, y: number, w: number, h: number) => `<bpmndi:BPMNShape id="${el}_di" bpmnElement="${el}"><dc:Bounds x="${x}" y="${y}" width="${w}" height="${h}"/></bpmndi:BPMNShape>`
const NOTED = `${START}${STAFF('s1')}${END}${flow('f1', 'start', 's1')}${flow('f2', 's1', 'end-approved')}
<textAnnotation id="note1"><text>Ghi chú một</text></textAnnotation><textAnnotation id="note2"><text>Ghi chú hai</text></textAnnotation><textAnnotation id="note3"><text>Rời</text></textAnnotation>
<association id="note1Link" sourceRef="s1" targetRef="note1"/><association id="link2" sourceRef="note2" targetRef="start"/>`

test('every node head with a BPMNShape gives the di layout and exact geometry', () => {
  const g = graphOf(NOTED, `
  <bpmndi:BPMNDiagram id="mau-thu_di"><bpmndi:BPMNPlane id="mau-thu_plane" bpmnElement="mau-thu">
    ${shape('start', 10.4, 20.6, 240, 96)}${shape('s1', 300, 0, 200.5, 80)}${shape('end-approved', 600, 0, 240, 96)}${shape('note1', 5, 300, 150, 60)}
  </bpmndi:BPMNPlane></bpmndi:BPMNDiagram>`)
  assert.equal(g.layout, 'di')
  assert.deepEqual(node(g, 'start').position, { x: 10, y: 21 })
  assert.deepEqual([node(g, 's1').position, node(g, 's1').size], [{ x: 300, y: 0 }, { w: 201, h: 80 }])
  assert.deepEqual([g.notes[0].position, g.notes[0].size], [{ x: 5, y: 300 }, { w: 150, h: 60 }])
})

test('a missing shape falls back to the auto layout', () => {
  const g = graphOf(NOTED, `<bpmndi:BPMNDiagram id="d"><bpmndi:BPMNPlane id="p" bpmnElement="mau-thu">${shape('start', 1, 1, 1, 1)}</bpmndi:BPMNPlane></bpmndi:BPMNDiagram>`)
  assert.equal(g.layout, 'auto')
  assert.deepEqual(g.nodes.map((n) => [n.id, n.position, n.size]), [['start', { x: 0, y: 0 }, { w: 96, h: 96 }],
    ['end-approved', { x: 280, y: 0 }, { w: 96, h: 96 }], ['s1', { x: 560, y: 0 }, { w: 96, h: 96 }]])
  assert.deepEqual(g.notes.map((n) => n.position), [{ x: 0, y: 160 }, { x: 280, y: 160 }, { x: 560, y: 160 }])
})

test('notes attach through an association in either direction', () => {
  const g = graphOf(NOTED)
  assert.deepEqual(g.notes.map((n) => [n.id, n.text, n.attachedTo, n.linkId]),
    [['note1', 'Ghi chú một', 's1', 'note1Link'], ['note2', 'Ghi chú hai', 'start', 'link2'], ['note3', 'Rời', null, null]])
  assert.equal(node(g, 's1').kind, 'staff')
  assert.deepEqual(node(g, 's1').props, { groups: ['phong-a'], groupFrom: null, fields: [] })
})

const APPROVAL = (duyet: string) => `${START}<userTask id="a1" name="Duyệt" flowable:candidateGroups="phong-a">${approvalForm(duyet)}</userTask>
${flow('f1', 'start', 'a1')}${flow('a1Done', 'a1', 'a1Gw')}<exclusiveGateway id="a1Gw"/>
${flow('f2', 'a1Gw', 'end-approved', "${ decision=='duyet' }")}${flow('f3', 'a1Gw', 'end-rejected', "${decision == 'tu-choi'}", ' name="Không"')}
${END}<endEvent id="end-rejected"/>`

test('an approval with a renamed decision folds and reports the label', () => {
  const g = graphOf(APPROVAL('Đồng ý'))
  assert.equal(node(g, 'a1').kind, 'approval')
  assert.deepEqual(node(g, 'a1').props, { groups: ['phong-a'], groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: false, confirm: null })
  assert.deepEqual(g.edges.filter((e) => e.source === 'a1').map((e) => [e.id, e.port, e.target, e.label]),
    [['f2', 'duyet', 'end-approved', ''], ['f3', 'tu-choi', 'end-rejected', 'Không']])
  assert.deepEqual(g.dropped, ['Nhãn biểu mẫu của bước "Duyệt" được thay bằng nhãn chuẩn'])
  assert.deepEqual(graphOf(APPROVAL('Duyệt')).dropped, [])
})

const HIDDEN_DMN = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="mauThuT1" name="Rẽ" namespace="https://placetflow.local/dmn">
  <decision id="mauThu_nhanh1" name="Rẽ">
    <decisionTable id="mauThu_nhanh1_bang" hitPolicy="FIRST">
      <input id="i1" label="Số tiền"><inputExpression id="e1" typeRef="number"><text>soTien</text></inputExpression></input>
      <output id="o1" name="nhanh1" typeRef="string"/>
      <output id="o2" name="lyDoChuyenCap" typeRef="string"/>
      <rule id="r1"><inputEntry id="r1i1"><text>&gt;= 1000</text></inputEntry><outputEntry id="r1o1"><text>"lon"</text></outputEntry><outputEntry id="r1o2"><text>"Số tiền lớn"</text></outputEntry></rule>
      <rule id="r2"><inputEntry id="r2i1"><text>-</text></inputEntry><outputEntry id="r2o1"><text>"khac"</text></outputEntry><outputEntry id="r2o2"><text>""</text></outputEntry></rule>
    </decisionTable>
  </decision>
</definitions>
`
const HIDDEN = `<startEvent id="start"><extensionElements><flowable:formProperty id="soTien" name="Số tiền" type="long" required="true"/></extensionElements></startEvent>
${flow('f1', 'start', 'gwDmn')}<serviceTask id="gwDmn" name="Rẽ" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>mauThu_nhanh1</flowable:string></flowable:field></extensionElements></serviceTask>
${flow('gwDmnDone', 'gwDmn', 'gw')}<exclusiveGateway id="gw" name="Rẽ" default="f3"/>
${flow('f2', 'gw', 'end-approved', "${nhanh1 == 'lon'}")}${flow('f3', 'gw', 'end-rejected')}${END}<endEvent id="end-rejected"/>`

test('a hidden branch table folds into one branch node', () => {
  const g = graphOf(HIDDEN, '', [{ name: 'mau-thu.t1.dmn', xml: HIDDEN_DMN }])
  assert.equal(g.viewOnly, null)
  assert.deepEqual(node(g, 'gw').props, { rows: [{ id: 'lon', when: [{ var: 'soTien', op: '>=', value: 1000 }], reason: 'Số tiền lớn' }], otherwise: true })
  assert.deepEqual(node(g, 'gw').parts, { dmn: { task: 'gwDmn', table: 'mauThu_nhanh1', flow: 'gwDmnDone' } })
  assert.equal(node(g, 'gwDmn'), undefined)
  assert.deepEqual(g.edges.map((e) => [e.id, e.source, e.port, e.target]),
    [['f1', 'start', 'out', 'gw'], ['f2', 'gw', 'lon', 'end-approved'], ['f3', 'gw', 'otherwise', 'end-rejected']])
  assert.deepEqual(g.tables.map((t) => [t.key, t.role, t.file, t.fileId]), [['mauThu_nhanh1', 'branch', 't1', 'mauThuT1']])
})

test('a folded hidden table is regenerated from its branch, not kept as stored', () => {
  const g = graphOf(HIDDEN, '', [{ name: 'mau-thu.t1.dmn', xml: HIDDEN_DMN.replace('label="Số tiền"', 'label="Khác"') }])
  const t = g.tables[0]
  assert.deepEqual(t.inputs, [{ var: 'soTien', type: 'number', label: 'Số tiền' }])
  assert.deepEqual(t.rows.map((r) => [r.cells, r.out]), [[['>= 1000'], ['"lon"', '"Số tiền lớn"']], [['-'], ['"khac"', '""']]])
})

test('a dmn task whose table is not a hidden branch table stays a rule', () => {
  const g = graphOf(HIDDEN.replace("nhanh1 == 'lon'", "nhanh1 == 'nho'"), '', [{ name: 'other.dmn', xml: HIDDEN_DMN }])
  assert.equal(node(g, 'gwDmn').kind, 'rule')
  assert.deepEqual((node(g, 'gw') as BranchNode).props.rows[0].when, [{ var: 'nhanh1', op: '==', value: 'nho' }])
  assert.deepEqual(g.tables.map((t) => [t.role, t.file]), [['value', 't1']])
})

const LOOKUP_CB = '<dataObject id="lookup_1_cb" name="lookup_1_cb" itemSubjectRef="xsd:string"><extensionElements><flowable:value>can_bo:ma_cb=initiator</flowable:value></extensionElements></dataObject>'
const guardedDmn = (rows: string) => HIDDEN_DMN.replace('<input id="i1" label="Số tiền"><inputExpression id="e1" typeRef="number"><text>soTien</text></inputExpression></input>',
  '<input id="i1" label="Tìm thấy cb"><inputExpression id="e1" typeRef="boolean"><text>cb_found</text></inputExpression></input><input id="i2" label="chuc_vu"><inputExpression id="e2" typeRef="string"><text>cb_chuc_vu</text></inputExpression></input>')
  .replace(/<rule id="r1">[\s\S]*<\/rule>/, rows)
const outs = (id: string, why: string) => `<outputEntry><text>"${id}"</text></outputEntry><outputEntry><text>"${why}"</text></outputEntry>`
const cells = (...c: string[]) => c.map((t) => `<inputEntry><text>${t}</text></inputEntry>`).join('')

test('a hidden row reads without the found guards the writer adds back', () => {
  const dmn = guardedDmn(`<rule>${cells('== true', '== &quot;a&quot;')}${outs('lon', 'Lý do')}</rule><rule>${cells('== true', '-')}${outs('co', '')}</rule><rule>${cells('-', '-')}${outs('khac', '')}</rule>`)
  const body = `${LOOKUP_CB}${HIDDEN}`
    .replace(`${flow('f3', 'gw', 'end-rejected')}`, `${flow('f4', 'gw', 'end-approved', "${nhanh1 == 'co'}")}${flow('f3', 'gw', 'end-rejected')}`)
  const g = graphOf(body, '', [{ name: 'mau-thu.t1.dmn', xml: dmn }])
  assert.equal(g.viewOnly, null)
  assert.deepEqual((node(g, 'gw') as BranchNode).props.rows, [
    { id: 'lon', when: [{ var: 'cb_chuc_vu', op: '==', value: 'a' }], reason: 'Lý do' },
    { id: 'co', when: [{ var: 'cb_found', op: '==', value: true }], reason: '' },
  ])
})

test('a hidden table whose rows would all be simple stays a rule', () => {
  const g = graphOf(HIDDEN, '', [{ name: 'mau-thu.t1.dmn', xml: HIDDEN_DMN.replace('<output id="o2" name="lyDoChuyenCap" typeRef="string"/>', '')
    .replace(/<outputEntry id="r\do2"><text>[^<]*<\/text><\/outputEntry>/g, '') }])
  assert.equal(g.viewOnly, null)
  assert.equal(node(g, 'gwDmn').kind, 'rule')
  assert.deepEqual((node(g, 'gw') as BranchNode).props.rows, [{ id: 'r1', when: [{ var: 'nhanh1', op: '==', value: 'lon' }], reason: '' }])
  assert.equal(g.tables[0].role, 'value')
})

test('a plain flow last on its gateway reads as Otherwise', () => {
  const g = graphOf(`${START}<exclusiveGateway id="gw"/>${END}<endEvent id="end-rejected"/>${flow('f1', 'start', 'gw')}${flow('f2', 'gw', 'end-rejected', '${a == 1}')}${flow('f3', 'gw', 'end-approved')}`)
  assert.equal(g.viewOnly, null)
  assert.deepEqual(node(g, 'gw').props, { rows: [{ id: 'r1', when: [{ var: 'a', op: '==', value: 1 }], reason: '' }], otherwise: true })
  assert.equal(edge(g, 'f3').port, 'otherwise')
})

test('readable and writable set to true still read', () => {
  const g = graphOf(`${START}<userTask id="s1" flowable:candidateGroups="phong-a"><extensionElements><flowable:formProperty id="x" name="X" type="string" readable="true" writable="true"/></extensionElements></userTask>${END}${flow('f1', 'start', 's1')}${flow('f2', 's1', 'end-approved')}`)
  assert.equal(g.viewOnly, null)
  assert.deepEqual((node(g, 's1') as StaffNode).props.fields, [{ id: 'x', name: 'X', type: 'string', required: false }])
})

test('an issue-document task without the issued gateway is an issueTask', () => {
  const g = graphOf(`${START}<serviceTask id="issue" name="Cấp" flowable:type="external-worker" flowable:topic="issue-document"/>${END}${flow('f1', 'start', 'issue')}${flow('f2', 'issue', 'end-approved')}`)
  assert.equal(g.viewOnly, null)
  assert.deepEqual([node(g, 'issue').kind, node(g, 'issue').parts, edge(g, 'f2').port], ['issueTask', {}, 'out'])
})

test('a view-only package leaves a hidden table its value role', () => {
  const g = graphOf(`${HIDDEN}${flow('fx', 'nope', 'end-approved')}`, '', [{ name: 'mau-thu.t1.dmn', xml: HIDDEN_DMN }])
  assert.deepEqual(g.viewOnly, { reasons: ['Một luồng nối tới phần tử không có'] })
  assert.equal(g.tables[0].role, 'value')
})

test('a shape with a missing bound falls back to the auto layout', () => {
  const g = graphOf(NOTED, `<bpmndi:BPMNDiagram id="d"><bpmndi:BPMNPlane id="p" bpmnElement="mau-thu">${shape('start', 1, 1, 240, 96)}${shape('end-approved', 1, 1, 240, 96)}<bpmndi:BPMNShape id="s1_di" bpmnElement="s1"><dc:Bounds x="1" y="1" width="240"/></bpmndi:BPMNShape></bpmndi:BPMNPlane></bpmndi:BPMNDiagram>`)
  assert.equal(g.layout, 'auto')
  assert.ok(g.nodes.every((n) => Number.isFinite(n.position.x) && n.size.w === 96))
})
