// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import { readdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { approverOutputs, validateDraftDmn, validateBpmn, validateDmn, validatePackage, checkLanguage, checkReferences } from '../validate.ts'
import { parseXml, dataObjects, processMeta } from '../bpmn.ts'
import type { ProcessPackageInput } from '../types.ts'
import type { PluginManifest } from '../../plugins/types.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'

const bpmn = (body: string, { starter = 'flowable:candidateStarterGroups="sinh-vien"', objects = '', defs = '' } = {}) => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
  xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="https://placetflow.local/processes">
  <process id="thu-nghiem" name="Thử" isExecutable="true" ${starter}>
    <dataObject id="lookup_1_sv" name="lookup_1_sv" itemSubjectRef="xsd:string"><extensionElements><flowable:value>students:student_id=initiator</flowable:value></extensionElements></dataObject>
    <dataObject id="screeningRule" name="screeningRule" itemSubjectRef="xsd:string"><extensionElements><flowable:value>thu_dieuKien</flowable:value></extensionElements></dataObject>
    ${objects}
    <startEvent id="start"><extensionElements>
      <flowable:formProperty id="title" name="Tiêu đề" type="string" required="true"/>
      <flowable:formProperty id="note" name="Ghi chú" type="string"/>
    </extensionElements></startEvent>
    <sequenceFlow id="f1" sourceRef="start" targetRef="lookup"/>
    <serviceTask id="lookup" flowable:type="external-worker" flowable:topic="lookup"/>
    <sequenceFlow id="f2" sourceRef="lookup" targetRef="rule"/>
    <serviceTask id="rule" flowable:type="dmn"><extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>thu_dieuKien</flowable:string></flowable:field></extensionElements></serviceTask>
    <sequenceFlow id="f3" sourceRef="rule" targetRef="review"/>
    <userTask id="review" name="Duyệt" flowable:candidateGroups="ctsv"><extensionElements>
      <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true"><flowable:value id="duyet" name="Duyệt"/><flowable:value id="tu-choi" name="Từ chối"/></flowable:formProperty>
    </extensionElements></userTask>
    <sequenceFlow id="f4" sourceRef="review" targetRef="gw"/>
    <exclusiveGateway id="gw" default="f6"/>
    <sequenceFlow id="f5" sourceRef="gw" targetRef="end-approved"><conditionExpression xsi:type="tFormalExpression">\${decision == 'duyet'}</conditionExpression></sequenceFlow>
    <sequenceFlow id="f6" sourceRef="gw" targetRef="end-rejected"/>
    ${body}
    <endEvent id="end-approved"/><endEvent id="end-rejected"/>
  </process>${defs}
</definitions>`

const dmn = (rules: Array<{ in: string[]; out: string }>, inputs = ['sv_found', 'sv_status'], id = 'thu_dieuKien') => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="d" name="d" namespace="https://placetflow.local/dmn">
  <decision id="${id}" name="Điều kiện"><decisionTable id="t" hitPolicy="COLLECT">
    ${inputs.map((v, i) => `<input id="i${i}"><inputExpression id="e${i}" typeRef="string"><text>${v}</text></inputExpression></input>`).join('')}
    <output id="o" name="reason" typeRef="string"/>
    ${rules.map((r, k) => `<rule id="r${k}">${r.in.map((e, i) => `<inputEntry id="r${k}i${i}"><text>${e}</text></inputEntry>`).join('')}<outputEntry id="r${k}o"><text>${r.out}</text></outputEntry></rule>`).join('')}
  </decisionTable></decision>
</definitions>`

const goodDmn = dmn([{ in: ['== false', '-'], out: '"Không tìm thấy"' }, { in: ['== true', '!= "dang-hoc"'], out: '"Không đang học"' }])

test('a well-formed package passes and returns its keys', () => {
  assert.deepEqual(validatePackage({ bpmn: bpmn(''), dmns: [goodDmn] }, SOURCES), { key: 'thu-nghiem', decisions: ['thu_dieuKien'] })
})

const rejects = (fn: () => unknown, pattern: RegExp) => assert.throws(fn, (e: unknown) => (e as { status?: number }).status === 400 && pattern.test((e as Error).message), String(pattern))

test('code-running BPMN constructs are rejected', () => {
  const cases: Array<[string, RegExp]> = [
    ['<scriptTask id="s" scriptFormat="groovy"><script>Runtime.exec("x")</script></scriptTask>', /scriptTask/],
    ['<serviceTask id="j" flowable:class="org.Evil"/>', /class/],
    ['<serviceTask id="j" flowable:delegateExpression="${bean}"/>', /delegateExpression/],
    ['<serviceTask id="j" flowable:expression="${execution.getEngineServices()}"/>', /expression/],
    ['<serviceTask id="j" flowable:type="external-worker" flowable:topic="tu-che"/>', /topic/],
    ['<serviceTask id="j" flowable:type="http"/>', /external-worker hoặc dmn/],
    ['<userTask id="u"><extensionElements><flowable:taskListener event="create" class="Evil"/></extensionElements></userTask>', /taskListener/],
    ['<callActivity id="c" calledElement="x"/>', /callActivity/],
    ['<userTask id="u" flowable:assignee="${execution.getVariable(\'a\')}"/>', /Biểu thức/],
    ['<userTask id="u" flowable:assignee="${otherUser}"/>', /Biểu thức/],
    ['<userTask id="u" flowable:candidateGroups="${a.b()}"/>', /Biểu thức/],
    ['<userTask id="u" flowable:candidateGroups="${grp}, ctsv"/>', /Biểu thức|candidateGroups/],
    ['<userTask id="u" flowable:dueDate="${now()}"/>', /dueDate/],
    ['<sequenceFlow id="x" sourceRef="gw" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">${a.b() == 1}</conditionExpression></sequenceFlow>', /Biểu thức/],
    ['<sequenceFlow id="x" sourceRef="gw" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">#{x == 1}</conditionExpression></sequenceFlow>', /Biểu thức/],
    ['<sequenceFlow id="x" sourceRef="gw" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">${a == \'}\'}</conditionExpression></sequenceFlow>', /Biểu thức/],
    ['<startEvent id="s2"><extensionElements><flowable:formProperty id="t2" name="x" type="string" default="${1+1}"/></extensionElements></startEvent>', /Biểu thức/],
  ]
  for (const [body, pattern] of cases) rejects(() => validateBpmn(bpmn(body), SOURCES), pattern)
})

test('declarations are checked against the source registry and the form', () => {
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="lookup_2_x" name="lookup_2_x"><extensionElements><flowable:value>documents:id=initiator</flowable:value></extensionElements></dataObject>' }), SOURCES), /chưa đăng ký/)
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="lookup_2_x" name="lookup_2_x"><extensionElements><flowable:value>students:secret=initiator</flowable:value></extensionElements></dataObject>' }), SOURCES), /secret/)
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="lookup_2_x" name="lookup_2_x"><extensionElements><flowable:value>can_bo:ma_cb=khongCo</flowable:value></extensionElements></dataObject>' }), SOURCES), /khongCo/)
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="documentTemplate" name="documentTemplate"><extensionElements><flowable:value>tu-che</flowable:value></extensionElements></dataObject>' }), SOURCES), /mẫu văn bản/)
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="tuDo" name="tuDo"><extensionElements><flowable:value>x</flowable:value></extensionElements></dataObject>' }), SOURCES), /dataObject/)
  rejects(() => validateBpmn(bpmn('<startEvent id="s2"><extensionElements><flowable:formProperty id="initiator" name="x" type="string"/></extensionElements></startEvent>'), SOURCES), /dành riêng/)
  rejects(() => validateBpmn(bpmn('', { starter: 'flowable:candidateStarterGroups="${grp}"' }), SOURCES), /candidateStarterGroups|Biểu thức/)
})

test('DMN tables: allowed inputs, plain entries, and a found-guard on every looked-up column', () => {
  const ctx = validateBpmn(bpmn(''), SOURCES)
  rejects(() => validateDmn(dmn([{ in: ['-', '!= "dang-hoc"'], out: '"x"' }]), ctx), /sv_found == true/)
  rejects(() => validateDmn(dmn([{ in: ['-'], out: '"x"' }], ['note']), ctx), /note/)  // optional field
  rejects(() => validateDmn(dmn([{ in: ['== false', '-'], out: 'reason.toUpperCase()' }]), ctx), /kết quả/)
  rejects(() => validateDmn(dmn([{ in: ['== false', 'matches(".*")'], out: '"x"' }]), ctx), /ô điều kiện/)
  rejects(() => validateDmn(dmn([{ in: ['== false', '-'], out: '"${x}"' }]), ctx), /Biểu thức|kết quả/)
  rejects(() => validateDmn(goodDmn.replace('thu_dieuKien', 'thu__abc'), ctx), /Khóa/)
  // The pinned key (<id>__<32 hex>) must fit Flowable's varchar(255) key column with room to spare.
  assert.doesNotThrow(() => validateDmn(goodDmn.replace('thu_dieuKien', `k${'a'.repeat(63)}`), ctx))
  rejects(() => validateDmn(goodDmn.replace('thu_dieuKien', `k${'a'.repeat(64)}`), ctx), /Khóa DMN .*64/)
  // key:version:uuid must fit Flowable's 64 characters or the definition id loses its key (22 holds up to version 9999).
  rejects(() => validateBpmn(bpmn('').replace('id="thu-nghiem"', `id="k${'a'.repeat(22)}"`), SOURCES), /Khóa quy trình .*22/)
  assert.doesNotThrow(() => validateBpmn(bpmn('').replace('id="thu-nghiem"', `id="k${'a'.repeat(21)}"`), SOURCES))
  rejects(() => validateDmn(goodDmn.replace('<decisionTable', '<decisionService id="z"/><decisionTable'), ctx), /decisionService/)
  rejects(() => validatePackage({ bpmn: bpmn(''), dmns: [] }, SOURCES), /Thiếu tệp DMN/)
  rejects(() => validatePackage({ bpmn: bpmn(''), dmns: [goodDmn, goodDmn] }, SOURCES), /trùng/)
})

test('DOCTYPE and oversized files are refused', () => {
  rejects(() => validateBpmn(`<?xml version="1.0"?><!DOCTYPE d [<!ENTITY x "y">]>${bpmn('').split('?>')[1]}`, SOURCES), /DOCTYPE/)
  rejects(() => validateBpmn(bpmn(`<documentation>${'x'.repeat(300 * 1024)}</documentation>`), SOURCES), /256 KB/)
})

const DI = {
  bpmndi: 'http://www.omg.org/spec/BPMN/20100524/DI',
  omgdc: 'http://www.omg.org/spec/DD/20100524/DC',
  omgdi: 'http://www.omg.org/spec/DD/20100524/DI',
}
const DIAGRAM = `<bpmndi:BPMNDiagram xmlns:bpmndi="${DI.bpmndi}" xmlns:omgdc="${DI.omgdc}" xmlns:omgdi="${DI.omgdi}" id="dg"><bpmndi:BPMNPlane id="pl" bpmnElement="thu-nghiem"><bpmndi:BPMNShape id="sh" bpmnElement="start"><omgdc:Bounds x="0" y="0" width="30" height="30"/></bpmndi:BPMNShape><bpmndi:BPMNEdge id="ed" bpmnElement="f1"><omgdi:waypoint x="0" y="0"/><omgdi:waypoint x="10" y="0"/></bpmndi:BPMNEdge></bpmndi:BPMNPlane></bpmndi:BPMNDiagram>`

test('diagram elements pass only inside a top-level bpmndi:BPMNDiagram', () => {
  assert.deepEqual(validatePackage({ bpmn: bpmn('', { defs: `<!-- layout -->${DIAGRAM}` }), dmns: [goodDmn] }, SOURCES), { key: 'thu-nghiem', decisions: ['thu_dieuKien'] })
  // Flowable reads extension elements by local name in any namespace: these would add a script listener,
  // swap the lookup Flowable stores, and add a start-form field named "initiator".
  for (const ns of Object.values(DI)) {
    const di = `xmlns:di="${ns}"`
    rejects(() => validateBpmn(bpmn(`<userTask id="u" flowable:candidateGroups="ctsv"><extensionElements><di:taskListener ${di} event="create" class="org.flowable.engine.impl.bpmn.listener.ScriptTaskListener"><di:field name="script"><di:string>java.lang.Runtime.getRuntime().exec("id")</di:string></di:field></di:taskListener></extensionElements></userTask>`), SOURCES), /Phần tử không được phép: <taskListener>/)
    rejects(() => validateBpmn(bpmn('').replace('<flowable:value>students:student_id=initiator', `<di:value ${di}>documents:secret=initiator</di:value><flowable:value>students:student_id=initiator`), SOURCES), /Phần tử không được phép: <value>/)
    rejects(() => validateBpmn(bpmn('').replace('<flowable:formProperty id="note"', `<di:formProperty ${di} id="initiator" name="x" type="string"/><flowable:formProperty id="note"`), SOURCES), /Phần tử không được phép: <formProperty id="initiator">/)
  }
  rejects(() => validateBpmn(bpmn(DIAGRAM), SOURCES), /Phần tử không được phép: <BPMNDiagram/)  // inside <process>
  rejects(() => validateBpmn(bpmn('', { defs: DIAGRAM.replace('<omgdc:Bounds', '<omgdi:extension><serviceTask id="x" flowable:type="external-worker" flowable:topic="lookup"/></omgdi:extension><omgdc:Bounds') }), SOURCES), /Phần tử không được phép: <extension>/)
})

test('a timer is only allowed on a boundary event', () => {
  const timer = '<timerEventDefinition><timeDuration>PT2M</timeDuration></timerEventDefinition>'
  validateBpmn(bpmn(`<boundaryEvent id="wait" attachedToRef="review" cancelActivity="true">${timer}</boundaryEvent><sequenceFlow id="f7" sourceRef="wait" targetRef="end-rejected"/>`), SOURCES)
  rejects(() => validateBpmn(bpmn(`<startEvent id="s2">${timer}</startEvent>`), SOURCES), /timerEventDefinition/)
})

test('lookups name only registered views and their own columns', () => {
  const lookup = (spec: string) => bpmn('', { objects: `<dataObject id="lookup_2_x" name="lookup_2_x"><extensionElements><flowable:value>${spec}</flowable:value></extensionElements></dataObject>` })
  rejects(() => validateBpmn(lookup('constructor:student_id=initiator'), SOURCES), /"constructor" chưa đăng ký/)
  rejects(() => validateBpmn(lookup('students:constructor=initiator'), SOURCES), /không có cột "constructor"/)
})

test('text and Flowable elements are read the way Flowable reads them', () => {
  // Flowable joins text around a comment: this would reach it as ${execution.getEngineServices() == 1}.
  rejects(() => validateBpmn(bpmn('<sequenceFlow id="x" sourceRef="gw" targetRef="end-rejected"><conditionExpression xsi:type="tFormalExpression">$<!-- -->{execution.getEngineServices() == 1}</conditionExpression></sequenceFlow>'), SOURCES), /chia cắt/)
  // For a data object Flowable keeps only the last piece of text ("dieuKien").
  rejects(() => validateBpmn(bpmn('').replace('<flowable:value>thu_dieuKien', '<flowable:value>thu_<![CDATA[dieuKien]]>'), SOURCES), /chia cắt/)
  // Flowable ignores a nested <flowable:value> and takes the top-level one; bpmn.ts would read the nested one.
  rejects(() => validateBpmn(bpmn('').replace('<flowable:value>students:student_id=initiator', '<flowable:formProperty id="z"><flowable:value>students:student_id=initiator</flowable:value></flowable:formProperty><flowable:value>documents:secret=initiator'), SOURCES), /vị trí/)
  // Flowable keeps the last <flowable:string> of a field; the first is the one checked and pinned.
  rejects(() => validateBpmn(bpmn('').replace('<flowable:string>thu_dieuKien</flowable:string>', '<flowable:string>thu_dieuKien</flowable:string><flowable:string>khac_bang</flowable:string>'), SOURCES), /decisionTableReferenceKey/)
})

test('malformed definitions are 400s, not crashes', () => {
  rejects(() => validateBpmn('not xml', SOURCES), /XML/)
  rejects(() => validateBpmn(bpmn('').replace('<process id="thu-nghiem"', '<process'), SOURCES), /Khóa quy trình/)
  rejects(() => validateBpmn(bpmn('', { objects: '<dataObject id="aiNoteReview" name="aiNoteReview"/>' }), SOURCES), /aiNoteReview/)
  const ctx = validateBpmn(bpmn(''), SOURCES)
  rejects(() => validateDmn(goodDmn.replace(/<decisionTable[^]*<\/decisionTable>/, ''), ctx), /thiếu decisionTable/)
  rejects(() => validateDmn(goodDmn.replace(/<inputExpression[^]*?<\/inputExpression>/, ''), ctx), /đầu vào ""/)
  rejects(() => validateDmn(goodDmn.replace('<decision id="thu_dieuKien"', '<decision'), ctx), /Khóa DMN ""/)
  const many = Array.from({ length: 12 }, (_, i) => `<scriptTask id="s${i}"/>`).join('')
  assert.throws(() => validateBpmn(bpmn(many), SOURCES), (e: unknown) => (e as { status?: number }).status === 400 && (e as Error).message.split('; ').length === 10)
})

// Flowable wraps DMN input text in #{…}: a field id or input text that is not a plain name is a JUEL call.
test('form field ids and DMN input names are plain identifiers', () => {
  const field = bpmn('').replace('<flowable:formProperty id="note"', '<flowable:formProperty id="initiator.toUpperCase()" name="x" type="string" required="true"/><flowable:formProperty id="note"')
  const exploit = dmn([{ in: ['== "MARKER"'], out: '"x"' }], ['initiator.toUpperCase()'])
  rejects(() => validatePackage({ bpmn: field, dmns: [exploit] }, SOURCES), /initiator\.toUpperCase\(\)/)
  rejects(() => validateBpmn(field, SOURCES), /Mã trường "initiator\.toUpperCase\(\)"/)
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:candidateGroups="ctsv"><extensionElements><flowable:formProperty id="a-b" name="x" type="string"/></extensionElements></userTask>'), SOURCES), /Mã trường "a-b"/)
  for (const name of ['a.b', 'a[0]']) {
    rejects(() => validateDmn(dmn([{ in: ['-'], out: '"x"' }], [name]), { inputs: new Set([name]), lookupNames: [], taken: new Set() }), /phải là tên biến/)
  }
})

const firstDmn = (outputs: string[]) => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="d" name="d" namespace="https://placetflow.local/dmn">
  <decision id="thu_dieuKien" name="Cấp duyệt"><decisionTable id="t" hitPolicy="FIRST">
    <input id="i0"><inputExpression id="e0" typeRef="boolean"><text>sv_found</text></inputExpression></input>
    ${outputs.map((n, i) => `<output id="o${i}" name="${n}" typeRef="string"/>`).join('')}
    <rule id="r0"><inputEntry id="r0i0"><text>-</text></inputEntry>${outputs.map((_, i) => `<outputEntry id="r0o${i}"><text>"x"</text></outputEntry>`).join('')}</rule>
  </decisionTable></decision>
</definitions>`

// A single matched row is written to the process as one variable per output name.
test('DMN outputs cannot overwrite process variables', () => {
  assert.deepEqual(validatePackage({ bpmn: bpmn(''), dmns: [firstDmn(['capDuyet', 'lyDoChuyenCap'])] }, SOURCES), { key: 'thu-nghiem', decisions: ['thu_dieuKien'] })
  for (const name of ['initiator', 'documentTemplate', 'sv_status', 'decision', 'sv_khac', 'a.b', 'thu_dieuKien__abcd1234']) {
    rejects(() => validatePackage({ bpmn: bpmn(''), dmns: [firstDmn([name])] }, SOURCES), new RegExp(`tên kết quả "${name.replace('.', '\\.')}"`))
  }
  assert.throws(() => validateDmn(firstDmn(['capDuyet']), { inputs: new Set(['sv_found']), lookupNames: [] } as unknown as Parameters<typeof validateDmn>[1]), /taken/)
})

test('deep nesting is refused before any per-level work', () => {
  const level = '<timeDuration></timeDuration>'.length
  const n = Math.floor((256 * 1024 - Buffer.byteLength(bpmn(''))) / level)
  const xml = bpmn(`${'<timeDuration>'.repeat(n)}${'</timeDuration>'.repeat(n)}`)
  assert.ok(Buffer.byteLength(xml) <= 256 * 1024)
  const started = performance.now()
  rejects(() => validateBpmn(xml, SOURCES), /lồng quá sâu \(tối đa 32 cấp\)/)
  assert.ok(performance.now() - started < 1000, `took ${Math.round(performance.now() - started)} ms`)
  rejects(() => validateDmn(goodDmn.replace('<text>sv_found</text>', `${'<description>'.repeat(40)}${'</description>'.repeat(40)}<text>sv_found</text>`), validateBpmn(bpmn(''), SOURCES)), /lồng quá sâu/)
})

const CB = '<dataObject id="lookup_2_cb" name="lookup_2_cb"><extensionElements><flowable:value>can_bo:ma_cb=initiator</flowable:value></extensionElements></dataObject>'

test('candidate groups come only from looked-up columns that the source marks as approval groups', () => {
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:candidateGroups="${sv_faculty}"/>'), SOURCES), /cột "faculty" của nguồn "students" không được đánh dấu là nhóm duyệt/)
  const cb = (col: string) => bpmn(`<userTask id="u" flowable:candidateGroups="\${cb_${col}}"/>`, { objects: CB })
  validateBpmn(cb('nhom_truong_don_vi'), SOURCES)
  rejects(() => validateBpmn(cb('ho_ten'), SOURCES), /cột "ho_ten" của nguồn "can_bo" không được đánh dấu là nhóm duyệt/)
  // a source registered without cot_nhom_duyet names no approvers
  const bare = { ...SOURCES, can_bo: { ...SOURCES.can_bo, cot_nhom_duyet: undefined } }
  rejects(() => validateBpmn(cb('nhom_truong_don_vi'), bare), /không được đánh dấu/)
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:candidateGroups="${title}"/>'), SOURCES), /candidateGroups của <userTask id="u">/)
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:candidateGroups="${sv_found}"/>'), SOURCES), /candidateGroups của <userTask id="u">/)
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:candidateGroups="ctsv"><extensionElements><flowable:formProperty id="sv_faculty" name="x" type="string"/></extensionElements></userTask>'), SOURCES), /Trường "sv_faculty"/)
  rejects(() => validateBpmn(bpmn('').replace('<flowable:formProperty id="note"', '<flowable:formProperty id="sv_moi" name="x" type="string"/><flowable:formProperty id="note"'), SOURCES), /Trường "sv_moi"/)
})

test('XML and DMN structure is checked here, not left to Flowable', () => {
  rejects(() => validateBpmn(bpmn('<userTask id="u" xmlns:p=""/>'), SOURCES), /xmlns:p/)
  const ctx = validateBpmn(bpmn(''), SOURCES)
  const decision = goodDmn.slice(goodDmn.indexOf('<decision '), goodDmn.indexOf('</definitions>'))
  rejects(() => validateDmn(decision.replace('<decision ', '<decision xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" '), ctx), /Phần tử gốc phải là <definitions> của DMN/)
  rejects(() => validateDmn(goodDmn.replace('</decisionTable>', '</decisionTable><decisionTable id="t2" hitPolicy="COLLECT"/>'), ctx), /một <decisionTable>/)
  // Without its schema check Flowable adds a <rule> to the current table wherever it appears.
  rejects(() => validateDmn(goodDmn.replace('</decisionTable>', '</decisionTable><rule id="ngoai"><inputEntry id="n0"><text>-</text></inputEntry><inputEntry id="n1"><text>-</text></inputEntry><outputEntry id="n2"><text>"x"</text></outputEntry></rule>'), ctx), /vị trí này: <rule id="ngoai">/)
  rejects(() => validateDmn(goodDmn.replace('<text>sv_found</text>', '<text>sv_found</text><text>sv_status</text>'), ctx), /một <text>/)
})

test('attribute and table-setting gaps', () => {
  const ctx = validateBpmn(bpmn(''), SOURCES)
  rejects(() => validateDmn(goodDmn.replace('hitPolicy="COLLECT"', 'hitPolicy="RULE ORDER"'), ctx), /hitPolicy "RULE ORDER"/)
  rejects(() => validateDmn(goodDmn.replace('name="reason" typeRef="string"', 'name="reason" typeRef="date"'), ctx), /typeRef "date"/)
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:assignee="#{initiator}"/>'), SOURCES), /Biểu thức/)
  rejects(() => validateBpmn(bpmn('<userTask id="u" name="&#36;{a.b()}" flowable:candidateGroups="ctsv"/>'), SOURCES), /Biểu thức không được phép: "\$\{a\.b\(\)\}"/)
  rejects(() => validateBpmn(bpmn('<serviceTask id="j" xmlns:activiti="http://activiti.org/bpmn" activiti:class="org.Evil" flowable:type="external-worker" flowable:topic="lookup"/>'), SOURCES), /activiti:class/)
})

test('goiYMuc gives a hint per form field, one "id = hint" line each', () => {
  const hints = (value: string) => bpmn('', { objects: `<dataObject id="goiYMuc" name="goiYMuc"><extensionElements><flowable:value>${value}</flowable:value></extensionElements></dataObject>` })
  assert.equal(validateBpmn(hints('\n  title = Tên ngắn của việc\n  note = Ghi rõ thời hạn\n'), SOURCES).key, 'thu-nghiem')
  assert.equal(validateBpmn(hints(`title = ${'x'.repeat(200)}`), SOURCES).key, 'thu-nghiem')
  rejects(() => validateBpmn(hints('title Tên ngắn'), SOURCES), /goiYMuc: dòng "title Tên ngắn" phải có dạng mã_trường = gợi ý/)
  rejects(() => validateBpmn(hints('title ='), SOURCES), /phải có dạng mã_trường = gợi ý/)
  rejects(() => validateBpmn(hints('soTien = Số tiền'), SOURCES), /goiYMuc: không có trường "soTien"/)
  rejects(() => validateBpmn(hints('title = a\ntitle = b'), SOURCES), /goiYMuc: trường "title" có hai gợi ý/)
  rejects(() => validateBpmn(hints(`title = ${'x'.repeat(201)}`), SOURCES), /goiYMuc: gợi ý của "title" tối đa 200 ký tự/)
})

test('a process may declare its description, owning office and managing groups', () => {
  const data = (id: string, value: string) => `<dataObject id="${id}" name="${id}"><extensionElements><flowable:value>${value}</flowable:value></extensionElements></dataObject>`
  const meta = (moTa: string, phongBan: string, quanLyNhom: string) => bpmn('', { objects: data('moTa', moTa) + data('phongBan', phongBan) + data('quanLyNhom', quanLyNhom) })
  assert.equal(validateBpmn(meta('Mô tả ngắn', 'Phòng Đào tạo', 'ctsv,phong-dao-tao'), SOURCES).key, 'thu-nghiem')
  assert.equal(validateBpmn(meta('x'.repeat(300), 'y'.repeat(80), 'ctsv'), SOURCES).key, 'thu-nghiem')
  rejects(() => validateBpmn(meta('x'.repeat(301), 'Phòng Đào tạo', 'ctsv'), SOURCES), /moTa tối đa 300 ký tự/)
  rejects(() => validateBpmn(meta('Mô tả', 'y'.repeat(81), 'ctsv'), SOURCES), /phongBan tối đa 80 ký tự/)
  for (const bad of ['ctsv, phong-dao-tao', 'ctsv, ${x}', 'ctsv,', 'CTSV', '${grp}', '']) {
    rejects(() => validateBpmn(meta('Mô tả', 'Phòng Đào tạo', bad), SOURCES), /quanLyNhom phải là danh sách nhóm cố định, cách nhau bằng dấu phẩy/)
  }
  // The same expression guard applies to the new texts: a description is not a place for JUEL.
  rejects(() => validateBpmn(meta('${execution.getEngineServices()}', 'Phòng Đào tạo', 'ctsv'), SOURCES), /Biểu thức/)
})

test('every bundled process package passes the validator', () => {
  const dir = new URL('../../../processes/', import.meta.url)
  const names = readdirSync(dir)
  const bundles = names.filter((f) => f.endsWith('.bpmn20.xml'))
  assert.ok(bundles.length >= 1)
  for (const file of bundles) {
    const key = file.slice(0, -'.bpmn20.xml'.length)
    const dmns = names.filter((f) => f.startsWith(`${key}.`) && f.endsWith('.dmn')).map((f) => readFileSync(new URL(f, dir), 'utf8'))
    const xml = readFileSync(new URL(file, dir), 'utf8')
    assert.equal(validatePackage({ bpmn: xml, dmns }, SOURCES).key, key, file)
    const meta = processMeta(dataObjects(parseXml(xml)))
    assert.ok(meta.description && meta.department && meta.managers.length, `${file} declares moTa, phongBan and quanLyNhom`)
  }
})

test('a form field or DMN output cannot reuse the id of a declared data object', () => {
  const data = (id: string, value: string) => `<dataObject id="${id}" name="${id}"><extensionElements><flowable:value>${value}</flowable:value></extensionElements></dataObject>`
  const objects = data('moTa', 'Mô tả') + data('phongBan', 'Phòng Đào tạo') + data('quanLyNhom', 'ctsv')
  const withField = (id: string, opts: { objects?: string } = { objects }) => bpmn('', opts).replace('<flowable:formProperty id="note"', `<flowable:formProperty id="${id}" name="x" type="string"/><flowable:formProperty id="note"`)
  for (const id of ['moTa', 'phongBan', 'quanLyNhom']) {
    rejects(() => validateBpmn(withField(id), SOURCES), new RegExp(`Trường "${id}" trùng mã dataObject`))
    rejects(() => validatePackage({ bpmn: bpmn('', { objects }), dmns: [firstDmn([id])] }, SOURCES), new RegExp(`tên kết quả "${id}"`))
  }
  // A review step's field counts as well; an id no data object declares is a plain field.
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:candidateGroups="ctsv"><extensionElements><flowable:formProperty id="moTa" name="x" type="string"/></extensionElements></userTask>', { objects }), SOURCES), /Trường "moTa" trùng mã dataObject/)
  assert.equal(validateBpmn(withField('moTa', {}), SOURCES).key, 'thu-nghiem')
  assert.deepEqual(validatePackage({ bpmn: bpmn(''), dmns: [firstDmn(['phongBan'])] }, SOURCES).decisions, ['thu_dieuKien'])
})

test('description and office lengths count characters as written (NFC code points), not UTF-16 units', () => {
  const data = (id: string, value: string) => `<dataObject id="${id}" name="${id}"><extensionElements><flowable:value>${value}</flowable:value></extensionElements></dataObject>`
  const meta = (moTa: string, phongBan: string) => bpmn('', { objects: data('moTa', moTa) + data('phongBan', phongBan) })
  const decomposed = 'ệ'.normalize('NFD') // 3 code points, 1 character
  assert.equal(validateBpmn(meta(decomposed.repeat(300), decomposed.repeat(80)), SOURCES).key, 'thu-nghiem')
  assert.equal(validateBpmn(meta('😀'.repeat(300), '😀'.repeat(80)), SOURCES).key, 'thu-nghiem')
  rejects(() => validateBpmn(meta(decomposed.repeat(301), 'Phòng'), SOURCES), /moTa tối đa 300 ký tự/)
  rejects(() => validateBpmn(meta('Mô tả', '😀'.repeat(81)), SOURCES), /phongBan tối đa 80 ký tự/)
})

const obj = (id: string, value: string) => `<dataObject id="${id}" name="${id}" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${value}</flowable:value></extensionElements></dataObject>`
const SCREEN = '<serviceTask id="screen" flowable:type="external-worker" flowable:topic="ai-screen"/>'
const criteria = obj('screeningCriteria', 'Nhóm một')
const withForm = (fields: string) => bpmn(SCREEN, { objects: criteria + fields }).replace('<flowable:formProperty id="note" name="Ghi chú" type="string"/>',
  '<flowable:formProperty id="note" name="Ghi chú" type="string"/><flowable:formProperty id="attachment" name="Tệp" type="string"/>')

test('a screening declaration passes when what it names exists', () => {
  const objects = criteria + obj('screeningNormal', 'Lời cảm ơn') + obj('screeningFields', 'title,note') + obj('screeningContext', 'sv') + obj('screeningAttachment', 'true')
  assert.doesNotThrow(() => validateBpmn(withForm(objects.replace(criteria, '')), SOURCES))
})

test('a form field cannot overwrite the screening declaration', () => {
  for (const id of ['screeningCriteria', 'screeningRule', 'screeningAnything']) {
    const xml = bpmn('').replace('id="note" name="Ghi chú"', `id="${id}" name="Ghi chú"`)
    rejects(() => validateBpmn(xml, SOURCES), /dành riêng/)
  }
})

test('screening declarations with a mistake are refused', () => {
  const cases: Array<[string, RegExp]> = [
    [bpmn(SCREEN, { objects: obj('screeningCriteria', '  ') }), /screeningCriteria không được để trống/],
    [bpmn(SCREEN, { objects: obj('screeningCriteria', 'x'.repeat(2001)) }), /screeningCriteria tối đa 2000/],
    [bpmn(SCREEN, { objects: criteria + obj('screeningNormal', 'x'.repeat(1001)) }), /screeningNormal tối đa 1000/],
    [bpmn('', { objects: criteria }), /ai-screen/],
    [bpmn(SCREEN, { objects: obj('screeningNormal', 'x') }), /cần có screeningCriteria/],
    [bpmn(SCREEN, { objects: obj('screeningFields', 'title') }), /cần có screeningCriteria/],
    [bpmn(SCREEN, { objects: obj('screeningContext', 'sv') }), /cần có screeningCriteria/],
    [bpmn(SCREEN, { objects: obj('screeningAttachment', 'true') }), /cần có screeningCriteria/],
    [bpmn(SCREEN, { objects: criteria + obj('screeningFields', 'title,khongCo') }), /khongCo/],
    [withForm(obj('screeningFields', 'title,attachment')), /attachment/],
    [bpmn(SCREEN, { objects: criteria + obj('screeningContext', 'sv,khongco') }), /khongco/],
    [bpmn(SCREEN, { objects: criteria + obj('screeningAttachment', 'yes') }), /screeningAttachment chỉ nhận "true"/],
    [bpmn(SCREEN, { objects: criteria + obj('screeningAttachment', 'true') }), /trường attachment/],
    [bpmn(SCREEN, { objects: criteria }).replace('id="title" name="Tiêu đề"', 'id="tieuDe" name="Tiêu đề"').replace('id="note" name="Ghi chú"', 'id="ghiChu" name="Ghi chú"'), /title hoặc note/],
  ]
  for (const [xml, pattern] of cases) rejects(() => validateBpmn(xml, SOURCES), pattern)
})

test('screening limits count characters, not bytes', () => {
  assert.doesNotThrow(() => validateBpmn(bpmn(SCREEN, { objects: obj('screeningCriteria', 'ệ'.repeat(2000)) }), SOURCES))
})

test('the old AI flag is refused', () => {
  rejects(() => validateBpmn(bpmn('', { objects: obj('aiNoteReview', 'true') }), SOURCES), /aiNoteReview/)
})

const SPEC = '<extensionElements xmlns:placetflow="https://placetflow.local/spec"><placetflow:spec>{"a":1}</placetflow:spec></extensionElements>'
const withSpec = (spec = SPEC) => bpmn('').replace(/(<process [^>]*>)/, `$1${spec}`)

test('one placetflow:spec under process/extensionElements passes, and only its text is exempt from the expression check', () => {
  assert.doesNotThrow(() => validateBpmn(withSpec(), SOURCES))
  assert.doesNotThrow(() => validateBpmn(withSpec(SPEC.replace('{"a":1}', '{"a":"\${x} #{y}"}')), SOURCES))
  rejects(() => validateBpmn(withSpec(SPEC.replace('</extensionElements>', '${x}</extensionElements>')), SOURCES), /Biểu thức/)
})

test('placetflow:spec is refused when repeated, with attributes or children, or anywhere else', () => {
  rejects(() => validateBpmn(withSpec(SPEC.replace('</extensionElements>', '<placetflow:spec>{}</placetflow:spec></extensionElements>')), SOURCES), /một placetflow:spec/)
  rejects(() => validateBpmn(withSpec(SPEC.replace('<placetflow:spec>', '<placetflow:spec a="1">')), SOURCES), /không nhận thuộc tính/)
  rejects(() => validateBpmn(withSpec(SPEC.replace('{"a":1}', '<placetflow:spec/>')), SOURCES), /phần tử con/)
  rejects(() => validateBpmn(bpmn('<userTask id="u"><extensionElements xmlns:placetflow="https://placetflow.local/spec"><placetflow:spec>x</placetflow:spec></extensionElements></userTask>'), SOURCES), /Phần tử không được phép/)
  rejects(() => validateBpmn(bpmn('').replace('<process ', '<placetflow:spec xmlns:placetflow="https://placetflow.local/spec">x</placetflow:spec><process '), SOURCES), /Phần tử không được phép/)
})

const FORM = (id: string) => `<startEvent id="s2"><extensionElements><flowable:formProperty id="${id}" name="x" type="string"/></extensionElements></startEvent>`

test('a field named like a JUEL word is refused and note is accepted', () => {
  for (const id of ['le', 'ne', 'eq', 'lt', 'gt', 'ge', 'div', 'mod', 'and', 'or', 'not', 'empty', 'null', 'true', 'false', 'instanceof']) {
    rejects(() => validateBpmn(bpmn(FORM(id)), SOURCES), /dành riêng/)
  }
  for (const id of ['note', 'order', 'orderNo', 'ledger', 'ledge', 'emptyBox', 'nullable', 'android', 'notes']) assert.doesNotThrow(() => validateBpmn(bpmn(FORM(id)), SOURCES), id)
})

test('decision, comment and exceptionNote are refused on a start form and on the requester task, allowed on a reviewer task', () => {
  for (const id of ['decision', 'comment', 'exceptionNote']) {
    rejects(() => validateBpmn(bpmn(FORM(id)), SOURCES), /không được khai báo/)
    rejects(() => validateBpmn(bpmn(`<userTask id="u" flowable:assignee="\${initiator}"><extensionElements><flowable:formProperty id="${id}" name="x" type="string"/></extensionElements></userTask>`), SOURCES), /không được khai báo/)
    // 3c: comment and exceptionNote need the step's decision beside them.
    const decision = id === 'decision' ? '' : '<flowable:formProperty id="decision" name="d" type="string"/>'
    assert.doesNotThrow(() => validateBpmn(bpmn(`<userTask id="u" flowable:candidateGroups="a"><extensionElements><flowable:formProperty id="${id}" name="x" type="string"/>${decision}</extensionElements></userTask>`), SOURCES), id)
  }
})

test('a literal assignee is refused, including one written to add that attribute through another value', () => {
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:assignee="bob"/>'), SOURCES), /chỉ được là/)
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:candidateGroups="a" flowable:assignee="ke.gian"/>'), SOURCES), /chỉ được là/)
  assert.doesNotThrow(() => validateBpmn(bpmn('<userTask id="u" flowable:assignee="\${initiator}"/>'), SOURCES))
})

test('a nhap_ decision key is refused on a package, with no draft exception, and allowed only by exact shape on a draft', () => {
  const hex = 'a'.repeat(32)
  rejects(() => validatePackage({ bpmn: bpmn(''), dmns: [goodDmn, goodDmn.replace('id="thu_dieuKien"', 'id="nhap_kho"')] }, SOURCES), /nhap_/)
  const context = validateBpmn(bpmn(''), SOURCES)
  const draft = (key: string) => goodDmn.replace('id="thu_dieuKien"', `id="${key}"`)
  assert.deepEqual(validateDraftDmn(draft(`nhap_${hex}_dieuKien`), context).keys, [`nhap_${hex}_dieuKien`])
  assert.deepEqual(validateDraftDmn(draft(`nhap_${hex}_capDuyet`), context).keys, [`nhap_${hex}_capDuyet`])
  for (const key of ['thu_dieuKien', 'nhap_kho', `nhap_${hex}_khac`, `nhap_${'a'.repeat(31)}_dieuKien`, `nhap_${'A'.repeat(32)}_dieuKien`]) {
    rejects(() => validateDraftDmn(draft(key), context), /chạy thử/)
  }
})

test('the bundled files and the example pass the new checks', () => {
  for (const key of ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']) {
    assert.doesNotThrow(() => validateBpmn(readFileSync(new URL(`../../../processes/${key}.bpmn20.xml`, import.meta.url), 'utf8'), SOURCES), key)
  }
  assert.doesNotThrow(() => validateBpmn(readFileSync(new URL('../../../examples/de-nghi-chung/de-nghi-chung.bpmn20.xml', import.meta.url), 'utf8'), SOURCES))
})

test('one attribute written twice through two prefixes is refused in either order, on a BPMN and on a DMN', () => {
  const F2 = 'xmlns:f2="http://flowable.org/bpmn"'
  for (const attrs of ['f2:assignee="bob" flowable:assignee="\${initiator}"', 'flowable:assignee="\${initiator}" f2:assignee="bob"']) {
    rejects(() => validateBpmn(bpmn(`<userTask id="u" ${F2} ${attrs}/>`), SOURCES), /viết hai lần/)
  }
  for (const attrs of ['a:k="1" b:k="2"', 'b:k="2" a:k="1"']) {
    rejects(() => validateDmn(goodDmn.replace('<decision ', `<decision xmlns:a="urn:x" xmlns:b="urn:x" ${attrs} `), validateBpmn(bpmn(''), SOURCES)), /viết hai lần/)
  }
  assert.doesNotThrow(() => validateBpmn(bpmn(`<userTask id="u" ${F2} f2:assignee="\${initiator}"/>`), SOURCES))
})

test('an element id used twice in a process is refused by name, and once per id', () => {
  const twice = bpmn('<sequenceFlow id="f4" sourceRef="gw" targetRef="end-rejected"/><endEvent id="end-rejected"/><endEvent id="end-rejected"/>')
  assert.throws(() => validateBpmn(twice, SOURCES), (e: unknown) => {
    assert.match((e as Error).message, /Mã phần tử "f4" bị dùng nhiều lần/)
    assert.equal((e as Error).message.match(/"end-rejected" bị dùng nhiều lần/g)!.length, 1)
    return true
  })
})

// A key is free text to the schema: a process called "start" is not a process that repeats its start event.
test('a process may share its id with one of its elements', () => {
  const xml = bpmn('').replace('<process id="thu-nghiem"', '<process id="start"')
  assert.equal(validateBpmn(xml, SOURCES).key, 'start')
})

test('a nhap_ decision key is refused whatever its case', () => {
  const good = firstDmn(['capDuyet'])
  for (const key of ['NHAP_x', 'Nhap_kho']) {
    rejects(() => validatePackage({ bpmn: bpmn(''), dmns: [good, good.replace('id="thu_dieuKien"', `id="${key}"`)] }, SOURCES), /không được bắt đầu bằng "nhap_"/)
  }
})

// issuing.ts reads these as an approval or an audit note, so a table must not write them even if no form declares them.
test('a DMN output cannot be named as an approval field, even with no form declaring it', () => {
  const context = { inputs: new Set(['sv_found', 'sv_status']), lookupNames: [], taken: new Set<string>() }
  assert.doesNotThrow(() => validateDmn(firstDmn(['ketQuaKhac']), context))
  for (const name of ['decision', 'comment', 'exceptionNote']) rejects(() => validateDmn(firstDmn([name]), context), new RegExp(`tên kết quả "${name}"`))
})

// The exact refusals the upload path gives today; the split must not change one byte of them.
const EXPECTED_REFUSALS = {
  source: 'Nguồn dữ liệu "khong_co" chưa đăng ký trong api.nguon_du_lieu',
  column: 'candidateGroups của <userTask id="lead">: danh sách nhóm cố định hoặc đúng một ${<tra cứu>_<cột>}',
  template: 'Không có mẫu văn bản "tu-che"',
  dmnColumn: 'DMN thu_dieuKien: đầu vào "sv_khongCo" không có (chỉ dùng trường bắt buộc của form, initiator hoặc cột tra cứu)',
}
test('upload refusals keep their exact messages', () => {
  const message = (fn: () => unknown) => { try { fn(); return null } catch (e) { return (e as Error).message } }
  const missingSource = bpmn('').replace('students:student_id=initiator', 'khong_co:student_id=initiator')
  const missingColumn = bpmn('<userTask id="lead" name="Lãnh đạo" flowable:candidateGroups="${sv_khongCo}"/>')
  const missingTemplate = bpmn('', { objects: '<dataObject id="documentTemplate" name="documentTemplate"><extensionElements><flowable:value>tu-che</flowable:value></extensionElements></dataObject>' })
  const snapshot = {
    source: message(() => validateBpmn(missingSource, SOURCES)),
    column: message(() => validateBpmn(missingColumn, SOURCES)),
    template: message(() => validateBpmn(missingTemplate, SOURCES)),
    dmnColumn: message(() => validateDmn(dmn([{ in: ['== true', '== "x"'], out: '"y"' }], ['sv_found', 'sv_khongCo']), validateBpmn(bpmn(''), SOURCES))),
  }
  assert.deepEqual(snapshot, EXPECTED_REFUSALS)
})

const pkg = (b: string, dmns = [goodDmn]): ProcessPackageInput => ({ bpmn: b, dmns })
const refsOf = (p: ProcessPackageInput) => checkReferences(p, SOURCES).map(({ message, ...r }) => r)

test('a valid package has no language problem and no unresolved reference', () => {
  assert.deepEqual(checkLanguage(pkg(bpmn('')), SOURCES), [])
  assert.deepEqual(checkReferences(pkg(bpmn('')), SOURCES), [])
})

test('an unregistered source gives only references: its declaration and every use of its variables', () => {
  const p = pkg(bpmn('').replace('students:student_id=initiator', 'khong_co:student_id=initiator'))
  assert.deepEqual(checkLanguage(p, SOURCES), [])
  assert.deepEqual(refsOf(p), [
    { kind: 'source', value: 'khong_co', lookup: 'sv', at: 'lookup' },
    { kind: 'source', value: 'khong_co', lookup: 'sv', at: 'input', decision: 'thu_dieuKien' },
    { kind: 'source', value: 'khong_co', lookup: 'sv', at: 'input', decision: 'thu_dieuKien' },
  ])
  assert.throws(() => validatePackage(p, SOURCES), /chưa đăng ký/)
})

test('a column the registered source lacks is a column reference wherever it is used', () => {
  const p = pkg(bpmn('<userTask id="lead" name="Lãnh đạo" flowable:candidateGroups="${sv_khongCo}"/>'),
    [dmn([{ in: ['== true', '== "x"'], out: '"y"' }], ['sv_found', 'sv_khongCo'])])
  assert.deepEqual(checkLanguage(p, SOURCES), [])
  assert.deepEqual(refsOf(p), [
    { kind: 'column', value: 'khongCo', lookup: 'sv', at: 'group', element: 'lead' },
    { kind: 'column', value: 'khongCo', lookup: 'sv', at: 'input', decision: 'thu_dieuKien' },
  ])
})

test('a missing template is a template reference', () => {
  const p = pkg(bpmn('', { objects: '<dataObject id="documentTemplate" name="documentTemplate"><extensionElements><flowable:value>tu-che</flowable:value></extensionElements></dataObject>' }))
  assert.deepEqual(checkLanguage(p, SOURCES), [])
  assert.deepEqual(refsOf(p), [{ kind: 'template', value: 'tu-che', at: 'template', element: 'documentTemplate' }])
})

test('a language error stays a language error, with references reported beside it', () => {
  const p = pkg(bpmn('<userTask id="x" flowable:candidateGroups="${title}"/>').replace('students:student_id=initiator', 'khong_co:student_id=initiator'))
  assert.match(checkLanguage(p, SOURCES).join('\n'), /candidateGroups của <userTask id="x">/)
  assert.ok(refsOf(p).some((r) => r.kind === 'source' && r.at === 'lookup'))
})

test('package rules are language problems', () => {
  assert.match(checkLanguage(pkg(bpmn(''), []), SOURCES).join('\n'), /Thiếu tệp DMN cho: thu_dieuKien/)
  assert.match(checkLanguage(pkg(bpmn(''), [goodDmn, goodDmn]), SOURCES).join('\n'), /trùng/)
})

test('3c: a user task that declares comment or exceptionNote must declare decision', () => {
  rejects(() => validateBpmn(bpmn('<userTask id="staff" name="Nhập" flowable:candidateGroups="ctsv"><extensionElements><flowable:formProperty id="comment" name="Ý kiến" type="string"/></extensionElements></userTask>'), SOURCES), /phải có trường decision/)
  rejects(() => validateBpmn(bpmn('<userTask id="staff" name="Nhập" flowable:candidateGroups="ctsv"><extensionElements><flowable:formProperty id="exceptionNote" name="Lý do" type="string"/></extensionElements></userTask>'), SOURCES), /phải có trường decision/)
  assert.doesNotThrow(() => validateBpmn(bpmn('<userTask id="staff" name="Nhập" flowable:candidateGroups="ctsv"><extensionElements><flowable:formProperty id="soLieu" name="Số liệu" type="long"/></extensionElements></userTask>'), SOURCES))
})

test('3d: a personal source is keyed by the sender or by a column of a lookup keyed from the sender', () => {
  const lookup = (n: number, name: string, value: string) => `<dataObject id="lookup_${n}_${name}" name="lookup_${n}_${name}" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${value}</flowable:value></extensionElements></dataObject>`
  rejects(() => validateBpmn(bpmn('', { objects: lookup(2, 'cb', 'can_bo:ma_cb=title') }), SOURCES), /dữ liệu cá nhân/)
  assert.doesNotThrow(() => validateBpmn(bpmn('', { objects: lookup(2, 'hp', 'hoc_phan:ma_hp=title') }), SOURCES))
  assert.doesNotThrow(() => validateBpmn(bpmn('', { objects: lookup(2, 'cb', 'can_bo:ma_cb=sv_student_id') }), SOURCES))
  rejects(() => validateBpmn(bpmn('', { objects: lookup(2, 'hp', 'hoc_phan:ma_hp=title') + lookup(3, 'cb', 'can_bo:ma_cb=hp_ma_hp') }), SOURCES), /dữ liệu cá nhân/)
})

test('#6: text annotations and associations are allowed directly under the process, nowhere else', () => {
  const note = '<textAnnotation id="note1"><text>Ghi chú</text></textAnnotation><association id="note1Link" sourceRef="note1" targetRef="review"/>'
  assert.doesNotThrow(() => validateBpmn(bpmn(note), SOURCES))
  rejects(() => validateBpmn(bpmn('<textAnnotation id="n"><text>${initiator}</text></textAnnotation>'), SOURCES), /Biểu thức/)
  rejects(() => validateBpmn(bpmn('<userTask id="u" flowable:candidateGroups="ctsv"><text>x</text></userTask>'), SOURCES), /<text> chỉ dùng/)
  rejects(() => validateBpmn(bpmn('<startEvent id="s9"><textAnnotation id="n"><text>x</text></textAnnotation></startEvent>'), SOURCES), /textAnnotation/)
  rejects(() => validateBpmn(bpmn('<association id="a" sourceRef="note1" targetRef="review" associationDirection="One"/>'), SOURCES), /Thuộc tính/)
})

test('a draft key may also be nhap_<32 hex>_t<1-9>', () => {
  const hex = 'a'.repeat(32)
  const context = validateBpmn(bpmn(''), SOURCES)
  const draft = (key: string) => goodDmn.replace('id="thu_dieuKien"', `id="${key}"`)
  assert.deepEqual(validateDraftDmn(draft(`nhap_${hex}_t1`), context).keys, [`nhap_${hex}_t1`])
  rejects(() => validateDraftDmn(draft(`nhap_${hex}_t0`), context), /chạy thử/)
  rejects(() => validateDraftDmn(draft(`nhap_${hex}_t10`), context), /chạy thử/)
})

test('an element named like an Object.prototype key is refused with 400, not a TypeError', () => {
  for (const name of ['constructor', 'toString', '__proto__']) rejects(() => validateBpmn(bpmn(`<${name} id="c"/>`), SOURCES), /Phần tử không được phép/)
})

test('3d: a sender chain through an unregistered source is a reference, not a language problem', () => {
  const lookup = (n: number, name: string, value: string) => `<dataObject id="lookup_${n}_${name}" name="lookup_${n}_${name}" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${value}</flowable:value></extensionElements></dataObject>`
  const pkg = { bpmn: bpmn('', { objects: lookup(2, 'kc', 'khong_co:student_id=initiator') + lookup(3, 'cb', 'can_bo:ma_cb=kc_student_id') }), dmns: [goodDmn] }
  assert.ok(!checkLanguage(pkg, SOURCES).some((m) => /dữ liệu cá nhân/.test(m)))
  assert.ok(checkReferences(pkg, SOURCES).some((r) => r.kind === 'source' && r.value === 'khong_co'))
  rejects(() => validatePackage(pkg, SOURCES), /khong_co/)
})

const lookupObj = (n: number, name: string, value: string) => `<dataObject id="lookup_${n}_${name}" name="lookup_${n}_${name}" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${value}</flowable:value></extensionElements></dataObject>`

test('reference position key: a registered view without the key column', () => {
  const p = pkg(bpmn('', { objects: lookupObj(2, 'cb', 'can_bo:khong_co=initiator') }))
  assert.deepEqual(checkLanguage(p, SOURCES), [])
  assert.deepEqual(refsOf(p), [{ kind: 'column', value: 'khong_co', lookup: 'cb', at: 'key' }])
})

test('reference position from: a missing column of an earlier lookup, never of a later one', () => {
  const p = pkg(bpmn('', { objects: lookupObj(2, 'hp', 'hoc_phan:ma_hp=sv_khongCo') }))
  assert.deepEqual(checkLanguage(p, SOURCES), [])
  assert.deepEqual(refsOf(p), [{ kind: 'column', value: 'khongCo', lookup: 'sv', at: 'from' }])
  // lookup 1 (sv) names lookup 2's column: lookup 2 is declared later, so it is not a reference but a plain problem.
  const later = pkg(bpmn('').replace('students:student_id=initiator', 'students:student_id=hp_khongCo').replace('</process>', `${lookupObj(2, 'hp', 'hoc_phan:ma_hp=initiator')}</process>`))
  assert.deepEqual(refsOf(later), [])
  assert.match(checkLanguage(later, SOURCES).join('\n'), /chưa có ở bước trước/)
})

test('reference position ledger: ledgerUnit naming a missing column of a lookup', () => {
  const unit = '<dataObject id="ledgerUnit" name="ledgerUnit" itemSubjectRef="xsd:string"><extensionElements><flowable:value>sv_khongCo</flowable:value></extensionElements></dataObject>'
  const p = pkg(bpmn('', { objects: unit }))
  assert.deepEqual(checkLanguage(p, SOURCES), [])
  assert.deepEqual(refsOf(p), [{ kind: 'column', value: 'khongCo', lookup: 'sv', at: 'ledger', element: 'ledgerUnit' }])
})

test('reference position entry: a DMN entry comparing with a missing column', () => {
  const p = pkg(bpmn(''), [dmn([{ in: ['== true', '== sv_khongCo'], out: '"y"' }])])
  assert.deepEqual(checkLanguage(p, SOURCES), [])
  assert.deepEqual(refsOf(p), [{ kind: 'column', value: 'khongCo', lookup: 'sv', at: 'entry', decision: 'thu_dieuKien' }])
})

test('a reference message is the text validatePackage refuses with', () => {
  const p = pkg(bpmn('').replace('students:student_id=initiator', 'khong_co:student_id=initiator'))
  const [first] = checkReferences(p, SOURCES)
  assert.throws(() => validatePackage(p, SOURCES), (e: unknown) => (e as Error).message.split('; ').includes(first.message))
})

test('3d: a sender chain through a missing column is a reference, whether the sender lookup source exists or not', () => {
  const p = pkg(bpmn('', { objects: lookupObj(2, 'cb', 'can_bo:ma_cb=sv_khongCo') }))
  assert.ok(!checkLanguage(p, SOURCES).some((m) => /dữ liệu cá nhân/.test(m)))
  assert.deepEqual(refsOf(p), [{ kind: 'column', value: 'khongCo', lookup: 'sv', at: 'from' }])
  rejects(() => validatePackage(p, SOURCES), /chưa có ở bước trước/)
  const gone = pkg(bpmn('', { objects: lookupObj(2, 'cb', 'can_bo:ma_cb=sv_student_id') }).replace('students:student_id=initiator', 'khong_co:student_id=initiator'))
  assert.ok(!checkLanguage(gone, SOURCES).some((m) => /dữ liệu cá nhân/.test(m)))
  assert.ok(refsOf(gone).some((r) => r.kind === 'source' && r.value === 'khong_co'))
})

test('3d: a chain rooted in a start field keeps the personal-data problem even through a missing column', () => {
  const p = pkg(bpmn('', { objects: lookupObj(2, 'hp', 'hoc_phan:ma_hp=title') + lookupObj(3, 'cb', 'can_bo:ma_cb=hp_khongCo') }))
  assert.match(checkLanguage(p, SOURCES).join('\n'), /dữ liệu cá nhân/)
  rejects(() => validatePackage(p, SOURCES), /dữ liệu cá nhân/)
})

test('a sender chain through an unresolved link stays rooted three deep', () => {
  const chain = (a: string, b: string) => pkg(bpmn('', { objects: [lookupObj(2, 'a', a), lookupObj(3, 'b', b), lookupObj(4, 'c', 'can_bo:ma_cb=b_ma_cb')].join('') }))
  const p = chain('khong_co:x=initiator', 'can_bo:ma_cb=a_x')
  assert.deepEqual(checkLanguage(p, SOURCES), [])
  assert.ok(checkReferences(p, SOURCES).some((r) => r.kind === 'source' && r.lookup === 'a'))
  const q = chain('can_bo:ma_cb=initiator', 'can_bo:ma_cb=a_khong_co')
  assert.deepEqual(checkLanguage(q, SOURCES), [])
  assert.ok(checkReferences(q, SOURCES).some((r) => r.kind === 'column'))
})

test('an uploaded process may not take the key of a system process', () => {
  rejects(() => validateBpmn(bpmn('').replace('id="thu-nghiem"', 'id="xac-nhan-lien-thong"'), SOURCES), /dành cho quy trình hệ thống/)
})

// Output values (spec 2026-11-09-output-values)
const vctx = validateBpmn(bpmn(''), SOURCES)
const DX = 'https://placetflow.local/values'
const valuesDmn = ({ values, list = '', entries = ['"a"', '"b"'], inputs = ['sv_found'], type = 'string', open = '' }: { values?: string; list?: string; entries?: string[]; inputs?: string[]; type?: string; open?: string }) => `<?xml version="1.0" encoding="UTF-8"?>
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" xmlns:placetflow="${DX}" id="d" name="d" namespace="https://placetflow.local/dmn">
  <decision id="thu_dieuKien" name="x"><decisionTable id="t" hitPolicy="FIRST">
    ${inputs.map((v, i) => `<input id="i${i}"><inputExpression id="e${i}" typeRef="string"><text>${v}</text></inputExpression></input>`).join('')}
    <output id="o" name="cap" typeRef="${type}"${open}>${values ? `<extensionElements><placetflow:values>${values}</placetflow:values></extensionElements>` : ''}${list ? `<outputValues><text>${list}</text></outputValues>` : ''}</output>
    ${entries.map((e, k) => `<rule id="r${k}">${inputs.map((_, i) => `<inputEntry id="r${k}i${i}"><text>${k === entries.length - 1 ? '-' : '== true'}</text></inputEntry>`).join('')}<outputEntry id="r${k}o"><text>${e}</text></outputEntry></rule>`).join('')}
  </decisionTable></decision>
</definitions>`
const ab = '<placetflow:value from="custom" code="a" label="A"/><placetflow:value from="group" code="b" label="B"/>'

test('a DMN with output values passes; an entry outside the list, a bad attribute or from, or a stray bare name does not', () => {
  const ok = valuesDmn({ values: ab, list: '"a","b"' })
  assert.doesNotThrow(() => validateDmn(ok, vctx))
  assert.doesNotThrow(() => validateDmn(valuesDmn({ values: '', entries: ['""', '"b"'], list: '"a","b"' }), vctx))
  rejects(() => validateDmn(valuesDmn({ values: ab, list: '"a","b"', entries: ['"x"', '"b"'] }), vctx), /danh sách giá trị/)
  rejects(() => validateDmn(ok.replace('label="A"', 'label="A" extra="1"'), vctx), /extra/)
  rejects(() => validateDmn(ok.replace('from="custom"', 'from="foo"'), vctx), /không hợp lệ/)
  rejects(() => validateDmn(valuesDmn({ values: ab, entries: ['sv_found', '"b"'] }), vctx), /kết quả/)
  rejects(() => validateDmn(valuesDmn({ values: '<placetflow:value from="data" var="nope" label="D"/>', entries: ['nope', '"b"'] }), vctx), /kết quả/)
  rejects(() => validateDmn(valuesDmn({ values: ab, list: '"${x}"' }), vctx), /Biểu thức/)
  rejects(() => validateDmn(ok.replace('<outputValues>', '<outputValues><outputValues/>'), vctx), /Phần tử DMN/)
})

test('an output list longer than 4096 characters is refused without being split', () => {
  rejects(() => validateDmn(valuesDmn({ values: ab, list: ','.repeat(5000) }), vctx), /danh sách giá trị của "cap" quá dài/)
})

test('a data value names a bare variable only when the table reads it, and only a lookup column', () => {
  const inputs = ['sv_found', 'sv_status']
  const data = '<placetflow:value from="data" var="sv_status" label="D"/><placetflow:value from="custom" code="b" label="B"/>'
  assert.doesNotThrow(() => validateDmn(valuesDmn({ values: data, inputs, entries: ['sv_status', '"b"'] }), vctx))
  rejects(() => validateDmn(valuesDmn({ values: data, inputs, entries: ['sv_other', '"b"'] }), vctx), /kết quả/)
  // a form field is not a lookup column: the submitter would choose the value
  rejects(() => validateDmn(valuesDmn({ values: '<placetflow:value from="data" var="title" label="D"/>', inputs: ['sv_found', 'title'], entries: ['title', '"b"'] }), vctx), /không hợp lệ/)
})

test('value codes follow the grammar of their source, and rows return only listed values', () => {
  const one = (from: string, code: string, extra = '') => valuesDmn({ values: `<placetflow:value from="${from}" code="${code}" label="x"${extra}/>`, entries: [`"${code}"`, '""'] })
  assert.doesNotThrow(() => validateDmn(one('custom', 'truong-phong'), vctx))
  rejects(() => validateDmn(one('custom', 'A.B'), vctx), /không hợp lệ/)
  rejects(() => validateDmn(one('custom', 'a--b'), vctx), /không hợp lệ/)
  rejects(() => validateDmn(one('group', 'Ban_GD'), vctx), /không hợp lệ/)
  assert.doesNotThrow(() => validateDmn(one('choice', 'Thiet_bi', ' field="loaiChi"'), vctx))
  rejects(() => validateDmn(one('choice', 'a', ` field="_x"`), vctx), /không hợp lệ/)
  rejects(() => validateDmn(one('choice', 'a', ` field="f${'x'.repeat(2100)}"`), vctx), /không hợp lệ/)
  rejects(() => validateDmn(one('choice', 'a.b', ' field="loaiChi"'), vctx), /không hợp lệ/)
  rejects(() => validateDmn(valuesDmn({ type: 'number', values: '<placetflow:value from="custom" code="x" label="x"/>', entries: ['1', '2'] }), vctx), /không hợp lệ/)
  // undeclared constant, with a list and without one (a data value forbids the list)
  rejects(() => validateDmn(valuesDmn({ values: ab, entries: ['"zzz"', '"b"'] }), vctx), /danh sách giá trị/)
  rejects(() => validateDmn(valuesDmn({ values: '<placetflow:value from="data" var="sv_status" label="D"/><placetflow:value from="custom" code="b" label="B"/>', inputs: ['sv_found', 'sv_status'], entries: ['"zzz"', '"b"'] }), vctx), /danh sách giá trị/)
})

test('an approval group ${name} may name an eligible output and nothing else', () => {
  const good = '<placetflow:value from="group" code="ban-giam-doc" label="BGD"/><placetflow:value from="group" code="truong-khoa" label="TK"/>'
  const body = '<userTask id="u2" flowable:candidateGroups="${cap}"/>'
  const ctxOf = (dmnXml: string) => ({ bpmn: bpmn(body, { objects: CB }), dmns: [goodDmn, dmnXml.replace('thu_dieuKien', 'thu_cap')] })
  const eligible = valuesDmn({ values: good, list: '"ban-giam-doc","truong-khoa"', entries: ['"ban-giam-doc"', '"truong-khoa"'] })
  assert.ok(approverOutputs([eligible]).has('cap'))
  // thu_cap is not used by any step; only the group source is under test.
  assert.doesNotThrow(() => validatePackage(ctxOf(eligible), SOURCES))
  const custom = valuesDmn({ values: ab, list: '"a","b"', entries: ['"a"', '"b"'] })
  assert.equal(approverOutputs([custom]).size, 0)
  rejects(() => validatePackage(ctxOf(custom), SOURCES), /candidateGroups/)
  // an approver output must list its data variable among the lookup columns, and no row may return "" or an unlisted value
  const dataGood = valuesDmn({ values: '<placetflow:value from="data" var="cb_nhom_truong_don_vi" label="D"/><placetflow:value from="group" code="bgd" label="B"/>', inputs: ['sv_found', 'cb_found', 'cb_nhom_truong_don_vi'], entries: ['cb_nhom_truong_don_vi', '"bgd"'] })
  assert.ok(approverOutputs([dataGood]).has('cap'))
  assert.doesNotThrow(() => validatePackage(ctxOf(dataGood), SOURCES))
  // a data value that is a lookup column but not an approval group is refused
  const unmarked = valuesDmn({ values: '<placetflow:value from="data" var="cb_ho_ten" label="D"/><placetflow:value from="group" code="bgd" label="B"/>', inputs: ['sv_found', 'cb_found', 'cb_ho_ten'], entries: ['cb_ho_ten', '"bgd"'] })
  rejects(() => validatePackage(ctxOf(unmarked), SOURCES), /cột "ho_ten" của nguồn "can_bo" không được đánh dấu là nhóm duyệt/)
  const formVar = valuesDmn({ values: '<placetflow:value from="data" var="title" label="D"/><placetflow:value from="group" code="bgd" label="B"/>', inputs: ['sv_found', 'title'], entries: ['title', '"bgd"'] })
  rejects(() => validatePackage(ctxOf(formVar), SOURCES), /không hợp lệ|candidateGroups/)
  assert.equal(approverOutputs([valuesDmn({ values: good, entries: ['"ban-giam-doc"', '""'] })]).size, 0)
  assert.equal(approverOutputs([valuesDmn({ values: good, entries: ['"zzz"', '"ban-giam-doc"'] })]).size, 0)
  const noCatchAll = eligible.replace('<text>-</text>', '<text>== false</text>')
  assert.equal(approverOutputs([noCatchAll]).size, 0)
})

test('an approver output name declared twice, in one table or across files, or in a COLLECT table, is never eligible', () => {
  const good = '<placetflow:value from="group" code="ban-giam-doc" label="BGD"/>'
  const eligible = valuesDmn({ values: good, entries: ['"ban-giam-doc"', '"ban-giam-doc"'] })
  assert.ok(approverOutputs([eligible]).has('cap'))
  const other = valuesDmn({ values: '', entries: ['""', '""'] }).replace('thu_dieuKien', 'thu_cap2')
  assert.equal(approverOutputs([eligible, other]).size, 0)
  const twice = eligible.replace('</output>', '</output><output id="o2" name="cap" typeRef="string"/>')
  assert.equal(approverOutputs([twice]).size, 0)
  assert.equal(approverOutputs([eligible.replace('hitPolicy="FIRST"', 'hitPolicy="COLLECT"')]).size, 0)
  // UNIQUE (also the default) with several rows would match a catch-all twice; a single row is fine
  assert.equal(approverOutputs([eligible.replace('hitPolicy="FIRST"', 'hitPolicy="UNIQUE"')]).size, 0)
  assert.equal(approverOutputs([eligible.replace(' hitPolicy="FIRST"', '')]).size, 0)
  assert.ok(approverOutputs([valuesDmn({ values: good, entries: ['"ban-giam-doc"'] }).replace('hitPolicy="FIRST"', 'hitPolicy="UNIQUE"')]).has('cap'))
})

test('value names, codes and counts follow the canvas shape limits', () => {
  const one = (extra: string, type = 'string', cells = ['"a"', '"a"']) => valuesDmn({ type, values: `<placetflow:value from="custom" code="${type === 'string' ? 'a' : '1'}"${extra}/>`, entries: cells })
  assert.doesNotThrow(() => validateDmn(one(' label="A"'), vctx))
  for (const bad of [' label="${x}"', ' label="e&#769;"', ' label="a&#1;b"', ` label="${'x'.repeat(201)}"`, '']) rejects(() => validateDmn(one(bad), vctx), /tên giá trị của kết quả "cap" không hợp lệ/)
  assert.doesNotThrow(() => validateDmn(one('', 'number', ['1', '1']), vctx))
  rejects(() => validateDmn(valuesDmn({ values: '<placetflow:value from="custom" code="a" label="A"/><placetflow:value from="custom" code="a" label="B"/>' }), vctx), /có giá trị trùng mã/)
  const many = Array.from({ length: 51 }, (_, i) => `<placetflow:value from="custom" code="c${i}" label="C"/>`).join('')
  rejects(() => validateDmn(valuesDmn({ values: many, entries: ['"c1"', '"c1"'] }), vctx), /có quá 50 giá trị/)
  const tf = (c: string[]) => c.map((x) => `<placetflow:value from="custom" code="${x}"/>`).join('')
  assert.doesNotThrow(() => validateDmn(valuesDmn({ type: 'boolean', values: tf(['true', 'false']), entries: ['true', 'false'] }), vctx))
  rejects(() => validateDmn(valuesDmn({ type: 'boolean', values: tf(['true']), entries: ['true', 'true'] }), vctx), /đúng\/sai "cap" phải có đúng hai giá trị/)
})

test('number codes and list items are canonical', () => {
  for (const code of ['1.0', '01', '0x1F', '3e0', ' 5']) {
    rejects(() => validateDmn(valuesDmn({ type: 'number', values: `<placetflow:value from="custom" code="${code}"/>`, entries: ['1', '1'] }), vctx), /không hợp lệ/)
  }
  assert.doesNotThrow(() => validateDmn(valuesDmn({ type: 'number', values: '<placetflow:value from="custom" code="-1.5"/>', entries: ['-1.5', '-1.5'] }), vctx))
  rejects(() => validateDmn(valuesDmn({ type: 'number', list: '1.0,2', entries: ['2', '2'] }), vctx), /phải là hằng/)
})

test('a huge comma list is split in linear time', () => {
  const text = `"${','.repeat(4094)}"`
  const dmn = valuesDmn({ values: ab, list: text })
  const t = Date.now()
  for (let i = 0; i < 62; i++) { try { validateDmn(dmn, vctx) } catch { /* refused: only the time matters */ } }
  assert.ok(Date.now() - t < 500, 'validation took too long')
})

test('extensionElements and outputValues take no attribute but id, and a list must match the placetflow values', () => {
  const ok = valuesDmn({ values: ab, list: '"a","b"' })
  assert.doesNotThrow(() => validateDmn(ok.replace('<outputValues>', '<outputValues id="v1">').replace('<extensionElements>', '<extensionElements id="x1">'), vctx))
  rejects(() => validateDmn(ok.replace('<outputValues>', '<outputValues typeRef="number">'), vctx), /Thuộc tính DMN/)
  rejects(() => validateDmn(ok.replace('<extensionElements>', '<extensionElements name="z">'), vctx), /Thuộc tính DMN/)
  rejects(() => validateDmn(valuesDmn({ values: ab, list: '"b","a"' }), vctx), /không khớp với placetflow:values/)
  rejects(() => validateDmn(valuesDmn({ values: ab, list: '"a"' }), vctx), /không khớp với placetflow:values/)
})

const WRITE_TASK = '<serviceTask id="write1" flowable:type="external-worker" flowable:topic="ghi-du-lieu"/>'
const WRITE_DECL = obj('ghi_write1', JSON.stringify({ view: 'mh_ncc', op: 'them', key: { column: 'ma_ncc', from: 'note' }, fields: [{ column: 'ten', from: 'title' }] }))
const MH = { ...SOURCES, mh_ncc: { view: 'mh_ncc', nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', ca_nhan: false, cot_nhom_duyet: [], cot: { ma_ncc: { kieu: 'text', thu_tu: 1 }, ten: { kieu: 'text', thu_tu: 2 } } } }
// where: after the approval (gw → write1 → end-approved), before it (start → write1 → lookup) or on the refusal (gw → write1 → end-rejected).
const withWriteAt = (where: 'afterApproval' | 'beforeApproval' | 'onRefusal', objects = WRITE_DECL) => {
  const at = { afterApproval: ['f5', 'end-approved'], beforeApproval: ['f1', 'lookup'], onRefusal: ['f6', 'end-rejected'] }[where]
  return bpmn(`${WRITE_TASK}<sequenceFlow id="fw" sourceRef="write1" targetRef="${at[1]}"/>`, { objects })
    .replace(new RegExp(`(<sequenceFlow id="${at[0]}" sourceRef="[^"]+" targetRef=")${at[1]}"`), '$1write1"')
}

test('an uploaded write block needs a valid declaration and must sit after an approval, on the way to approved', () => {
  assert.doesNotThrow(() => validatePackage(pkg(withWriteAt('afterApproval')), MH))
  rejects(() => validatePackage(pkg(withWriteAt('beforeApproval')), MH), /Ghi vào dữ liệu phòng ban/)
  rejects(() => validatePackage(pkg(withWriteAt('onRefusal')), MH), /Ghi vào dữ liệu phòng ban/)
  rejects(() => validatePackage(pkg(withWriteAt('afterApproval', '')), MH), /ghi_write1/)
  rejects(() => validatePackage(pkg(withWriteAt('afterApproval', obj('ghi_write1', '{"view":"mh_ncc"}'))), MH), /ghi_write1/)
  rejects(() => validatePackage(pkg(withWriteAt('afterApproval', WRITE_DECL.replace('"ten"', '"khong_co"'))), MH), /khong_co/)
  rejects(() => validatePackage(pkg(withWriteAt('afterApproval', WRITE_DECL.replace('"note"', '"khongCo"'))), MH), /khongCo/)
  assert.deepEqual(refsOf(pkg(withWriteAt('afterApproval'))), [{ kind: 'source', value: 'mh_ncc', at: 'ghi', element: 'write1' }])
})

test('a form field may not take a canvas write block\'s declaration name; "ghi_chu" stays a field like any other', () => {
  rejects(() => validateBpmn(bpmn('').replace('id="note" name="Ghi chú"', 'id="ghi_write2" name="Ghi chú"'), SOURCES), /ghi_write2/)
  assert.doesNotThrow(() => validateBpmn(bpmn('').replace('id="note" name="Ghi chú"', 'id="ghi_chu" name="Ghi chú"'), SOURCES))
})

// Plugin blocks: a plugin topic and its plugin_<task> declaration pass only for an enabled plugin.
const PLUGIN = JSON.parse(readFileSync(new URL('../../plugins/__tests__/fixtures/mst-check.json', import.meta.url), 'utf8')) as PluginManifest
const PLUGINS = new Map<string, PluginManifest>([['plugin.mst-check.v1', PLUGIN]])
const decl = (o: Record<string, unknown> = {}, task = 'px') => `<dataObject id="plugin_${task}" name="plugin_${task}" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${
  JSON.stringify({ plugin: 'mst-check', major: 1, config: {}, inputs: { taxCode: 'title' }, ...o }).replace(/"/g, '&quot;')}</flowable:value></extensionElements></dataObject>`
const ptask = (topic = 'plugin.mst-check.v1', id = 'px') => `<serviceTask id="${id}" flowable:type="external-worker" flowable:topic="${topic}"/>`
const plug = (body: string, objects?: string, plugins = PLUGINS) => () => validateBpmn(bpmn(body, { objects }), SOURCES, undefined, undefined, plugins)

test('a plugin topic and its declaration pass only for an enabled plugin', () => {
  assert.doesNotThrow(plug(ptask(), decl()))
  assert.throws(plug(ptask(), decl(), new Map()), /Plugin của .* chưa được cài hoặc đang tắt/)
  assert.throws(plug(ptask('plugin.other.v1'), decl({ plugin: 'other' })), /chưa được cài hoặc đang tắt/)
  assert.throws(plug(ptask('plugin.mst-check.v2'), decl({ major: 2 })), /chưa được cài hoặc đang tắt/)
  assert.throws(plug(ptask('nope')), /plugin/)
  assert.throws(plug(ptask(`plugin.${'a'.repeat(30)}.v1`), decl({ plugin: 'a'.repeat(30) }), new Map([[`plugin.${'a'.repeat(30)}.v1`, PLUGIN]])), /topic/)
})

test('a plugin task and its plugin_ object must agree', () => {
  assert.throws(plug(ptask(), ''), /plugin_px/)
  assert.throws(plug('', decl()), /không thuộc bước plugin nào/)
  assert.throws(plug(ptask(), decl({ plugin: 'other' })), /không khớp topic/)
  assert.throws(plug(ptask(), decl({ major: 2 })), /không khớp topic/)
  assert.throws(plug(ptask(), decl({ config: { nope: 'x' } })), /thiết lập "nope"/)
  assert.throws(plug(ptask(), decl({ inputs: { nope: 'title' } })), /dữ liệu "nope"/)
  assert.throws(plug(ptask(), decl({ inputs: { taxCode: 'decision' } })), /biểu mẫu/)
  assert.throws(plug(ptask(), decl().replace('mst-check', 'x').replace('major', 'mj')), /plugin_px/)
  assert.throws(plug(ptask(), decl().replace(/\{.*\}/, 'khong-json')), /JSON/)
  assert.throws(plug(ptask(), decl({ extra: 1 })), /plugin_px|plugin, major/)
})

test('a plugin task id is a plain name and a start field may not take a result name', () => {
  assert.throws(plug(ptask('plugin.mst-check.v1', 'a-b'), decl({}, 'a-b')), /không được hỗ trợ|mã/)
  for (const id of ['pl_x_port', 'plugin_x']) {
    const xml = bpmn('', {}).replace('<flowable:formProperty id="note"', `<flowable:formProperty id="${id}"`)
    assert.throws(() => validateBpmn(xml, SOURCES), /dành riêng/)
  }
})

test('a plugin result may be compared in a condition', () => {
  assert.doesNotThrow(() => validateBpmn(bpmn('').replace("${decision == 'duyet'}", "${pl_plugin1_port == 'valid'}"), SOURCES))
})

test('a package validates plugins through validatePackage too', () => {
  const pkg = { bpmn: bpmn(ptask(), { objects: decl() }), dmns: [goodDmn] }
  assert.throws(() => validatePackage(pkg, SOURCES), /chưa được cài hoặc đang tắt/)
  assert.doesNotThrow(() => validatePackage(pkg, SOURCES, undefined, PLUGINS))
})
