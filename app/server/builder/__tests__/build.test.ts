// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { build, packageFiles, dmnTable } from '../build.ts'
import { normalizeSpec } from '../spec-normalize.ts'
import { parseXml, byTag, NS, dataObjects, startForm, all } from '../../workflow/bpmn.ts'
import { flowGraph, planSteps } from '../../workflow/progress.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { validateSpec } from '../spec.ts'
import { pinDecisions } from '../../workflow/deploy.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { BuildResult, DmnDecision, ProcessSpec, SpecApproval } from '../types.ts'

const load = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const minimal = () => normalizeSpec(load('../../../examples/specs/minimal.json'))
const company = () => normalizeSpec(load('../../../examples/specs/company.json'))
const graphOf = (bpmn: string) => flowGraph(parseXml(bpmn))
const ids = (bpmn: string) => byTag(parseXml(bpmn), NS.bpmn, '*').map((e) => e.getAttribute('id')).filter(Boolean)
const valid = ({ bpmn, dmns }: BuildResult) => validatePackage({ bpmn, dmns: Object.values(dmns) }, SOURCES)
const flowTo = (g: ReturnType<typeof flowGraph>, from: string) => g.next.get(from)

test('the minimal spec has no lookup, rule or recheck step, no DMN, and keeps the screening step', () => {
  const out = build(minimal(), SOURCES)
  assert.deepEqual(out.dmns, {})
  assert.deepEqual(valid(out), { key: 'de-nghi-toi-gian', decisions: [] })
  const g = graphOf(out.bpmn)
  for (const gone of ['lookup', 'rule', 'route', 'recheckLookup', 'recheckRule']) assert.ok(!g.nodes.has(gone), gone)
  assert.deepEqual(flowTo(g, 'start'), ['screen'])
  assert.equal(dataObjects(parseXml(out.bpmn)).screeningRule, undefined)
})

// Review Focus 1: the first process a company makes. The prototype sent this to a lookup step that does not exist.
test('a process with no data still offers a supplement that returns to screening, and goes from the last person to the paper', () => {
  const g = graphOf(build(minimal(), SOURCES).bpmn)
  assert.deepEqual(flowTo(g, 'supplement'), ['screen'])
  assert.deepEqual(flowTo(g, 'gwDecisionBuoc1'), ['issue', 'end-rejected', 'supplement'])
  assert.deepEqual(flowTo(g, 'gwIssued'), ['end-approved', 'buoc1Review'])
})

test('omission: rules without lookups, lookups without rules, routing alone', () => {
  const rules: ProcessSpec = { ...minimal(), fields: [...minimal().fields, { id: 'soTien', name: 'Số tiền', type: 'long', required: true }], rules: [{ when: [{ var: 'soTien', op: '>', value: 5 }], reason: 'Lớn' }] }
  const a = build(rules, SOURCES)
  assert.deepEqual(Object.keys(a.dmns), ['dieu-kien'])
  assert.ok(valid(a))
  assert.deepEqual(flowTo(graphOf(a.bpmn), 'start'), ['rule'])
  assert.deepEqual(flowTo(graphOf(a.bpmn), 'recheckRule'), ['issue'])
  assert.ok(!graphOf(a.bpmn).nodes.has('lookup'))

  const looked: ProcessSpec = { ...minimal(), lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }] }
  const b = build(looked, SOURCES)
  assert.deepEqual(b.dmns, {})
  assert.ok(valid(b))
  assert.deepEqual(flowTo(graphOf(b.bpmn), 'lookup'), ['screen'])
  assert.deepEqual(flowTo(graphOf(b.bpmn), 'recheckLookup'), ['issue'])

  const routed: ProcessSpec = { ...rules, rules: [], routing: { cases: [{ when: [{ var: 'soTien', op: '>', value: 5 }], value: 'cao', reason: 'Lớn' }], default: 'thap' } }
  const c = build(routed, SOURCES)
  assert.deepEqual(Object.keys(c.dmns), ['cap-duyet'])
  assert.ok(valid(c))
  assert.deepEqual(flowTo(graphOf(c.bpmn), 'start'), ['route'])
  assert.deepEqual(flowTo(graphOf(c.bpmn), 'route'), ['screen'])
})

test('escalateIf rechecks, then goes on only if it matches, otherwise straight to issuing; a route reruns only if it reads capDuyet', () => {
  const g = graphOf(build(company(), SOURCES).bpmn)
  assert.deepEqual(flowTo(g, 'gwDecisionBuoc1'), ['recheckLookup', 'end-rejected', 'supplement'])
  assert.deepEqual(flowTo(g, 'recheckLookup'), ['recheckRule'])
  assert.deepEqual(flowTo(g, 'recheckRule'), ['gwAfterBuoc1'])
  assert.deepEqual(flowTo(g, 'gwAfterBuoc1'), ['buoc2Review', 'issue'])
  assert.deepEqual(flowTo(g, 'buoc2Lookup'), ['buoc2Rule'], 'the second recheck has its own steps')
  const routed = normalizeSpec(load('../../../processes/specs/duyet-to-trinh.json'))
  assert.deepEqual(flowTo(graphOf(build(routed, SOURCES).bpmn), 'recheckRule'), ['recheckRoute'])
  routed.approvals[0].escalateIf = { var: 'cb_found', value: false }
  assert.deepEqual(flowTo(graphOf(build(routed, SOURCES).bpmn), 'recheckRule'), ['gwAfterTp'], 'no route unless escalateIf reads capDuyet')
})

test('T13 a listed escalateIf gives one flow per level to the same step, each one comparison, and the package still validates', () => {
  const s = normalizeSpec(load('../../../processes/specs/duyet-to-trinh.json'))
  s.approvals[0].escalateIf!.value = ['ban-giam-doc', 'truong-phong']
  const out = build(s, SOURCES)
  assert.deepEqual(flowTo(graphOf(out.bpmn), 'gwAfterTp'), ['bgdReview', 'issue'])
  const conds = byTag(parseXml(out.bpmn), NS.bpmn, 'sequenceFlow').filter((f) => f.getAttribute('id')!.startsWith('escalateTp')).map((f) => [f.getAttribute('id'), f.textContent!.trim()])
  assert.deepEqual(conds, [['escalateTp', "${capDuyet == 'ban-giam-doc'}"], ['escalateTpOr2', "${capDuyet == 'truong-phong'}"]])
  assert.equal(valid(out).key, s.key)
})

test('exceptionNote is on the last step and on a step with escalateIf, not on any other', () => {
  const spec = company()
  spec.approvals.unshift({ id: 'dauReview', name: 'Đầu', group: ['nhan-vien'], decisions: ['duyet', 'tu-choi'] })
  const doc = parseXml(build(spec, SOURCES).bpmn)
  const has = (id: string) => byTag(byTag(doc, NS.bpmn, 'userTask').find((t) => t.getAttribute('id') === id)!, NS.flowable, 'formProperty').some((p) => p.getAttribute('id') === 'exceptionNote')
  assert.deepEqual(['dauReview', 'buoc1Review', 'buoc2Review'].map(has), [false, true, true])
})

test('no id is used twice, whatever the steps are called or how many escalate', () => {
  const step = (id: string, extra: Partial<SpecApproval> = {}): SpecApproval => ({ id, name: id, group: ['a'], decisions: ['duyet', 'tu-choi', 'bo-sung'], ...extra })
  const up = { escalateIf: { var: 'cb_found', value: false } }
  const spec: ProcessSpec = { ...minimal(), lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }], rules: [{ when: [{ var: 'cb_found', op: '==', value: false }], reason: 'K' }],
    approvals: [step('ruleReview', { onlyIf: { var: 'cb_found', value: true }, ...up }), step('routeReview', { onlyIf: { var: 'cb_found', value: true }, ...up }), step('screenReview', up), step('lookupReview', up),
      step('xReview', { onlyIf: { var: 'cb_found', value: true } }), step('entryXReview', { onlyIf: { var: 'cb_found', value: true } }), step('afterXReview', up), step('decisionXReview'), step('lastReview')] }
  const out = build(spec, SOURCES)
  const seen = ids(out.bpmn)
  assert.deepEqual(seen.filter((id, i) => seen.indexOf(id) !== i), [])
  assert.ok(valid(out))
})

// The stems are legal to the schema, and a later recheck names its steps after the stem, so toReview makes the spine's flow ids.
test('the validator refuses a built process that repeats an id, and names the id', () => {
  const step = (id: string, extra: Partial<SpecApproval> = {}): SpecApproval => ({ id, name: id, group: ['a'], decisions: ['duyet', 'tu-choi', 'bo-sung'], ...extra })
  const up = { escalateIf: { var: 'cb_found', value: false } }
  const spec: ProcessSpec = { ...minimal(), lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }], rules: [{ when: [{ var: 'cb_found', op: '==', value: false }], reason: 'K' }],
    approvals: [step('xReview', up), step('toReview', up), step('zReview')] }
  assert.throws(() => valid(build(spec, SOURCES)), /"toLookup".*"toRule"/)
})

test('every bundled file, the example package and the example specs stay valid: form ids and values may repeat, element ids do not', () => {
  const read = (dir: string, key: string) => {
    const names = readdirSync(new URL(dir, import.meta.url)).filter((n) => n.startsWith(`${key}.`))
    const text = (n: string) => readFileSync(new URL(`${dir}${n}`, import.meta.url), 'utf8')
    return { bpmn: text(names.find((n) => n.endsWith('.bpmn20.xml'))!), dmns: names.filter((n) => n.endsWith('.dmn')).map(text) }
  }
  for (const key of ['xac-nhan-sinh-vien', 'duyet-de-cuong', 'duyet-to-trinh']) assert.equal(validatePackage(read('../../../processes/', key), SOURCES).key, key)
  assert.equal(validatePackage(read('../../../examples/de-nghi-chung/', 'de-nghi-chung'), SOURCES).key, 'de-nghi-chung')
  assert.ok(valid(build(minimal(), SOURCES)))
  assert.ok(valid(build(company(), SOURCES)))
})

test('the _found guard goes before the first column of a lookup, unless the row already asks about found', () => {
  const spec: ProcessSpec = { ...company(), lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator', missingOk: true }],
    rules: [{ when: [{ var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: 'A' }, { when: [{ var: 'cb_found', op: '==', value: true }, { var: 'cb_ho_ten', op: '==', value: 'y' }], reason: 'B' }] }
  const dmn = parseXml(build(spec, SOURCES).dmns['dieu-kien'])
  const text = (e: ReturnType<typeof byTag>[number]) => byTag(e, NS.dmn, 'text')[0].textContent
  assert.deepEqual(byTag(dmn, NS.dmn, 'inputExpression').map(text), ['cb_found', 'cb_chuc_vu', 'cb_ho_ten'])
  assert.deepEqual(byTag(dmn, NS.dmn, 'rule').map((r) => byTag(r, NS.dmn, 'inputEntry').map(text)), [['== true', '== "x"', '-'], ['== true', '-', '== "y"']])
})

test('what is built is deterministic and does not depend on key order or on registry labels', () => {
  const spec = company()
  const shuffled = Object.fromEntries(Object.entries(spec).reverse()) as ProcessSpec
  assert.equal(build(shuffled, SOURCES).bpmn, build(spec, SOURCES).bpmn)
  const relabelled = structuredClone(SOURCES)
  relabelled.can_bo.nhan = 'Tên khác'
  relabelled.can_bo.cot.ma_cb.nhan = 'Nhãn khác'
  assert.deepEqual(build(spec, relabelled), build(spec, SOURCES))
})

test('every string survives the XML: quote, <, &, ${ and a line end read back as they went in', () => {
  const nasty = 'a"b<c>d&e${f}\ng\th'
  const spec: ProcessSpec = { ...minimal(), name: nasty, description: nasty, department: nasty, managers: ['m'], starterGroups: ['s'],
    fields: [{ id: 'title', name: nasty, type: 'string', required: true }, { id: 'loai', name: nasty, type: 'enum', required: true, values: [{ id: 'a', name: nasty }] }],
    rules: [{ when: [{ var: 'title', op: '==', value: nasty }], reason: nasty }],
    routing: { cases: [{ when: [{ var: 'title', op: '!=', value: nasty }], value: 'v', reason: nasty }], default: 'd' },
    approvals: [{ id: 'aReview', name: nasty, group: ['g'], decisions: ['duyet', 'tu-choi', 'bo-sung'] }], supplementName: nasty,
    ai: { criteria: [nasty.replace('\n', ' ')], normal: [nasty.replace('\n', ' ')], fields: ['title'], context: [] }, document: { template: 'phieu-phe-duyet', stepName: nasty } }
  const { bpmn, dmns } = build(spec, SOURCES)
  const doc = parseXml(bpmn)
  const proc = byTag(doc, NS.bpmn, 'process')[0]
  assert.equal(proc.getAttribute('name'), nasty)
  const byId = (id: string) => byTag(doc, NS.bpmn, '*').find((e) => e.getAttribute('id') === id)!
  for (const id of ['aReview', 'supplement', 'issue']) assert.equal(byId(id).getAttribute('name'), nasty, id)
  for (const p of byTag(byId('start'), NS.flowable, 'formProperty')) assert.equal(p.getAttribute('name'), nasty)
  assert.equal(byTag(byId('start'), NS.flowable, 'value')[0].getAttribute('name'), nasty)
  const objects = dataObjects(doc)
  assert.equal(objects.moTa, nasty)
  assert.equal(objects.phongBan, nasty)
  assert.equal(objects.screeningCriteria, nasty.replace('\n', ' '))
  assert.equal(objects.screeningNormal, nasty.replace('\n', ' '))
  assert.deepEqual(JSON.parse(byTag(doc, NS.spec, 'spec')[0].textContent!).name, nasty)
  const rule = parseXml(dmns['dieu-kien'])
  assert.equal(byTag(rule, NS.dmn, 'decision')[0].getAttribute('name'), `${nasty}: điều kiện`)
  const texts = byTag(rule, NS.dmn, 'text').map((t) => t.textContent)
  assert.ok(texts.includes(`== "${nasty}"`) && texts.includes(`"${nasty}"`), JSON.stringify(texts))
  assert.equal(byTag(rule, NS.dmn, 'input')[0].getAttribute('label'), nasty)
  // The escaper keeps the XML honest and no more: an expression that reads back as written is for the validator to stop.
  assert.throws(() => validatePackage({ bpmn, dmns: Object.values(dmns) }, SOURCES), (e: { status?: number; message?: string }) => e.status === 400 && /Biểu thức/.test(e.message!))
})

test('a crafted group stays a value of one attribute: it cannot add flowable:assignee', () => {
  const spec = minimal()
  spec.approvals[0].group = ['a" flowable:assignee="b']
  const task = byTag(parseXml(build(spec, SOURCES).bpmn), NS.bpmn, 'userTask').find((t) => t.getAttribute('id') === 'buoc1Review')!
  assert.equal(task.getAttributeNS(NS.flowable, 'assignee'), '')
  assert.equal(task.getAttributeNS(NS.flowable, 'candidateGroups'), 'a" flowable:assignee="b')
})

test('a crafted decision stays a value of one attribute: it cannot add a form field or flowable:assignee', () => {
  const crafted = 'duyet" name="x"/><flowable:formProperty id="them" flowable:assignee="b"/><flowable:value id="y'
  const spec = minimal()
  spec.approvals[0].decisions = ['duyet', 'tu-choi', crafted] as SpecApproval['decisions']
  const task = byTag(parseXml(build(spec, SOURCES).bpmn), NS.bpmn, 'userTask').find((t) => t.getAttribute('id') === 'buoc1Review')!
  assert.equal(task.getAttributeNS(NS.flowable, 'assignee'), '')
  assert.deepEqual(byTag(task, NS.flowable, 'formProperty').map((p) => p.getAttribute('id')), ['decision', 'comment', 'exceptionNote'])
  assert.deepEqual(byTag(task, NS.flowable, 'value').map((v) => v.getAttribute('id')), ['duyet', 'tu-choi', crafted])
})

test('a crafted kind in the registry stays a value of one attribute: it cannot add an input or a rule', () => {
  const crafted = 'string"/></input><input id="them'
  const sources = structuredClone(SOURCES)
  sources.can_bo.cot.chuc_vu.kieu = crafted
  const spec: ProcessSpec = { ...company(), lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator', missingOk: true }], rules: [{ when: [{ var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: 'A' }] }
  const doc = parseXml(build(spec, sources).dmns['dieu-kien'])
  assert.deepEqual(byTag(doc, NS.dmn, 'input').map((i) => i.getAttribute('id')), ['i1', 'i2'])
  assert.deepEqual(byTag(doc, NS.dmn, 'inputExpression').map((e) => e.getAttribute('typeRef')), ['boolean', crafted])
})

// What a process must be whatever the designer chose. Returns the problems, so that a failure names the case.
function structuralProblems(bpmn: string, approvals: SpecApproval[]) {
  const doc = parseXml(bpmn)
  const g = flowGraph(doc)
  const problems: string[] = []
  const seen = ids(bpmn)
  for (const id of new Set(seen.filter((id, i) => seen.indexOf(id) !== i))) problems.push(`id used twice: ${id}`)
  const flows = byTag(doc, NS.bpmn, 'sequenceFlow')
  for (const f of flows) for (const end of ['sourceRef', 'targetRef']) if (!g.nodes.has(f.getAttribute(end)!)) problems.push(`flow ${f.getAttribute('id')}: no ${f.getAttribute(end)}`)
  for (const b of byTag(doc, NS.bpmn, 'boundaryEvent')) if (!g.nodes.has(b.getAttribute('attachedToRef')!)) problems.push(`boundary ${b.getAttribute('id')} is attached to nothing`)
  for (const gw of byTag(doc, NS.bpmn, 'exclusiveGateway')) {
    const id = gw.getAttribute('id')
    const out = flows.filter((f) => f.getAttribute('sourceRef') === id)
    const fallback = gw.getAttribute('default')
    if (out.length < 2 && !fallback) problems.push(`gateway ${id} has one way out and no default`)
    if (fallback && !out.some((f) => f.getAttribute('id') === fallback)) problems.push(`gateway ${id}: default ${fallback} is not one of its flows`)
  }
  const walk = (from: string[], nextOf: Map<string, string[]>, blocked: (id: string) => unknown = () => false) => {
    const reached = new Set<string>()
    const stack = [...from]
    while (stack.length) {
      const id = stack.pop()!
      if (reached.has(id) || blocked(id)) continue
      reached.add(id)
      stack.push(...(nextOf.get(id) ?? []))
    }
    return reached
  }
  const fromStart = walk([g.start!], g.next)
  const back = new Map<string, string[]>()
  for (const [from, tos] of g.next) for (const to of tos) back.set(to, [...(back.get(to) ?? []), from])
  const ends = [...g.nodes.values()].filter((n) => n.kind === 'endEvent').map((n) => n.id)
  const reachesEnd = walk(ends, back)
  for (const id of g.nodes.keys()) {
    if (!fromStart.has(id)) problems.push(`${id} cannot be reached from start`)
    if (!reachesEnd.has(id)) problems.push(`${id} reaches no end`)
  }
  const unapproved = walk([g.start!], g.next, (id) => g.nodes.get(id)!.review)
  for (const id of ['issue', 'end-approved']) if (unapproved.has(id)) problems.push(`${id} can be reached without an approver`)
  const plan = planSteps(g).map((s) => s.id)
  if (plan.join() !== [...approvals.map((a) => a.id), 'issue'].join()) problems.push(`plan out of order: ${plan}`)
  return problems
}

test('every combination of steps gives a sound process', () => {
  const base: ProcessSpec = { ...minimal(), fields: [{ id: 'title', name: 'Tiêu đề', type: 'string', required: true }, { id: 'soTien', name: 'Số tiền', type: 'long', required: true }] }
  const onOff = [false, true]
  let built = 0
  for (const lookups of onOff) for (const rules of onOff) for (const routing of onOff) for (const more of onOff) {
    const decisions: SpecApproval['decisions'] = more ? ['duyet', 'tu-choi', 'bo-sung'] : ['duyet', 'tu-choi']
    const step = (id: string, extra: Partial<SpecApproval> = {}): SpecApproval => ({ id: `${id}Review`, name: id, group: ['nhan-vien'], decisions, ...extra })
    const last = step('cuoi')
    // onlyIf and escalateIf read a lookup or capDuyet (§6.4): with neither there is nothing for them to read.
    const read = lookups ? { var: 'cb_found', value: true } : routing ? { var: 'capDuyet', value: 'cao' } : null
    const shapes: Record<string, SpecApproval[]> = { one: [last], plain: [step('a'), last] }
    if (read) {
      Object.assign(shapes, { onlyIf: [step('a', { onlyIf: read }), last], escalateIf: [step('a', { escalateIf: read }), last], both: [step('a', { onlyIf: read, escalateIf: read }), last],
        'esc,esc': [step('a', { escalateIf: read }), step('b', { escalateIf: read }), last], 'esc,only': [step('a', { escalateIf: read }), step('b', { onlyIf: read }), last] })
    }
    if (lookups) shapes.marked = [{ id: 'aReview', name: 'a', groupFrom: 'cb_nhom_truong_don_vi', decisions, onlyIf: read! }, last]
    for (const [shape, approvals] of Object.entries(shapes)) {
      const spec: ProcessSpec = { ...base, approvals,
        lookups: lookups ? [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }] : [],
        rules: rules ? [{ when: [lookups ? { var: 'cb_found', op: '==', value: false } : { var: 'soTien', op: '<=', value: 0 }], reason: 'Không đạt' }] : [],
        ...(routing && { routing: { cases: [{ when: [{ var: 'soTien', op: '>', value: 5 }], value: 'cao', reason: 'Lớn' }], default: 'thap' } }) }
      const name = JSON.stringify({ lookups, rules, routing, more, shape })
      assert.deepEqual(validateSpec(spec, { sources: SOURCES }), [], `${name}: the matrix must hold specs the schema accepts`)
      const out = build(spec, SOURCES)
      assert.deepEqual(structuralProblems(out.bpmn, approvals), [], name)
      assert.equal(graphOf(out.bpmn).nodes.has('supplement'), more, name)
      assert.ok(valid(out), name)
      built++
    }
  }
  assert.equal(built, 100)
})

test('the spec is embedded canonically and survives pinning, the way a deployed file is stored', () => {
  const spec = company()
  const out = build(spec, SOURCES)
  const pinned = pinDecisions(out.bpmn, packageFiles(spec.key, out).slice(1))
  const back = byTag(parseXml(pinned.bpmn), NS.spec, 'spec')[0].textContent
  assert.deepEqual(JSON.parse(back), spec)
  assert.deepEqual(packageFiles(spec.key, out).map((f) => f.name), ['de-nghi-cong-ty.bpmn20.xml', 'de-nghi-cong-ty.dieu-kien.dmn'])
  assert.equal(all(parseXml(out.bpmn).documentElement.childNodes).filter((n) => n.nodeType === 1).length, 1)
  assert.deepEqual(startForm(parseXml(out.bpmn)).map((f) => f.id), ['title', 'muc1'])
})

test('builder names branches and system gateways', () => {
  const { bpmn } = build(normalizeSpec(load('../../../processes/specs/duyet-to-trinh.json')), SOURCES)
  const doc = parseXml(bpmn)
  const el = (id: string) => byTag(doc, NS.bpmn, '*').find((e) => e.getAttribute('id') === id)!
  const names = { approvedTp: 'Duyệt', rejectedTp: 'Từ chối', moreTp: 'Bổ sung', enterTp: 'Có', skipTp: 'Không', escalateTp: 'Có', issueAfterTp: 'Không', issuedOk: 'Đã cấp', notIssued: 'Cấp lỗi' }
  for (const [id, name] of Object.entries(names)) assert.equal(el(id).getAttribute('name'), name, id)
  for (const id of ['issueAfterBgd', 'gwDecisionTp', 'gwIssued', 'toLookup', 'resubmit']) assert.equal(el(id).hasAttribute('name'), false, id)
  assert.equal(el('gwEntryTp').getAttribute('name'), 'Cần Trưởng phòng duyệt?')
  assert.equal(el('gwAfterTp').getAttribute('name'), 'Cần chuyển cấp?')
})

test('dmnTable writes one decision table from entry text, escaping it, as the builder always has', () => {
  const xml = dmnTable({ id: 'xDk', name: 'X: điều kiện', decisionId: 'x_dieuKien', hit: 'COLLECT',
    inputs: [{ label: 'Tìm thấy sv', typeRef: 'boolean', text: 'sv_found' }, { label: 'Số "tiền"', typeRef: 'number', text: 'soTien' }],
    outputs: [{ name: 'reason', typeRef: 'string' }],
    rows: [{ cells: ['== true', '> 100'], out: ['"Quá <hạn>"'] }, { cells: ['-', '-'], out: ['""'] }] })
  assert.equal(xml, `<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="xDk" name="X: điều kiện" namespace="https://placetflow.local/dmn">
  <decision id="x_dieuKien" name="X: điều kiện">
    <decisionTable id="x_dieuKien_bang" hitPolicy="COLLECT">
      <input id="i1" label="Tìm thấy sv"><inputExpression id="e1" typeRef="boolean"><text>sv_found</text></inputExpression></input>
      <input id="i2" label="Số &quot;tiền&quot;"><inputExpression id="e2" typeRef="number"><text>soTien</text></inputExpression></input>
      <output id="o1" name="reason" typeRef="string"/>
      <rule id="r1"><inputEntry id="r1i1"><text>== true</text></inputEntry><inputEntry id="r1i2"><text>&gt; 100</text></inputEntry><outputEntry id="r1o1"><text>&quot;Quá &lt;hạn&gt;&quot;</text></outputEntry></rule>
      <rule id="r2"><inputEntry id="r2i1"><text>-</text></inputEntry><inputEntry id="r2i2"><text>-</text></inputEntry><outputEntry id="r2o1"><text>&quot;&quot;</text></outputEntry></rule>
    </decisionTable>
  </decision>
</definitions>
`)
})

import * as B from '../build.ts'
import * as V from '../../workflow/validate.ts'
import * as S from '../spec.ts'

const dec = (decisionId: string): DmnDecision => ({
  decisionId, name: decisionId, hit: 'FIRST',
  inputs: [{ label: 'A', typeRef: 'string', text: 'a' }, { label: 'B', typeRef: 'long', text: 'b' }],
  outputs: [{ name: 'r', typeRef: 'string' }],
  rows: [{ cells: ['"x"', '-'], out: ['"1"'] }, { cells: ['-', '> 1'], out: ['"2"'] }],
})

test('dmnFile writes several decisions with unique ids', () => {
  const xml = B.dmnFile({ id: 'f', name: 'f', decisions: [dec('d1x'), dec('d2x')] })
  // REUSE-IgnoreStart
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<!-- SPDX-License-Identifier: Apache-2.0 -->\n'))
  // REUSE-IgnoreEnd
  const doc = parseXml(xml)
  assert.equal(byTag(doc, NS.dmn, 'decision').length, 2)
  const ids = [...xml.matchAll(/ id="([^"]*)"/g)].map((m) => m[1])
  assert.equal(new Set(ids).size, ids.length)
  assert.match(xml, /<input id="d2i1"/)
  assert.match(xml, /<decisionTable id="d2x_bang"/)
})

test('dmnFile writes output label, row note and custom licence', () => {
  const xml = B.dmnFile({
    id: 'f', name: 'f', licence: ['SPDX-License-Identifier: MIT', 'SPDX-FileCopyrightText: 2026 A'],
    decisions: [{ decisionId: 'x', name: 'x', hit: 'FIRST', inputs: [{ label: 'A', typeRef: 'string', text: 'a' }],
      outputs: [{ name: 'reason', typeRef: 'string', label: 'Lý do' }], rows: [{ cells: ['-'], out: ['"x"'], note: 'Ghi chú' }] }],
  })
  assert.ok(xml.includes('<output id="o1" label="Lý do" name="reason" typeRef="string"/>'))
  assert.ok(xml.includes('<rule id="r1"><description>Ghi chú</description><inputEntry id="r1i1">'))
  assert.ok(xml.includes('<!-- SPDX-License-Identifier: MIT -->\n<!-- SPDX-FileCopyrightText: 2026 A -->\n<definitions'))
})

test('dataObjectXml omits the document objects without a document', () => {
  const xml = B.dataObjectXml({ description: '', department: '', managers: ['a'], lookups: [], document: null }, null)
  assert.ok(!xml.join('\n').includes('documentTemplate'))
})

test('shared grammars and writers are exported', () => {
  for (const n of ['esc', 'litFlow', 'litDmn', 'kindsOf', 'withGuards', 'labelOf', 'dataObjectXml', 'formXml', 'dmnFile', 'dmnTable'] as const) assert.equal(typeof B[n], 'function', n)
  assert.equal(typeof B.DEFAULT_LABELS, 'object')
  for (const n of ['NAME', 'COMPARE', 'VARIABLE', 'ENTRY', 'OUTPUT', 'DURATION', 'DECISION_KEY', 'GROUPS', 'DATA_OBJECT', 'PROCESS_KEY'] as const) assert.ok(V[n] instanceof RegExp, n)
  assert.equal(typeof V.LITERAL, 'string')
  assert.equal(typeof V.MAX_DECISION_KEY, 'number')
  for (const n of ['ID', 'ENUM_ID', 'LOOKUP_NAME', 'VIEW_OR_COLUMN', 'GROUP', 'KEY', 'CONTROL', 'UNSAFE_LITERAL'] as const) assert.ok(S[n] instanceof RegExp, n)
  for (const n of ['DECISIONS', 'NOT_FIELD_IDS', 'FIELD_TYPES'] as const) assert.ok(S[n] instanceof Set, n)
  assert.equal(typeof S.isLedgerUnit, 'function')
})

test('routing values that are not valid custom codes leave capDuyet free text, and the package still validates', () => {
  const s = load('../../../processes/specs/duyet-to-trinh.json')
  const old = s.routing.default
  s.routing.default = 'cap--x'
  for (const a of s.approvals ?? []) if (a?.onlyIf?.value === old) a.onlyIf.value = 'cap--x'
  const out = build(normalizeSpec(s), SOURCES)
  assert.ok(!Object.values(out.dmns).some((x) => x.includes('placetflow:value')))
  assert.doesNotThrow(() => valid(out))
})
