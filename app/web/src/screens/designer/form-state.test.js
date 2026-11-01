// SPDX-License-Identifier: Apache-2.0
// The round trip of §11 uses server code in the test only: web code never imports from app/server at run time. The form itself
// gets normalization from POST …/preview.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { normalizeSpec } from '../../../../server/spec-normalize.js'
import { build } from '../../../../server/builder.js'
import { validateSpec } from '../../../../server/spec.js'
import { SOURCES } from '../../../../server/test-sources.js'
import * as S from './form-state.js'
import { CATALOG } from './test-catalog.js'

const here = (path) => new URL(`../../../../${path}`, import.meta.url)
const dir = (folder) => readdirSync(here(folder)).filter((f) => f.endsWith('.json')).map((f) => [f, JSON.parse(readFileSync(here(`${folder}/${f}`), 'utf8'))])
const SPECS = [...dir('processes/specs'), ...dir('examples/specs')]
const MOTA = /<dataObject id="moTa"[\s\S]*?<\/dataObject>/
const scrub = (xml) => xml.replace(MOTA, '').replace(/<(\w+:)?spec\b[\s\S]*?<\/(\w+:)?spec>/, '')
const base = (over = {}) => ({ ...S.emptySpec(), name: 'Đề nghị', ...over })
const TITLE = { id: 'title', name: 'A', type: 'string', required: true }
const HS = { name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }

for (const [file, spec] of SPECS) {
  test(`round trip of ${file}: no edit gives the same spec and files; editing the description changes only description and moTa`, () => {
    const input = normalizeSpec(spec)
    const saved = normalizeSpec(S.toWire(S.loadSpec(input)))
    assert.deepEqual(saved, input)
    const before = build(input, SOURCES)
    assert.deepEqual(build(saved, SOURCES), before)
    const edited = normalizeSpec(S.toWire(S.setTop(S.loadSpec(input), { description: 'Mô tả mới' })))
    assert.deepEqual(edited, { ...input, description: 'Mô tả mới' })
    const after = build(edited, SOURCES)
    assert.equal(scrub(after.bpmn), scrub(before.bpmn))
    assert.match(after.bpmn.match(MOTA)[0], /Mô tả mới/)
    assert.deepEqual(after.dmns, before.dmns)
    assert.deepEqual(S.formErrors(input), [], 'the form finds no error of its own')
  })
}

test('anything the form has no control for survives every edit', () => {
  const spec = { ...S.emptySpec(), future: { a: 1 }, supplementName: 'Bổ sung',
    fields: [{ ...TITLE, hint: 'giữ' }, { id: 'soTien', name: 'Số tiền', type: 'long', required: true }],
    lookups: [{ name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator', extra: 1 }], rules: [{ when: [{ var: 'soTien', op: '>', value: 5 }], reason: 'Lớn', tag: 'x' }],
    routing: { var: 'capDuyet', cases: [{ when: [{ var: 'soTien', op: '>', value: 9 }], value: 'cao', reason: 'Vượt' }], default: 'thuong' },
    approvals: [{ id: 'tpReview', name: 'Trưởng phòng', groupFrom: 'dm_don_vi', decisions: ['duyet', 'tu-choi'], onlyIf: { var: 'capDuyet', value: 'thuong' }, escalateIf: { var: 'capDuyet', value: 'cao' }, labels: { duyet: 'Được' } }, { id: 'bgdReview', name: 'Giám đốc', group: ['ban-giam-doc'], decisions: ['duyet', 'tu-choi'] }],
    document: { template: 'phieu-phe-duyet', stepName: 'Cấp', ledger: { amount: 'soTien', unit: 'dm_don_vi' } } }
  const edits = [(s) => S.setTop(s, { name: 'Khác' }), (s) => S.patchField(s, 1, { name: 'Tiền' }), (s) => S.moveField(s, 1, -1), (s) => S.patchRule(s, 0, { reason: 'Rất lớn' }),
    (s) => S.setCondition(s, 'rules.0.when', 0, { var: 'soTien', op: '<', value: 1 }), (s) => S.patchApproval(s, 1, { name: 'Ban' }), (s) => S.setOffersSupplement(s, 1, true), (s) => S.patchDocument(s, { stepName: 'Ký' })]
  const now = edits.reduce((s, change) => change(s), S.loadSpec(spec))
  assert.deepEqual([now.future, now.supplementName, now.fields.find((f) => f.id === 'title').hint, now.lookups[0].extra, now.rules[0].tag, now.routing.var], [{ a: 1 }, 'Bổ sung', 'giữ', 1, 'x', 'capDuyet'])
  assert.deepEqual(now.document.ledger, spec.document.ledger)
  assert.deepEqual(now.approvals[0], spec.approvals[0])
  assert.equal(spec.fields[1].name, 'Số tiền', 'an edit never touches its input')
})

test('toWire: text goes out as NFC, and the key stays out while creating so a refused name can be corrected', () => {
  const wire = S.toWire(base({ key: 'cu', name: 'Đề nghị'.normalize('NFD'), fields: [{ name: 'Mục'.normalize('NFD') }] }), { creating: true })
  assert.deepEqual([wire.name, wire.fields[0].name, 'key' in wire], ['Đề nghị'.normalize('NFC'), 'Mục'.normalize('NFC'), false])
  assert.equal(S.toWire(base({ key: 'cu' })).key, 'cu')
})

test('condition values: thousands separators are read, what is not a whole number stays as typed for the schema to name', () => {
  for (const [raw, value] of [['50.000.000', 50000000], ['50,000', 50000], ['1 000', 1000], ['-5', -5], ['1,5', '1,5'], ['abc', 'abc']]) assert.equal(S.parseValue('number', raw), value)
  assert.equal(S.parseValue('text', '50.000'), '50.000')
})

test('"Mọi người" is its own choice, never assumed; the default manager is a held office role, never the administrator', () => {
  assert.equal(S.startersMode(base()), null)
  const all = S.setOpenToAll(base({ starterGroups: ['nhan-vien'] }))
  assert.deepEqual([S.startersMode(all), all.starterGroups], ['all', []])
  assert.equal('openToAll' in S.setStarterGroups(all, ['hanh-chinh']), false)
  assert.equal(S.defaultManager(['quan-tri-quy-trinh', 'hanh-chinh', 'nhan-vien'], CATALOG.roles), 'hanh-chinh')
  assert.equal(S.defaultManager(['quan-tri-quy-trinh', 'nhan-vien', 'ban-giam-doc', 'default-roles-dxos'], CATALOG.roles), 'ban-giam-doc')
  assert.equal(S.defaultManager(['quan-tri-quy-trinh', 'nhan-vien', 'offline_access'], CATALOG.roles), null)
})

test('a generated id on a field becoming a file goes away, so normalizeSpec can name it attachment', () => {
  const spec = base({ fields: [TITLE, { id: 'muc2', name: 'B', type: 'string', required: true }], ai: { criteria: ['x'], fields: ['title', 'muc2'], context: [] } })
  const file = S.setFieldType(spec, 1, 'file')
  assert.deepEqual(['id' in file.fields[1], file.ai.fields], [false, ['title']])
  assert.deepEqual(S.setFieldType(spec, 0, 'long'), spec, 'title cannot change type')
  assert.deepEqual(S.setFieldType(S.setFieldType(spec, 1, 'enum'), 1, 'string').fields[1], spec.fields[1])
})

test('without a title the next required text item takes the id over, and what read it follows', () => {
  const spec = base({ fields: [TITLE, { id: 'muc2', name: 'B', type: 'string', required: true }], rules: [{ when: [{ var: 'muc2', op: '==', value: 'x' }], reason: 'R' }], ai: { criteria: ['x'], fields: ['title', 'muc2'], context: [] } })
  const gone = S.removeField(spec, 0)
  assert.deepEqual([gone.fields[0].id, gone.rules[0].when[0].var, gone.ai.fields], ['title', 'title', ['title']])
  assert.equal(S.patchField(base({ fields: [{ id: 'muc1', name: 'A', type: 'string', required: false }] }), 0, { required: true }).fields[0].id, 'title')
})

test('a removed field leaves no reference the form could not fix: rules stay and are reported, AI lists follow; a choice id is not reused', () => {
  const spec = base({ fields: [TITLE, { id: 'muc2', name: 'B', type: 'long', required: true }, { id: 'attachment', name: 'C', type: 'file', required: true }], rules: [{ when: [{ var: 'muc2', op: '>', value: 1 }], reason: 'R' }], ai: { criteria: ['x'], fields: ['title', 'muc2'], context: [], attachment: true } })
  const a = S.removeField(spec, 1)
  assert.deepEqual([a.rules[0].when[0].var, a.ai.fields], ['muc2', ['title']])
  assert.equal('attachment' in S.removeField(spec, 2).ai, false)
  assert.notEqual(S.addChoice(base({ fields: [{ values: [] }] }), 0).fields[0].values[0].id, S.addChoice(base({ fields: [{ values: [] }] }), 0).fields[0].values[0].id)
})

test('a source: its first column, and "Tra theo" offers no form item on a personal source', () => {
  const spec = S.addLookup(base({ fields: [TITLE] }), 'ho_so', CATALOG)
  assert.deepEqual(spec.lookups[0], { view: 'ho_so', column: 'ma', from: 'initiator' })
  assert.deepEqual(S.fromOptions(spec, 0, CATALOG).map((o) => o.value), ['initiator'])
  const two = S.addLookup({ ...spec, lookups: [HS] }, 'dinh_muc', CATALOG)
  assert.deepEqual(S.fromOptions(two, 1, CATALOG).map((o) => o.value), ['initiator', 'title', 'hs_ma', 'hs_ten', 'hs_nhom_truong'])
})

test('not found: báo lý do writes a row, bỏ qua sets missingOk, and removing a source takes only what the form wrote', () => {
  const spec = base({ lookups: [HS], rules: [{ when: [{ var: 'hs_ten', op: '==', value: 'x' }], reason: 'Khác' }], ai: { criteria: ['x'], fields: [], context: ['hs'] } })
  assert.equal(S.notFoundChoice(spec, 0), null)
  const reason = S.setNotFound(spec, 0, 'reason', 'Không có')
  assert.deepEqual([S.notFoundChoice(reason, 0), S.notFoundRow(reason, 0), reason.rules[1].when[0]], ['reason', 1, { var: 'hs_found', op: '==', value: false }])
  const skip = S.setNotFound(reason, 0, 'skip')
  assert.deepEqual([S.notFoundChoice(skip, 0), skip.rules], ['skip', spec.rules])
  assert.equal('missingOk' in S.setNotFound(skip, 0, 'reason', 'R').lookups[0], false)
  const gone = S.removeLookup(reason, 0)
  assert.deepEqual([gone.rules.map((r) => r.reason), gone.ai.context], [['Khác'], []])
  const mixed = base({ lookups: [HS], rules: [{ when: [{ var: 'hs_found', op: '==', value: false }, { var: 'title', op: '==', value: 'x' }], reason: 'R' }] })
  assert.deepEqual([S.notFoundChoice(mixed, 0), S.setNotFound(mixed, 0, 'skip').rules.length], ['reason', 1])
})

test('conditions: kinds and pickers per variable, words with no id, a value or a ref but never both', () => {
  const spec = base({ fields: [TITLE, { id: 'tien', name: 'Tiền', type: 'long', required: true }, { id: 'phu', name: 'Phụ', type: 'string', required: false }, { name: 'Chưa có id', type: 'string', required: true }], lookups: [HS, { view: 'dinh_muc', column: 'don_vi', from: 'initiator' }] })
  const vars = S.variablesOf(spec, CATALOG, { initiator: 'Người gửi', found: 'có dữ liệu' })
  assert.deepEqual(vars.map((v) => v.id), ['title', 'tien', 'initiator', 'hs_found', 'hs_ma', 'hs_ten', 'hs_nhom_truong'])
  assert.deepEqual(vars.find((v) => v.id === 'hs_nhom_truong').values, [{ id: 'ban-giam-doc', name: 'Ban Giám đốc' }])
  assert.equal(S.conditionText({ var: 'tien', op: '>', ref: 'hs_ten' }, vars), 'Tiền lớn hơn Hồ sơ nhân viên: Họ tên')
  assert.equal(S.conditionText({ var: 'hs_found', op: '==', value: false }, vars), 'Hồ sơ nhân viên: có dữ liệu bằng không')
  assert.equal(S.conditionText({ var: 'muc9', op: '==', value: 'x' }, vars), '(không còn dùng được)')
  assert.deepEqual(S.conditionWithRef({ var: 'tien', op: '>', value: 5 }, 'con'), { var: 'tien', op: '>', ref: 'con' })
  assert.deepEqual(S.conditionOnVar({ var: 'tien', op: '>', value: 5 }, { id: 'ok', kind: 'boolean' }), { var: 'ok', op: '==', value: true })
  assert.deepEqual(S.varChoices(vars.slice(0, 2), [{ var: 'title' }, { var: '' }], 1).map((v) => v.id), ['tien'])
  assert.equal(S.varChoices(vars, [{ var: 'muc9' }], 0).at(-1).gone, true)
  assert.equal(S.toBranchValue('  Đơn vị / Cấp cao '), 'don-vi-cap-cao')
})

// §9.2 step 5
const staff = () => base({ lookups: [HS], approvals: [{ name: 'Trưởng đơn vị', group: [], decisions: ['duyet', 'tu-choi'] }, { name: 'Ban Giám đốc', group: ['ban-giam-doc'], decisions: ['duyet', 'tu-choi'] }] })

test('marked column: the form writes the found guard and "Duyệt xong là đủ" by default; switched off, the next step runs for everyone', () => {
  assert.deepEqual(S.markedColumns(staff(), CATALOG), [{ id: 'hs_nhom_truong', label: 'Hồ sơ nhân viên: Nhóm duyệt', lookup: 'hs' }])
  const spec = S.setMarkedColumn(staff(), 0, 'hs_nhom_truong')
  const { group, ...a } = spec.approvals[0]
  assert.equal(group, undefined)
  assert.deepEqual([a.groupFrom, a.onlyIf, a.escalateIf], ['hs_nhom_truong', { var: 'hs_found', value: true }, { var: 'hs_found', value: false }])
  assert.deepEqual([S.markedPattern(a), S.isFallbackStep(spec, 1), S.formErrors(spec)], [{ lookup: 'hs', done: true }, true, []])
  const off = S.setDoneIsEnough(spec, 0, false)
  assert.deepEqual(['escalateIf' in off.approvals[0], S.markedPattern(off.approvals[0]).done, S.isFallbackStep(off, 1)], [false, false, false])
  assert.equal(S.setMarkedColumn(off, 0, 'hs_nhom_truong').approvals[0].escalateIf, undefined, 'choosing the column again keeps the switch')
})

test('marked column: it needs a following fixed step, and with the switch on that step must be last', () => {
  assert.deepEqual(S.formErrors(S.setMarkedColumn({ ...staff(), approvals: [staff().approvals[0]] }, 0, 'hs_nhom_truong')).map((e) => [e.step, e.field]), [[5, 'approvals.0.groupFrom']])
  const three = S.addApproval(S.setMarkedColumn(staff(), 0, 'hs_nhom_truong'))
  assert.deepEqual(S.formErrors(three).map((e) => e.field), ['approvals.1.name'])
  assert.deepEqual(S.formErrors(S.setDoneIsEnough(three, 0, false)), [])
  const both = S.setMarkedColumn(S.setMarkedColumn(staff(), 0, 'hs_nhom_truong'), 1, 'hs_nhom_truong')
  assert.deepEqual(S.formErrors(both).map((e) => e.field), ['approvals.0.groupFrom', 'approvals.1.groupFrom'])
})

test('going back to fixed groups removes what the pattern wrote, and a hand-written step keeps its conditions', () => {
  assert.deepEqual(S.setFixedGroups(S.setMarkedColumn(staff(), 0, 'hs_nhom_truong'), 0, ['x']).approvals[0], { name: 'Trưởng đơn vị', group: ['x'], decisions: ['duyet', 'tu-choi'] })
  const hand = base({ lookups: [HS], routing: { cases: [], default: 'thuong' }, approvals: [{ name: 'A', groupFrom: 'hs_nhom_truong', decisions: ['duyet', 'tu-choi'], onlyIf: { var: 'capDuyet', value: 'thuong' }, escalateIf: { var: 'capDuyet', value: 'cao' } }] })
  assert.equal(S.markedPattern(hand.approvals[0]), null)
  assert.deepEqual(S.setDoneIsEnough(hand, 0, false), hand)
  assert.deepEqual(S.setMarkedColumn(hand, 0, 'hs_ten').approvals[0].onlyIf, hand.approvals[0].onlyIf)
  assert.deepEqual(S.setFixedGroups(hand, 0, ['x']).approvals[0].escalateIf, hand.approvals[0].escalateIf)
  assert.deepEqual(S.setOffersSupplement(S.setOffersSupplement(staff(), 0, true), 0, false).approvals[0].decisions, ['duyet', 'tu-choi'])
})

test('AI is off by default; off and on with what was remembered keeps the text', () => {
  assert.equal('ai' in S.emptySpec(), false)
  const on = S.patchAi(S.setAiOn(base(), true), { criteria: S.linesToList(' Một \n\n Hai ') })
  assert.deepEqual([on.ai.criteria, S.listToLines(on.ai.criteria)], [['Một', 'Hai'], 'Một\nHai'])
  assert.deepEqual(S.setAiOn(S.setAiOn(on, false), true, on.ai).ai.criteria, ['Một', 'Hai'])
})

test('errors: both path spellings, each counted on its step, none lost; a used name is an error only while creating', () => {
  const errors = [{ step: 1, field: 'name', message: 'A' }, { step: 2, field: 'fields[1].name', message: 'B' }, { step: 2, field: 'fields.1.id', message: 'C' }, { step: 9, field: 'x', message: 'D' }, { step: 4, field: 'rules.0.when.1.value', message: 'E' }]
  assert.equal(S.errorAt(errors, 'fields.1.name'), 'B')
  assert.deepEqual([S.countErrors(errors, 1), S.countErrors(errors, 2)], [2, 2])
  assert.deepEqual([S.unplacedErrors(errors, 2).map((e) => e.message), S.unplacedErrors(errors, 1).map((e) => e.message), S.unplacedErrors(errors, 4)], [['C'], ['D'], []])
  assert.deepEqual(S.errorsUnder(errors, 'rules.0'), ['E'])
  assert.equal(S.mergeErrors(errors.slice(0, 1), errors.slice(0, 1)).length, 1)
  const used = (creating, keyStatus) => S.keyStatusErrors({ creating, keyStatus, message: 'M' }).length
  assert.deepEqual([used(true, 'yours'), used(true, 'other'), used(true, 'new'), used(false, 'yours')], [1, 1, 0, 0])
})

// Added against the real server code: what validateSpec accepts, the form must be able to show and keep.
const REAL_CATALOG = { roles: [], templates: [], sources: Object.values(SOURCES) }
for (const [file, spec] of SPECS) {
  test(`${file}: every operator and every "Tra theo" it holds is on offer in the form`, () => {
    const input = normalizeSpec(spec)
    for (const cond of [...input.rules, ...(input.routing?.cases ?? [])].flatMap((r) => r.when)) {
      const kind = S.variablesOf(input, REAL_CATALOG).find((v) => v.id === cond.var).kind
      assert.ok(S.opsFor(kind).includes(cond.op), `${cond.var} ${cond.op}`)
      assert.ok(S.OP_LABEL[cond.op], cond.op)
    }
    input.lookups.forEach((l, i) => assert.ok(S.fromOptions(input, i, REAL_CATALOG).some((o) => o.value === l.from), l.from))
  })
}

test('every operator the schema allows on a number survives choosing another number', () => {
  for (const op of ['==', '!=', '<', '>', '<=', '>=']) assert.equal(S.conditionOnVar({ var: 'a', op, value: 1 }, { id: 'b', kind: 'number' }).op, op)
})

test('"Tra theo" on a personal source: only what traces back to the sender, as validateSpec requires', () => {
  const typed = { name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'title' }
  const sent = { name: 'dmb', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }
  const spec = base({ fields: [TITLE], lookups: [typed, sent, { name: 'dmc', view: 'dinh_muc', column: 'don_vi', from: 'dmb_don_vi' }, { view: 'ho_so', column: 'ma', from: 'initiator' }] })
  assert.deepEqual(S.fromOptions(spec, 3, CATALOG).map((o) => o.value), ['initiator', 'dmb_don_vi', 'dmb_con_lai', 'dmc_don_vi', 'dmc_con_lai'])
  assert.deepEqual(S.fromOptions(spec, 1, CATALOG).map((o) => o.value), ['initiator', 'title', 'dm_don_vi', 'dm_con_lai'], 'a source that is not personal offers every earlier column')
  const unmarked = { ...CATALOG, sources: [{ view: 'x', nhan: 'X', cot: { a: { nhan: 'A', kieu: 'text', thu_tu: 1 } } }] }
  assert.deepEqual(S.fromOptions(base({ fields: [TITLE], lookups: [{ view: 'x', column: 'a', from: 'initiator' }] }), 0, unmarked).map((o) => o.value), ['initiator'], 'the schema counts a source that does not say as personal')
  assert.deepEqual(S.fromOptions(base({ fields: [TITLE], lookups: [{ view: 'gone', column: 'a', from: 'initiator' }] }), 0, CATALOG).map((o) => o.value), ['initiator'], 'and one not in the catalog offers no form item either')
})

test('a new choice id needs no secure context: plain http has no crypto.randomUUID', () => {
  const proto = Object.getPrototypeOf(crypto)
  const saved = Object.getOwnPropertyDescriptor(proto, 'randomUUID')
  delete proto.randomUUID
  try {
    assert.equal(crypto.randomUUID, undefined)
    const ids = [0, 1].map(() => S.addChoice(base({ fields: [{ values: [] }] }), 0).fields[0].values[0].id)
    for (const id of ids) assert.match(id, /^chon-[0-9a-f]{8}$/)
    assert.notEqual(ids[0], ids[1])
  } finally {
    Object.defineProperty(proto, 'randomUUID', saved)
  }
})

test('not found on a source with no name yet: "báo lý do" changes nothing, and works once the preview has named it', () => {
  const added = S.addLookup(base({ fields: [TITLE] }), 'ho_so', CATALOG)
  assert.equal('name' in added.lookups[0], false)
  assert.deepEqual(S.setNotFound(added, 0, 'reason', 'Không có'), added)
  assert.deepEqual([S.notFoundChoice(added, 0), S.notFoundRow(added, 0)], [null, -1])
  assert.equal(S.notFoundChoice(normalizeSpec(S.setNotFound(added, 0, 'skip')), 0), 'skip', 'bỏ qua writes no variable, so it needs no name')
  const named = normalizeSpec(S.toWire(added))
  const reason = S.setNotFound(named, 0, 'reason', 'Không có')
  assert.deepEqual(reason.rules, [{ when: [{ var: `${named.lookups[0].name}_found`, op: '==', value: false }], reason: 'Không có' }])
  assert.deepEqual(normalizeSpec(S.toWire(reason)), reason)
})

test('a whole number too large to hold exactly stays as typed, and the schema reports it on the condition', () => {
  assert.equal(S.parseValue('number', '9007199254740991'), Number.MAX_SAFE_INTEGER)
  assert.equal(S.parseValue('number', '9.007.199.254.740.991'), Number.MAX_SAFE_INTEGER)
  for (const raw of ['9007199254740992', '-9007199254740992', '12345678901234567890', '12.345.678.901.234.567.890']) assert.equal(S.parseValue('number', raw), raw)
  const spec = normalizeSpec(base({ fields: [TITLE, { id: 'tien', name: 'Tiền', type: 'long', required: true }], rules: [{ when: [{ var: 'tien', op: '>', value: S.parseValue('number', '12345678901234567890') }], reason: 'R' }] }))
  assert.ok(validateSpec(spec, { sources: SOURCES }).some((e) => e.step === 4 && e.field === 'rules.0.when.0.value'))
})

// After review: each of these silently changed who approves or what a rule reads on a spec that still validated.
const bundled = (name) => normalizeSpec(SPECS.find(([f]) => f === name)[1])
const real = (s) => { const n = normalizeSpec(S.toWire(s)); return S.mergeErrors(S.formErrors(n), validateSpec(n, { sources: SOURCES })) }
const at = (errors, field) => errors.some((e) => e.field === field)

test('deleting the title: what read it is reported as dangling, what read the heir keeps working', () => {
  const spec = normalizeSpec({ ...base({ key: 'de-nghi', managers: ['hanh-chinh'], starterGroups: ['nhan-vien'], document: { template: 'phieu-phe-duyet', stepName: 'Cấp' } }),
    fields: [TITLE, { id: 'muc2', name: 'B', type: 'string', required: true }],
    lookups: [{ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'title' }],
    rules: [{ when: [{ var: 'title', op: '==', value: 'cam' }], reason: 'Cấm' }, { when: [{ var: 'hp_found', op: '==', value: false }], reason: 'Không có' }, { when: [{ var: 'muc2', op: '==', value: 'x' }], reason: 'Của mục kia' }, { when: [{ var: 'muc2', op: '!=', ref: 'title' }], reason: 'Hai mục' }],
    routing: { cases: [{ when: [{ var: 'title', op: '==', value: 'y' }], value: 'cao', reason: 'R' }], default: 'thuong' },
    approvals: [{ name: 'A', group: ['ban-giam-doc'], decisions: ['duyet', 'tu-choi'] }] })
  assert.equal(spec.nextFieldNo, 3)
  const gone = S.removeField(spec, 0)
  assert.deepEqual([gone.fields[0].id, gone.rules[0].when[0].var, gone.lookups[0].from, gone.routing.cases[0].when[0].var, gone.nextFieldNo], ['title', 'muc3', 'muc3', 'muc3', 4])
  assert.deepEqual(gone.rules[2].when[0].var, 'title', 'a reader of the heir follows it')
  assert.deepEqual(gone.rules[3].when[0], { var: 'title', op: '!=', ref: 'muc3' })
  const errors = real(gone)
  for (const field of ['rules.0.when.0.var', 'lookups.0.from', 'rules.3.when.0.ref', 'routing.cases.0.when.0.var']) assert.ok(at(errors, field), field)
  assert.equal(at(errors, 'rules.2.when.0.var'), false)
  assert.equal(normalizeSpec(S.patchField(S.addField(gone), 1, { name: 'Mới' })).fields[1].id, 'muc4', 'the retired id is never given out again')
  const alone = S.removeField({ ...spec, fields: [TITLE], rules: [spec.rules[0]], lookups: [], routing: undefined }, 0)
  assert.equal(alone.rules[0].when[0].var, 'muc3')
  assert.deepEqual(normalizeSpec(S.patchField(S.addField(alone), 0, { name: 'Mới' })).fields[0].id, 'title', 'a new title does not pick the old readers up')
  assert.equal(S.removeField({ ...spec, lookups: [], rules: [], routing: undefined }, 0).nextFieldNo, 3, 'nothing read it, so no id is spent')
})

test('leaving an enum: conditions move to the words a person will type; coming back with the remembered choices restores them', () => {
  const s = bundled('xac-nhan-sinh-vien.json')
  const rule = s.rules.findIndex((r) => r.when.some((c) => c.var === 'docType'))
  const cond = s.rules[rule].when.findIndex((c) => c.var === 'docType')
  const id = s.rules[rule].when[cond].value
  const name = s.fields[0].values.find((v) => v.id === id).name
  const text = S.setFieldType(s, 0, 'string')
  assert.equal(text.rules[rule].when[cond].value, name)
  assert.equal('values' in text.fields[0], false, 'the schema refuses values on a text item')
  assert.deepEqual(S.setFieldType(text, 0, 'enum', s.fields[0].values), s)
  assert.deepEqual(S.setFieldType(text, 0, 'enum').fields[0].values, [], 'with nothing remembered there are no choices')
  const routed = base({ fields: [TITLE, { id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a', name: 'Một' }] }, { id: 'khac', name: 'Khác', type: 'string', required: true }],
    rules: [{ when: [{ var: 'khac', op: '==', value: 'a' }, { var: 'loai', op: '!=', ref: 'khac' }], reason: 'R' }], routing: { cases: [{ when: [{ var: 'loai', op: '!=', value: 'a' }, { var: 'title', op: '==', value: 'a' }], value: 'x', reason: 'R' }], default: 'y' } })
  const out = S.setFieldType(routed, 1, 'string')
  assert.deepEqual(out.routing.cases[0].when, [{ var: 'loai', op: '!=', value: 'Một' }, { var: 'title', op: '==', value: 'a' }], 'only the conditions on this item')
  assert.deepEqual(out.rules, routed.rules)
  assert.deepEqual(routed.routing.cases[0].when[0].value, 'a', 'an edit never touches its input')
})

test('marked to fixed and back keeps the switch: an off switch stays off, so the next step still runs for everyone', () => {
  const s = bundled('duyet-de-cuong.json')
  const memory = S.rememberStep(s.approvals[0])
  assert.deepEqual(memory, { groupFrom: 'hp_nhom_truong_bo_mon', done: false })
  const fixed = S.setFixedGroups(s, 0, ['hanh-chinh'], memory)
  const back = S.setMarkedColumn(fixed, 0, memory.groupFrom, memory)
  assert.deepEqual(back, s)
  assert.equal(S.isFallbackStep(back, 1), false)
  assert.equal(S.setMarkedColumn(fixed, 0, memory.groupFrom).approvals[0].escalateIf.value, false, 'with nothing remembered the default is on')
  const company = bundled('company.json')
  const m = S.rememberStep(company.approvals[0])
  assert.equal(m.done, true)
  assert.deepEqual(S.setMarkedColumn(S.setFixedGroups(company, 0, ['x']), 0, m.groupFrom, m), company)
  assert.equal(S.setMarkedColumn(company, 0, m.groupFrom, { done: false }).approvals[0].escalateIf.value, false, 'a step already marked goes by what it holds now')
})

test('a hand-chosen condition on a fixed step survives going to a column and back', () => {
  const company = bundled('company.json')
  const column = company.approvals[0].groupFrom
  const hand = S.setOnlyIf(S.setFixedGroups(company, 0, ['hanh-chinh']), 0, { var: 'cb_found', value: true })
  const first = S.rememberStep(hand.approvals[0])
  const marked = S.setMarkedColumn(hand, 0, column, first)
  const back = S.setFixedGroups(marked, 0, ['hanh-chinh'], S.rememberStep(marked.approvals[0], first))
  assert.deepEqual(back.approvals[0].onlyIf, { var: 'cb_found', value: true })
  assert.deepEqual(back, hand)
  const cleared = S.setOnlyIf(hand, 0, null)
  assert.equal('onlyIf' in S.rememberStep(cleared.approvals[0], first), false, 'a condition taken away is forgotten')
  assert.equal('onlyIf' in S.setFixedGroups(marked, 0, ['x']).approvals[0], false, 'with nothing remembered, what the pattern wrote goes')
})

test('the file item stops being required, or goes away: AI no longer reads it, so step 6 counts no error it cannot show', () => {
  const s = bundled('duyet-de-cuong.json')
  const i = s.fields.findIndex((f) => f.id === 'attachment')
  assert.equal(s.ai.attachment, true)
  const t = S.patchField(s, i, { required: false })
  assert.equal('attachment' in t.ai, false)
  assert.equal(S.countErrors(real(t), 6), S.countErrors(real(s), 6))
  assert.equal(S.patchField(s, i, { name: 'Tệp khác' }).ai.attachment, true, 'another edit of the item leaves it')
  const unnamed = base({ fields: [{ name: 'Tệp', type: 'file', required: true }], ai: { criteria: ['x'], fields: [], context: [], attachment: true } })
  assert.equal('attachment' in S.removeField(unnamed, 0).ai, false)
  assert.equal('attachment' in S.setFieldType(unnamed, 0, 'string').ai, false)
})

test('a card foot lists what its branch does not render, so no count goes without a message', () => {
  const s = S.setRoutingOn(bundled('duyet-to-trinh.json'), false)
  const errors = real(s)
  assert.equal(S.markedPattern(s.approvals[0]), null)
  const foot = S.cardFootErrors(errors, s, 'approvals', 0)
  const onStep = (field) => errors.filter((e) => e.field === field).map((e) => e.message)
  assert.deepEqual(foot, [...onStep('approvals.0.onlyIf'), ...onStep('approvals.0.onlyIf.var'), ...onStep('approvals.0.escalateIf.var')])
  assert.equal(foot.length, 3)
  assert.equal(S.unplacedErrors(errors, 5).some((e) => e.field.includes('escalateIf')), false, 'it names its card, so not the alert too')
  const shown = new Set([...foot, ...S.unplacedErrors(errors, 5).map((e) => e.message)])
  for (const e of S.errorsOfStep(errors, 5)) assert.ok(shown.has(e.message), e.field)
  const one = (field) => [{ step: 5, field, message: 'M' }]
  const marked = S.setMarkedColumn(staff(), 0, 'hs_nhom_truong')
  assert.deepEqual(S.cardFootErrors(one('approvals.0.group'), marked, 'approvals', 0), ['M'], 'a marked step has no group control')
  assert.deepEqual(S.cardFootErrors(one('approvals.0.onlyIf.value'), marked, 'approvals', 0), ['M'], 'it shows its guard read-only')
  assert.deepEqual(S.cardFootErrors(one('approvals.0.groupFrom'), marked, 'approvals', 0), [], 'its column has a control')
  assert.deepEqual(S.cardFootErrors(one('approvals.1.group'), marked, 'approvals', 1), [], 'a fixed step has the group control')
  assert.deepEqual(S.cardFootErrors(one('approvals.1.onlyIf.var'), marked, 'approvals', 1), [], 'and an editable condition')
  assert.deepEqual(S.cardFootErrors(one('approvals.0.group'), marked, 'approvals', 1), [], 'another card')
  const look = (field) => [{ step: 3, field, message: 'L' }]
  for (const field of ['lookups.0.missingOk', 'lookups.0.column']) {
    assert.deepEqual(S.cardFootErrors(look(field), staff(), 'lookups', 0), ['L'], field)
    assert.deepEqual(S.unplacedErrors(look(field), 3), [], `${field} is not also in the alert`)
  }
  assert.deepEqual(S.cardFootErrors(look('lookups.0.from'), staff(), 'lookups', 0), [])
  assert.deepEqual(S.cardFootErrors([{ step: 3, field: 'lookups[0].column', message: 'L' }], staff(), 'lookups', 0), ['L'], 'both path spellings')
})

test('a source changing view takes that source\'s first column, or none so the schema can name it', () => {
  const s = bundled('duyet-to-trinh.json')
  const i = s.lookups.findIndex((l) => l.view === 'dinh_muc_con_lai')
  const sources = Object.values(SOURCES)
  assert.deepEqual([S.setLookupView(s, i, 'can_bo', sources).lookups[i].view, S.setLookupView(s, i, 'can_bo', sources).lookups[i].column], ['can_bo', 'ma_cb'])
  assert.deepEqual(S.setLookupView(s, i, s.lookups[i].view, sources), s, 'the same view changes nothing')
  assert.deepEqual(S.patchLookup(s, i, { view: 'can_bo' }, sources), S.setLookupView(s, i, 'can_bo', sources))
  assert.equal(S.patchLookup(s, i, { from: 'initiator' }).lookups[i].column, s.lookups[i].column)
  const blind = S.patchLookup(s, i, { view: 'can_bo' })
  assert.equal('column' in blind.lookups[i], false, 'without the sources a column of the old view must not stay and still validate')
  assert.ok(at(real(blind), `lookups.${i}.column`))
})

test('both a row and missingOk read as "bỏ qua"', () => {
  const spec = base({ lookups: [{ ...HS, missingOk: true }], rules: [{ when: [{ var: 'hs_found', op: '==', value: false }], reason: 'R' }] })
  assert.equal(S.notFoundChoice(spec, 0), 'skip')
})

test('turning routing or AI back on keeps what was there', () => {
  const s = bundled('duyet-to-trinh.json')
  assert.deepEqual(S.setRoutingOn(S.setRoutingOn(s, false), true, s.routing), s)
  assert.deepEqual(S.setRoutingOn(S.setRoutingOn(s, false), true).routing, { cases: [], default: '' })
  assert.deepEqual(S.setRoutingOn(s, true), s, 'already on')
  const ai = base({ ai: { criteria: ['Giữ'], fields: [], context: [] } })
  assert.deepEqual(S.setAiOn(ai, true), ai)
  assert.deepEqual(S.setAiOn(ai, true, { criteria: ['Cũ'], fields: [], context: [] }), ai, 'what it holds now wins')
})

test('a removed choice never shows its id; a column with no underscore is refused', () => {
  const spec = base({ fields: [{ id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'chon-1', name: 'Một' }] }], lookups: [HS] })
  const vars = S.variablesOf(spec, CATALOG, { found: 'có' })
  assert.equal(S.conditionText({ var: 'loai', op: '==', value: 'chon-1' }, vars), 'Loại bằng Một')
  assert.equal(S.conditionText({ var: 'loai', op: '==', value: 'chon-2' }, vars), 'Loại bằng (không còn dùng được)')
  assert.equal(S.conditionText({ var: 'hs_nhom_truong', op: '==', value: 'khac' }, vars), 'Hồ sơ nhân viên: Nhóm duyệt bằng khac', 'a source\'s labels are not a list of choices')
  for (const column of ['abc', '', '_x']) assert.deepEqual(S.setMarkedColumn(staff(), 0, column), staff(), column)
})

test('the radio "Ai duyệt": a choice alone never takes groups away or picks a column', () => {
  const COLUMNS = [{ id: 'hs_ten', label: 'x', lookup: 'hs' }, { id: 'hs_nhom_truong', label: 'y', lookup: 'hs' }]
  const fixed = { ...staff(), approvals: [{ ...staff().approvals[0], group: ['hanh-chinh', 'nhan-vien'] }, staff().approvals[1]] }
  const first = S.chooseWho(fixed, 0, 'marked', null, COLUMNS)
  assert.equal(first.spec, fixed, 'no column is written, the first one on offer least of all')
  assert.equal(first.choosing, true)
  const cancel = S.chooseWho(fixed, 0, 'fixed', first.memory, COLUMNS)
  assert.equal(cancel.spec, fixed, 'fixed while choosing has nothing to undo')
  assert.equal(cancel.choosing, false)

  const remembered = { groupFrom: 'hs_nhom_truong', done: false }
  const held = S.chooseWho(fixed, 0, 'marked', remembered, COLUMNS)
  assert.equal(held.spec, fixed, 'a remembered column does not take groups away')
  assert.equal(held.choosing, true)

  const empty = { ...staff(), approvals: [{ ...staff().approvals[0], group: [] }, staff().approvals[1]] }
  const back = S.chooseWho(empty, 0, 'marked', remembered, COLUMNS)
  assert.equal(back.spec.approvals[0].groupFrom, 'hs_nhom_truong', 'no groups to lose: the slip has its way back')
  assert.equal(back.spec.approvals[0].escalateIf, undefined, 'with its switch')
  assert.equal(back.choosing, false)
  assert.equal(S.chooseWho(empty, 0, 'marked', { groupFrom: 'hs_ten_cu' }, COLUMNS).choosing, true, 'a column no longer on offer is not restored')

  const marked = S.setMarkedColumn(staff(), 0, 'hs_nhom_truong')
  const leaving = S.chooseWho(marked, 0, 'fixed', null, COLUMNS)
  assert.deepEqual(leaving.spec.approvals[0].group, [])
  assert.equal(leaving.memory.groupFrom, 'hs_nhom_truong')
  assert.equal(S.chooseWho(marked, 0, 'marked', null, COLUMNS).spec, marked)
})

test('the switch is writable only on the next-to-last step, and the way out of an escalateIf takes only that', () => {
  const three = S.addApproval(staff())
  assert.deepEqual([0, 1, 2].map((i) => S.doneIsWritable(three, i)), [false, true, false])
  const hand = { ...staff(), approvals: [{ ...staff().approvals[0], onlyIf: { var: 'hs_found', value: true }, escalateIf: { var: 'hs_found', value: false } }, staff().approvals[1]] }
  const out = S.removeEscalateIf(hand, 0)
  assert.equal('escalateIf' in out.approvals[0], false)
  assert.deepEqual(out.approvals[0].onlyIf, hand.approvals[0].onlyIf)
})

test('a column writes "approved here is enough" only right before the last step, and never takes it from a step holding it', () => {
  const COLUMN = 'hs_nhom_truong'
  const three = () => S.addApproval(staff())
  const first = S.setMarkedColumn(three(), 0, COLUMN)
  assert.equal('escalateIf' in first.approvals[0], false, 'first of three: no switch written')
  assert.deepEqual(first.approvals[0].onlyIf, { var: 'hs_found', value: true }, 'the guard is')
  assert.deepEqual(S.formErrors(first), [], 'so "staff, unit head, paper" simply builds')
  assert.equal('escalateIf' in S.setMarkedColumn(three(), 0, COLUMN, { done: true }).approvals[0], false, 'whatever is remembered')

  assert.deepEqual(S.setMarkedColumn(staff(), 0, COLUMN).approvals[0].escalateIf, { var: 'hs_found', value: false }, 'next-to-last: on by default')
  assert.equal('escalateIf' in S.setMarkedColumn(staff(), 0, COLUMN, { done: false }).approvals[0], false, 'next-to-last: a switch turned off stays off')
  assert.equal('escalateIf' in S.setMarkedColumn(staff(), 1, COLUMN).approvals[1], false, 'last: none')

  const holding = S.addApproval(S.setMarkedColumn(staff(), 0, COLUMN))
  const other = S.setMarkedColumn(holding, 0, 'hs_ten')
  assert.deepEqual(other.approvals[0].escalateIf, { var: 'hs_found', value: false }, 'a step holding the switch keeps it')
  assert.equal('escalateIf' in S.setMarkedColumn(S.setDoneIsEnough(S.setMarkedColumn(staff(), 0, COLUMN), 0, false), 0, COLUMN).approvals[0], false, 'and off stays off')

  assert.deepEqual(S.formErrors(holding).map((e) => e.field), ['approvals.1.name'], 'adding a step behind it still names the error')
  const moved = S.moveApproval(S.addApproval(S.setMarkedColumn(three(), 1, COLUMN)), 1, -1)
  assert.equal(moved.approvals[0].groupFrom, COLUMN)
  assert.deepEqual(S.formErrors(moved).map((e) => e.field), ['approvals.1.name'], 'so does a move')
  assert.deepEqual(S.formErrors(S.removeEscalateIf(moved, 0)), [], 'and taking it off clears it')
})
