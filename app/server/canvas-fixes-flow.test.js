// SPDX-License-Identifier: Apache-2.0
// Flow quick fixes: each applies with the browser's applyOps, keeps the shape and clears its finding; witness fixes act
// on the witness's edge; the branch split keeps every route.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyOps } from '../web/src/screens/canvas/ops.js'
import { checkGraph, checkGraphShape } from './canvas-check.js'
import { prepareGraph } from './canvas-model.js'
import { availableTemplates } from './templates.js'
import { SOURCES } from './test-sources.js'

const ROLES = ['ban-giam-doc', 'ctsv', 'giang-vien', 'nhan-vien', 'phong-a', 'phong-dao-tao', 'sinh-vien']
const ctx = { sources: SOURCES, templates: availableTemplates(), roles: ROLES, callerGroups: [], isNewKey: false }
const base = () => JSON.parse(readFileSync(new URL('./canvas-fixtures/minimal.json', import.meta.url), 'utf8'))
const made = (mutate) => { const g = base(); mutate(g); return prepareGraph(g, { sources: SOURCES }) }
const findings = (g, c = ctx) => checkGraph(prepareGraph(g, { sources: SOURCES }), c).findings
const node = (g, id) => g.nodes.find((n) => n.id === id)
const blank = (id, kind, props, x = 0) => ({ id, kind, name: id, position: { x, y: 300 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null })
const edge = (g, id, source, port, target) => g.edges.push({ id, source, port, target, label: '' })
const drop = (g, ...ids) => { g.edges = g.edges.filter((e) => !ids.includes(e.id)) }
const row = (id, ...when) => ({ id, when, reason: '' })
const cond = (v, op, value) => ({ var: v, op, value })

// Two ways into gw1, which reads a column of `cb`: through lookup1, and around it (the witness).
const lookupTwoPaths = (g) => {
  g.nodes.push(blank('gw0', 'branch', { rows: [row('r1', cond('title', '==', 'a'))], otherwise: true }))
  g.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('cb_chuc_vu', '==', 'x'))], otherwise: true }))
  drop(g, 'f1', 'f2')
  edge(g, 'fa', 'start', 'out', 'gw0'); edge(g, 'fb', 'gw0', 'r1', 'lookup1'); edge(g, 'fc', 'gw0', 'otherwise', 'gw1')
  edge(g, 'fd', 'lookup1', 'out', 'gw1'); edge(g, 'fe', 'gw1', 'r1', 'rule1'); edge(g, 'ff', 'gw1', 'otherwise', 'rule1')
}
// Two ways into issue1 after approval1: through chk1 (lookup2 -> reasons rule, fresh, first in edge order) and gw1.r1.
const recheckTwoPaths = (g) => {
  g.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('title', '==', 'a'))], otherwise: true }))
  g.nodes.push(blank('lookup2', 'lookup', {}), blank('chk1', 'rule', { table: 'mauThu_dieuKien' }))
  drop(g, 'f6')
  edge(g, 'fa', 'approval1', 'duyet', 'gw1'); edge(g, 'fb', 'gw1', 'r1', 'issue1'); edge(g, 'fc', 'gw1', 'otherwise', 'lookup2')
  edge(g, 'fd', 'lookup2', 'out', 'chk1'); edge(g, 'fe', 'chk1', 'out', 'issue1')
}
const compilable = (rows) => (g) => {
  g.nodes.push(blank('gw1', 'branch', { rows, otherwise: true }))
  drop(g, 'f6')
  edge(g, 'fa', 'approval1', 'duyet', 'gw1')
  const targets = ['issue1', 'end-rejected', 'end-approved', 'issue1']
  rows.forEach((r, i) => edge(g, `fr${i}`, 'gw1', r.id, targets[i]))
  edge(g, 'fo', 'gw1', 'otherwise', 'end-approved')
}
const splitRows = [row('r1', cond('decision', '==', 'duyet'), cond('soTien', '>', 5)), row('r2', cond('title', '==', 'a')),
  row('r3', cond('decision', '!=', 'tu-choi'), cond('title', '!=', 'b'), cond('soTien', '<=', 10))]

// [code, label, mutate, node the finding is at, first op expected (optional)]
const CASES = [
  ['undefined-var', 'Đặt mục thành bắt buộc', (g) => { g.lookups[0].from = 'note' }, 'lookup1'],
  ['undefined-var', 'Chèn bước Tra dữ liệu ở đây', lookupTwoPaths, 'gw1', { op: 'removeEdge', id: 'fc' }],
  ['undefined-var', 'Chèn bảng luật trước Sàng lọc', (g) => {
    g.nodes = g.nodes.filter((n) => n.id !== 'rule1'); drop(g, 'f2', 'f3'); edge(g, 'fa', 'lookup1', 'out', 'screen1')
  }, 'screen1', { op: 'removeEdge', id: 'fa' }],
  ['stale-screening', 'Chèn bước kiểm tra lại', (g) => {
    node(g, 'approval1').props.decisions = ['duyet', 'tu-choi', 'bo-sung']
    g.nodes.push(blank('revise1', 'revise', { fields: [] })); edge(g, 'fa', 'approval1', 'bo-sung', 'revise1'); edge(g, 'fb', 'revise1', 'out', 'approval1')
  }, 'approval1', { op: 'removeEdge', id: 'fb' }],
  ['issue-stale-note', 'Thêm ô ghi lý do duyệt ngoại lệ', (g) => {
    node(g, 'approval1').props.exceptionNote = false
    drop(g, 'f6', 'f7'); edge(g, 'fa', 'approval1', 'duyet', 'end-approved'); edge(g, 'fb', 'approval1', 'tu-choi', 'issue1')
  }, 'issue1', { op: 'setProps', id: 'approval1', path: 'props.exceptionNote', value: true }],
  ['no-recheck', 'Chèn bước kiểm tra lại', recheckTwoPaths, 'issue1', { op: 'removeEdge', id: 'fb' }],
  ['group-may-be-empty', 'Không tìm thấy → chuyển cho nhóm cố định', (g) => {
    Object.assign(node(g, 'approval1').props, { groups: null, groupFrom: 'cb_nhom_truong_don_vi' })
  }, 'approval1'],
  ['not-found-unhandled', 'Thêm luật: không tìm thấy → báo lý do', (g) => {
    Object.assign(g.tables[0], { inputs: [{ var: 'cb_chuc_vu', type: 'string', label: '' }], rows: [{ id: 'r1', cells: ['== "x"'], out: ['"Sai"'], note: '' }] })
  }, 'rule1', { op: 'setTable', key: 'mauThu_dieuKien', path: '' }],
  ['id-collision', 'Đổi mã bước thành "approval1"', (g) => {
    const a = node(g, 'approval1')
    a.id = 'cb'
    a.timer = { id: 'cbTimer', duration: 'PT1H', edge: 'ft' }
    for (const e of g.edges) { if (e.source === 'approval1') e.source = 'cb'; if (e.target === 'approval1') e.target = 'cb' }
    edge(g, 'ft', 'cb', 'timer', 'end-rejected')
    g.notes.push({ id: 'note1', text: 'x', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: 'cb', linkId: 'note1Link' })
  }, 'cb', { op: 'removeNode', id: 'cb' }],
  ['branch-not-compilable', 'Tách thành các rẽ nhánh nối tiếp', compilable(splitRows), 'gw1'],
]

CASES.forEach(([code, label, mutate, at, first], i) => {
  test(`flow fix ${i}: ${code} applies, stays well formed, clears the finding`, () => {
    const g = made(mutate)
    const f = checkGraph(g, ctx).findings.find((x) => x.code === code && x.node === at)
    assert.ok(f, `${code} not triggered at ${at}`)
    assert.ok(f.fix, `${code} has no fix`)
    assert.equal(f.fix.label, label)
    assert.equal(f.fix.id, `${code}:${f.node ?? ''}:${f.port ?? f.row ?? f.field ?? f.var ?? ''}`)
    if (first) assert.deepEqual(Object.fromEntries(Object.keys(first).map((k) => [k, f.fix.ops[0][k]])), first)
    const after = applyOps(g, f.fix.ops)
    assert.deepEqual(checkGraphShape(after), { ok: true, findings: [] })
    assert.ok(!findings(after).some((x) => x.code === code && x.node === f.node && x.row === f.row && x.var === f.var), `${code} still reported`)
  })
})

test('id-collision keeps the edge ids, the timer edge and the note link under the new id', () => {
  const g = made(CASES[8][2])
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'id-collision')
  const after = prepareGraph(applyOps(g, f.fix.ops), { sources: SOURCES })
  const n = node(after, 'approval1')
  assert.deepEqual(n.timer, { id: 'cbTimer', duration: 'PT1H', edge: 'ft' })
  assert.deepEqual(n.parts, { gateway: 'approval1Gw', doneFlow: 'approval1Done' })
  assert.deepEqual(after.edges.filter((e) => e.source === 'approval1' || e.target === 'approval1').map((e) => e.id).sort(), ['f4', 'f5', 'f6', 'f7', 'f9', 'ft'])
  assert.deepEqual(after.notes[0], { ...g.notes[0], attachedTo: 'approval1' })
})

test('group-may-be-empty routes not-found to a fixed group, the rest to A; no ban-giam-doc role leaves groups null', () => {
  const g = made(CASES[6][2])
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'group-may-be-empty')
  const after = applyOps(g, f.fix.ops)
  const a2 = after.nodes.find((n) => n.name === 'Phòng A duyệt (không tìm thấy)')
  const b = after.nodes.find((n) => n.kind === 'branch')
  assert.deepEqual(a2.props, { groups: ['ban-giam-doc'], groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: true })
  assert.deepEqual(b.props.rows, [{ id: 'r1', when: [{ var: 'cb_found', op: '==', value: false }], reason: '' }])
  const to = (s, p) => after.edges.find((e) => e.source === s && e.port === p)?.target
  assert.equal(to(b.id, 'r1'), a2.id)
  assert.equal(to(b.id, 'otherwise'), 'approval1')
  assert.deepEqual([to(a2.id, 'duyet'), to(a2.id, 'tu-choi')], ['issue1', 'end-rejected'])
  assert.deepEqual(after.edges.filter((e) => e.target === 'approval1').map((e) => e.source), [b.id])
  assert.deepEqual(['f4', 'f5', 'f9'].map((id) => after.edges.find((e) => e.id === id).target), [b.id, b.id, b.id])
  const other = checkGraph(g, { ...ctx, roles: ['phong-a'] }).findings.find((x) => x.code === 'group-may-be-empty')
  assert.equal(other.fix.ops[1].node.props.groups, null)
})

test('not-found-unhandled appends the input, a "-" cell to old rows and the not-found row', () => {
  const g = made(CASES[7][2])
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'not-found-unhandled')
  const t = f.fix.ops[0].value
  assert.deepEqual(t.inputs.at(-1), { var: 'cb_found', type: 'boolean', label: '' })
  assert.deepEqual(t.rows, [
    { id: 'r1', cells: ['== "x"', '-'], out: ['"Sai"'], note: '' },
    { id: 'r2', cells: ['-', '== false'], out: ['"Không tìm thấy dữ liệu Hồ sơ cán bộ"'], note: '' },
  ])
})

test('branch-not-compilable gives no fix with a reason, a ref, a decimal or no otherwise', () => {
  const bad = [
    [{ ...splitRows[0], reason: 'x' }, splitRows[1]],
    [row('r1', cond('decision', '==', 'duyet'), { var: 'soTien', op: '>', ref: 'soTien' })],
    [row('r1', cond('decision', '==', 'duyet'), cond('soTien', '>', 1.5))],
  ]
  for (const rows of bad) {
    const fs = checkGraph(made(compilable(rows)), ctx).findings.filter((x) => x.code === 'branch-not-compilable')
    assert.ok(fs.length && fs.every((x) => !x.fix), JSON.stringify(rows))
  }
  const g = made((x) => { compilable(splitRows)(x); node(x, 'gw1').props.otherwise = false; drop(x, 'fo') })
  assert.ok(checkGraph(g, ctx).findings.filter((x) => x.code === 'branch-not-compilable').every((x) => !x.fix))
})

// Walk from `from` through branch blocks with plain values; returns the first non-branch block reached.
const OPS = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b }
function reach(g, from, env) {
  for (let id = from, steps = 0; steps < 50; steps++) {
    const n = node(g, id)
    if (n.kind !== 'branch') return id
    const hit = n.props.rows.find((r) => r.when.every((c) => OPS[c.op](env[c.var], c.value)))
    id = g.edges.find((e) => e.source === id && e.port === (hit ? hit.id : 'otherwise')).target
  }
  throw new Error('loop')
}

test('the branch split reaches the same block as before for every combination of values', () => {
  const g = made(compilable(splitRows))
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'branch-not-compilable')
  const after = applyOps(g, f.fix.ops)
  assert.ok(after.nodes.filter((n) => n.kind === 'branch').every((n) => n.props.rows.length === 1 && n.props.rows[0].when.length === 1))
  assert.equal(new Set(after.nodes.map((n) => n.name)).size, after.nodes.length)
  const domain = {}
  for (const c of splitRows.flatMap((r) => r.when)) {
    const d = (domain[c.var] ??= new Set())
    d.add(c.value)
    if (typeof c.value === 'number') { d.add(c.value + 1); d.add(c.value - 1) } else d.add('ngoai')
  }
  let envs = [{}]
  for (const [v, vals] of Object.entries(domain)) envs = envs.flatMap((e) => [...vals].map((x) => ({ ...e, [v]: x })))
  assert.ok(envs.length >= 30)
  for (const env of envs) assert.equal(reach(after, 'gw1', env), reach(g, 'gw1', env), JSON.stringify(env))
})

test('the lookup fix places one Lookup on the witness edge and keeps its id on the first hop', () => {
  const g = made(lookupTwoPaths)
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'undefined-var' && x.node === 'gw1')
  assert.deepEqual(f.path.slice(-2), ['gw0', 'gw1'])
  const added = f.fix.ops.filter((o) => o.op === 'addNode').map((o) => o.node.kind)
  assert.deepEqual(added, ['lookup'])
  assert.deepEqual(f.fix.ops[2].edge, { id: 'fc', source: 'gw0', port: 'otherwise', target: f.fix.ops[1].node.id, label: '' })
})

test('no-recheck inserts Lookup then Rule on the reasons table', () => {
  const g = made(recheckTwoPaths)
  const kinds = (x) => checkGraph(x, ctx).findings.find((y) => y.code === 'no-recheck').fix.ops.filter((o) => o.op === 'addNode').map((o) => [o.node.kind, o.node.props.table])
  assert.deepEqual(kinds(g), [['lookup', undefined], ['rule', 'mauThu_dieuKien']])
})
