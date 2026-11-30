// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeSpec, keyFromName, LIMITS } from '../spec-normalize.ts'
import { validateSpec, openSpec } from '../spec.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import { build } from '../build.ts'
import { validatePackage } from '../../workflow/validate.ts'
import type { ProcessSpec, SourceRegistry, SpecValidationError } from '../types.ts'

type MutableField = { id?: unknown; name?: unknown; type?: unknown; required?: unknown; values?: Array<Record<string, unknown>>; [k: string]: unknown }
type MutableLookup = { name?: unknown; view?: unknown; column?: unknown; from?: unknown; missingOk?: unknown; [k: string]: unknown }
type MutableRule = { when: Array<Record<string, unknown>>; reason?: unknown; [k: string]: unknown }
type MutableApproval = { id?: unknown; name?: unknown; group?: unknown[]; groupFrom?: unknown; decisions?: unknown[]; onlyIf?: { var?: unknown; value?: unknown }; escalateIf?: { var?: unknown; value?: unknown }; [k: string]: unknown }
type MutableSpec = {
  specVersion?: unknown
  key?: unknown
  name?: unknown
  description?: unknown
  department?: unknown
  managers: unknown[]
  starterGroups: unknown[]
  openToAll?: unknown
  supplementName?: unknown
  fields: MutableField[]
  lookups: MutableLookup[]
  rules: MutableRule[]
  routing: { default?: unknown; cases: Array<{ when: Array<Record<string, unknown>>; value?: unknown; reason?: unknown; [k: string]: unknown }> }
  approvals: MutableApproval[]
  ai: { criteria?: unknown; normal?: unknown; fields?: unknown; context?: unknown; attachment?: unknown; [k: string]: unknown }
  document: { template?: unknown; stepName?: unknown; ledger: Record<string, unknown>; [k: string]: unknown }
  [k: string]: unknown
}

const load = (path: string): MutableSpec => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const company = (): MutableSpec => load('../../../examples/specs/company.json')
const budget = (): MutableSpec => load('../../../processes/specs/duyet-to-trinh.json')
// Every spec this file sees accepted is built and validated by the last test: passing the schema promises the validator passes too.
const accepted: ProcessSpec[] = []
const check = (spec: unknown, options: { sources?: SourceRegistry; templates?: string[] } = {}) => {
  const errors = validateSpec(spec, { sources: SOURCES, ...options })
  if (!errors.length) accepted.push(structuredClone(spec) as ProcessSpec)
  return errors
}

// Each case: a change to a valid spec, and the step and field the error must be reported on.
function refuses(name: string, start: () => MutableSpec, change: (s: MutableSpec) => void, step: number, field: string) {
  test(`schema: ${name}`, () => {
    const spec = start()
    change(spec)
    const errors = check(spec)
    assert.ok(errors.some((e) => e.step === step && e.field === field), `${step} ${field} in ${JSON.stringify(errors)}`)
    for (const e of errors) assert.equal(typeof e.message, 'string')
  })
}

test('every bundled and example spec passes', () => {
  for (const f of ['../../../processes/specs/xac-nhan-sinh-vien.json', '../../../processes/specs/duyet-de-cuong.json', '../../../processes/specs/duyet-to-trinh.json', '../../../examples/specs/minimal.json', '../../../examples/specs/company.json']) {
    assert.deepEqual(check(normalizeSpec(load(f))), [], f)
  }
})

test('any JSON value answers errors and never throws', () => {
  for (const junk of [null, 1, 'x', [], {}, normalizeSpec(null), normalizeSpec({ fields: 'x', lookups: 5, rules: {}, approvals: 'y', routing: 3, ai: 4, document: 5 }),
    normalizeSpec({ fields: [null], lookups: [null], rules: [null], approvals: [null], routing: { cases: [null] }, ai: { criteria: [null], fields: [null], context: [null] }, document: { ledger: {} } })]) {
    assert.ok(validateSpec(junk, { sources: SOURCES }).length > 0, JSON.stringify(junk))
  }
  let deep: unknown[] = []
  for (let i = 0; i < 2000; i++) deep = [deep]
  assert.ok(check({ ...company(), fields: deep }).length > 0)
})

// Text
refuses('a lone surrogate', company, (s) => { s.fields[0].name = 'a\ud800b' }, 2, 'fields.0.name')
refuses('text that is not NFC', company, (s) => { s.description = 'è' }, 1, 'description')
refuses('${ anywhere', company, (s) => { s.ai = { criteria: ['${x}'], fields: [], context: [] } }, 6, 'ai.criteria.0')
refuses('a name over 100', company, (s) => { s.name = 'a'.repeat(101) }, 1, 'name')
refuses('a description over 300', company, (s) => { s.description = 'a'.repeat(301) }, 1, 'description')
refuses('an unknown property', company, (s) => { s.labels = {} }, 1, 'labels')
refuses('an unknown version', company, (s) => { s.specVersion = 2 }, 1, 'specVersion')

// Key: the form shows no key, so its errors are on the name.
for (const key of ['Hoa', '1a', 'a b', 'nhap', 'a'.repeat(65), 'a'.repeat(23)]) refuses(`the key ${key.slice(0, 12)}`, company, (s) => { s.key = key }, 1, 'name')

// Fields
refuses('a duplicate id', company, (s) => { s.fields[1].id = 'title' }, 2, 'fields.1.name')
for (const id of ['initiator', 'lookup_x', 'screeningRule', 'capDuyet', 'moTa', 'phongBan', 'quanLyNhom', 'reason', 'decision', 'comment', 'exceptionNote', 'not', 'le', 'empty', '__proto__', 'constructor', 'cb_x']) {
  refuses(`the reserved id ${id}`, company, (s) => { s.fields[1].id = id }, 2, 'fields.1.name')
}
refuses('a file field not called attachment', company, (s) => { s.fields[1] = { id: 'tep', name: 'Tệp', type: 'file', required: false } }, 2, 'fields.1.type')
refuses('attachment that is not a file', company, (s) => { s.fields[1].id = 'attachment' }, 2, 'fields.1.type')
refuses('two files', company, (s) => { s.fields.push({ id: 'attachment', name: 'A', type: 'file', required: false }, { id: 'tep', name: 'B', type: 'file', required: false }) }, 2, 'fields')
refuses('an enum with no values', company, (s) => { s.fields[1].type = 'enum'; s.fields[1].values = [] }, 2, 'fields.1.values')
refuses('no title', company, (s) => { s.fields[0].id = 'noiDung' }, 2, 'fields')
refuses('a title that is not text', company, (s) => { s.fields[0].type = 'long' }, 2, 'fields.0.type')

// Conditions
refuses('an empty when', company, (s) => { s.rules[0].when = [] }, 4, 'rules.0.when')
refuses('two conditions on one variable', company, (s) => { s.rules[1].when.push({ var: 'muc1', op: '>', value: 5 }) }, 4, 'rules.1.when.1.var')
refuses('text where a number belongs', company, (s) => { s.rules[1].when[0].value = 'abc' }, 4, 'rules.1.when.0.value')
refuses('a number JUEL cannot read', company, (s) => { s.rules[1].when[0].value = 1e21 }, 4, 'rules.1.when.0.value')
refuses('an operator text cannot use', company, (s) => { s.rules[1].when = [{ var: 'title', op: '<', value: 'x' }] }, 4, 'rules.1.when.0.op')
refuses('a quote in a text value', company, (s) => { s.rules[1].when = [{ var: 'title', op: '==', value: 'a"b' }] }, 4, 'rules.1.when.0.value')
refuses('an enum value that does not exist', company, (s) => {
  s.fields[1] = { id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }] }
  s.rules[1].when = [{ var: 'loai', op: '==', value: 'b' }]
}, 4, 'rules.1.when.0.value')
refuses('an optional field as a rule input', company, (s) => { s.fields[1].required = false }, 4, 'rules.1.when.0.var')
refuses('a rule naming a deleted field', company, (s) => { s.fields.splice(1, 1) }, 4, 'rules.1.when.0.var')
refuses('a column and "not found" in one row', company, (s) => { s.rules[1].when = [{ var: 'cb_found', op: '==', value: false }, { var: 'cb_chuc_vu', op: '==', value: 'x' }] }, 4, 'rules.1.when')

// A required text is never blank, so such a rule never fires. Number and enum refuse a blank already.
for (const [op, value] of [['==', ''], ['!=', ''], ['==', '  ']]) {
  refuses(`a blank text value: ${op} "${value}"`, company, (s) => { s.rules[1].when = [{ var: 'title', op, value }] }, 4, 'rules.1.when.0.value')
}
refuses('a blank text value in a routing case', budget, (s) => { s.routing.cases.push({ when: [{ var: 'title', op: '==', value: '' }], value: 'ban-giam-doc', reason: 'L' }) }, 5, 'routing.cases.4.when.0.value')

// Reasons
refuses('a blank reason', company, (s) => { s.rules[0].reason = '  ' }, 4, 'rules.0.reason')
refuses('"; " in a reason', company, (s) => { s.rules[0].reason = 'a; b' }, 4, 'rules.0.reason')

// Lookups
refuses('a lookup name with digits', company, (s) => { s.lookups[0].name = 'c1' }, 3, 'lookups.0.name')
refuses('a lookup named a JUEL word', company, (s) => { s.lookups[0].name = 'not' }, 3, 'lookups.0.name')
refuses('a view not in the catalog', company, (s) => { s.lookups[0].view = 'documents' }, 3, 'lookups.0.view')
refuses('a column not in the catalog', company, (s) => { s.lookups[0].column = 'luong' }, 3, 'lookups.0.column')
refuses('a personal source by a typed key', company, (s) => { s.lookups[0].from = 'title' }, 3, 'lookups.0.from')
refuses('from an optional field', company, (s) => {
  s.lookups = [{ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'ghi' }]
  s.fields.push({ id: 'ghi', name: 'Ghi', type: 'string', required: false })
}, 3, 'lookups.0.from')

test('schema: a non-personal source may be read by a typed key, and a later lookup by an earlier column', () => {
  const s = budget()
  assert.deepEqual(check(s), [])
  s.lookups[1].from = 'title'
  s.document.ledger.unit = 'dm_don_vi'
  assert.deepEqual(check(s), [])
})

// Not found
refuses('a rule on a column with no not-found answer', company, (s) => { s.rules = [{ when: [{ var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: 'L' }] }, 3, 'lookups.0.missingOk')
refuses('a routing case on a column before its not-found case', budget, (s) => { s.routing.cases.reverse() }, 5, 'routing.cases.0.when')
test('schema: missingOk answers "not found" for rules and for routing', () => {
  const s = company()
  s.lookups[0].missingOk = true
  s.rules = [{ when: [{ var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: 'L' }]
  assert.deepEqual(check(s), [])
})

// Approvals
refuses('no approval', company, (s) => { s.approvals = [] }, 5, 'approvals')
refuses('a bad step id', company, (s) => { s.approvals[1].id = 'buoc2' }, 5, 'approvals.1.name')
for (const stem of ['issue', 'issued', 'recheck']) refuses(`the stem ${stem}`, company, (s) => { s.approvals[1].id = `${stem}Review` }, 5, 'approvals.1.name')
refuses('a duplicate step name', company, (s) => { s.approvals[1].name = s.approvals[0].name }, 5, 'approvals.1.name')
refuses('both group and groupFrom', company, (s) => { s.approvals[0].group = ['x'] }, 5, 'approvals.0.group')
refuses('a group crafted to add an attribute', company, (s) => { s.approvals[1].group = ['a" flowable:assignee="b'] }, 5, 'approvals.1.group.0')
refuses('decisions without tu-choi', company, (s) => { s.approvals[1].decisions = ['duyet'] }, 5, 'approvals.1.decisions')
refuses('groupFrom on a column not marked', company, (s) => { s.approvals[0].groupFrom = 'cb_ho_ten' }, 5, 'approvals.0.groupFrom')
refuses('groupFrom with no proof of a found row', company, (s) => { delete s.approvals[0].onlyIf }, 5, 'approvals.0.onlyIf')
refuses('a last step with onlyIf', company, (s) => { s.approvals[1].onlyIf = { var: 'cb_found', value: true } }, 5, 'approvals.1.group')
refuses('a last step with groupFrom', company, (s) => { delete s.approvals[1].group; s.approvals[1].groupFrom = 'cb_nhom_truong_don_vi' }, 5, 'approvals.1.group')
refuses('onlyIf on a form field', company, (s) => { s.approvals[0].onlyIf = { var: 'title', value: 'x' } }, 5, 'approvals.0.onlyIf.var')
refuses('a value JUEL cannot read', company, (s) => { s.approvals[0].escalateIf = { var: 'cb_chuc_vu', value: "a'b" } }, 5, 'approvals.0.escalateIf.value')
refuses('capDuyet with no routing', company, (s) => { s.approvals[0].escalateIf = { var: 'capDuyet', value: 'x' } }, 5, 'approvals.0.escalateIf.var')
refuses('capDuyet with a value routing cannot give', budget, (s) => { s.approvals[0].escalateIf!.value = 'khong-co' }, 5, 'approvals.0.escalateIf.value')
// T13: escalateIf may go on at several levels (a cumulative chain); onlyIf and lookup values stay single.
test('schema: escalateIf on capDuyet may list two or more levels of the routing', () => {
  const s = budget()
  s.approvals[0].escalateIf!.value = ['ban-giam-doc', 'truong-phong']
  assert.deepEqual(check(s), [])
})
refuses('a listed escalateIf of one level', budget, (s) => { s.approvals[0].escalateIf!.value = ['ban-giam-doc'] }, 5, 'approvals.0.escalateIf.value')
refuses('a listed escalateIf with a level twice', budget, (s) => { s.approvals[0].escalateIf!.value = ['ban-giam-doc', 'ban-giam-doc'] }, 5, 'approvals.0.escalateIf.value')
refuses('a listed escalateIf with a level routing cannot give', budget, (s) => { s.approvals[0].escalateIf!.value = ['ban-giam-doc', 'khong-co'] }, 5, 'approvals.0.escalateIf.value')
refuses('a listed onlyIf', budget, (s) => { s.approvals[0].onlyIf!.value = ['ban-giam-doc', 'truong-phong'] }, 5, 'approvals.0.onlyIf.value')
refuses('a listed escalateIf on a lookup', company, (s) => { s.approvals[0].escalateIf = { var: 'cb_found', value: [true, false] } }, 5, 'approvals.0.escalateIf.value')

// groupFrom through capDuyet: every person not found must have left before the case that yields the step's value.
const headFirst = () => budget()
refuses('groupFrom on a value a not-found case yields', headFirst, (s) => { s.routing.cases[0].value = 'truong-phong' }, 5, 'approvals.0.onlyIf')
refuses('groupFrom when no case answers not found', headFirst, (s) => { s.routing.cases.shift() }, 5, 'approvals.0.onlyIf')
refuses('groupFrom when a case for the value comes first', headFirst, (s) => { s.routing.cases.unshift({ when: [{ var: 'soTien', op: '>', value: 1 }], value: 'truong-phong', reason: 'L' }) }, 5, 'approvals.0.onlyIf')
// Review Focus 3: "not found and over 10 million" leaves the others to fall to the default, a step nobody can see.
refuses('a not-found case that also asks something else', headFirst, (s) => { s.routing.cases[0].when.push({ var: 'soTien', op: '>', value: 10000000 }) }, 5, 'approvals.0.onlyIf')
refuses('capDuyet read after a recheck that did not rerun the route', () => {
  const s = budget()
  s.approvals.unshift({ id: 'truocReview', name: 'Bước trước', group: ['nhan-vien'], decisions: ['duyet', 'tu-choi'], escalateIf: { var: 'cb_found', value: true } })
  return s
}, (_s) => {}, 5, 'approvals.1.onlyIf')

// Managers, starters, routing
refuses('no manager', company, (s) => { s.managers = [] }, 1, 'managers')
refuses('the administrator role as manager', company, (s) => { s.managers = ['quan-tri-quy-trinh'] }, 1, 'managers')
refuses('no starter and not open to all', company, (s) => { s.starterGroups = [] }, 1, 'starterGroups')
refuses('both starters and open to all', company, (s) => { s.openToAll = true }, 1, 'starterGroups')
test('schema: "open to everyone" must be explicit', () => {
  const s = company()
  s.starterGroups = []
  s.openToAll = true
  assert.deepEqual(check(s), [])
})
refuses('routing without a default', budget, (s) => { delete s.routing.default }, 5, 'routing.default')
refuses('routing with no case', budget, (s) => { s.routing.cases = [] }, 5, 'routing.cases')
refuses('a routing value that is not a code', budget, (s) => { s.routing.cases[0].value = 'Ban Giám đốc' }, 5, 'routing.cases.0.value')

// Document
refuses('a template this deployment does not have', company, (s) => { s.document.template = 'khong-co' }, 6, 'document.template')
test('schema: a demo template is refused where availableTemplates leaves it out', () => {
  const s = company()
  s.document.template = 'giay-xac-nhan'
  assert.deepEqual(check(s), [])
  assert.deepEqual(check(s, { templates: ['phieu-phe-duyet', 'phieu-xac-nhan-chung'] }).map((e) => [e.step, e.field]), [[6, 'document.template']])
})
refuses('a ledger on another template', budget, (s) => { s.document.template = 'phieu-xac-nhan-chung' }, 6, 'document.ledger')
refuses('a ledger without a budget lookup', budget, (s) => { s.lookups[1].view = 'hoc_phan'; s.lookups[1].column = 'ma_hp' }, 6, 'document.ledger')
refuses('a ledger whose last step is another group', budget, (s) => { s.approvals[1].group = ['nhan-vien'] }, 6, 'document.ledger')

// AI
const withAi = (ai: Record<string, unknown>) => (): MutableSpec => ({ ...company(), ai: { criteria: ['Nhóm một'], fields: [], context: [], ...ai } })
refuses('AI with no criteria', withAi({ criteria: [] }), () => {}, 6, 'ai.criteria')
refuses('criteria over 2000', withAi({ criteria: ['a'.repeat(1000), 'a'.repeat(1000)] }), () => {}, 6, 'ai.criteria')
refuses('AI fields with the attachment', withAi({ fields: ['attachment'] }), () => {}, 6, 'ai.fields.0')
refuses('AI context naming a lookup not chosen', withAi({ context: ['khong'] }), () => {}, 6, 'ai.context.0')
refuses('AI reading a file the form may not have', withAi({ attachment: true }), () => {}, 6, 'ai.attachment')

test('openSpec: a spec that fails or cannot be read opens view-only with the reason', () => {
  const xml = (text: string) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:placetflow="https://placetflow.local/spec"><process id="x"><extensionElements><placetflow:spec>${text}</placetflow:spec></extensionElements></process></definitions>`
  const open = (doc: ReturnType<typeof parseXml>) => openSpec(doc, { sources: SOURCES })
  assert.match(open(parseXml('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="x"/></definitions>')).viewOnlyReason!, /không có bản thiết kế/)
  assert.match(open(parseXml(xml('{'))).viewOnlyReason!, /không đọc được/)
  assert.match(open(parseXml(xml('{"specVersion":2}'))).viewOnlyReason!, /phiên bản 2/)
  assert.match(open(parseXml(xml('{"specVersion":1,"name":"x"}'))).viewOnlyReason!, /không còn hợp lệ/)
  const good = JSON.stringify(company()).replace(/&/g, '&amp;').replace(/</g, '&lt;')
  const opened = open(parseXml(xml(good)))
  assert.equal(opened.viewOnlyReason, null)
  assert.deepEqual(opened.spec, normalizeSpec(company()))
  const { can_bo: _gone, ...rest } = SOURCES
  assert.equal(openSpec(parseXml(xml(good)), { sources: rest }).spec, null, 'a source later unregistered')
})

// JSON can hold an object whose toString is not a function, and a root key named after something on Object.prototype.
test('schema: a value that cannot become text answers errors, and every step is a number', () => {
  const hostile = { toString: 1 }
  assert.ok(check({ ...company(), specVersion: hostile }).some((e) => e.field === 'specVersion'))
  assert.ok(check({ ...company(), lookups: [{ ...company().lookups[0], name: hostile }] }).some((e) => e.field === 'lookups.0.name'))
  const budgetHostile = budget()
  budgetHostile.lookups[0].name = hostile
  assert.ok(check(budgetHostile).length > 0)
  for (const key of ['constructor', 'toString']) {
    for (const e of check({ ...company(), [key]: '${x}' })) assert.equal(typeof e.step, 'number', key)
  }
})

test('openSpec: a design that cannot become text opens view-only', () => {
  const xml = (text: string) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:placetflow="https://placetflow.local/spec"><process id="x"><extensionElements><placetflow:spec>${text}</placetflow:spec></extensionElements></process></definitions>`
  const open = (value: unknown) => openSpec(parseXml(xml(JSON.stringify(value).replace(/&/g, '&amp;').replace(/</g, '&lt;'))), { sources: SOURCES })
  assert.equal(open({ specVersion: { toString: 1 } }).spec, null)
})

// A personal source: the key must come from who is asking, however many lookups it passes through.
refuses('a personal source through a typed key on an earlier lookup', company, (s) => {
  s.lookups = [{ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'title' }, { name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'hp_ten_hp' }]
}, 3, 'lookups.1.from')
refuses('a personal source through two lookups from a typed key', company, (s) => {
  s.lookups = [{ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'title' }, { name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'hp_bo_mon' },
    { name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'dm_don_vi' }]
}, 3, 'lookups.2.from')
test('schema: a personal source may be read through a chain that starts at the sender', () => {
  const s = company()
  s.lookups = [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }, { name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'cb_don_vi' },
    { name: 'nd', view: 'can_bo', column: 'ma_cb', from: 'dm_don_vi' }]
  assert.deepEqual(check(s), [])
  assert.deepEqual(check(budget()), [], 'dm from cb_don_vi')
})

// Review of Task 4: "not found and over 10 million" leaves the others to read a column's default and fall to the lowest approver.
refuses('a routing case on a column after a not-found case that also asks something else', budget, (s) => { s.routing.cases[1].when.push({ var: 'soTien', op: '>', value: 10000000 }) }, 5, 'routing.cases.2.when')
test('schema: a rule row may still ask for not found together with something else', () => {
  const s = company()
  s.rules = [{ when: [{ var: 'cb_found', op: '==', value: false }, { var: 'muc1', op: '>', value: 1 }], reason: 'L' }, { when: [{ var: 'cb_chuc_vu', op: '==', value: 'x' }], reason: 'M' }]
  assert.deepEqual(check(s), [])
})

// "No expression anywhere" covers the keys of an object too, since the whole spec reaches the BPMN.
refuses('${ in a key of the ledger', budget, (s) => { s.document.ledger['${x}'] = 1 }, 6, 'document.ledger.${x}')
refuses('#{ in a key of an enum value', budget, (s) => { s.fields[1].values![0]['#{x}'] = 1 }, 2, 'fields.1.values.0.#{x}')
refuses('a lone surrogate in a key', budget, (s) => { s.document.ledger['a\ud800'] = 1 }, 6, 'document.ledger.a\ud800')

// The ledger writes this value as don_vi, and issue_document looks the budget up by it: only the value the budget lookup itself reads will do.
for (const unit of ['dm_khong_co', 'dm_found', 'dm_han_muc', 'cb_ho_ten', 'cb_khong_co', 'title', 5]) {
  refuses(`the ledger unit ${unit}`, budget, (s) => { s.document.ledger.unit = unit }, 6, 'document.ledger.unit')
}
test('schema: the ledger unit may be what the budget lookup reads by, or the column it matched', () => {
  const s = budget()
  assert.equal(s.document.ledger.unit, 'cb_don_vi')
  assert.deepEqual(check(s), [])
  s.document.ledger.unit = 'dm_don_vi'
  assert.deepEqual(check(s), [])
})

// AI lists: build reads both.
refuses('ai.fields that is not a list', withAi({ fields: 'title' }), () => {}, 6, 'ai.fields')
refuses('ai.context that is not a list', withAi({ context: 'cb' }), () => {}, 6, 'ai.context')
refuses('ai.fields left out of a spec not normalized', withAi({}), (s) => { delete s.ai.fields }, 6, 'ai.fields')
refuses('ai.context left out of a spec not normalized', withAi({}), (s) => { delete s.ai.context }, 6, 'ai.context')
test('schema: AI with only criteria passes once normalized, and builds', () => {
  const s = normalizeSpec({ ...company(), ai: { criteria: ['Nhóm một'] } })
  assert.deepEqual(s.ai!.fields, [])
  assert.deepEqual(s.ai!.context, [])
  assert.deepEqual(check(s), [])
})

// A key whose camel form is nhap in any case makes the decision key nhap_…, which the validator keeps for try-outs.
for (const key of ['nhap-', 'nhap--', 'n-hap', 'nh-ap', 'nha-p', 'n-h-a-p', 'a-', 'a--b', 'de-nghi-']) {
  refuses(`the key ${key}`, company, (s) => { s.key = key }, 1, 'name')
}
test('a name that would give such a key gets the prefix', () => {
  for (const [name, key] of [['Nháp', 'qt-nhap'], ['Nhà P', 'qt-nha-p'], ['N hap', 'qt-n-hap'], ['Nh Ap', 'qt-nh-ap'], ['N H A P', 'qt-n-h-a-p']]) {
    assert.equal(keyFromName(name), key, name)
    assert.deepEqual(check({ ...company(), key: keyFromName(name) }), [], name)
  }
  assert.equal(keyFromName('Nhập kho'), 'nhap-kho')
  assert.deepEqual(check({ ...company(), key: 'nhap1' }), [])
})

// Step ids the builder also makes. Each pair is legal by the id rule and repeats an element id once built.
const up = { escalateIf: { var: 'cb_found', value: true } }
const stepCalled = (id: string, extra: Record<string, unknown> = {}): MutableApproval => ({ id, name: id, group: ['nhan-vien'], decisions: ['duyet', 'tu-choi', 'bo-sung'], ...extra })
for (const [first, second, step] of [[stepCalled('reviewReview'), stepCalled('doneReview'), 1], [stepCalled('gwDecisionReview'), stepCalled('reviewReview'), 1],
  [stepCalled('aReview', up), stepCalled('toReview'), 1], [stepCalled('toReview', up), stepCalled('bReview'), null], [stepCalled('aReview', up), stepCalled('buocReview'), null]] as Array<[MutableApproval, MutableApproval, number | null]>) {
  const name = `${first.id} then ${second.id}`
  if (step === null) {
    test(`schema: ${name} repeats nothing`, () => {
      const s = company()
      s.approvals = [first, second]
      assert.deepEqual(check(s), [])
    })
    continue
  }
  test(`schema: ${name} repeats an element id, reported on a step`, () => {
    const s = company()
    s.approvals = [first, second]
    const errors = check(s)
    assert.ok(errors.length > 0, 'refused')
    for (const e of errors) {
      assert.equal(e.step, 5)
      assert.match(e.field, /^approvals\.[01]\.id$/)
      assert.ok(!/Lookup|Review|gw/.test(e.message), e.message)
    }
  })
}
test('schema: a repeat names the step that causes it', () => {
  const s = company()
  s.approvals = [stepCalled('aReview', up), stepCalled('toReview')]
  assert.deepEqual(check(s).map((e) => e.field), ['approvals.1.id'])
})
test('schema: generated step ids never repeat', () => {
  const s = company()
  s.approvals = Array.from({ length: 12 }, (_, i) => stepCalled(`buoc${i + 1}Review`, i < 11 ? up : {}))
  assert.deepEqual(check(s), [])
})

// A column other than the key can match several rows, and that dead-letters the job.
refuses('a lookup by a column that is not the first', company, (s) => { s.lookups[0].column = 'ho_ten' }, 3, 'lookups.0.column')

// Limits. Over one, the schema answers on the list and looks no further.
const many = <T>(n: number, item: T): T[] => Array.from({ length: n }, () => structuredClone(item))
const condition = { var: 'muc1', op: '>', value: 1 }
for (const [name, change, step, field] of [
  ['fields', (s) => { s.fields.push(...many(LIMITS.fields - 1, { id: 'x', name: 'x', type: 'string', required: false })) }, 2, 'fields'],
  ['enum values', (s) => { s.fields[1] = { id: 'loai', name: 'L', type: 'enum', required: true, values: many(LIMITS.values + 1, { id: 'a', name: 'a' }) } }, 2, 'fields.1.values'],
  ['lookups', (s) => { s.lookups = many(LIMITS.lookups + 1, s.lookups[0]) }, 3, 'lookups'],
  ['rules', (s) => { s.rules = many(LIMITS.rules + 1, s.rules[1]) }, 4, 'rules'],
  ['conditions of a rule', (s) => { s.rules[1].when = many(LIMITS.when + 1, condition) }, 4, 'rules.1.when'],
  ['routing cases', (s) => { s.routing = { default: 'a', cases: many(LIMITS.cases + 1, { when: [condition], value: 'a', reason: 'L' }) } }, 5, 'routing.cases'],
  ['conditions of a case', (s) => { s.routing = { default: 'a', cases: [{ when: many(LIMITS.when + 1, condition), value: 'a', reason: 'L' }] } }, 5, 'routing.cases.0.when'],
  ['approvals', (s) => { s.approvals = many(LIMITS.approvals + 1, s.approvals[1]) }, 5, 'approvals'],
] as Array<[string, (s: MutableSpec) => void, number, string]>) refuses(`too many ${name}`, company, change, step, field)

test('the limits are as agreed', () => {
  assert.deepEqual(LIMITS, { fields: 100, values: 200, lookups: 20, rules: 200, when: 10, cases: 100, approvals: 30 })
})

// A 256 KB upload must not hold the event loop: every list a spec can carry, filled to the size of the file.
const SIZE = 256 * 1024
const filled = <T>(item: T): T[] => { const one = JSON.stringify(item).length + 1; return many(Math.ceil(SIZE / one), item) }
const longKey = 'k'.repeat(128 * 1024)
const LONG_SHAPES = {
  fields: () => ({ fields: filled({ name: 'a', type: 'enum', values: [{ name: 'a' }] }) }),
  'fields without ids': () => ({ fields: filled({}) }),
  'enum values of one name': () => ({ fields: [{ id: 'a', name: 'a', type: 'enum', values: filled({ name: 'a' }) }] }),
  'lookups of one view': () => ({ lookups: filled({ view: 'can_bo' }) }),
  rules: () => ({ rules: filled({ when: [], reason: 'a' }) }),
  'conditions of a rule': () => ({ rules: [{ when: filled({ var: 'title', op: '==', value: 'a' }), reason: 'a' }] }),
  'routing cases': () => ({ routing: { default: 'a', cases: filled({ when: [{ var: 'title', op: '==', value: 'a' }], value: 'a', reason: 'a' }) } }),
  'not-found routing cases': () => ({ lookups: [{ name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' }], routing: { default: 'a', cases: filled({ when: [{ var: 'cb_ho_ten', op: '==', value: 'a' }], value: 'a', reason: 'a' }) } }),
  'conditions of a case': () => ({ routing: { default: 'a', cases: [{ when: filled({ var: 'title', op: '==', value: 'a' }), value: 'a', reason: 'a' }] } }),
  approvals: () => ({ approvals: filled({ name: 'a' }) }),
  managers: () => ({ managers: filled('a') }),
  starters: () => ({ starterGroups: filled('A') }),
  'a step\'s group': () => ({ approvals: [{ id: 'aReview', name: 'a', group: filled('A'), decisions: ['duyet', 'tu-choi'] }] }),
  'a step\'s decisions': () => ({ approvals: [{ id: 'aReview', name: 'a', group: ['a'], decisions: filled('x') }] }),
  'AI criteria': () => ({ ai: { criteria: filled('a') } }),
  'AI fields': () => ({ fields: many(LIMITS.fields, { id: 'a', name: 'a', type: 'string' }), ai: { criteria: ['a'], fields: filled('x') } }),
  'AI context': () => ({ lookups: many(LIMITS.lookups, { name: 'a' }), ai: { criteria: ['a'], context: filled('x') } }),
  expressions: () => ({ managers: filled('${') }),
  'a list under a long key': () => ({ fields: [{ [longKey]: many(40000, '') }] }),
  'expressions under a long key': () => ({ fields: [{ [longKey]: many(26000, '${') }] }),
}
for (const [name, shape] of Object.entries(LONG_SHAPES)) {
  test(`a 256 KB spec of ${name} is answered within a second`, () => {
    const text = JSON.stringify({ specVersion: 1, name: 'a', ...shape() })
    assert.ok(text.length >= SIZE * 0.9, `only ${text.length} bytes`)
    let best = Infinity
    let errors: SpecValidationError[]
    // The best of three: tests run side by side, and it is the work being measured, not the machine's other load.
    for (let i = 0; i < 3; i++) {
      const body = JSON.parse(text)
      const start = performance.now()
      errors = validateSpec(normalizeSpec(body), { sources: SOURCES })
      best = Math.min(best, performance.now() - start)
    }
    assert.ok(errors!.length > 0)
    assert.ok(best < 1000, `${Math.round(best)} ms`)
  })
}
test('a list of bad items gets a form\'s worth of answers, and an over-limit list still stops the check', () => {
  assert.equal(check({ ...company(), managers: many(5000, 'A') }).length, 100)
  const errors = check({ ...company(), managers: many(5000, 'A'), approvals: many(LIMITS.approvals + 1, {}) })
  assert.ok(errors.length <= 100)
})

test('normalizeSpec survives 300,000 items of every list, and generates nothing over a limit', () => {
  const huge = <T>(item: T): T[] => Array.from({ length: 300000 }, () => item)
  const out = normalizeSpec({ fields: huge({}), lookups: huge({}), approvals: huge({}) })
  assert.equal(out.fields[0].id, undefined)
  assert.equal(out.lookups[0].name, undefined)
  assert.equal(out.approvals[0].id, undefined)
  const counters = normalizeSpec({ fields: huge({ id: 'muc7' }), approvals: huge({ id: 'buoc7Review' }) })
  assert.equal(counters.fields.length, 300000)
  assert.equal(counters.approvals.length, 300000)
})

// Not XML 1.0: Flowable's parser would refuse the BPMN, though xmldom reads it.
for (const c of ['￾', '￿']) {
  refuses(`U+${c.codePointAt(0)!.toString(16)} in a text`, company, (s) => { s.fields[0].name = `a${c}b` }, 2, 'fields.0.name')
}

test('schema: the name of the issuing step is optional, and checked when given', () => {
  const s = company()
  delete s.document.stepName
  assert.deepEqual(check(s), [])
  s.document.stepName = ' '
  assert.deepEqual(check(s).map((e) => e.field), ['document.stepName'])
})

refuses('an unknown key on an enum value', budget, (s) => { s.fields[1].values![0].mau = 'do' }, 2, 'fields.1.values.0.mau')
refuses('__proto__ on an enum value', budget, (s) => { s.fields[1].values![0] = JSON.parse('{"id":"a","name":"A","__proto__":{"x":1}}') }, 2, 'fields.1.values.0.__proto__')
refuses('an unknown key on the ledger', budget, (s) => { s.document.ledger.mau = 'do' }, 6, 'document.ledger.mau')
refuses('__proto__ on the ledger', budget, (s) => { s.document.ledger = JSON.parse('{"amount":"soTien","unit":"cb_don_vi","__proto__":{"x":1}}') }, 6, 'document.ledger.__proto__')
for (const value of [false, 'true', 1, null]) refuses(`openToAll ${value}`, company, (s) => { s.openToAll = value }, 1, 'openToAll')

test('openSpec: a version that is not a whole number is unknown, and is not printed', () => {
  const xml = (text: string) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:placetflow="https://placetflow.local/spec"><process id="x"><extensionElements><placetflow:spec>${text}</placetflow:spec></extensionElements></process></definitions>`
  for (const text of ['{"specVersion":"1"}', '{"specVersion":1e999}', '{"specVersion":1.5}', '{"specVersion":[1]}']) {
    const { spec, viewOnlyReason } = openSpec(parseXml(xml(text)), { sources: SOURCES })
    assert.equal(spec, null, text)
    assert.match(viewOnlyReason!, /phiên bản không rõ/, text)
    assert.doesNotMatch(viewOnlyReason!, /Infinity|1\.5/, text)
  }
})

// What the schema accepts, in shapes the designer can produce. Each one goes through the last test.
const stepWith = (id: string, extra: Record<string, unknown> = {}): MutableApproval => ({ id, name: `Bước ${id}`, group: ['nhan-vien'], decisions: ['duyet', 'tu-choi'], ...extra })
const lastStep = stepWith('cuoiReview')
const ACCEPTED: Record<string, (s: MutableSpec) => void> = {
  'no description or department': (s) => { delete s.description; delete s.department },
  'empty description and department': (s) => { s.description = ''; s.department = '' },
  'open to everyone': (s) => { s.starterGroups = []; s.openToAll = true },
  'several managers and starters': (s) => { s.managers = ['a', 'b-c', '1']; s.starterGroups = ['d', 'e'] },
  'no issuing step name': (s) => { delete s.document.stepName },
  'a supplement name': (s) => { s.supplementName = 'Bổ sung & sửa' },
  'every template': (s) => { s.document.template = 'giay-xac-nhan' },
  'awkward text everywhere': (s) => {
    const text = 'a"b<c>d&e\'f]]>g$h#i{j}k%l'
    Object.assign(s, { name: text, description: text, department: text, supplementName: text })
    s.fields[0].name = text
    s.approvals[0].name = text
    s.document.stepName = text
    s.ai = { criteria: [text, text], normal: [text], fields: [], context: [] }
  },
  'a literal $ and # beside a brace': (s) => { s.name = '$ {a} # {b} $x #y' },
  'emoji and marks': (s) => { s.name = 'Đề nghị ệ 😀' },
  'the longest texts': (s) => { s.name = 'ệ'.repeat(100); s.description = 'ệ'.repeat(300); s.department = 'ệ'.repeat(80) },
  'the longest key': (s) => { s.key = `${'a'.repeat(8)}-b-c-d-e-f-g-h` },
  'a key that only looks like nhap': (s) => { s.key = 'qt-nhap' },
  'a key with digits': (s) => { s.key = 'a1-2b-3' },
  'every field type': (s) => {
    s.fields.push({ id: 'attachment', name: 'Tệp', type: 'file', required: false }, { id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a-b_1', name: 'A' }, { id: '2', name: 'B' }] }, { id: 'ghi_chu_2', name: 'Ghi', type: 'string', required: false }, { id: 'so', name: 'Số', type: 'long', required: false })
  },
  'the most fields and values': (s) => {
    for (let i = s.fields.length; i < LIMITS.fields; i++) s.fields.push({ id: `m${i}`, name: 'M', type: 'string', required: false })
    s.fields[2] = { id: 'loai', name: 'L', type: 'enum', required: false, values: Array.from({ length: LIMITS.values }, (_, i) => ({ id: `v${i}`, name: 'V' })) }
  },
  'rules on every kind': (s) => {
    s.fields.push({ id: 'loai', name: 'L', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }] }, { id: 'so', name: 'S', type: 'long', required: true })
    s.lookups.push({ name: 'sv', view: 'students', column: 'student_id', from: 'initiator', missingOk: true })
    s.rules.push({ when: [{ var: 'loai', op: '==', value: 'a' }], reason: 'A' }, { when: [{ var: 'loai', op: '!=', value: 'a' }, { var: 'title', op: '!=', value: 'a\'b&<c>' }], reason: 'B\'&<' },
      { when: [{ var: 'muc1', op: '<', value: -5 }, { var: 'so', op: '>=', value: 1.5 }], reason: 'C' }, { when: [{ var: 'muc1', op: '<=', ref: 'so' }], reason: 'D' }, { when: [{ var: 'title', op: '==', ref: 'initiator' }], reason: 'E' },
      { when: [{ var: 'initiator', op: '==', value: 'x' }], reason: 'F' }, { when: [{ var: 'sv_disciplined', op: '==', value: true }], reason: 'G' }, { when: [{ var: 'sv_found', op: '==', value: true }, { var: 'sv_status', op: '!=', value: 'dang-hoc' }], reason: 'H' },
      { when: [{ var: 'cb_found', op: '!=', value: true }], reason: 'I' }, { when: [{ var: 'sv_full_name', op: '==', ref: 'cb_ho_ten' }], reason: 'J' })
  },
  'a rule with the most conditions': (s) => {
    for (let i = 0; i < LIMITS.when - 1; i++) s.fields.push({ id: `so${i}`, name: 'S', type: 'long', required: true })
    s.rules.push({ when: Array.from({ length: LIMITS.when - 1 }, (_, i) => ({ var: `so${i}`, op: '>', value: i })).concat({ var: 'muc1', op: '>', value: 1 }), reason: 'R' })
  },
  'the most rules': (s) => { s.rules = Array.from({ length: LIMITS.rules }, (_, i) => ({ when: [{ var: 'muc1', op: '>', value: i }], reason: `R${i}` })) },
  'no rules': (s) => { s.rules = [] },
  'no lookups and no not-found': (s) => {
    s.lookups = []
    s.rules = [{ when: [{ var: 'muc1', op: '<=', value: 0 }], reason: 'R' }]
    s.approvals = [stepWith('aReview'), lastStep]
  },
  'every source, chained': (s) => {
    s.fields.push({ id: 'maHp', name: 'Mã', type: 'string', required: true })
    s.lookups.push({ name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'cb_don_vi', missingOk: true }, { name: 'nguoi', view: 'can_bo', column: 'ma_cb', from: 'dm_don_vi' },
      { name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'maHp' }, { name: 'sv', view: 'students', column: 'student_id', from: 'initiator', missingOk: true }, { name: 'hm', view: 'han_muc_giay', column: 'student_id', from: 'sv_student_id', missingOk: true })
  },
  'the most lookups': (s) => {
    const names = 'abcdefghijklmnopqrs'.split('').map((c) => `x${c}`)
    s.lookups.push(...names.map((name) => ({ name, view: 'can_bo', column: 'ma_cb', from: 'initiator', missingOk: true })))
  },
  'groupFrom on found, in the middle': (s) => {
    s.fields.push({ id: 'maHp', name: 'Mã', type: 'string', required: true })
    s.lookups.push({ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'maHp' })
    s.approvals = [stepWith('dauReview'), { id: 'bmReview', name: 'Bộ môn', groupFrom: 'hp_nhom_truong_bo_mon', decisions: ['duyet', 'tu-choi', 'bo-sung'], onlyIf: { var: 'hp_found', value: true } }, s.approvals[0], lastStep]
  },
  'step conditions on every kind': (s) => {
    s.lookups.push({ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'initiator', missingOk: true }, { name: 'sv', view: 'students', column: 'student_id', from: 'initiator', missingOk: true })
    s.approvals = [stepWith('aReview', { onlyIf: { var: 'hp_so_tin_chi', value: -3 } }), stepWith('bReview', { escalateIf: { var: 'cb_chuc_vu', value: 'a-1' } }), stepWith('cReview', { onlyIf: { var: 'sv_disciplined', value: false }, escalateIf: { var: 'hp_so_clo', value: 2 } }), lastStep]
  },
  'the most steps, none escalating': (s) => { s.approvals = Array.from({ length: LIMITS.approvals }, (_, i) => stepWith(`b${i}Review`, { decisions: ['duyet', 'tu-choi', 'bo-sung'] })) },
  'many steps, each escalating': (s) => { s.approvals = [...Array.from({ length: LIMITS.approvals - 1 }, (_, i) => stepWith(`b${i}Review`, { escalateIf: { var: 'cb_found', value: true }, ...(i % 2 && { onlyIf: { var: 'cb_found', value: true } }) })), lastStep] },
  'steps with only supplement on some': (s) => { s.approvals = [stepWith('aReview', { decisions: ['tu-choi', 'duyet'] }), stepWith('bReview', { decisions: ['bo-sung', 'tu-choi', 'duyet'] }), lastStep] },
  'AI with only criteria, reading title': (s) => { s.ai = { criteria: ['Một'], fields: [], context: [] } },
  'AI at its longest': (s) => { s.ai = { criteria: ['a'.repeat(999), 'b'.repeat(1000)], normal: ['c'.repeat(499), 'd'.repeat(500)], fields: ['title', 'muc1'], context: ['cb'] } },
  'AI reading a required file': (s) => {
    s.fields.push({ id: 'attachment', name: 'Tệp', type: 'file', required: true })
    s.ai = { criteria: ['Một'], fields: ['muc1'], context: [], attachment: true }
  },
}
for (const [name, change] of Object.entries(ACCEPTED)) {
  test(`schema accepts ${name}`, () => {
    const s = company()
    change(s)
    assert.deepEqual(check(s), [])
  })
}
const BUDGET_ACCEPTED: Record<string, (s: MutableSpec) => void> = {
  'routing to steps through capDuyet': (s) => { s.approvals[0].escalateIf = { var: 'capDuyet', value: 'truong-phong' } },
  'routing with missingOk': (s) => { s.lookups[1].missingOk = true; s.routing.cases.splice(1, 1) },
  'routing on every kind': (s) => {
    s.routing.cases.push({ when: [{ var: 'hangMuc', op: '==', value: 'dich-vu' }, { var: 'soTien', op: '>', value: 1.5 }], value: 'ban-giam-doc', reason: 'A&<\'' }, { when: [{ var: 'cb_found', op: '==', value: true }, { var: 'cb_chuc_vu', op: '!=', value: 'x' }], value: 'cap-3', reason: 'B' })
    s.approvals.splice(1, 0, stepWith('capReview', { onlyIf: { var: 'capDuyet', value: 'cap-3' } }))
  },
  'the most routing cases': (s) => { s.routing.cases.push(...Array.from({ length: LIMITS.cases - s.routing.cases.length }, (_, i) => ({ when: [{ var: 'soTien', op: '>', value: i }], value: 'ban-giam-doc', reason: `L${i}` }))) },
  'the ledger by the matched column': (s) => { s.document.ledger.unit = 'dm_don_vi' },
  'a budget looked up by a typed key': (s) => { s.lookups[1].from = 'title'; s.document.ledger.unit = 'dm_don_vi' },
  'no stepName with a ledger': (s) => { delete s.document.stepName },
  'AI reading no list at all': (s) => { s.ai = { criteria: ['Một'], fields: [], context: [] } },
}
for (const [name, change] of Object.entries(BUDGET_ACCEPTED)) {
  test(`schema accepts ${name}`, () => {
    const s = budget()
    change(s)
    assert.deepEqual(check(s), [])
  })
}

// The promise of the schema (§6.4): what it accepts the validator never refuses. Runs last, so `accepted` holds the whole file's.
test('every spec accepted in this file builds and passes the validator', () => {
  for (const f of ['../../../processes/specs/xac-nhan-sinh-vien.json', '../../../processes/specs/duyet-de-cuong.json', '../../../processes/specs/duyet-to-trinh.json', '../../../examples/specs/minimal.json', '../../../examples/specs/company.json']) {
    const spec = normalizeSpec(load(f))
    assert.deepEqual(check(spec), [], f)
  }
  assert.ok(accepted.length >= Object.keys(ACCEPTED).length + Object.keys(BUDGET_ACCEPTED).length + 5, `only ${accepted.length}`)
  for (const spec of accepted) {
    const { bpmn, dmns } = build(spec, SOURCES)
    assert.equal(validatePackage({ bpmn, dmns: Object.values(dmns) }, SOURCES).key, spec.key, JSON.stringify(spec).slice(0, 200))
  }
})
