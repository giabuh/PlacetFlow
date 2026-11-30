// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml, byTag, NS } from '../bpmn.ts'
import { SYSTEM_PROCESSES, LIEN_THONG, isSystemProcess, keyOf } from '../system.ts'

test('keyOf reads key:version:uuid and refuses the bare UUID Flowable falls back to', () => {
  assert.equal(keyOf('mua-sam:3:4711'), 'mua-sam')
  assert.equal(keyOf('90981fba-e6df-11f1-8d32-46f659fe38c2'), null)
  for (const x of ['', null, undefined, ':1:2']) assert.equal(keyOf(x), null, String(x))
})

test('the platform\'s own processes are known by key, and a definition id counts by its key', () => {
  assert.deepEqual([...SYSTEM_PROCESSES], ['xac-nhan-lien-thong'])
  assert.equal(LIEN_THONG, 'xac-nhan-lien-thong')
  assert.equal(isSystemProcess('xac-nhan-lien-thong'), true)
  assert.equal(isSystemProcess('xac-nhan-lien-thong:3:4711'), true)
  for (const other of ['mua-sam', 'mua-sam:1:2', 'xac-nhan-lien-thong-2', '', null, undefined]) assert.equal(isSystemProcess(other), false, String(other))
})

test('the bundled system BPMN: one task per kind with the forms of spec 2 C6, each for the head group, then the worker', () => {
  const doc = parseXml(readFileSync(new URL('../../../processes/he-thong/xac-nhan-lien-thong.bpmn20.xml', import.meta.url), 'utf8'))
  const [p] = byTag(doc, NS.bpmn, 'process')
  assert.equal(p.getAttribute('id'), LIEN_THONG)
  const tasks = Object.fromEntries(byTag(doc, NS.bpmn, 'userTask').map((t) => [t.getAttribute('id'), {
    group: t.getAttributeNS(NS.flowable, 'candidateGroups'),
    form: byTag(t, NS.flowable, 'formProperty').map((f) => [f.getAttribute('id'), byTag(f, NS.flowable, 'value').map((v) => v.getAttribute('id'))]),
  }]))
  assert.deepEqual(tasks, {
    confirmSource: { group: '${nhomXuLy}', form: [['decision', ['duyet', 'tra-lai']], ['yKien', []]] },
    confirmMatch: { group: '${nhomXuLy}', form: [['decision', ['dong-y', 'khong-phai']], ['ungVien', []]] },
    resolveConflict: { group: '${nhomXuLy}', form: [['decision', ['da-sua', 'chap-nhan']], ['lyDo', []], ['giaTriDung', []]] },
    confirmTicket: { group: '${nhomXuLy}', form: [['decision', ['ap-dung', 'tu-choi']], ['lyDo', []]] },
    applyFile: { group: '${nhomXuLy}', form: [['decision', ['da-sua']]] },
    applyOwn: { group: '${nhomXuLy}', form: [['decision', ['da-sua']]] },
  })
  const conflict = byTag(doc, NS.bpmn, 'userTask').find((t) => t.getAttribute('id') === 'resolveConflict')
  assert.deepEqual(byTag(conflict, NS.flowable, 'value').map((v) => [v.getAttribute('id'), v.getAttribute('name')]),
    [['da-sua', 'Sửa theo giá trị đúng'], ['chap-nhan', 'Phòng tôi đúng']])
  const file = byTag(doc, NS.bpmn, 'userTask').find((t) => t.getAttribute('id') === 'applyFile')
  assert.equal(file.getAttributeNS(NS.flowable, 'candidateUsers'), '${nguoiApDung}')
  const level = byTag(doc, NS.bpmn, 'exclusiveGateway').find((g) => g.getAttribute('id') === 'byLevel')
  assert.equal(level.getAttribute('default'), 'noTask', 'a ticket of mức 3, or no ticket, ends after the worker')
  const [apply] = byTag(doc, NS.bpmn, 'serviceTask')
  assert.deepEqual([apply.getAttributeNS(NS.flowable, 'type'), apply.getAttributeNS(NS.flowable, 'topic')], ['external-worker', 'ekg-lien-thong'])
})
