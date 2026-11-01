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
