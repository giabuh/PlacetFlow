// SPDX-License-Identifier: Apache-2.0
// Tests for the data and organization rules: the minimal graph is clean, and one mutation trips exactly one code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ruleFindings } from '../rules.ts'
import type { ApprovalNode, CanvasCheckCtx, CanvasCondition, CanvasField, CanvasFixOp, CanvasGraph, CanvasLookup, CanvasTable, CanvasUnresolved, CanvasUnresolvedKind, StartNode } from '../types.ts'

const minimal: CanvasGraph = JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const sources = {
  can_bo: { ca_nhan: true, cot_nhom_duyet: ['nhom'], cot: { ma_cb: { kieu: 'text', thu_tu: 1 }, don_vi: { kieu: 'text', thu_tu: 2 }, nhom: { kieu: 'text', thu_tu: 3 } } },
  students: { ca_nhan: true, cot: { student_id: { kieu: 'text', thu_tu: 1 } } },
  dinh_muc_con_lai: { ca_nhan: false, cot: { don_vi: { kieu: 'text', thu_tu: 1 }, con_lai: { kieu: 'number', thu_tu: 2 } } },
}
const ctx: CanvasCheckCtx = { sources, templates: ['phieu-xac-nhan-chung', 'phieu-phe-duyet'], roles: ['phong-a', 'ban-giam-doc'], callerGroups: ['phong-a'], isNewKey: false }
const copy = (fn: (g: CanvasGraph) => unknown) => { const g = structuredClone(minimal); fn(g); return g }
const node = (g: CanvasGraph, id: string) => g.nodes.find((n) => n.id === id)!
const ledgerGraph = (fn: (g: CanvasGraph) => unknown = () => {}) => copy((g) => {
  g.lookups.push({ order: 2, name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'cb_don_vi' })
  g.document = { template: 'phieu-phe-duyet', ledger: { amount: 'soTien', unit: 'cb_don_vi' } };
  (node(g, 'approval1') as ApprovalNode).props.groups = ['ban-giam-doc']
  fn(g)
})
const codes = (g: CanvasGraph, c: CanvasCheckCtx = ctx) => ruleFindings(g, c).map((f) => f.code)
const only = (g: CanvasGraph, code: string, c: CanvasCheckCtx = ctx) => assert.deepEqual(codes(g, c), [code])

const meant = (g: CanvasGraph, pairs: [string, string][]) => { for (const [id, m] of pairs) (node(g, 'start') as StartNode).props.fields.find((f) => f.id === id)!.meaning = m }

test('minimal graph and the ledger copy are clean', () => {
  assert.deepEqual(ruleFindings(minimal, ctx), [])
  assert.deepEqual(ruleFindings(ledgerGraph(), ctx), [])
  assert.deepEqual(ruleFindings(copy((g) => meant(g, [['soTien', 'amount'], ['title', 'unit']])), ctx), [])
})

test('wording may be said of several fields without an amount, but only of text; a deadline is a date', () => {
  assert.deepEqual(ruleFindings(copy((g) => meant(g, [['title', 'wording'], ['note', 'wording']])), ctx), [])
  only(copy((g) => meant(g, [['soTien', 'wording']])), 'field-meaning-type')
  only(copy((g) => meant(g, [['note', 'deadline']])), 'field-meaning-type')
})

const cases = {
  'field-meaning-duplicate': copy((g) => meant(g, [['soTien', 'amount'], ['title', 'unit'], ['note', 'unit']])),
  'field-meaning-amount': copy((g) => meant(g, [['title', 'amount'], ['note', 'unit']])),
  'field-meaning-type': ledgerGraph((g) => meant(g, [['soTien', 'category']])),
  'field-meaning-pair': copy((g) => meant(g, [['title', 'category']])),
  'managers-empty': copy((g) => { g.process.managers = [] }),
  'managers-admin': copy((g) => { g.process.managers = ['phong-a', 'quan-tri-quy-trinh'] }),
  'starters-empty': copy((g) => { g.process.starters = [] }),
  'process-name': copy((g) => { g.process.keySource = 'name'; g.process.name = '' }),
  'process-name (punctuation only)': copy((g) => { g.process.keySource = 'name'; g.process.name = '!!!' }),
  'group-unknown': copy((g) => { (node(g, 'approval1') as ApprovalNode).props.groups = ['la'] }),
  'lookup-source': copy((g) => { g.lookups[0].view = 'khong_co' }),
  'lookup-key-column': copy((g) => { g.lookups[0].column = 'don_vi' }),
  'lookup-from': copy((g) => { g.lookups[0].from = 'nope' }),
  'group-column': copy((g) => { const a = node(g, 'approval1') as ApprovalNode; a.props.groups = null; a.props.groupFrom = 'cb_don_vi' }),
  'text-unsafe': copy((g) => { g.tables[0].rows[0].out = ['"a; b"'] }),
  'template-missing': copy((g) => { g.document!.template = null }),
  'template-unknown': copy((g) => { g.document!.template = 'la' }),
  'ledger-template': ledgerGraph((g) => { g.document!.template = 'phieu-xac-nhan-chung' }),
  'ledger-lookup': ledgerGraph((g) => { g.lookups.pop() }),
  'ledger-amount': ledgerGraph((g) => { g.document!.ledger!.amount = 'note' }),
  'ledger-unit': ledgerGraph((g) => { g.document!.ledger!.unit = 'cb_ma_cb' }),
  'ledger-bgd': ledgerGraph((g) => { (node(g, 'approval1') as ApprovalNode).props.groups = ['phong-a'] }),
  'reasons-shape': copy((g) => { g.tables[0].hit = 'FIRST' }),
  'value-hit': copy((g) => { g.tables[0].role = 'value' }),
  'table-row-size': copy((g) => { g.tables[0].rows[0].cells.push('-') }),
  'table-cell': copy((g) => { g.tables[0].rows[0].cells = ['abc'] }),
  'table-empty': copy((g) => { g.tables[0].rows = [] }),
  'screening-config': copy((g) => { g.screening = { criteria: ['x'], normal: [], fields: ['zz'], context: [], attachment: false } }),
}
// An admin manager and a ledger without its lookup break a second rule by their nature.
const also: Record<string, string[]> = { 'ledger-lookup': ['ledger-lookup', 'ledger-unit'] }
for (const [code, g] of Object.entries(cases)) {
  test(code, () => assert.deepEqual(codes(g, code === 'managers-admin' ? { ...ctx, roles: null } : ctx), also[code] ?? [code.split(' ')[0]]))
}

test('managers-unknown', () => {
  only(copy((g) => { g.process.managers = ['la'] }), 'managers-unknown', { ...ctx, roles: ['phong-a'] })
})

test('managers-not-mine', () => {
  only(minimal, 'managers-not-mine', { ...ctx, isNewKey: true, callerGroups: ['khac'] })
})

test('group-unknown on starters has no node', () => {
  const f = ruleFindings(copy((g) => { g.process.starters = ['la'] }), ctx)
  assert.deepEqual(f.map((x) => x.code), ['group-unknown'])
  assert.equal('node' in f[0], false)
})

test('group-unknown and group-column carry the node', () => {
  assert.equal(ruleFindings(cases['group-unknown'], ctx)[0].node, 'approval1')
  assert.equal(ruleFindings(cases['group-column'], ctx)[0].node, 'approval1')
})

test('template-missing fires for a document without a template and no issue', () => {
  const g = copy((x) => { x.nodes = x.nodes.filter((n) => n.kind !== 'issue'); x.edges = []; x.document!.template = null })
  const f = ruleFindings(g, ctx)
  assert.deepEqual(f.map((x) => x.code), ['template-missing'])
  assert.equal('node' in f[0], false)
})

test('a lookup chained from an unresolved source is excused', () => {
  const g = copy((x) => {
    x.lookups[0].view = 'x'
    x.lookups.push({ order: 2, name: 'sv', view: 'students', column: 'student_id', from: 'cb_ma_cb' })
    x.imports = { unresolved: [{ id: 'u1', kind: 'source', value: 'x', lookup: 'cb', uses: [], mappedTo: null }] }
  })
  assert.deepEqual(codes(g), [])
})

test('roles null skips the group existence rules', () => {
  assert.deepEqual(codes(copy((g) => { g.process.managers = ['la'] }), { ...ctx, roles: null }), [])
})

test('unresolved entries excuse a group, a source and a template', () => {
  const unres = (kind: CanvasUnresolvedKind, value: string): CanvasUnresolved => ({ id: 'u1', kind, value, lookup: null, uses: [], mappedTo: null })
  assert.deepEqual(codes(copy((g) => { (node(g, 'approval1') as ApprovalNode).props.groups = ['la']; g.imports = { unresolved: [unres('group', 'la')] } })), [])
  assert.deepEqual(codes(copy((g) => { g.lookups[0].view = 'x'; g.imports = { unresolved: [unres('source', 'x')] } })), [])
  assert.deepEqual(codes(copy((g) => { g.document!.template = 'la'; g.imports = { unresolved: [unres('template', 'la')] } })), [])
})

test('reasons-count', () => {
  only(copy((g) => { g.tables.push({ ...structuredClone(g.tables[0]), key: 'mauThu_t2' }) }), 'reasons-count')
})

test('text-unsafe on a branch literal and reason', () => {
  const branch = (when: CanvasCondition, reason: string) => copy((g) => {
    g.nodes.push({ id: 'gw1', kind: 'branch', name: 'B', position: { x: 0, y: 0 }, size: { w: 1, h: 1 }, doc: '', props: { rows: [{ id: 'r1', when: [when], reason }], otherwise: false }, parts: {}, timer: null })
  })
  only(branch({ var: 'title', op: '==', value: 'a$b' }, ''), 'text-unsafe')
  only(branch({ var: 'title', op: '==', value: 'ok' }, 'x; y'), 'text-unsafe')
  only(branch({ var: 'title', op: '==', value: ' ' }, ''), 'text-unsafe')
  assert.deepEqual(codes(branch({ var: 'title', op: '==', value: 'ok' }, 'vì sao')), [])
})

test('lookup-privacy', () => {
  const sv = { order: 2, name: 'sv', view: 'students', column: 'student_id', from: 'title' }
  const f = ruleFindings(copy((g) => g.lookups.push(sv)), ctx)
  assert.deepEqual(f.map((x) => x.code), ['lookup-privacy'])
  assert.equal(f[0].var, 'sv')
  assert.deepEqual(codes(copy((g) => g.lookups.push({ ...sv, view: 'can_bo', column: 'ma_cb', from: 'cb_ma_cb' }))), ['lookup-duplicate'])
  // a chain keyed from a typed field is not the sender's
  const chain = copy((g) => { g.lookups[0].from = 'title'; g.lookups[0].view = 'dinh_muc_con_lai'; g.lookups[0].column = 'don_vi'; g.lookups.push({ ...sv, from: 'cb_don_vi' }) })
  assert.deepEqual(codes(chain), ['lookup-privacy'])
})

test('an unresolved source excuses the whole chain, and only the lookup it names', () => {
  const unresolved: CanvasUnresolved[] = [{ id: 'u1', kind: 'source', value: 'x', lookup: 'cb', uses: [], mappedTo: null }]
  const chain = (fn?: (g: CanvasGraph) => void) => copy((g) => {
    g.lookups[0].view = 'x'
    g.lookups.push({ order: 2, name: 'sv', view: 'can_bo', column: 'ma_cb', from: 'cb_ma_cb' })
    g.lookups.push({ order: 3, name: 'sv2', view: 'students', column: 'student_id', from: 'sv_ma_cb' })
    g.imports = { unresolved }
    fn?.(g)
  })
  assert.deepEqual(codes(chain()), [])
  // `cb_x_bogus` points at the resolved lookup `cb_x`, so the unresolved `cb` does not excuse it
  const g = chain((x) => {
    x.lookups.splice(1, 2, { order: 2, name: 'cb_x', view: 'can_bo', column: 'ma_cb', from: 'initiator' },
      { order: 3, name: 'sv', view: 'students', column: 'student_id', from: 'cb_x_bogus' })
  })
  assert.deepEqual(codes(g), ['lookup-from'])
})

test('group-unknown messages name the block, never a bare code error', () => {
  const m = ruleFindings(cases['group-unknown'], ctx)[0].message
  assert.ok(!m.includes('"la"') && m.includes('không còn trong đơn vị này') && !m.includes('Mã nhóm'), m)
})

test('lookup-key-match: a value that can never equal the key column is an error, once', () => {
  const add = (l: Partial<CanvasLookup> & { name: string; view: string; from: string }, fn?: (g: CanvasGraph) => unknown) => copy((g) => { fn?.(g); g.lookups.push({ order: 2, column: 'ma_cb', ...l }) })
  const keyMatch = (g: CanvasGraph) => codes(g).filter((c) => c === 'lookup-key-match')
  const bad = (g: CanvasGraph) => { const f = ruleFindings(g, ctx).filter((x) => x.code === 'lookup-key-match'); assert.equal(f.length, 1); assert.equal(f[0].severity, 'error'); return f[0] }
  // a department column never matches an employee-id key
  const f = bad(add({ name: 'nv2', view: 'can_bo', from: 'cb_don_vi' }))
  assert.equal(f.var, 'nv2')
  assert.ok(f.message.includes('khác loại'), f.message)
  // an earlier unit column keys the unit-keyed ledger; the same source twice by it is fine
  assert.deepEqual(codes(add({ name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'cb_don_vi' })), [])
  // start fields: a number cannot key a text column; a field marked amount cannot key don_vi; one marked unit can
  const dm = (from: string) => ({ name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from })
  bad(add(dm('soTien')))
  const withField = (f: Partial<CanvasField> & { id: string; name: string }) => (g: CanvasGraph) => (node(g, 'start') as StartNode).props.fields.push({ required: true, type: 'string', ...f })
  bad(add(dm('mt'), withField({ id: 'mt', name: 'Tiền chữ', meaning: 'amount' })))
  assert.deepEqual(keyMatch(add(dm('dv'), withField({ id: 'dv', name: 'Đơn vị', meaning: 'unit' }))), [])
  assert.deepEqual(keyMatch(add(dm('tx'), withField({ id: 'tx', name: 'Mã' }))), [])
  // lookup-from and lookup-privacy already say it: no second finding
  assert.deepEqual(codes(add({ name: 'nv2', view: 'can_bo', from: 'nope' })), ['lookup-from'])
  assert.deepEqual(codes(add({ name: 'sv', view: 'students', column: 'student_id', from: 'title' })), ['lookup-privacy'])
})

test('lookup-duplicate: the same source by the same value twice warns', () => {
  const two = (from: string) => copy((g) => g.lookups.push({ order: 2, name: 'cb2', view: 'can_bo', column: 'ma_cb', from }))
  const f = ruleFindings(two('initiator'), ctx)
  assert.deepEqual(f.map((x) => x.code), ['lookup-duplicate'])
  assert.equal(f[0].severity, 'warning')
  assert.equal(f[0].var, 'cb2')
  assert.match(f[0].message, /^Nguồn ".+" đã được tra theo cùng giá trị ở trên: bỏ bớt một lần tra$/)
})

test('lookup-key-match offers "Tra theo người gửi" for a personal source only', async () => {
  const { withFix } = await import('../fixes.ts')
  const mk = (view: string, from: string) => copy((g) => g.lookups.push({ order: 2, name: 'x', view, column: view === 'can_bo' ? 'ma_cb' : 'don_vi', from }))
  const personal = mk('can_bo', 'cb_don_vi')
  const f = withFix(ruleFindings(personal, ctx).find((x) => x.code === 'lookup-key-match')!, personal, ctx)
  assert.equal(f.fix!.label, 'Tra theo người gửi')
  assert.equal(((f.fix!.ops[0] as Extract<CanvasFixOp, { op: 'setProcess' }>).value as CanvasLookup[]).find((l) => l.name === 'x')!.from, 'initiator')
  const shared = mk('dinh_muc_con_lai', 'soTien')
  const g = ruleFindings(shared, ctx).find((x) => x.code === 'lookup-key-match')!
  assert.equal(withFix(g, shared, ctx).fix, undefined)
})

test('lookup-key-match: a source with no columns does not crash the check', () => {
  const empty = { ...ctx, sources: { ...sources, vacant: { ca_nhan: false, cot: {} } } }
  const g = copy((x) => x.lookups.push({ order: 2, name: 'vc', view: 'vacant', column: 'x', from: 'title' }))
  assert.doesNotThrow(() => ruleFindings(g, empty))
  assert.ok(!codes(g, empty).includes('lookup-key-match'))
})

test('lookup-duplicate: a source traced by its own key read back from an earlier lookup of it is a warning only', () => {
  const g = copy((x) => x.lookups.push({ order: 2, name: 'cb2', view: 'can_bo', column: 'ma_cb', from: 'cb_ma_cb' }))
  const f = ruleFindings(g, ctx)
  assert.deepEqual(f.map((x) => [x.code, x.severity]), [['lookup-duplicate', 'warning']])
  assert.equal(f[0].var, 'cb2')
  assert.deepEqual(codes(copy((x) => x.lookups.push({ order: 2, name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'cb_don_vi' }))), [])
})

test('rule-table findings carry actual table key, row id and rule node when two tables both have row r1', () => {
  const g = copy((x) => {
    const t2: CanvasTable = {
      key: 'bangCap2', file: 'bang-cap-2', fileId: 'bangCap2', fileName: 'Bảng cấp 2', name: 'Bảng cấp 2', hit: 'FIRST', role: 'value',
      inputs: [{ var: 'soTien', type: 'number', label: '' }],
      outputs: [{ name: 'cap2', type: 'string', label: 'Cấp 2', values: [{ from: 'group', code: 'phong-a', label: 'Phòng A' }] }],
      rows: [{ id: 'r1', cells: ['bad syntax'], out: ['"da-xoa"'], note: '' }],
    }
    x.tables.push(t2)
    x.nodes.push({ id: 'rule2', kind: 'rule', name: 'Quy tắc 2', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { table: 'bangCap2' }, parts: {}, timer: null })
    x.tables[0].rows[0].cells = ['also bad']
    x.tables[0].rows[0].out = ['"a; b"']
  })
  const fs = ruleFindings(g, ctx)
  const cells = fs.filter((f) => f.code === 'table-cell')
  assert.equal(cells.length, 2)
  assert.deepEqual(cells.map((f) => ({ node: f.node, table: f.table, row: f.row })), [
    { node: 'rule1', table: 'mauThu_dieuKien', row: 'r1' },
    { node: 'rule2', table: 'bangCap2', row: 'r1' },
  ])
  const gone = fs.find((f) => f.code === 'cell-value-gone')!
  assert.equal(gone.node, 'rule2')
  assert.equal(gone.table, 'bangCap2')
  assert.equal(gone.row, 'r1')
  const unsafe = fs.find((f) => f.code === 'text-unsafe')!
  assert.equal(unsafe.node, 'rule1')
  assert.equal(unsafe.table, 'mauThu_dieuKien')
  assert.equal(unsafe.row, 'r1')
  // Table-level errors carry table key and node
  const rowSize = ruleFindings(cases['table-row-size'], ctx)[0]
  assert.equal(rowSize.node, 'rule1')
  assert.equal(rowSize.table, 'mauThu_dieuKien')
  assert.equal(rowSize.row, 'r1')
  const shapeErr = ruleFindings(cases['reasons-shape'], ctx)[0]
  assert.equal(shapeErr.node, 'rule1')
  assert.equal(shapeErr.table, 'mauThu_dieuKien')
  const hitErr = ruleFindings(cases['value-hit'], ctx)[0]
  assert.equal(hitErr.node, 'rule1')
  assert.equal(hitErr.table, 'mauThu_dieuKien')
})

test('field-meaning, ledger and screening-config findings carry exact draft locators (node, field, var)', () => {
  // Two fields sharing the exact same display name "Số tiền": field-meaning-amount & duplicate carry exact field ids
  const gDup = copy((x) => {
    const start = node(x, 'start') as StartNode
    start.props.fields.push(
      { id: 'st1', name: 'Số tiền', type: 'long', required: true, meaning: 'amount' },
      { id: 'st2', name: 'Số tiền', type: 'string', required: false, meaning: 'amount' },
    )
    start.props.fields.find((f) => f.id === 'title')!.meaning = 'unit'
  })
  const fs = ruleFindings(gDup, ctx)
  const dup = fs.find((f) => f.code === 'field-meaning-duplicate')!
  const amt = fs.find((f) => f.code === 'field-meaning-amount')!
  assert.deepEqual([dup.node, dup.field], ['start', 'st2'])
  assert.deepEqual([amt.node, amt.field], ['start', 'st2'])

  const [mType] = ruleFindings(cases['field-meaning-type'], ctx)
  assert.deepEqual([mType.node, mType.field], ['start', 'soTien'])

  const [lTpl] = ruleFindings(cases['ledger-template'], ctx)
  assert.equal(lTpl.node, 'issue1')
  const [lAmt] = ruleFindings(cases['ledger-amount'], ctx)
  assert.deepEqual([lAmt.node, lAmt.field], ['start', 'note'])
  const [lUnit] = ruleFindings(cases['ledger-unit'], ctx)
  assert.deepEqual([lUnit.node, lUnit.var], ['issue1', 'cb_ma_cb'])
  const [lBgd] = ruleFindings(cases['ledger-bgd'], ctx)
  assert.equal(lBgd.node, 'issue1')

  const [scField] = ruleFindings(cases['screening-config'], ctx)
  assert.deepEqual([scField.node, scField.field], ['screen1', 'zz'])
  const gScCtx = copy((x) => { x.screening = { criteria: ['x'], normal: [], fields: [], context: ['gone'], attachment: false } })
  const [scCtx] = ruleFindings(gScCtx, ctx)
  assert.deepEqual([scCtx.node, scCtx.var], ['screen1', 'gone'])
})

test('a field that finds a supplier may stay empty; one that keys any other source may not', () => {
  const vendors = { ...ctx, sources: { ...ctx.sources, ncc: { view: 'ncc', nhan: 'Nhà cung cấp', phong_ban: 'Phòng Mua hàng', ca_nhan: false, cot: { mst: { nhan: 'Mã số thuế', kieu: 'text', thu_tu: 1 } } } } } as CanvasCheckCtx
  const by = (view: string, column: string) => copy((g) => { (node(g, 'start') as StartNode).props.fields.push({ id: 'ma', name: 'Mã', type: 'string', required: false }); g.lookups.push({ order: 2, name: 'x', view, column, from: 'ma' }) })
  assert.deepEqual(codes(by('ncc', 'mst'), vendors).filter((c) => c.startsWith('lookup')), [])
  assert.deepEqual(codes(by('dinh_muc_con_lai', 'don_vi'), vendors).filter((c) => c.startsWith('lookup')), ['lookup-from'])
})
