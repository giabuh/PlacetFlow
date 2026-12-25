// SPDX-License-Identifier: Apache-2.0
// Flow quick fixes: each applies with the browser's applyOps, keeps the shape and clears its finding; witness fixes act
// on the witness's edge; the branch split keeps every route.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { applyOps } from '../../../web/src/features/canvas/model/ops.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { prepareGraph } from '../model.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { withFix } from '../fixes.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { ApprovalNode, BranchNode, CanvasBranchRow, CanvasCheckCtx, CanvasCondition, CanvasFinding, CanvasFixOp, CanvasGraph, CanvasNode, CanvasOp, CanvasTable, NodeKind, RuleNode } from '../types.ts'

const ROLES = ['ban-giam-doc', 'ctsv', 'giang-vien', 'nhan-vien', 'phong-a', 'phong-dao-tao', 'sinh-vien']
const ctx: CanvasCheckCtx = { sources: SOURCES, templates: availableTemplates(), roles: ROLES, callerGroups: [], isNewKey: false }
const base = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const made = (mutate: (g: CanvasGraph) => void) => { const g = base(); mutate(g); return prepareGraph(g, { sources: SOURCES }) }
const findings = (g: CanvasGraph, c: CanvasCheckCtx = ctx) => checkGraph(prepareGraph(g, { sources: SOURCES }), c).findings
const node = (g: CanvasGraph, id: string): CanvasNode => g.nodes.find((n) => n.id === id)!
const blank = (id: string, kind: NodeKind, props: Record<string, unknown>, x = 0): CanvasNode => ({ id, kind, name: id, position: { x, y: 300 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null } as CanvasNode)
const edge = (g: CanvasGraph, id: string, source: string, port: string, target: string) => g.edges.push({ id, source, port, target, label: '' })
const drop = (g: CanvasGraph, ...ids: string[]) => { g.edges = g.edges.filter((e) => !ids.includes(e.id)) }
const row = (id: string, ...when: CanvasCondition[]): CanvasBranchRow => ({ id, when, reason: '' })
const cond = (v: string, op: CanvasOp, value: string | number | boolean): CanvasCondition => ({ var: v, op, value })

// Two ways into gw1, which reads a column of `cb`: through lookup1, and around it (the witness).
const lookupTwoPaths = (g: CanvasGraph) => {
  g.nodes.push(blank('gw0', 'branch', { rows: [row('r1', cond('title', '==', 'a'))], otherwise: true }))
  g.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('cb_chuc_vu', '==', 'x'))], otherwise: true }))
  drop(g, 'f1', 'f2')
  edge(g, 'fa', 'start', 'out', 'gw0'); edge(g, 'fb', 'gw0', 'r1', 'lookup1'); edge(g, 'fc', 'gw0', 'otherwise', 'gw1')
  edge(g, 'fd', 'lookup1', 'out', 'gw1'); edge(g, 'fe', 'gw1', 'r1', 'rule1'); edge(g, 'ff', 'gw1', 'otherwise', 'rule1')
}
// Two ways into issue1 after approval1: through chk1 (lookup2 -> reasons rule, fresh, first in edge order) and gw1.r1.
const recheckTwoPaths = (g: CanvasGraph) => {
  g.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('title', '==', 'a'))], otherwise: true }))
  g.nodes.push(blank('lookup2', 'lookup', {}), blank('chk1', 'rule', { table: 'mauThu_dieuKien' }))
  drop(g, 'f6')
  edge(g, 'fa', 'approval1', 'duyet', 'gw1'); edge(g, 'fb', 'gw1', 'r1', 'issue1'); edge(g, 'fc', 'gw1', 'otherwise', 'lookup2')
  edge(g, 'fd', 'lookup2', 'out', 'chk1'); edge(g, 'fe', 'chk1', 'out', 'issue1')
}
const compilable = (rows: CanvasBranchRow[]) => (g: CanvasGraph) => {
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
const CASES: [string, string, (g: CanvasGraph) => void, string, Record<string, unknown>?][] = [
  ['undefined-var', 'Đặt mục thành bắt buộc', (g) => {
    g.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('note', '==', 'a'))], otherwise: true }))
    drop(g, 'f1'); edge(g, 'fa', 'start', 'out', 'gw1'); edge(g, 'fb', 'gw1', 'r1', 'lookup1'); edge(g, 'fc', 'gw1', 'otherwise', 'lookup1')
  }, 'gw1'],
  ['undefined-var', 'Chèn bước Tra dữ liệu ở đây', lookupTwoPaths, 'gw1', { op: 'removeEdge', id: 'fc' }],
  ['undefined-var', 'Thêm bước quy tắc trước bước nhận xét', (g) => {
    g.nodes = g.nodes.filter((n) => n.id !== 'rule1'); drop(g, 'f2', 'f3'); edge(g, 'fa', 'lookup1', 'out', 'screen1')
  }, 'screen1', { op: 'removeEdge', id: 'fa' }],
  ['stale-screening', 'Chèn bước kiểm tra lại', (g) => {
    (node(g, 'approval1') as ApprovalNode).props.decisions = ['duyet', 'tu-choi', 'bo-sung']
    g.nodes.push(blank('revise1', 'revise', { fields: [] })); edge(g, 'fa', 'approval1', 'bo-sung', 'revise1'); edge(g, 'fb', 'revise1', 'out', 'approval1')
  }, 'approval1', { op: 'removeEdge', id: 'fb' }],
  ['issue-stale-note', 'Thêm ô ghi lý do duyệt ngoại lệ', (g) => {
    (node(g, 'approval1') as ApprovalNode).props.exceptionNote = false
    drop(g, 'f6', 'f7'); edge(g, 'fa', 'approval1', 'duyet', 'end-approved'); edge(g, 'fb', 'approval1', 'tu-choi', 'issue1')
  }, 'issue1', { op: 'setProps', id: 'approval1', path: 'props.exceptionNote', value: true }],
  ['no-recheck', 'Chèn bước kiểm tra lại', recheckTwoPaths, 'issue1', { op: 'removeEdge', id: 'fb' }],
  ['group-may-be-empty', 'Ban Giám đốc duyệt thay', (g) => {
    Object.assign(node(g, 'approval1').props, { groups: null, groupFrom: 'cb_nhom_truong_don_vi' })
  }, 'approval1'],
  ['not-found-unhandled', 'Thêm quy tắc báo khi không tìm thấy', (g) => {
    Object.assign(g.tables[0], { inputs: [{ var: 'cb_chuc_vu', type: 'string', label: '' }], rows: [{ id: 'r1', cells: ['== "x"'], out: ['"Sai"'], note: '' }] })
  }, 'rule1', { op: 'setTable', key: 'mauThu_dieuKien', path: '' }],
  ['id-collision', 'Đổi mã nội bộ của bước "Phòng A duyệt"', (g) => {
    const a = node(g, 'approval1')
    a.id = 'cb'
    a.timer = { id: 'cbTimer', duration: 'PT1H', edge: 'ft' }
    for (const e of g.edges) { if (e.source === 'approval1') e.source = 'cb'; if (e.target === 'approval1') e.target = 'cb' }
    edge(g, 'ft', 'cb', 'timer', 'end-rejected')
    g.notes.push({ id: 'note1', text: 'x', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: 'cb', linkId: 'note1Link' })
  }, 'cb', { op: 'removeNode', id: 'cb' }],
  ['branch-not-compilable', 'Tách thành các bước chia trường hợp nối tiếp', compilable(splitRows), 'gw1'],
  ['stale-check', 'Chèn bước kiểm tra lại', (g) => {
    (node(g, 'approval1') as ApprovalNode).props.decisions = ['duyet', 'tu-choi', 'bo-sung']
    g.nodes = g.nodes.filter((n) => n.id !== 'screen1'); g.edges = g.edges.filter((e) => e.source !== 'screen1' && e.target !== 'screen1'); edge(g, 'fc', 'rule1', 'out', 'approval1')
    g.nodes.push(blank('revise1', 'revise', { fields: [] })); edge(g, 'fa', 'approval1', 'bo-sung', 'revise1'); edge(g, 'fb', 'revise1', 'out', 'approval1')
  }, 'approval1', { op: 'removeEdge', id: 'fb' }],
]

CASES.forEach(([code, label, mutate, at, first], i) => {
  test(`flow fix ${i}: ${code} applies, stays well formed, clears the finding`, () => {
    const g = made(mutate)
    const f = checkGraph(g, ctx).findings.find((x) => x.code === code && x.node === at)
    assert.ok(f, `${code} not triggered at ${at}`)
    assert.ok(f.fix, `${code} has no fix`)
    assert.equal(f.fix.label, label)
    assert.equal(f.fix.id, `${code}:${f.node ?? ''}:${f.port ?? f.row ?? f.field ?? f.var ?? ''}`)
    if (first) assert.deepEqual(Object.fromEntries(Object.keys(first).map((k) => [k, (f.fix!.ops[0] as Record<string, unknown>)[k]])), first)
    const after = applyOps(g, f.fix.ops)
    assert.deepEqual(checkGraphShape(after), { ok: true, findings: [] })
    const again = findings(after)
    assert.ok(!again.some((x) => x.code === code && x.node === f.node && x.row === f.row && x.var === f.var), `${code} still reported`)
    const key = (x: CanvasFinding) => `${x.code}@${x.node}:${x.row ?? ''}:${x.var ?? ''}`
    const old = new Set(checkGraph(g, ctx).findings.filter((x) => x.severity === 'error').map(key))
    assert.deepEqual(again.filter((x) => x.severity === 'error' && !old.has(key(x))).map(key), [], 'the fix adds an error')
  })
})

test('id-collision keeps the edge ids, the timer edge and the note link under the new id', () => {
  const g = made(CASES[8][2])
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'id-collision')!
  const after = prepareGraph(applyOps(g, f.fix!.ops), { sources: SOURCES })
  const n = node(after, 'approval1')
  assert.deepEqual(n.timer, { id: 'cbTimer', duration: 'PT1H', edge: 'ft' })
  assert.deepEqual(n.parts, { gateway: 'approval1Gw', doneFlow: 'approval1Done' })
  assert.deepEqual(after.edges.filter((e) => e.source === 'approval1' || e.target === 'approval1').map((e) => e.id).sort(), ['f4', 'f5', 'f6', 'f7', 'f9', 'ft'])
  assert.deepEqual(after.notes[0], { ...g.notes[0], attachedTo: 'approval1' })
})

test('group-may-be-empty routes not-found to a fixed group, the rest to A; no ban-giam-doc role leaves groups null', () => {
  const g = made(CASES[6][2])
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'group-may-be-empty')!
  const after = applyOps(g, f.fix!.ops) as CanvasGraph
  const a2 = after.nodes.find((n) => n.name === 'Ban Giám đốc duyệt thay') as ApprovalNode
  const b = after.nodes.find((n) => n.kind === 'branch') as BranchNode
  assert.deepEqual(a2.props, { groups: ['ban-giam-doc'], groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: true, confirm: null })
  assert.deepEqual(b.props.rows, [{ id: 'r1', when: [{ var: 'cb_found', op: '==', value: false }], reason: '' }])
  const to = (s: string, p: string) => after.edges.find((e) => e.source === s && e.port === p)?.target
  assert.equal(to(b.id, 'r1'), a2.id)
  assert.equal(to(b.id, 'otherwise'), 'approval1')
  assert.deepEqual([to(a2.id, 'duyet'), to(a2.id, 'tu-choi')], ['issue1', 'end-rejected'])
  assert.deepEqual(after.edges.filter((e) => e.target === 'approval1').map((e) => e.source), [b.id])
  assert.deepEqual(['f4', 'f5', 'f9'].map((id) => after.edges.find((e) => e.id === id)!.target), [b.id, b.id, b.id])
  const other = checkGraph(g, { ...ctx, roles: ['phong-a'] }).findings.find((x) => x.code === 'group-may-be-empty')!
  assert.equal(((other.fix!.ops[1] as Extract<CanvasFixOp, { op: 'addNode' }>).node as ApprovalNode).props.groups, null)
})

test('not-found-unhandled appends the input, a "-" cell to old rows and the not-found row', () => {
  const g = made(CASES[7][2])
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'not-found-unhandled')!
  const t = (f.fix!.ops[0] as Extract<CanvasFixOp, { op: 'setTable' }>).value as CanvasTable
  assert.deepEqual(t.inputs.at(-1), { var: 'cb_found', type: 'boolean', label: '' })
  assert.deepEqual(t.rows, [
    { id: 'r1', cells: ['== "x"', '-'], out: ['"Sai"'], note: '' },
    { id: 'r2', cells: ['-', '== false'], out: ['"Không tìm thấy dữ liệu Hồ sơ cán bộ"'], note: '' },
  ])
})

test('branch-not-compilable gives no fix with a reason, a ref, a decimal or no otherwise', () => {
  const bad: CanvasBranchRow[][] = [
    [{ ...splitRows[0], reason: 'x' }, splitRows[1]],
    [row('r1', cond('decision', '==', 'duyet'), { var: 'soTien', op: '>', ref: 'soTien' })],
    [row('r1', cond('decision', '==', 'duyet'), cond('soTien', '>', 1.5))],
  ]
  for (const rows of bad) {
    const fs = checkGraph(made(compilable(rows)), ctx).findings.filter((x) => x.code === 'branch-not-compilable')
    assert.ok(fs.length && fs.every((x) => !x.fix), JSON.stringify(rows))
  }
  const g = made((x) => { compilable(splitRows)(x); (node(x, 'gw1') as BranchNode).props.otherwise = false; drop(x, 'fo') })
  assert.ok(checkGraph(g, ctx).findings.filter((x) => x.code === 'branch-not-compilable').every((x) => !x.fix))
})

// Walk from `from` through branch blocks with plain values; returns the first non-branch block reached.
const OPS: Record<CanvasOp, (a: unknown, b: unknown) => boolean> = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => (a as number) < (b as number), '>': (a, b) => (a as number) > (b as number), '<=': (a, b) => (a as number) <= (b as number), '>=': (a, b) => (a as number) >= (b as number) }
function reach(g: CanvasGraph, from: string, env: Record<string, unknown>) {
  for (let id = from, steps = 0; steps < 50; steps++) {
    const n = node(g, id)
    if (n.kind !== 'branch') return id
    const hit = n.props.rows.find((r) => r.when.every((c) => OPS[c.op](env[c.var], c.value)))
    id = g.edges.find((e) => e.source === id && e.port === (hit ? hit.id : 'otherwise'))!.target
  }
  throw new Error('loop')
}

test('the branch split reaches the same block as before for every combination of values', () => {
  const g = made(compilable(splitRows))
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'branch-not-compilable')!
  const after = applyOps(g, f.fix!.ops) as CanvasGraph
  assert.ok(after.nodes.filter((n): n is BranchNode => n.kind === 'branch').every((n) => n.props.rows.length === 1 && n.props.rows[0].when.length === 1))
  assert.equal(new Set(after.nodes.map((n) => n.name)).size, after.nodes.length)
  const fresh = after.nodes.filter((n) => n.kind === 'branch' && n.id !== 'gw1').map((n) => n.name)
  assert.deepEqual(fresh, fresh.map((_, k) => `gw1 (${k + 2})`))
  const domain: Record<string, Set<unknown>> = {}
  for (const c of splitRows.flatMap((r) => r.when)) {
    const d = (domain[c.var] ??= new Set())
    d.add(c.value)
    if (typeof c.value === 'number') { d.add(c.value + 1); d.add(c.value - 1) } else d.add('ngoai')
  }
  let envs: Record<string, unknown>[] = [{}]
  for (const [v, vals] of Object.entries(domain)) envs = envs.flatMap((e) => [...vals].map((x) => ({ ...e, [v]: x })))
  assert.ok(envs.length >= 30)
  for (const env of envs) assert.equal(reach(after, 'gw1', env), reach(g, 'gw1', env), JSON.stringify(env))
})

test('the lookup fix places one Lookup on the witness edge and keeps its id on the first hop', () => {
  const g = made(lookupTwoPaths)
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'undefined-var' && x.node === 'gw1')!
  assert.deepEqual(f.path!.slice(-2), ['gw0', 'gw1'])
  const added = f.fix!.ops.filter((o): o is Extract<CanvasFixOp, { op: 'addNode' }> => o.op === 'addNode').map((o) => o.node.kind)
  assert.deepEqual(added, ['lookup'])
  assert.deepEqual((f.fix!.ops[2] as Extract<CanvasFixOp, { op: 'addEdge' }>).edge, { id: 'fc', source: 'gw0', port: 'otherwise', target: (f.fix!.ops[1] as Extract<CanvasFixOp, { op: 'addNode' }>).node.id, label: '' })
})

test('no-recheck inserts Lookup then Rule on the reasons table', () => {
  const g = made(recheckTwoPaths)
  const kinds = (x: CanvasGraph) => checkGraph(x, ctx).findings.find((y) => y.code === 'no-recheck')!.fix!.ops.filter((o): o is Extract<CanvasFixOp, { op: 'addNode' }> => o.op === 'addNode').map((o) => [o.node.kind, (o.node as RuleNode).props.table])
  assert.deepEqual(kinds(g), [['lookup', undefined], ['rule', 'mauThu_dieuKien']])
})

const fixOf = (g: CanvasGraph, code: string, at?: string) => checkGraph(g, ctx).findings.find((x) => x.code === code && (at === undefined || x.node === at))

test('not-found-unhandled: no fix when a reasons Rule runs before the Lookup', () => {
  const g = made((x) => {
    Object.assign(x.tables[0], { inputs: [{ var: 'title', type: 'string', label: '' }], rows: [{ id: 'r1', cells: ['== "x"'], out: ['"Sai"'], note: '' }] })
    x.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('cb_chuc_vu', '==', 'x'))], otherwise: true }))
    drop(x, 'f1', 'f2', 'f3')
    edge(x, 'fa', 'start', 'out', 'rule1'); edge(x, 'fb', 'rule1', 'out', 'lookup1'); edge(x, 'fc', 'lookup1', 'out', 'gw1')
    edge(x, 'fd', 'gw1', 'r1', 'screen1'); edge(x, 'fe', 'gw1', 'otherwise', 'screen1')
  })
  const f = fixOf(g, 'not-found-unhandled', 'gw1')
  assert.ok(f, 'not triggered')
  assert.equal(f.fix, undefined)
})

test('stale-screening: no fix when a reasons table exists but no reasons Rule leads to the Screening', () => {
  const g = made((x) => {
    CASES[3][2](x)
    x.nodes = x.nodes.filter((n) => n.id !== 'rule1'); drop(x, 'f2', 'f3'); edge(x, 'fz', 'lookup1', 'out', 'screen1')
  })
  const f = fixOf(g, 'stale-screening', 'approval1')
  assert.ok(f, 'not triggered')
  assert.equal(f.fix, undefined)
})

test('stale-screening: two Revise blocks, only the stale one is looped back', () => {
  const g = made((x) => {
    CASES[3][2](x)
    x.nodes.push(blank('revise2', 'revise', { fields: [] }))
    x.edges.find((e) => e.id === 'f9')!.target = 'revise2'; edge(x, 'fc', 'revise2', 'out', 'lookup1')
  })
  const f = fixOf(g, 'stale-screening', 'approval1')!
  assert.deepEqual(f.path!.slice(0, 1), ['revise1'])
  assert.deepEqual(f.fix!.ops, [{ op: 'removeEdge', id: 'fb' }, { op: 'addEdge', edge: { id: 'fb', source: 'revise1', port: 'out', target: 'lookup1', label: '' } }])
  assert.ok(!findings(applyOps(g, f.fix!.ops)).some((x) => x.code === 'stale-screening'))
})

test('undefined-var (reasons table): the Rule goes on the witness edge, not the one through rule1', () => {
  const g = made((x) => {
    x.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('title', '==', 'a'))], otherwise: true }))
    drop(x, 'f2'); edge(x, 'fa', 'lookup1', 'out', 'gw1'); edge(x, 'fb', 'gw1', 'r1', 'rule1'); edge(x, 'fc', 'gw1', 'otherwise', 'screen1')
  })
  const f = fixOf(g, 'undefined-var', 'screen1')!
  assert.equal(f.fix!.label, 'Thêm bước quy tắc trước bước nhận xét')
  assert.deepEqual(f.fix!.ops[0], { op: 'removeEdge', id: 'fc' })
  assert.ok(!findings(applyOps(g, f.fix!.ops)).some((x) => x.code === 'undefined-var' && x.node === 'screen1'))
})

test('id-collision: no fix when an unresolved import points at the block', () => {
  const g = made((x) => {
    CASES[8][2](x)
    x.imports = { unresolved: [{ id: 'u1', kind: 'group', value: 'x', lookup: null, uses: [{ node: 'cb', path: 'props.groups' }], mappedTo: null }] }
  })
  const f = fixOf(g, 'id-collision', 'cb')
  assert.ok(f, 'not triggered')
  assert.equal(f.fix, undefined)
})

test('id-collision on the start block renames it like any other', () => {
  const g = made((x) => { x.lookups[0].name = 'start' ; x.tables[0].inputs[0].var = 'start_found' })
  const f = withFix({ severity: 'error', code: 'id-collision', message: '', node: 'start' }, g, ctx)
  assert.equal(f.fix!.label, 'Đổi mã nội bộ của bước "Bắt đầu"')
  const after = applyOps(g, f.fix!.ops) as CanvasGraph
  assert.deepEqual(checkGraphShape(after), { ok: true, findings: [] })
  assert.deepEqual(after.edges.find((e) => e.id === 'f1'), { id: 'f1', source: 'start1', port: 'out', target: 'lookup1', label: '' })
})

test('no-recheck inserts on every stale edge into the Issue', () => {
  const g = made((x) => {
    x.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('title', '==', 'a'))], otherwise: true }))
    drop(x, 'f6'); edge(x, 'fa', 'approval1', 'duyet', 'gw1'); edge(x, 'fb', 'gw1', 'r1', 'issue1'); edge(x, 'fc', 'gw1', 'otherwise', 'issue1')
  })
  const f = fixOf(g, 'no-recheck', 'issue1')!
  assert.deepEqual(f.fix!.ops.filter((o): o is Extract<CanvasFixOp, { op: 'removeEdge' }> => o.op === 'removeEdge').map((o) => o.id), ['fb', 'fc'])
  assert.deepEqual(f.fix!.ops.filter((o): o is Extract<CanvasFixOp, { op: 'addNode' }> => o.op === 'addNode').map((o) => o.node.kind), ['lookup', 'rule', 'lookup', 'rule'])
  const after = applyOps(g, f.fix!.ops)
  assert.deepEqual(checkGraphShape(after), { ok: true, findings: [] })
  assert.ok(!findings(after).some((x) => x.code === 'no-recheck'))
})

test('making the field a lookup reads by required swaps lookup-from for the lookup-privacy it hid', () => {
  const g = made((x) => { x.lookups[0].from = 'note' })
  const codes = (gr: CanvasGraph) => checkGraph(gr, ctx).findings.map((f) => f.code).sort()
  const before = codes(g)
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'undefined-var' && x.var === 'note')!
  assert.equal(f.fix!.label, 'Đặt mục thành bắt buộc')
  const after = checkGraph(applyOps(g, f.fix!.ops), ctx)
  const expected = [...before.filter((c) => c !== 'undefined-var' && c !== 'lookup-from'), 'lookup-privacy'].sort()
  assert.deepEqual(after.findings.map((x) => x.code).sort(), expected)
  assert.equal(after.findings.find((x) => x.code === 'lookup-privacy')!.fix!.label, 'Tra theo người gửi')
})

test('the step group-may-be-empty adds reads no more than the step it stands in for', () => {
  const g = made(CASES[6][2])
  ;(node(g, 'approval1').props as { reads?: string[] }).reads = ['title']
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'group-may-be-empty')!
  const after = applyOps(g, f.fix!.ops) as CanvasGraph
  assert.deepEqual((after.nodes.find((n) => n.name === 'Ban Giám đốc duyệt thay') as ApprovalNode).props.reads, ['title'])
})

const headless = (mutate: (g: CanvasGraph) => void = () => {}) => {
  const g = made((x) => { Object.assign(node(x, 'approval1').props, { groups: null, groupFrom: 'cb_nhom_truong_don_vi' }); mutate(x) })
  const fix = checkGraph(g, ctx).findings.find((x) => x.code === 'group-may-be-empty' && x.node === 'approval1')!.fix!
  const after = applyOps(g, fix.ops) as CanvasGraph
  const to = (s: string, p: string) => after.edges.find((e) => e.source === s && e.port === p)?.target
  return { g, fix, after, to, standIn: after.nodes.find((n) => n.name === 'Ban Giám đốc duyệt thay') as ApprovalNode, before: new Set(checkGraph(g, ctx).findings.filter((x) => x.severity === 'error').map((x) => x.code)) }
}
const directors = (id: string, more: Partial<ApprovalNode['props']> = {}) => blank(id, 'approval', { groups: ['ban-giam-doc'], groupFrom: null, decisions: ['duyet', 'tu-choi'], exceptionNote: true, confirm: null, ...more })

test('the offer to stand in says who, for whom and what is added; the split is called after its question', () => {
  const { fix, after } = headless()
  assert.equal(fix.note, 'Khi người gửi chưa thuộc đơn vị nào, Ban Giám đốc duyệt thay. Các hồ sơ khác vẫn qua bước “Phòng A duyệt”. Sẽ thêm 2 bước: “Người gửi đã thuộc đơn vị nào chưa?”, “Ban Giám đốc duyệt thay”.')
  assert.ok(after.nodes.some((n) => n.kind === 'branch' && n.name === 'Người gửi đã thuộc đơn vị nào chưa?'))
})

test('who stood in is not asked again: a later approval of the same group is passed by, a split that then changes nothing too', () => {
  const { to, standIn, fix, after, before } = headless((g) => {
    g.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('soTien', '>', 5))], otherwise: true }), directors('bgd', { confirm: 'passkey' }))
    drop(g, 'f6')
    edge(g, 'fa', 'approval1', 'duyet', 'gw1'); edge(g, 'fb', 'gw1', 'r1', 'bgd'); edge(g, 'fc', 'gw1', 'otherwise', 'issue1')
    edge(g, 'fd', 'bgd', 'duyet', 'issue1'); edge(g, 'fe', 'bgd', 'tu-choi', 'end-rejected')
  })
  assert.equal(to(standIn.id, 'duyet'), 'issue1')
  assert.equal(to('approval1', 'duyet'), 'gw1', 'everybody else goes the way they went')
  assert.equal(standIn.props.confirm, 'passkey', 'the stricter confirmation of the step passed by is kept')
  assert.match(fix.note!, /Đã duyệt thay thì không phải duyệt lại ở “bgd”\.$/)
  assert.deepEqual(findings(after).filter((x) => x.severity === 'error' && !before.has(x.code)), [])
})

test('a split whose cases still differ is copied for who stood in, so a case coming another way keeps its approval', () => {
  const { to, standIn, after, before } = headless((g) => {
    g.nodes.push(blank('gw1', 'branch', { rows: [row('r1', cond('soTien', '>', 5))], otherwise: true }), directors('bgd'))
    drop(g, 'f6')
    edge(g, 'fa', 'approval1', 'duyet', 'gw1'); edge(g, 'fb', 'gw1', 'r1', 'bgd'); edge(g, 'fc', 'gw1', 'otherwise', 'end-approved')
    edge(g, 'fd', 'bgd', 'duyet', 'issue1'); edge(g, 'fe', 'bgd', 'tu-choi', 'end-rejected')
  })
  const copy = to(standIn.id, 'duyet')!
  assert.notEqual(copy, 'gw1')
  assert.deepEqual([to(copy, 'r1'), to(copy, 'otherwise')], ['issue1', 'end-approved'])
  assert.deepEqual([to('gw1', 'r1'), to('gw1', 'otherwise')], ['bgd', 'end-approved'])
  assert.deepEqual(checkGraphShape(after), { ok: true, findings: [] })
  assert.deepEqual(findings(after).filter((x) => x.severity === 'error' && !before.has(x.code)), [])
})

test('a later approval that reads more than the stand-in did is not passed by', () => {
  const { to, standIn } = headless((g) => {
    ;(node(g, 'approval1').props as { reads?: string[] }).reads = ['title']
    g.nodes.push(directors('bgd'))
    drop(g, 'f6')
    edge(g, 'fa', 'approval1', 'duyet', 'bgd'); edge(g, 'fb', 'bgd', 'duyet', 'issue1'); edge(g, 'fc', 'bgd', 'tu-choi', 'end-rejected')
  })
  assert.equal(to(standIn.id, 'duyet'), 'bgd')
})
