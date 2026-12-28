// SPDX-License-Identifier: Apache-2.0
// What an uploaded BPMN can do that the canvas never draws: a case on two paths at once, or an answer that no approver gave. Either
// one lets a write or a paper go by an approval, so a file that writes or issues must keep to one path (single-path.ts).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { placeProblems, validatePackage } from '../validate.ts'
import { isReview, parseXml } from '../bpmn.ts'
import { flowGraph } from '../progress.ts'
import { SOURCES as BASE } from '../../../test/support/test-sources.ts'

const SOURCES = { ...BASE, ngoai: { view: 'ngoai', nhan: 'Nguồn', phong_ban: 'Phòng A', ca_nhan: false, cot_nhom_duyet: [], cot: { ma: { nhan: 'Mã', kieu: 'text', thu_tu: 1 }, ten: { nhan: 'Tên', kieu: 'text', thu_tu: 2 } } } }
const DECL = JSON.stringify({ view: 'ngoai', op: 'them', key: { column: 'ma', from: 'note' }, fields: [{ column: 'ten', from: 'title' }] })
const VALUES = '<flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/><flowable:value id="bo-sung" name="Bổ sung"/>'
const DECISION = `<flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">${VALUES}</flowable:formProperty>`
const task = (id: string, name: string, fields = DECISION, attrs = '') => `<userTask id="${id}" name="${name}" flowable:candidateGroups="phong-a" ${attrs}><extensionElements>${fields}</extensionElements></userTask>`
const flow = (id: string, from: string, to: string, cond = '') => `<sequenceFlow${id && ` id="${id}"`} sourceRef="${from}" targetRef="${to}">${cond && `<conditionExpression xsi:type="tFormalExpression">\${${cond}}</conditionExpression>`}</sequenceFlow>`
const timer = (id: string, on: string, attrs = '') => `<boundaryEvent id="${id}" name="Quá hạn" attachedToRef="${on}" ${attrs}><timerEventDefinition><timeDuration>P1D</timeDuration></timerEventDefinition></boundaryEvent>`
const WORK = {
  write: '<serviceTask id="w" name="Ghi sổ" flowable:type="external-worker" flowable:topic="ghi-du-lieu"/>',
  issue: '<serviceTask id="w" name="Cấp giấy" flowable:type="external-worker" flowable:topic="issue-document"/>',
  none: '<serviceTask id="w" name="Tra" flowable:type="external-worker" flowable:topic="lookup"/>',
}
const file = (kind: keyof typeof WORK, body: string) => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" targetNamespace="t">
<process id="thu-nghiem" name="Thử" isExecutable="true">${kind === 'write' ? `<dataObject id="ghi_w" name="ghi_w"><extensionElements><flowable:value>${DECL.replaceAll('"', '&quot;')}</flowable:value></extensionElements></dataObject>` : ''}
<startEvent id="start"><extensionElements><flowable:formProperty id="title" name="Tiêu đề" type="string" required="true"/><flowable:formProperty id="note" name="Ghi chú" type="string" required="true"/></extensionElements></startEvent>
${body}${WORK[kind]}<endEvent id="end-approved"/><endEvent id="end-rejected"/>${flow('fe', 'w', 'end-approved')}</process></definitions>`
const verdict = (kind: keyof typeof WORK, body: string): string => { try { validatePackage({ bpmn: file(kind, body), dmns: [] }, SOURCES); return '' } catch (e) { return (e as Error).message } }

const A = task('a', 'Duyệt một')
const GW = '<exclusiveGateway id="gw" default="fr"/>' + flow('fg', 'a', 'gw') + flow('fr', 'gw', 'end-rejected')
const OK = flow('fs', 'start', 'a') + A + GW + flow('fw', 'gw', 'w', "decision == 'duyet'")
const REFUSED: [string, string, RegExp][] = [
  ['a default way on a user task', flow('fs', 'start', 'a') + task('a', 'Duyệt một', DECISION, 'default="fw"') + flow('fw', 'a', 'w', "decision == 'duyet'") + flow('fb', 'a', 'end-rejected', "decision == 'bo-sung'"), /Duyệt một.*mặc định/],
  ['a default way that belongs to another branch', OK.replace('default="fr"', 'default="fs"'), /gw.*mặc định/],
  ['a step that only shows the decision', flow('fs', 'start', 'a') + A + GW.replace('targetRef="end-rejected"', 'targetRef="c"') + task('c', 'Xem lại', DECISION.replace('type="enum"', 'type="enum" writable="false"')) + flow('fw', 'gw', 'w', "decision == 'duyet'") + flow('fc', 'c', 'w'), /Duyệt một.*khi chưa ai duyệt/],
  ['a step whose decision is hidden', flow('fs', 'start', 'c') + task('c', 'Xem lại', DECISION.replace('type="enum"', 'type="enum" readable="false"')) + flow('fc', 'c', 'w'), /duyệt/],
  // The engine takes a value for it all the same.
  ['a hidden decision behind an approval', OK.replace('sourceRef="gw" targetRef="w"', 'sourceRef="gw" targetRef="c"') + task('c', 'Xem lại', DECISION.replace('type="enum"', 'type="enum" writable="true" readable="false"')) + flow('fc', 'c', 'w'), /Xem lại.*ẩn/],
  ['two ways out of the start', OK + flow('fs2', 'start', 'c') + task('c', 'Duyệt hai') + flow('fc', 'c', 'end-rejected'), /start.*cùng lúc/],
  ['two ways out of an approval', OK + flow('f2', 'a', 'end-rejected'), /Duyệt một.*cùng lúc/],
  ['two conditions that can both hold', flow('fs', 'start', 'a', "title == 'x'") + flow('fs2', 'start', 'c', "note == 'y'") + A + GW + flow('fw', 'gw', 'w', "decision == 'duyet'") + task('c', 'Duyệt hai') + flow('fc', 'c', 'end-rejected'), /start.*cùng lúc/],
  ['two texts one number equals', flow('fs', 'start', 'a', "note == '5'") + flow('fs2', 'start', 'c', "note == '05'") + A + GW + flow('fw', 'gw', 'w', "decision == 'duyet'") + task('c', 'Duyệt hai') + flow('fc', 'c', 'end-rejected'), /start.*cùng lúc/],
  ['a condition beside a way without one', OK.replace(flow('fg', 'a', 'gw'), flow('fg', 'a', 'gw') + flow('fx', 'a', 'end-rejected', "decision == 'bo-sung'")), /Duyệt một.*cùng lúc/],
  ['two starts', OK + '<startEvent id="start2"/>' + flow('fs2', 'start2', 'a'), /một điểm bắt đầu/],
  ['a timer that leaves its step open', OK + timer('t', 'a', 'cancelActivity="false"') + flow('ft', 't', 'end-rejected'), /Quá hạn.*cùng lúc/],
  ['two ways out of a timer', OK + timer('t', 'a') + flow('ft', 't', 'end-rejected') + flow('ft2', 't', 'end-rejected'), /Quá hạn.*cùng lúc/],
  ['a boundary event with no timer', OK + '<boundaryEvent id="t" name="Quá hạn" attachedToRef="a"/>' + flow('ft', 't', 'end-rejected'), /Quá hạn/],
  ['a decision that may be left empty', OK.replace('type="enum" required="true"', 'type="enum"'), /Duyệt một.*quyết định/],
  ['a decision typed as text', OK.replace(DECISION, '<flowable:formProperty id="decision" name="Quyết định" type="string" required="true"/>'), /Duyệt một.*quyết định/],
  ['a decision with no answer to choose', OK.replace(VALUES, ''), /Duyệt một.*quyết định/],
  ['two decisions on one form', OK.replace(DECISION, DECISION + DECISION), /Duyệt một.*quyết định/],
  ['rights written in another way', OK.replace('type="enum"', 'type="enum" writable="TRUE"'), /Duyệt một.*writable/],
  ['a flow with no id, read before the answer', flow('fs', 'start', 'a') + A + flow('fg', 'a', 'gw') + '<exclusiveGateway id="gw"/>' + flow('', 'gw', 'w') + flow('fr', 'gw', 'end-rejected', "decision == 'tu-choi'"), /Từ chối.*khi chưa ai duyệt/],
  ['a note of exception on a step that decides nothing', OK.replace('sourceRef="gw" targetRef="w"', 'sourceRef="gw" targetRef="c"') + task('c', 'Ghi chú', DECISION.replace('type="enum"', 'type="enum" writable="false"') + '<flowable:formProperty id="exceptionNote" name="Lý do" type="string"/>') + flow('fc', 'c', 'w'), /Ghi chú.*quyết định/],
  ['two conditions on one way', OK.replace("== 'duyet'}</conditionExpression>", "== 'duyet'}</conditionExpression><conditionExpression xsi:type=\"tFormalExpression\">${decision == 'tu-choi'}</conditionExpression>"), /điều kiện/],
]
for (const kind of ['write', 'issue'] as const) {
  for (const [name, body, says] of REFUSED) test(`${kind}: refused with ${name}`, () => {
    assert.match(verdict(kind, body), says)
    // The same words mark what is already deployed on the administration list.
    assert.match(placeProblems(parseXml(file(kind, body))).join('; '), says)
  })
  test(`${kind}: one path is fine, with a branch, with exclusive answers straight from the approval, and with a timer`, () => {
    assert.equal(verdict(kind, OK), '')
    assert.equal(verdict(kind, flow('fs', 'start', 'a') + A + flow('fw', 'a', 'w', "decision == 'duyet'") + flow('fr', 'a', 'end-rejected', "decision == 'tu-choi'") + flow('fb', 'a', 'end-rejected', "decision == 'bo-sung'")), '')
    assert.equal(verdict(kind, OK + timer('t', 'a', 'cancelActivity="true"') + flow('ft', 't', 'end-rejected')), '')
    assert.equal(verdict(kind, OK.replace('sourceRef="gw" targetRef="w"', 'sourceRef="gw" targetRef="c"') + task('c', 'Nhập thêm', DECISION.replace('type="enum"', 'type="enum" writable="false"')) + flow('fc', 'c', 'w')), '', 'a later step may show the decision')
  })
}

test('a file that neither writes nor issues may still split, but a default way stays with branches', () => {
  assert.equal(verdict('none', OK + flow('fs2', 'start', 'c') + task('c', 'Duyệt hai') + flow('fc', 'c', 'end-rejected')), '')
  assert.match(verdict('none', REFUSED[0]![1]), /mặc định/)
})

test('a case on two ways at once is judged by how each of them ends', () => {
  const says = (body: string): string[] => placeProblems(parseXml(file('none', body))).filter((p) => p.startsWith('Bấm'))
  const answers = (id: string, yes: string, no: string) => flow(id + 'y', id, yes, "decision == 'duyet'") + flow(id + 'n', id, no, "decision == 'tu-choi'") + flow(id + 'm', id, 'end-rejected', "decision == 'bo-sung'")
  const wrong = flow('fs', 'start', 'a') + A + answers('a', 'w', 'end-approved')
  const refusal = 'Bấm "Từ chối" ở bước "Duyệt một" nhưng hồ sơ kết thúc là được duyệt: hãy nối đường này tới kết quả bị từ chối'
  const remind = (on: string, to = 'end-approved') => timer('nhac' + on, on, 'cancelActivity="false"') + task('viec' + on, 'Nhắc việc', '') + flow('n1' + on, 'nhac' + on, 'viec' + on) + flow('n2' + on, 'viec' + on, to)
  assert.deepEqual(says(wrong), [refusal])
  // A reminder beside the approval, or anywhere before it, does not change what the answer leads to.
  assert.deepEqual(says(wrong + remind('a')), [refusal])
  assert.deepEqual(says(flow('fs', 'start', 'c') + task('c', 'Nhập', '') + flow('fc', 'c', 'a') + A + answers('a', 'w', 'end-approved') + remind('c')), [refusal])
  // On the way of the answer every end counts, a split or not.
  const behind = flow('fs', 'start', 'a') + A + answers('a', 'w', 'c') + task('c', 'Nhập', '') + flow('fc', 'c', 'end-approved')
  assert.deepEqual(says(behind + remind('c')), [refusal])
  assert.deepEqual(says(behind + remind('c', 'end-rejected')), [])
  assert.deepEqual(says(behind + flow('fc2', 'c', 'end-rejected')), [])
  // A step on one of two ways, or on the reminder's own way, does not say how the case ends.
  assert.deepEqual(says(wrong + flow('fs2', 'start', 'c') + task('c', 'Nhập', '') + flow('fc', 'c', 'end-rejected')), [])
  assert.deepEqual(says(OK + timer('nhac', 'a', 'cancelActivity="false"') + flow('n1', 'nhac', 'c') + task('c', 'Xem lời nhắc') + flow('fc', 'c', 'end-rejected')), [])
})

test('a step is a review by one rule: the person can see and answer its decision', () => {
  const of = (attrs: string) => flowGraph(parseXml(file('none', OK.replace('type="enum"', `type="enum" ${attrs}`)))).nodes.get('a')!
  assert.deepEqual(['', 'writable="true"', 'writable="false"', 'readable="false"'].map((x) => [of(x).review, of(x).staff]), [[true, false], [true, false], [false, true], [false, true]])
  assert.deepEqual([{ writable: true }, { writable: true, readable: true }, { writable: false }, { writable: true, readable: false }].map((p) => isReview([{ id: 'decision', ...p }])), [true, true, false, false])
})
