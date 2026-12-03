// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseXml, dataObjects, startForm, parseLookups, processMeta, screeningConfig, walk } from '../bpmn.ts'

const xml = `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="p" isExecutable="true">
    <dataObject id="lookup_2_hm" name="lookup_2_hm"><extensionElements><flowable:value>han_muc_giay:student_id=initiator</flowable:value></extensionElements></dataObject>
    <dataObject id="lookup_1_sv" name="lookup_1_sv"><extensionElements><flowable:value> students:student_id=initiator </flowable:value></extensionElements></dataObject>
    <dataObject id="screeningRule" name="screeningRule"><extensionElements><flowable:value>xacNhanSV_dieuKien</flowable:value></extensionElements></dataObject>
    <startEvent id="start"><extensionElements>
      <flowable:formProperty id="docType" name="Loại" type="enum" required="true"/>
      <flowable:formProperty id="note" name="Ghi chú" type="string"/>
    </extensionElements></startEvent>
  </process>
</definitions>`

test('data objects, start form and lookups come from the BPMN', () => {
  const doc = parseXml(xml)
  const objects = dataObjects(doc)
  assert.equal(objects.screeningRule, 'xacNhanSV_dieuKien')
  assert.equal(objects.lookup_1_sv, 'students:student_id=initiator')
  assert.deepEqual(startForm(doc), [{ id: 'docType', type: 'enum', required: true }, { id: 'note', type: 'string', required: false }])
  assert.deepEqual(parseLookups(objects).map((l) => [l.name, l.view, l.column, l.from]),
    [['sv', 'students', 'student_id', 'initiator'], ['hm', 'han_muc_giay', 'student_id', 'initiator']])
})

test('process variables that are not lookups are ignored; malformed lookups are rejected', () => {
  assert.deepEqual(parseLookups({ title: 'x', lookup_ok: 'y' }), [])
  for (const bad of ['students', 'students:student_id', "students:student_id=initiator&or=1", 'Students:x=y', 'students:id=1abc']) {
    assert.throws(() => parseLookups({ lookup_1_sv: bad }), /view:cot=bien/, bad)
  }
})

test('unreadable XML is a 400', () => {
  assert.throws(() => parseXml('<a><b></a>'), (e: unknown) => (e as { status?: number }).status === 400)
  assert.throws(() => parseXml(''), (e: unknown) => (e as { status?: number }).status === 400)
})

test('parse errors read cleanly and text after the root element is rejected', () => {
  assert.throws(() => parseXml('<a><b></a>'),
    (e: unknown) => (e as { status?: number }).status === 400 && !(e as Error).message.includes('[xmldom') && !/[\n\t]/.test((e as Error).message) && !(e as Error).message.includes('undefined'))
  assert.throws(() => parseXml(''), (e: unknown) => (e as { status?: number }).status === 400 && !(e as Error).message.includes('undefined'))
  assert.throws(() => parseXml('<a/>trailing'), (e: unknown) => (e as { status?: number }).status === 400)
  assert.throws(() => parseXml('<a/><!-- c -->trailing'), (e: unknown) => (e as { status?: number }).status === 400)
  assert.equal(parseXml('<a/>\n  <!-- c -->\n').documentElement.nodeName, 'a')
})

test('walk yields nodes in document order', () => {
  const doc = parseXml('<a><b><c/>t</b><d/></a>')
  assert.deepEqual([...walk(doc)].map((n) => n.nodeName), ['a', 'b', 'c', '#text', 'd'])
})

test('walk handles very deep nesting without overflowing the stack', () => {
  const depth = 50000
  const doc = parseXml('<a>'.repeat(depth) + '</a>'.repeat(depth))
  let elements = 0
  for (const node of walk(doc)) if (node.nodeType === 1) elements++
  assert.equal(elements, depth)
})

test('the XML declaration is dropped but other processing instructions stay', () => {
  const doc = parseXml('<?xml version="1.0" encoding="UTF-8"?>\n<?foo bar?><a/>')
  assert.deepEqual([...walk(doc)].filter((n) => n.nodeType === 7).map((n) => (n as ProcessingInstruction).target), ['foo'])
  const bom = parseXml('\uFEFF<?xml version="1.0" encoding="UTF-8"?>\n<a/>')
  assert.deepEqual([...walk(bom)].filter((n) => n.nodeType === 7), [], 'a leading BOM does not hide the declaration')
})

test('lookups with the same order or the same name are rejected', () => {
  const rejects = (objects: Record<string, unknown>, pattern: RegExp) => assert.throws(() => parseLookups(objects), (e: unknown) => (e as { status?: number }).status === 400 && pattern.test((e as Error).message))
  rejects({ lookup_1_cb: 'can_bo:ma=initiator', lookup_1_dm: 'danh_muc:ma=initiator' }, /trùng thứ tự 1/)
  rejects({ lookup_01_cb: 'can_bo:ma=initiator', lookup_1_dm: 'danh_muc:ma=initiator' }, /trùng thứ tự 1/)
  rejects({ lookup_1_sv: 'students:student_id=initiator', lookup_2_sv: 'han_muc_giay:student_id=initiator' }, /trùng tên "sv"/)
  rejects({ lookup_01_sv: 'students:student_id=initiator', lookup_1_sv: 'han_muc_giay:student_id=initiator' }, /trùng/)
})

test('the start form comes from the none start event of the process', () => {
  const definitions = (body: string) => parseXml(`<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
  <process id="p" isExecutable="true">${body}</process>
</definitions>`)
  const timer = `<startEvent id="timer"><extensionElements><flowable:formProperty id="ghost" type="string"/></extensionElements>
    <timerEventDefinition><timeCycle>R/PT1H</timeCycle></timerEventDefinition></startEvent>`
  const none = '<startEvent id="start"><extensionElements><flowable:formProperty id="title" type="string" required="true"/></extensionElements></startEvent>'
  assert.deepEqual(startForm(definitions(timer + none)), [{ id: 'title', type: 'string', required: true }])
  assert.deepEqual(startForm(definitions(timer)), [])
})

test('processMeta reads the description, owning office and managing groups', () => {
  assert.deepEqual(processMeta({ moTa: 'Mô tả', phongBan: 'Phòng Đào tạo', quanLyNhom: ' ctsv , phong-dao-tao ,' }),
    { description: 'Mô tả', department: 'Phòng Đào tạo', managers: ['ctsv', 'phong-dao-tao'] })
  assert.deepEqual(processMeta({}), { description: '', department: '', managers: [] })
  assert.deepEqual(processMeta({ moTa: '', phongBan: '', quanLyNhom: '' }), { description: '', department: '', managers: [] })
})

test('screening declaration: lines are trimmed, blank ones and Windows line ends do not count', () => {
  const config = screeningConfig({
    screeningCriteria: '\r\n      Nhóm một\r\n\r\n      Nhóm hai   \r\n',
    screeningNormal: 'Lời cảm ơn\n\n  Ghi chú trống',
    screeningFields: ' docType, title ,note',
    screeningContext: 'sv, hm',
    screeningAttachment: 'true',
  })
  assert.deepEqual(config, { criteria: ['Nhóm một', 'Nhóm hai'], normal: ['Lời cảm ơn', 'Ghi chú trống'],
    fields: ['docType', 'title', 'note'], context: ['sv', 'hm'], attachment: true })
})

test('screening declaration: defaults, and no criteria means no AI', () => {
  assert.deepEqual(screeningConfig({ screeningCriteria: 'Nhóm một' }),
    { criteria: ['Nhóm một'], normal: [], fields: ['title', 'note'], context: [], attachment: false })
  assert.equal(screeningConfig({}), null)
  assert.equal(screeningConfig({ screeningCriteria: ' \n ' }), null)
  assert.equal(screeningConfig(undefined), null)
})
