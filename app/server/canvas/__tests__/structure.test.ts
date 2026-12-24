// SPDX-License-Identifier: Apache-2.0
// Tests for the graph-structure checks (spec §6.1): one case per finding code.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { structureFindings } from '../structure.ts'
import { checkGraph } from '../check.ts'
import type { ApprovalNode, BranchNode, CanvasBranchRow, CanvasCondition, CanvasEdge, CanvasFinding, CanvasGraph, CanvasNode, NodeKind, RuleNode, StartNode } from '../types.ts'

const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const SOURCES = { can_bo: { cot: { ma_cb: { kieu: 'text', thu_tu: 1 }, don_vi: { kieu: 'text', thu_tu: 2 } }, ca_nhan: true, cot_nhom_duyet: [] } }
const ctx = { sources: SOURCES, templates: [], roles: null, callerGroups: [], isNewKey: false }
const node = (id: string, kind: NodeKind, props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): CanvasNode => ({ id, kind, name: id, position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null, ...extra } as CanvasNode)
const edge = (id: string, source: string, port: string, target: string): CanvasEdge => ({ id, source, port, target, label: '' })
const node_ = (g: CanvasGraph, id: string): CanvasNode => g.nodes.find((n) => n.id === id)!
const edge_ = (g: CanvasGraph, id: string): CanvasEdge => g.edges.find((e) => e.id === id)!
const run = (g: CanvasGraph, code: string) => structureFindings(g, ctx).filter((f) => f.code === code)
const one = (code: string, mutate: (g: CanvasGraph) => unknown, keys: Partial<CanvasFinding>) => {
  const g = minimal()
  mutate(g)
  const found = run(g, code)
  assert.equal(found.length, 1, JSON.stringify(found))
  assert.deepEqual({ ...found[0], message: undefined }, { ...found[0], message: undefined, ...keys })
  return found[0]
}
const enumStart = (g: CanvasGraph, ids: string[]) => (node_(g, 'start') as StartNode).props.fields.push({ id: 'hangMuc', name: 'Hạng mục', type: 'enum', required: true, values: ids.map((id) => ({ id, name: id })) })
const eq = (v: string, x: string | number | boolean): CanvasCondition => ({ var: v, op: '==', value: x })

test('minimal.json has no structure finding', () => assert.deepEqual(structureFindings(minimal(), ctx), []))

test('start-count', () => {
  const f = one('start-count', (g) => g.nodes.push(node('start2', 'start', { fields: [] })), { node: 'start2' })
  assert.equal(f.message, 'Quy trình cần đúng một bước "Người gửi nộp hồ sơ"')
  const g = minimal()
  g.nodes = g.nodes.filter((n) => n.kind !== 'start')
  assert.deepEqual(run(g, 'start-count').map((x) => x.node), [undefined])
})
test('start-incoming', () => one('start-incoming', (g) => g.edges.push(edge('fx', 'lookup1', 'out', 'start')), { severity: 'error', code: 'start-incoming', edge: 'fx' }) as unknown as void)
test('port-open', () => one('port-open', (g) => { g.edges = g.edges.filter((e) => e.id !== 'f7') }, { node: 'approval1', port: 'tu-choi' }) as unknown as void)
test('port findings speak the words on the card, not port ids', () => {
  const msg = (code: string, edit: (g: CanvasGraph) => unknown, at: Partial<CanvasFinding>) => one(code, edit, at).message
  assert.match(msg('port-open', (g) => { g.edges = g.edges.filter((e) => e.id !== 'f7') }, { node: 'approval1', port: 'tu-choi' }), /^Cổng "Từ chối" của bước ".+" chưa nối tới đâu$/)
  const m = msg('port-multi', (g) => g.edges.push(edge('fx', 'approval1', 'duyet', 'end-approved')), { node: 'approval1', port: 'duyet' })
  assert.match(m, /^Cổng "Duyệt" của bước /)
  assert.doesNotMatch(m, /duyet/)
})

test('port-multi', () => one('port-multi', (g) => g.edges.push(edge('fx', 'approval1', 'duyet', 'end-approved')), { node: 'approval1', port: 'duyet' }) as unknown as void)
test('unreachable', () => one('unreachable', (g) => { g.nodes.push(node('lookup2', 'lookup')); g.edges.push(edge('fx', 'lookup2', 'out', 'end-approved')) }, { node: 'lookup2' }) as unknown as void)
test('dead-end', () => one('dead-end', (g) => {
  g.nodes.push(node('staff1', 'staff', { groups: ['g'], groupFrom: null, fields: [] }))
  edge_(g, 'f7').target = 'staff1'
  g.edges.push(edge('fx', 'staff1', 'out', 'staff1'))
}, { node: 'staff1' }) as unknown as void)
test('auto-cycle', () => {
  const f = one('auto-cycle', (g) => {
    g.nodes.push(node('lookup2', 'lookup'), node('lookup3', 'lookup'))
    g.edges.push(edge('fx', 'lookup2', 'out', 'lookup3'), edge('fy', 'lookup3', 'out', 'lookup2'))
  }, { node: 'lookup2', path: ['lookup2', 'lookup3'] })
  assert.equal(f.message, 'Vòng lặp chỉ gồm các bước tự động: lookup2 → lookup3')
})
test('auto-cycle self-loop', () => {
  const g = minimal()
  g.nodes.push(node('lookup2', 'lookup'))
  g.edges.push(edge('fx', 'lookup2', 'out', 'lookup2'))
  assert.equal(run(g, 'auto-cycle').length, 1)
})

const addBranch = (g: CanvasGraph, rows: CanvasBranchRow[], otherwise = false) => { g.nodes.push(node('gw1', 'branch', { rows, otherwise })) }
test('branch-otherwise: a missing enum value fails', () => one('branch-otherwise', (g) => {
  enumStart(g, ['a', 'b'])
  addBranch(g, [{ id: 'ra', when: [eq('hangMuc', 'a')], reason: '' }])
}, { node: 'gw1' }) as unknown as void)
test('branch-otherwise: a covered start enum passes', () => {
  const g = minimal()
  enumStart(g, ['a', 'b'])
  addBranch(g, [{ id: 'ra', when: [eq('hangMuc', 'a')], reason: '' }, { id: 'rb', when: [eq('hangMuc', 'b')], reason: '' }])
  assert.equal(run(g, 'branch-otherwise').length, 0)
})
test('branch-otherwise: decision after approvalTasks passes', () => {
  const g = minimal()
  const decisions = ['duyet', 'tu-choi', 'bo-sung']
  for (const id of ['at1', 'at2']) {
    g.nodes.push(node(id, 'approvalTask', { groups: ['g'], groupFrom: null, decisions, exceptionNote: false }))
    g.edges.push(edge(`f_${id}`, id, 'out', 'gw1'))
  }
  addBranch(g, decisions.map((d) => ({ id: d, when: [eq('decision', d)], reason: '' })))
  assert.equal(run(g, 'branch-otherwise').length, 0);
  (node_(g, 'gw1') as BranchNode).props.rows.pop()
  assert.equal(run(g, 'branch-otherwise').length, 1)
})

test('row-shadowed', () => one('row-shadowed', (g) => addBranch(g, [
  { id: 'ra', when: [eq('title', 'a')], reason: '' }, { id: 'rb', when: [eq('title', 'a'), eq('note', 'b')], reason: '' },
], true), { node: 'gw1', row: 'rb' }) as unknown as void)
test('kind-mismatch on a branch literal', () => one('kind-mismatch', (g) => addBranch(g, [{ id: 'ra', when: [eq('soTien', 'abc')], reason: '' }], true),
  { node: 'gw1', row: 'ra', var: 'soTien' }) as unknown as void)
test('kind-mismatch on a table input', () => one('kind-mismatch', (g) => { g.tables[0].inputs[0].type = 'string' }, { var: 'cb_found' }) as unknown as void)
test('branch-not-compilable', () => one('branch-not-compilable', (g) => addBranch(g, [{ id: 'ra', when: [eq('note', 'x')], reason: 'Lý do' }], true),
  { node: 'gw1', row: 'ra', var: 'note' }) as unknown as void)
test('row-repeat-var', () => one('row-repeat-var', (g) => addBranch(g, [
  { id: 'ra', when: [{ var: 'soTien', op: '>', value: 0 }, { var: 'soTien', op: '<', value: 10 }], reason: '' },
], true), { node: 'gw1', row: 'ra', var: 'soTien' }) as unknown as void)
test('human-name-dup', () => one('human-name-dup', (g) => {
  g.nodes.push(node('staff1', 'staff', { groups: ['g'], groupFrom: null, fields: [] }, { name: ' Phòng A duyệt ' }))
}, { node: 'staff1' }) as unknown as void)
test('issue-count', () => one('issue-count', (g) => g.nodes.push(node('issue2', 'issue', {}, { parts: { gateway: 'g2', toFlow: 'd2' } })), { node: 'issue2' }) as unknown as void)
test('screening-count', () => one('screening-count', (g) => g.nodes.push(node('screen2', 'screening')), { node: 'screen2' }) as unknown as void)
test('timer-kind', () => one('timer-kind', (g) => { node_(g, 'lookup1').timer = { id: 'lookup1Timer', duration: 'PT1M', edge: null } }, { node: 'lookup1' }) as unknown as void)
test('timer-duration', () => one('timer-duration', (g) => { node_(g, 'screen1').timer!.duration = 'xx' }, { node: 'screen1' }) as unknown as void)
test('staff-field-start', () => one('staff-field-start', (g) => {
  g.nodes.push(node('staff1', 'staff', { groups: ['g'], groupFrom: null, fields: [{ id: 'title', name: 'T', type: 'string', required: false }] }))
}, { node: 'staff1', field: 'title' }) as unknown as void)
test('revise-field', () => one('revise-field', (g) => {
  g.nodes.push(node('revise1', 'revise', { fields: [{ id: 'zzz', name: 'Z', type: 'string', required: false }] }))
}, { node: 'revise1', field: 'zzz' }) as unknown as void)
test('reserved-field', () => one('reserved-field', (g) => (node_(g, 'start') as StartNode).props.fields.push({ id: 'initiator', name: 'I', type: 'string', required: false }),
  { node: 'start', field: 'initiator' }) as unknown as void)
test('title-field', () => one('title-field', (g) => { (node_(g, 'start') as StartNode).props.fields.find((f) => f.id === 'title')!.required = false }, { node: 'start', field: 'title' }) as unknown as void)
test('file-field-id', () => one('file-field-id', (g) => (node_(g, 'start') as StartNode).props.fields.push({ id: 'tep', name: 'T', type: 'file', required: false }), { node: 'start', field: 'tep' }) as unknown as void)
test('attachment-field-type', () => one('attachment-field-type', (g) => (node_(g, 'start') as StartNode).props.fields.push({ id: 'attachment', name: 'A', type: 'string', required: false }), { node: 'start', field: 'attachment' }) as unknown as void)
test('table-count', () => {
  const f = one('table-count', (g) => { for (let i = 0; i < 9; i++) g.tables.push({ ...g.tables[0], key: `t${i}`, role: 'value' }) }, {})
  assert.equal(f.message, 'Tối đa 9 bảng quy tắc, kể cả bảng quy tắc tự tạo cho các bước chia trường hợp nhiều điều kiện')
})
test('id-collision', () => one('id-collision', (g) => g.nodes.push(node('title', 'staff', { groups: ['g'], groupFrom: null, fields: [] })), { node: 'title' }) as unknown as void)
test('no-screening', () => {
  const f = one('no-screening', (g) => { g.nodes = g.nodes.filter((n) => n.id !== 'screen1') }, {})
  assert.equal(f.severity, 'warning')
  // One way out is still an approval. Without anybody who approves, the advice would be untrue.
  one('no-screening', (g) => { g.nodes = g.nodes.filter((n) => n.id !== 'screen1'); Object.assign(node_(g, 'approval1'), { kind: 'approvalTask' }) }, {})
  const g = minimal()
  g.nodes = g.nodes.filter((n) => n.id !== 'screen1' && n.id !== 'approval1')
  assert.deepEqual(run(g, 'no-screening'), [])
})
test('revise-entry', () => one('revise-entry', (g) => {
  g.nodes.push(node('revise1', 'revise', { fields: [] }))
  edge_(g, 'f9').target = 'revise1'
  g.edges.push(edge('fr', 'revise1', 'out', 'approval1'))
}, { node: 'revise1', edge: 'f9' }) as unknown as void)
test('revise-entry accepts the bo-sung port', () => {
  const g = minimal();
  (node_(g, 'approval1') as ApprovalNode).props.decisions = ['duyet', 'tu-choi', 'bo-sung']
  g.nodes.push(node('revise1', 'revise', { fields: [] }))
  g.edges.push(edge('fb', 'approval1', 'bo-sung', 'revise1'), edge('fr', 'revise1', 'out', 'approval1'))
  assert.equal(run(g, 'revise-entry').length, 0)
})
test('issue-path', () => one('issue-path', (g) => { edge_(g, 'f5').target = 'issue1' },
  { node: 'issue1', path: ['start', 'lookup1', 'rule1', 'screen1', 'issue1'] }) as unknown as void)
test('approval-group-missing', () => one('approval-group-missing', (g) => { (node_(g, 'approval1') as ApprovalNode).props.groups = null }, { node: 'approval1' }) as unknown as void)
test('approval-group-both', () => one('approval-group-both', (g) => { (node_(g, 'approval1') as ApprovalNode).props.groups = ['g']; (node_(g, 'approval1') as ApprovalNode).props.groupFrom = 'nhom' }, { node: 'approval1' }) as unknown as void)
test('rule-table', () => one('rule-table', (g) => { (node_(g, 'rule1') as RuleNode).props.table = 'nope' }, { node: 'rule1' }) as unknown as void)
test('unresolved', () => one('unresolved', (g) => {
  g.imports = { unresolved: [{ id: 'u1', kind: 'group', value: 'x', lookup: null, uses: [], mappedTo: null }] }
}, {}) as unknown as void)

test('checkGraph returns only view-only for a view-only graph', () => {
  const g = minimal()
  g.viewOnly = { reasons: ['x'] }
  assert.deepEqual(checkGraph(g, ctx), {
    findings: [{ severity: 'error', code: 'view-only', message: 'Quy trình này chỉ xem được, không sửa trên khung vẽ được' }],
    dataMap: {},
  })
})

test('port-open comes before port-multi', () => {
  const g = minimal()
  g.edges.push(edge('fx', 'start', 'out', 'end-approved'))
  g.edges = g.edges.filter((e) => e.id !== 'f7')
  assert.deepEqual(structureFindings(g, ctx).filter((f) => f.code.startsWith('port-')).map((f) => `${f.code} ${f.node}`), ['port-open approval1', 'port-multi start'])
})
test('revise-entry follows node order, one per revise node', () => {
  const g = minimal()
  g.nodes.push(node('reviseB', 'revise', { fields: [] }), node('reviseA', 'revise', { fields: [] }))
  g.edges.push(edge('f20', 'lookup1', 'out', 'reviseB'), edge('f21', 'lookup1', 'out', 'reviseA'), edge('f22', 'lookup1', 'out', 'reviseA'))
  assert.deepEqual(run(g, 'revise-entry').map((f) => f.node), ['reviseA', 'reviseB'])
})
test('kind-mismatch is reported once per row and variable', () => {
  const g = minimal()
  g.nodes.push(node('gw1', 'branch', { rows: [{ id: 'ra', when: [eq('soTien', 'a'), eq('soTien', 'b')], reason: '' }], otherwise: true }))
  assert.equal(run(g, 'kind-mismatch').length, 1)
})

test('table choice-gone and kind-mismatch carry actual table key, rule node and row id when two tables both have r1', () => {
  const g = minimal()
  enumStart(g, ['hop-le'])
  g.tables[0].inputs.push({ var: 'hangMuc', type: 'string', label: '' })
  g.tables[0].rows[0].cells.push('== "da-xoa-1"')
  g.tables.push({
    key: 'bangHai', file: 'bang-hai', fileId: 'bangHai', fileName: 'Bảng hai', name: 'Bảng hai', hit: 'FIRST', role: 'value',
    inputs: [{ var: 'hangMuc', type: 'string', label: '' }],
    outputs: [{ name: 'cap', type: 'string', label: 'Cấp' }],
    rows: [{ id: 'r1', cells: ['== "da-xoa-2"'], out: ['"A"'], note: '' }],
  })
  g.nodes.push(node('rule2', 'rule', { table: 'bangHai' }))
  const choices = run(g, 'choice-gone')
  assert.equal(choices.length, 2)
  assert.deepEqual(choices.map((f) => ({ node: f.node, table: f.table, row: f.row, var: f.var })), [
    { node: 'rule2', table: 'bangHai', row: 'r1', var: 'hangMuc' },
    { node: 'rule1', table: 'mauThu_dieuKien', row: 'r1', var: 'hangMuc' },
  ])
  const g2 = minimal()
  g2.tables[0].inputs[0].type = 'string'
  const [km] = run(g2, 'kind-mismatch')
  assert.equal(km.node, 'rule1')
  assert.equal(km.table, 'mauThu_dieuKien')
  assert.equal(km.var, 'cb_found')
})

test('unresolved findings carry exact entryId for each unmapped import entry', () => {
  const g = minimal()
  g.imports = {
    unresolved: [
      { id: 'u1', kind: 'group', value: 'nhom-a', lookup: null, uses: [], mappedTo: null },
      { id: 'u2', kind: 'template', value: 'mau-b', lookup: null, uses: [], mappedTo: null },
    ],
  }
  const found = run(g, 'unresolved')
  assert.deepEqual(found.map((f) => f.entryId), ['u1', 'u2'])
})

test('a branch with no case, or a case with nothing to compare with, is still to do', () => {
  const empty = one('branch-empty', (g) => addBranch(g, [], true), { node: 'gw1' })
  assert.equal(empty.message, 'Bước "gw1" chưa có trường hợp nào')
  const blank = [{ id: 'ra', when: [eq('soTien', '')], reason: '' }]
  one('branch-value', (g) => addBranch(g, blank, true), { node: 'gw1', row: 'ra' })
  const g = minimal()
  addBranch(g, blank, true)
  assert.deepEqual(run(g, 'kind-mismatch'), [], 'said once, not again as a wrong kind')
})
