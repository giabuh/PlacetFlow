// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { normalizeSpec } from './spec-normalize.js'
import { validateSpec, openSpec } from './spec.js'
import { parseXml } from './definition.js'
import { SOURCES } from './test-sources.js'

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const company = () => load('../examples/specs/company.json')
const budget = () => load('../processes/specs/duyet-to-trinh.json')
const check = (spec, options = {}) => validateSpec(spec, { sources: SOURCES, ...options })

// Each case: a change to a valid spec, and the step and field the error must be reported on.
function refuses(name, start, change, step, field) {
  test(`schema: ${name}`, () => {
    const spec = start()
    change(spec)
    const errors = check(spec)
    assert.ok(errors.some((e) => e.step === step && e.field === field), `${step} ${field} in ${JSON.stringify(errors)}`)
    for (const e of errors) assert.equal(typeof e.message, 'string')
  })
}

test('every bundled and example spec passes', () => {
  for (const f of ['../processes/specs/xac-nhan-sinh-vien.json', '../processes/specs/duyet-de-cuong.json', '../processes/specs/duyet-to-trinh.json', '../examples/specs/minimal.json', '../examples/specs/company.json']) {
    assert.deepEqual(check(normalizeSpec(load(f))), [], f)
  }
})

test('any JSON value answers errors and never throws', () => {
  for (const junk of [null, 1, 'x', [], {}, normalizeSpec(null), normalizeSpec({ fields: 'x', lookups: 5, rules: {}, approvals: 'y', routing: 3, ai: 4, document: 5 }),
    normalizeSpec({ fields: [null], lookups: [null], rules: [null], approvals: [null], routing: { cases: [null] }, ai: { criteria: [null], fields: [null], context: [null] }, document: { ledger: {} } })]) {
    assert.ok(validateSpec(junk, { sources: SOURCES }).length > 0, JSON.stringify(junk))
  }
  let deep = []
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
for (const key of ['Hoa', '1a', 'a b', 'nhap', 'a'.repeat(65), `${'a'.repeat(56)}`]) refuses(`the key ${key.slice(0, 12)}`, company, (s) => { s.key = key }, 1, 'name')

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
refuses('capDuyet with a value routing cannot give', budget, (s) => { s.approvals[0].escalateIf.value = 'khong-co' }, 5, 'approvals.0.escalateIf.value')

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
const withAi = (ai) => () => ({ ...company(), ai: { criteria: ['Nhóm một'], fields: [], context: [], ...ai } })
refuses('AI with no criteria', withAi({ criteria: [] }), () => {}, 6, 'ai.criteria')
refuses('criteria over 2000', withAi({ criteria: ['a'.repeat(1000), 'a'.repeat(1000)] }), () => {}, 6, 'ai.criteria')
refuses('AI fields with the attachment', withAi({ fields: ['attachment'] }), () => {}, 6, 'ai.fields.0')
refuses('AI context naming a lookup not chosen', withAi({ context: ['khong'] }), () => {}, 6, 'ai.context.0')
refuses('AI reading a file the form may not have', withAi({ attachment: true }), () => {}, 6, 'ai.attachment')

test('openSpec: a spec that fails or cannot be read opens view-only with the reason', () => {
  const xml = (text) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:dxos="https://dxos.local/spec"><process id="x"><extensionElements><dxos:spec>${text}</dxos:spec></extensionElements></process></definitions>`
  const open = (doc) => openSpec(doc, { sources: SOURCES })
  assert.match(open(parseXml('<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"><process id="x"/></definitions>')).viewOnlyReason, /không có bản thiết kế/)
  assert.match(open(parseXml(xml('{'))).viewOnlyReason, /không đọc được/)
  assert.match(open(parseXml(xml('{"specVersion":2}'))).viewOnlyReason, /phiên bản 2/)
  assert.match(open(parseXml(xml('{"specVersion":1,"name":"x"}'))).viewOnlyReason, /không còn hợp lệ/)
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
  const xml = (text) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:dxos="https://dxos.local/spec"><process id="x"><extensionElements><dxos:spec>${text}</dxos:spec></extensionElements></process></definitions>`
  const open = (value) => openSpec(parseXml(xml(JSON.stringify(value).replace(/&/g, '&amp;').replace(/</g, '&lt;'))), { sources: SOURCES })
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
refuses('#{ in a key of an enum value', budget, (s) => { s.fields[1].values[0]['#{x}'] = 1 }, 2, 'fields.1.values.0.#{x}')
refuses('a lone surrogate in a key', budget, (s) => { s.document.ledger['a\ud800'] = 1 }, 6, 'document.ledger.a\ud800')
