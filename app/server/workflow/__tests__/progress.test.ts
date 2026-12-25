// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { parseXml } from '../bpmn.ts'
import { answerSteps, flowGraph, endWarnings, endWord, outcomeOf, graphJson, requesterGraph, passedOver, planSteps, progressOf, withAnswers } from '../progress.ts'
import type { FlowGraphJson, FlowNode, PlannedStep } from '../types.ts'
import { build } from '../../builder/build.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import type { SpecApproval } from '../../builder/types.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'

const load = (file: string) => flowGraph(parseXml(readFileSync(new URL(`../../../processes/${file}`, import.meta.url))))
const xn = load('xac-nhan-sinh-vien.bpmn20.xml')
const dc = load('duyet-de-cuong.bpmn20.xml')
const tt = load('duyet-to-trinh.bpmn20.xml')
const ids = (steps: readonly PlannedStep[]) => steps.map((s) => [s.id, s.state])

const tbmOk = { step: 'Trưởng bộ môn duyệt', by: 'tbm.cntt', byName: 'Lê Văn C', at: '2026-10-30T02:00:00Z', decision: 'duyet', comment: '' }
const ask = { step: 'Phòng CTSV duyệt', by: 'canbo.ctsv', at: '2026-10-29T01:00:00Z', decision: 'bo-sung', comment: 'Ghi rõ phường' }
const ok = { ...ask, at: '2026-10-30T01:00:00Z', decision: 'duyet', comment: '' }

test('an end that is neither approved nor rejected is named in a warning, one line each; the others are not', () => {
  const ends = (...list: string[]) => endWarnings(flowGraph(parseXml(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="p"><startEvent id="s"/>${list.join('')}</process></definitions>`)))
  assert.deepEqual(ends('<endEvent id="end-approved"/>', '<endEvent id="end-approved-2" name="Xong"/>', '<endEvent id="end-rejected"/>'), [])
  const said = ends('<endEvent id="end-approved"/>', '<endEvent id="done" name="Đã giao"/>', '<endEvent id="End_1"/>')
  assert.equal(said.length, 2)
  assert.match(said[0], /“Đã giao”.*“Đã hủy”.*end-approved.*end-rejected/)
  assert.match(said[1], /“End_1”/)
})

test('flowGraph: start, node kinds and flags, sequence flows and boundary edges', () => {
  assert.equal(xn.start, 'start')
  assert.equal(xn.nodes.get('start')!.kind, 'startEvent')
  assert.equal(xn.nodes.get('ctsvReview')!.review, true)
  assert.equal(xn.nodes.get('ctsvReview')!.name, 'Phòng CTSV duyệt')
  assert.equal(xn.nodes.get('supplement')!.supplement, true)
  assert.equal(xn.nodes.get('supplement')!.review, false)
  assert.equal(xn.nodes.get('issue')!.issue, true)
  assert.equal(xn.nodes.get('issue')!.name, 'Cấp giấy')
  assert.equal(xn.nodes.get('rule')!.review, false)
  assert.equal(xn.nodes.get('gwDecisionCtsv')!.kind, 'exclusiveGateway')
  assert.equal(xn.nodes.get('end-approved')!.kind, 'endEvent')
  assert.equal(xn.nodes.has('approved'), false, 'a sequenceFlow is an edge, not a node')
  assert.deepEqual(xn.next.get('gwDecisionCtsv'), ['recheckLookup', 'end-rejected', 'supplement'])
  assert.deepEqual([...xn.next.get('screen')!].sort(), ['ctsvReview', 'screenTimeout'], 'attachedToRef is an edge to the boundary event')
  assert.deepEqual(xn.next.get('screenTimeout'), ['ctsvReview'])
  assert.deepEqual(xn.next.get('end-approved'), [])
})

test('planSteps from start: a single reviewer', () => {
  assert.deepEqual(ids(planSteps(xn)), [['ctsvReview', 'next'], ['issue', 'next']])
})

test('planSteps from start: a reviewer chain with a second reviewer', () => {
  // gwEntryTbm defaults to skipTbm (unknown course: Phòng Đào tạo looks first), so a path skips tbmReview: maybe, not next.
  assert.deepEqual(ids(planSteps(dc)), [['tbmReview', 'maybe'], ['pdtReview', 'next'], ['issue', 'next']])
})

test('planSteps from start: a step only some paths pass through is maybe', () => {
  assert.deepEqual(ids(planSteps(tt)), [['tpReview', 'maybe'], ['bgdReview', 'maybe'], ['issue', 'next']])
})

test('planSteps while waiting at a step: loops back through supplement / failed issue are not walked', () => {
  assert.deepEqual(ids(planSteps(tt, { current: 'tpReview' })), [['tpReview', 'current'], ['bgdReview', 'maybe'], ['issue', 'next']])
  assert.deepEqual(ids(planSteps(tt, { current: 'bgdReview' })), [['bgdReview', 'current'], ['issue', 'next']])
  assert.deepEqual(ids(planSteps(dc, { trail: [tbmOk], current: 'pdtReview' })), [['tbmReview', 'done'], ['pdtReview', 'current'], ['issue', 'next']])
})

test('planSteps: a step done twice (bổ sung then duyệt) shows twice', () => {
  assert.deepEqual(ids(planSteps(xn, { trail: [ask], current: 'supplement' })), [['ctsvReview', 'done'], ['supplement', 'current'], ['ctsvReview', 'next'], ['issue', 'next']])
  assert.deepEqual(ids(planSteps(xn, { trail: [ask, ok], ended: true, approved: true })), [['ctsvReview', 'done'], ['ctsvReview', 'done'], ['issue', 'done']])
  assert.deepEqual(ids(planSteps(xn, { trail: [{ ...ask, decision: 'tu-choi' }], ended: true })), [['ctsvReview', 'done']])
})

test('an answered question: whoever asked comes next while no step is open, and the answer stands beside its question', () => {
  const steps = planSteps(xn, { trail: [ask] })
  assert.deepEqual(ids(steps), [['ctsvReview', 'done'], ['ctsvReview', 'next'], ['issue', 'next']])
  const told = (o: Parameters<typeof planSteps>[1], ...at: string[]) => withAnswers(planSteps(xn, o), answerSteps(xn, at.map((x) => ({ at: x })), true)).map((s) => [s.id, s.state])
  assert.deepEqual(told({ trail: [ask] }, '2026-10-29T02:00:00Z'), [['ctsvReview', 'done'], ['supplement', 'done'], ['ctsvReview', 'next'], ['issue', 'next']])
  assert.deepEqual(told({ trail: [ask, ok], ended: true, approved: true }, '2026-10-29T02:00:00Z'), [['ctsvReview', 'done'], ['supplement', 'done'], ['ctsvReview', 'done'], ['issue', 'done']])
  assert.deepEqual(told({ trail: [ask], current: 'supplement' }), [['ctsvReview', 'done'], ['supplement', 'current'], ['ctsvReview', 'next'], ['issue', 'next']], 'not answered yet')
})

test('planSteps: done steps carry the trail fields', () => {
  const [step] = planSteps(dc, { trail: [tbmOk], current: 'pdtReview' })
  assert.equal(step.byName, 'Lê Văn C')
  assert.deepEqual(step, { id: 'tbmReview', name: 'Trưởng bộ môn duyệt', state: 'done', by: 'tbm.cntt', byName: 'Lê Văn C', at: '2026-10-30T02:00:00Z', decision: 'duyet', comment: '' })
  const [old] = planSteps(xn, { trail: [ask], current: 'supplement' })
  assert.equal('byName' in old, false, 'a trail row without byName stays without it')
  assert.equal(old.by, 'canbo.ctsv')
})

test('planSteps: a trail row naming no review step keeps its name under trail-<i>; an unknown current is ignored', () => {
  const stray = { step: 'Bước đã bị xóa', by: 'x', at: '2026-10-28T01:00:00Z', decision: 'duyet', comment: '' }
  assert.deepEqual(ids(planSteps(xn, { trail: [stray], current: 'ctsvReview' })), [['trail-0', 'done'], ['ctsvReview', 'current'], ['issue', 'next']])
  assert.equal(planSteps(xn, { trail: [stray] })[0].name, 'Bước đã bị xóa')
  assert.deepEqual(ids(planSteps(xn, { current: 'noSuchTask' })), [['ctsvReview', 'next'], ['issue', 'next']])
})

test('planSteps: an approved request without an issue node adds no step', () => {
  const noIssue = flowGraph(parseXml(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn">
    <process id="p"><startEvent id="s"/><sequenceFlow id="f0" sourceRef="s" targetRef="A"/>
    <userTask id="A" name="A"><extensionElements><flowable:formProperty id="decision" type="enum"/></extensionElements></userTask>
    <sequenceFlow id="f1" sourceRef="A" targetRef="end-approved"/><endEvent id="end-approved"/></process></definitions>`))
  assert.deepEqual(ids(planSteps(noIssue)), [['A', 'next']], 'the target is end-approved when nothing issues a document')
  assert.deepEqual(ids(planSteps(noIssue, { trail: [{ step: 'A', decision: 'duyet' }], ended: true, approved: true })), [['A', 'done']])
})

test('progressOf: distinct done + current + next, maybe excluded', () => {
  assert.deepEqual(progressOf(planSteps(xn, { current: 'ctsvReview' }), xn), { at: 1, of: 2 })
  assert.deepEqual(progressOf(planSteps(dc, { trail: [tbmOk], current: 'pdtReview' }), dc), { at: 2, of: 3 })
  assert.deepEqual(progressOf(planSteps(tt, { current: 'tpReview' }), tt), { at: 1, of: 2 })
  assert.equal(progressOf(planSteps(xn, { trail: [ask, ok], ended: true, approved: true }), xn), null)
  assert.equal(progressOf(planSteps(xn), xn), null, 'no current step, no progress')
})

test('progressOf: a step sent back for supplement is not finished until it is done for good', () => {
  // waiting at the requester's supplement task: it is current (so not null) but not a counted step
  assert.deepEqual(progressOf(planSteps(xn, { trail: [ask], current: 'supplement' }), xn), { at: 1, of: 2 })
  // back at CTSV after one supplement round, with "Cấp giấy" still to come
  assert.deepEqual(progressOf(planSteps(xn, { trail: [ask], current: 'ctsvReview' }), xn), { at: 1, of: 2 })
})

test('progressOf: without the graph nothing is excluded by node kind', () => {
  assert.deepEqual(progressOf(planSteps(xn, { trail: [ask], current: 'supplement' })), { at: 1, of: 3 })
  assert.deepEqual(progressOf(planSteps(dc, { trail: [tbmOk], current: 'pdtReview' })), { at: 2, of: 3 })
})

test('planSteps stops on a pure loop (A -> gateway -> A) and on a loop of gateways', () => {
  const loop = flowGraph(parseXml(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn">
    <process id="p"><startEvent id="s"/><sequenceFlow id="f0" sourceRef="s" targetRef="A"/>
    <userTask id="A" name="A"><extensionElements><flowable:formProperty id="decision" type="enum"/></extensionElements></userTask>
    <sequenceFlow id="f1" sourceRef="A" targetRef="gw"/><exclusiveGateway id="gw"/>
    <sequenceFlow id="f2" sourceRef="gw" targetRef="A"/><sequenceFlow id="f3" sourceRef="gw" targetRef="end-approved"/>
    <sequenceFlow id="f4" sourceRef="gw" targetRef="g1"/>
    <exclusiveGateway id="g1"/><exclusiveGateway id="g2"/>
    <sequenceFlow id="f5" sourceRef="g1" targetRef="g2"/><sequenceFlow id="f6" sourceRef="g2" targetRef="g1"/>
    <endEvent id="end-approved"/></process></definitions>`))
  assert.deepEqual(ids(planSteps(loop)), [['A', 'next']])
  assert.deepEqual(ids(planSteps(loop, { current: 'A' })), [['A', 'current']])
  assert.deepEqual(progressOf(planSteps(loop, { current: 'A' })), { at: 1, of: 1 })
  assert.deepEqual(ids(planSteps(loop, { trail: [{ step: 'A', decision: 'duyet' }] })), [['A', 'done']])
})

// A step that escalates has a gateway going straight to issuing, so breadth first reaches issuing ahead of the steps after it.
const shaped = (...steps: Array<[string, Partial<SpecApproval>]>) => {
  const spec = normalizeSpec(JSON.parse(readFileSync(new URL('../../../examples/specs/company.json', import.meta.url)) as unknown as string))
  const step = (id: string, extra?: Partial<SpecApproval>): SpecApproval => ({ id: `${id}Review`, name: id, group: ['nhan-vien'], decisions: ['duyet', 'tu-choi'], ...extra })
  spec.approvals = [...steps.map(([id, extra]) => step(id, extra)), step('c')]
  return flowGraph(parseXml(build(spec, SOURCES).bpmn))
}
const up = { escalateIf: { var: 'cb_found', value: false } }
const only = { onlyIf: { var: 'cb_found', value: true } }

test('planSteps lists issuing after every approval: two steps that escalate', () => {
  const g = shaped(['a', up], ['b', up])
  assert.deepEqual(ids(planSteps(g)), [['aReview', 'next'], ['bReview', 'maybe'], ['cReview', 'maybe'], ['issue', 'next']])
  assert.deepEqual(ids(planSteps(g, { current: 'aReview' })), [['aReview', 'current'], ['bReview', 'maybe'], ['cReview', 'maybe'], ['issue', 'next']])
  assert.deepEqual(ids(planSteps(g, { current: 'bReview' })), [['bReview', 'current'], ['cReview', 'maybe'], ['issue', 'next']])
})

test('planSteps lists issuing after every approval: an escalating step, then one that only some requests pass', () => {
  const g = shaped(['a', up], ['b', only])
  assert.deepEqual(ids(planSteps(g)), [['aReview', 'next'], ['bReview', 'maybe'], ['cReview', 'maybe'], ['issue', 'next']])
  assert.deepEqual(ids(planSteps(g, { current: 'aReview' })), [['aReview', 'current'], ['bReview', 'maybe'], ['cReview', 'maybe'], ['issue', 'next']])
  assert.deepEqual(ids(planSteps(g, { current: 'bReview' })), [['bReview', 'current'], ['cReview', 'next'], ['issue', 'next']])
})

test('planSteps keeps the plans of the example process and the company spec', () => {
  const chung = flowGraph(parseXml(readFileSync(new URL('../../../examples/de-nghi-chung/de-nghi-chung.bpmn20.xml', import.meta.url))))
  const company = flowGraph(parseXml(build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../examples/specs/company.json', import.meta.url)) as unknown as string)), SOURCES).bpmn))
  assert.deepEqual(ids(planSteps(chung)), [['review', 'maybe'], ['reviewLeader', 'maybe'], ['issue', 'next']])
  assert.deepEqual(ids(planSteps(company)), [['buoc1Review', 'maybe'], ['buoc2Review', 'maybe'], ['issue', 'next']])
})


const labelOf = (g: FlowGraphJson, from: string, to: string) => g.edges.find((e) => e.from === from && e.to === to)!
const INLINE = (flows: string) => parseXml(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">
  <startEvent id="s"/><userTask id="a"/><endEvent id="e"/>${flows}</process></definitions>`)

test('graphJson carries branch labels and timers', () => {
  const g = JSON.parse(JSON.stringify(graphJson(tt))) as FlowGraphJson
  assert.equal(g.start, 'start')
  assert.deepEqual(Object.keys(g.nodes[0]).sort(), ['id', 'issue', 'kind', 'name', 'review', 'supplement'])
  assert.deepEqual(g.nodes.find((n) => n.id === 'tpReview')!.review, true)
  const t = g.nodes.find((n) => n.id === 'screenTimeout')!
  assert.equal(t.attachedTo, 'screen')
  assert.equal(t.duration, 'PT2M')
  assert.ok(g.edges.some((e) => e.from === 'screen' && e.to === 'screenTimeout'), 'the boundary edge is kept')
  assert.equal(labelOf(g, 'gwDecisionTp', 'recheckLookup').label, 'Duyệt')
  assert.equal(labelOf(g, 'gwDecisionTp', 'end-rejected').label, 'Từ chối')
  assert.equal(labelOf(g, 'gwDecisionTp', 'supplement').label, 'Bổ sung')
  assert.equal(labelOf(g, 'gwIssued', 'end-approved').label, 'Đã cấp')
  assert.ok(!('label' in labelOf(g, 'start', 'lookup')))
})

test('the condition fallback labels a flow with no name', () => {
  const g = graphJson(flowGraph(INLINE(`<sequenceFlow id="f" sourceRef="s" targetRef="a"><conditionExpression>\${decision == 'bo-sung'}</conditionExpression></sequenceFlow>`)))
  assert.equal(g.edges[0].label, 'Bổ sung')
})

test('a flow name wins over the condition fallback', () => {
  const g = graphJson(flowGraph(INLINE(`<sequenceFlow id="f" sourceRef="s" targetRef="a" name="Đồng ý"><conditionExpression>\${decision == 'duyet'}</conditionExpression></sequenceFlow>`)))
  assert.equal(g.edges[0].label, 'Đồng ý')
})

test('requesterGraph keeps only start, people, paper and ends, contracting edges through the rest', () => {
  const r = requesterGraph(graphJson(tt))
  assert.deepEqual(r.nodes.map((n) => n.id).sort(), ['bgdReview', 'end-approved', 'end-rejected', 'issue', 'start', 'supplement', 'tpReview'])
  const has = (from: string, to: string) => r.edges.some((e) => e.from === from && e.to === to)
  assert.ok(has('start', 'tpReview') && has('start', 'bgdReview'))
  assert.ok(has('tpReview', 'bgdReview') && has('tpReview', 'issue') && has('tpReview', 'end-rejected'))
  assert.ok(has('issue', 'end-approved') && has('issue', 'bgdReview'), 'a failed issue returns to the last person')
  assert.ok(r.edges.every((e) => e.from !== e.to), 'a loop through the supplement step leaves no edge to itself')
  assert.equal(new Set(r.edges.map((e) => `${e.from}>${e.to}`)).size, r.edges.length)
  assert.ok(r.nodes.some((n) => n.supplement), 'the supplement step stays in the requester picture')
  const label = (from: string, to: string) => r.edges.find((e) => e.from === from && e.to === to)?.label
  assert.equal(label('tpReview', 'supplement'), 'Bổ sung')
  assert.equal(label('tpReview', 'end-rejected'), 'Từ chối')
  assert.equal(label('issue', 'end-approved'), 'Đã cấp')
})

test('requesterGraph drops a label when paths disagree', () => {
  const n = (id: string, kind = 'endEvent') => ({ id, kind, name: '', review: false, supplement: false, issue: false })
  const r = requesterGraph({ start: 'a', nodes: [n('a'), n('m1', 'exclusiveGateway'), n('m2', 'exclusiveGateway'), n('b')],
    edges: [{ from: 'a', to: 'm1', label: 'X' }, { from: 'a', to: 'm2', label: 'Y' }, { from: 'm1', to: 'b' }, { from: 'm2', to: 'b' }] })
  assert.deepEqual(r.edges, [{ from: 'a', to: 'b' }])
})

test('outcomeOf reads every approved and rejected end id, and any other end as cancelled', () => {
  for (const id of ['end-approved', 'end-approved-2', 'end-approved-x1']) assert.equal(outcomeOf(id), 'approved')
  for (const id of ['end-rejected', 'end-rejected-2']) assert.equal(outcomeOf(id), 'rejected')
  for (const id of ['end-approved-', 'end-approvedX', 'end-Approved', 'end', '', null, undefined]) assert.equal(outcomeOf(id), 'cancelled')
  assert.deepEqual([outcomeOf(null, 'rut-lai'), outcomeOf(null, 'het-gio'), endWord(null, {}, 'rut-lai')], ['withdrawn', 'cancelled', 'Đã rút lại'], 'its sender took it back')
})

test('endWord says approved only when a review step decided', () => {
  const trail = (...decisions: string[]) => ({ approvalTrail: JSON.stringify(decisions.map((decision) => ({ step: 'Duyệt', by: 'a', decision }))) })
  assert.deepEqual(['end-approved-2', 'end-rejected', null].map((id) => endWord(id, trail('bo-sung', 'duyet'))), ['Đã duyệt', 'Từ chối', 'Đã hủy'])
  for (const vars of [{}, trail(), trail('bo-sung'), { approvalTrail: 'hỏng' }]) assert.deepEqual(['end-approved', 'end-rejected', null].map((id) => endWord(id, vars)), ['Hoàn thành', 'Từ chối', 'Đã hủy'])
})

test('no server file compares end ids itself', () => {
  const dir = new URL('../../', import.meta.url)
  const offenders = (readdirSync(dir, { recursive: true }) as string[]).map((f) => f.replaceAll('\\', '/')).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts') && !f.includes('__tests__') && !['workflow/progress.ts', 'builder/build.ts'].includes(f))
    .filter((f) => /end-(approved|rejected)/.test(readFileSync(new URL(f, dir), 'utf8')))
  assert.deepEqual(offenders, [])
})

test('with no issue step, a step is certain when every approved end needs it', () => {
  const node = (id: string, extra: Partial<FlowNode> = {}): [string, FlowNode] => [id, { id, kind: id.startsWith('end') ? 'endEvent' : 'userTask', name: id, review: !id.startsWith('end') && id !== 'gw', supplement: false, issue: false, ...extra }]
  const graph = { start: 's', nodes: new Map([node('s', { kind: 'startEvent', review: false }), node('a'), node('gw', { kind: 'exclusiveGateway', review: false }), node('b'), node('end-approved'), node('end-approved-2'), node('end-rejected')]),
    next: new Map([['s', ['a']], ['a', ['gw']], ['gw', ['end-approved', 'end-approved-2', 'b']], ['b', ['end-rejected']], ['end-approved', []], ['end-approved-2', []], ['end-rejected', []]]) }
  assert.deepEqual(planSteps(graph).map(({ id, state }) => [id, state]), [['a', 'next'], ['b', 'maybe']])
})

const STAFF_BPMN = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="p" isExecutable="true">
    <startEvent id="start"/>
    <sequenceFlow id="f1" sourceRef="start" targetRef="nhap"/>
    <userTask id="nhap" name="Phòng TC nhập số liệu" flowable:candidateGroups="tc"><extensionElements><flowable:formProperty id="soLieu" name="Số liệu" type="long" required="true"/></extensionElements></userTask>
    <sequenceFlow id="f2" sourceRef="nhap" targetRef="duyet"/>
    <userTask id="duyet" name="Lãnh đạo duyệt" flowable:candidateGroups="ld"><extensionElements><flowable:formProperty id="decision" name="Quyết định" type="enum" required="true"><flowable:value id="duyet" name="Duyệt"/></flowable:formProperty></extensionElements></userTask>
    <sequenceFlow id="f3" sourceRef="duyet" targetRef="end-approved"/>
    <endEvent id="end-approved"/>
  </process>
</definitions>`

test('a staff step is flagged, kept for the requester, listed ahead, and not counted in "bước x/y"', () => {
  const graph = flowGraph(parseXml(STAFF_BPMN))
  assert.equal(graph.nodes.get('nhap')!.staff, true)
  assert.equal(graph.nodes.get('duyet')!.staff, false)
  const json = graphJson(graph)
  assert.equal(json.nodes.find((n) => n.id === 'nhap')!.staff, true)
  assert.equal('staff' in json.nodes.find((n) => n.id === 'duyet')!, false)
  assert.ok(requesterGraph(json).nodes.some((n) => n.id === 'nhap'))
  const steps = planSteps(graph, { current: 'nhap' })
  assert.deepEqual(steps.map(({ id, state }) => [id, state]), [['nhap', 'current'], ['duyet', 'next']])
  assert.deepEqual(progressOf(steps, graph), { at: 1, of: 1 })
})

test('passedOver: the review a case went past, also after it was decided; not one that was done, is open or may still come', () => {
  const over = (o: Parameters<typeof planSteps>[1]) => passedOver(tt, planSteps(tt, o))
  const by = (step: string) => ({ step, by: 'x', at: '2026-10-30T02:00:00Z', decision: 'duyet', comment: '' })
  assert.deepEqual(over({ current: 'bgdReview' }), ['Trưởng phòng duyệt'])
  assert.deepEqual(over({ trail: [by('Ban Giám đốc duyệt')], ended: true, approved: true }), ['Trưởng phòng duyệt'])
  assert.deepEqual(over({ current: 'tpReview' }), [], 'the next level may still come')
  assert.deepEqual(over({ trail: [by('Trưởng phòng duyệt')], current: 'bgdReview' }), [])
  assert.deepEqual(over({ current: null }), [], 'nobody has it yet')
})
