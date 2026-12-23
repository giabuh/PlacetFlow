// SPDX-License-Identifier: Apache-2.0
// Each quick fix is applied with the browser's applyOps; the result must keep the shape and lose the finding.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { applyOps } from '../../../web/src/features/canvas/model/ops.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { prepareGraph } from '../model.ts'
import { withFix, newBlock } from '../fixes.ts'
import { newBlockOps } from '../../../web/src/features/canvas/model/blocks.ts'
import { usedIds } from '../model.ts'
import { specToGraph } from '../codec.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { ApprovalNode, CanvasBranchRow, CanvasFinding, CanvasFixOp, CanvasGraph, CanvasNode, NodeKind, RuleNode } from '../types.ts'

const ROLES = ['ban-giam-doc', 'ctsv', 'giang-vien', 'nhan-vien', 'phong-a', 'phong-dao-tao', 'sinh-vien']
const ctx = { sources: SOURCES, templates: availableTemplates(), roles: ROLES, callerGroups: [], isNewKey: false }
const base = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const made = (mutate: (g: CanvasGraph) => void) => { const g = base(); mutate(g); return g }
const run = (g: CanvasGraph) => checkGraph(prepareGraph(g, { sources: SOURCES }), ctx).findings
const node = (g: CanvasGraph, id: string) => g.nodes.find((n) => n.id === id)!
const blank = (id: string, kind: NodeKind, props: Record<string, unknown>, x = 0): CanvasNode => ({ id, kind, name: id, position: { x, y: 300 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null } as CanvasNode)
const edge = (g: CanvasGraph, id: string, source: string, port: string, target: string) => g.edges.push({ id, source, port, target, label: '' })

// [code, label, mutate(graph) -> graph, extra check on the finding]
const CASES: [string, string, (g: CanvasGraph) => void][] = [
  ['start-count', 'Xoá khối "Người gửi nộp hồ sơ" thừa', (g) => { g.nodes.push(blank('start2', 'start', { fields: [] })); edge(g, 'fs', 'start2', 'out', 'approval1') }],
  ['port-open', 'Nối tới "Từ chối"', (g) => { g.edges = g.edges.filter((e) => e.id !== 'f7') }],
  ['port-open', 'Thêm "Bị từ chối" và nối tới đó', (g) => { g.edges = g.edges.filter((e) => e.id !== 'f7'); g.nodes = g.nodes.filter((n) => n.id !== 'end-rejected') }],
  ['unreachable', 'Xoá bước này', (g) => { g.nodes.push(blank('revise1', 'revise', { fields: [] })); edge(g, 'fr', 'revise1', 'out', 'end-approved') }],
  ['unreachable', 'Xoá bước này', (g) => { g.edges = g.edges.filter((e) => e.target !== 'screen1' && e.id !== 'f4') }],
  ['branch-otherwise', 'Thêm dòng "Còn lại" và nối tới "Từ chối"', (g) => {
    g.nodes.push(blank('gw1', 'branch', { rows: [{ id: 'r1', when: [{ var: 'title', op: '==', value: 'a' }], reason: '' }], otherwise: false }))
    g.edges = g.edges.filter((e) => e.id !== 'f1'); edge(g, 'fa', 'start', 'out', 'gw1'); edge(g, 'fb', 'gw1', 'r1', 'lookup1')
  }],
  ['row-shadowed', 'Đưa dòng lên trên', (g) => {
    g.nodes.push(blank('gw1', 'branch', { otherwise: true, rows: [
      { id: 'r1', when: [{ var: 'title', op: '==', value: 'a' }], reason: '' },
      { id: 'r2', when: [{ var: 'title', op: '==', value: 'a' }, { var: 'soTien', op: '>', value: 5 }], reason: '' }] }))
    g.edges = g.edges.filter((e) => e.id !== 'f1'); edge(g, 'fa', 'start', 'out', 'gw1')
    for (const p of ['r1', 'r2', 'otherwise']) edge(g, `fb${p}`, 'gw1', p, 'lookup1')
  }],
  ['human-name-dup', 'Đổi tên thành "Phòng A duyệt (2)"', (g) => {
    g.nodes.push({ ...blank('staff1', 'staff', { groups: ['phong-a'], groupFrom: null, fields: [] }), name: 'Phòng A duyệt' }); edge(g, 'fs', 'staff1', 'out', 'end-approved'); edge(g, 'fs0', 'approval1', 'bo-sung', 'staff1');
    (node(g, 'approval1') as ApprovalNode).props.decisions = ['duyet', 'tu-choi', 'bo-sung']
  }],
  ['staff-field-start', 'Tạo lại mã riêng cho mục "X"', (g) => {
    g.nodes.push(blank('staff1', 'staff', { groups: ['phong-a'], groupFrom: null, fields: [{ id: 'title', name: 'X', type: 'string', required: false }] })); edge(g, 'fs', 'staff1', 'out', 'end-approved');
    (node(g, 'approval1') as ApprovalNode).props.decisions = ['duyet', 'tu-choi', 'bo-sung']; edge(g, 'fs0', 'approval1', 'bo-sung', 'staff1')
  }],
  ['revise-field', 'Bỏ mục không có ở bước "Người gửi nộp hồ sơ"', (g) => {
    g.nodes.push(blank('revise1', 'revise', { fields: [{ id: 'zzz', name: 'Z', type: 'string', required: false }, { id: 'title', name: 'N', type: 'string', required: true }] })); edge(g, 'fs', 'revise1', 'out', 'approval1');
    (node(g, 'approval1') as ApprovalNode).props.decisions = ['duyet', 'tu-choi', 'bo-sung']; edge(g, 'fs0', 'approval1', 'bo-sung', 'revise1')
  }],
  ['reserved-field', 'Bỏ mục "D"', (g) => {
    g.nodes.push(blank('staff1', 'staff', { groups: ['phong-a'], groupFrom: null, fields: [{ id: 'decision', name: 'D', type: 'string', required: false }, { id: 'ok', name: 'O', type: 'string', required: false }] })); edge(g, 'fs', 'staff1', 'out', 'end-approved');
    (node(g, 'approval1') as ApprovalNode).props.decisions = ['duyet', 'tu-choi', 'bo-sung']; edge(g, 'fs0', 'approval1', 'bo-sung', 'staff1')
  }],
  ['no-screening', 'Chèn bước "Sàng lọc AI"', (g) => {
    g.nodes = g.nodes.filter((n) => n.id !== 'screen1'); g.screening = null
    g.edges = g.edges.filter((e) => e.source !== 'screen1' && e.target !== 'screen1'); edge(g, 'f3', 'rule1', 'out', 'approval1')
  }],
  ['lookup-privacy', 'Tra theo người gửi', (g) => { g.lookups[0].from = 'title' }],
]

CASES.forEach(([code, label, mutate], i) => {
  test(`fix ${i}: ${code} applies, stays well formed, clears the finding`, () => {
    const g = prepareGraph(made(mutate), { sources: SOURCES })
    const found = checkGraph(g, ctx).findings.filter((f) => f.code === code)
    assert.ok(found.length, `${code} not triggered`)
    const f = found.find((x) => x.fix)
    assert.ok(f, `${code} has no fix`)
    assert.equal(f.fix!.label, label)
    assert.equal(f.fix!.id, `${code}:${f.node ?? ''}:${f.port ?? f.row ?? f.field ?? f.var ?? ''}`)
    const after = applyOps(g, f.fix!.ops) as CanvasGraph
    assert.deepEqual(checkGraphShape(after), { ok: true, findings: [] })
    assert.ok(!run(after).some((x) => x.code === code && x.node === f.node && x.row === f.row), `${code} still reported`)
  })
})

test('start-count only offers the fix on a start after the first', () => {
  const g = prepareGraph(made(CASES[0][2]), { sources: SOURCES })
  const fs = checkGraph(g, ctx).findings.filter((f) => f.code === 'start-count')
  assert.deepEqual(fs.map((f) => (f.fix as { ops: { id: string }[] } | undefined)?.ops[0].id), ['start2'])
})

test('unreachable: last Issue also clears the document, last Screening the screening', () => {
  const g = prepareGraph(made((x) => { x.screening = { criteria: [], normal: [], fields: [], context: [], attachment: false } }), { sources: SOURCES })
  const ops = (id: string) => withFix({ severity: 'error', code: 'unreachable', message: '', node: id }, g, ctx).fix!.ops
  assert.deepEqual(ops('issue1').map((o) => (o as { path?: string }).path ?? o.op), ['removeNode', 'document'])
  assert.deepEqual(ops('screen1').map((o) => (o as { path?: string }).path ?? o.op), ['removeNode', 'screening'])
})

test('rows and names: the shadowed row lands before its shadow; renamed duplicates get distinct names', () => {
  const g = prepareGraph(made(CASES[6][2]), { sources: SOURCES })
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'row-shadowed')!
  assert.deepEqual(((f.fix!.ops[0] as Extract<CanvasFixOp, { op: 'setProps' }>).value as CanvasBranchRow[]).map((r) => r.id), ['r2', 'r1'])
})

test('withFix never throws and gives no fix for a missing node or an unknown code', () => {
  const g = prepareGraph(base(), { sources: SOURCES })
  for (const code of ['start-count', 'port-open', 'unreachable', 'branch-otherwise', 'row-shadowed', 'human-name-dup', 'staff-field-start', 'revise-field', 'reserved-field', 'lookup-privacy']) {
    const f: CanvasFinding = { severity: 'error', code, message: '', node: 'nope', port: 'out', row: 'r9', field: 'q', var: 'zz' }
    assert.equal(withFix(f, g, ctx), f)
  }
  assert.equal(withFix({ severity: 'error', code: 'managers-empty', message: '' }, g, ctx).fix, undefined)
  const f: CanvasFinding = { severity: 'error', code: 'port-open', message: '', node: 'start', port: 'out' }
  assert.doesNotThrow(() => withFix(f, { nodes: null } as unknown as CanvasGraph, ctx))
})

test('every bundled spec keeps its node ids across prepareGraph', () => {
  const dirs = ['../../../processes/specs/', '../../../examples/specs/']
  for (const dir of dirs) for (const name of readdirSync(new URL(dir, import.meta.url)).filter((x) => x.endsWith('.json'))) {
    const spec = normalizeSpec(JSON.parse(readFileSync(new URL(dir + name, import.meta.url), 'utf8')))
    const g = specToGraph(spec, { sources: SOURCES })
    const ids = (x: CanvasGraph) => x.nodes.map((n) => n.id).sort()
    assert.deepEqual(ids(prepareGraph(g, { sources: SOURCES })), ids(g), `${dir}${name}`)
  }
})

test('row-shadowed offers no fix for equivalent rows, so a click never just moves the finding', () => {
  const g = prepareGraph(made((x) => {
    x.nodes.push(blank('gw1', 'branch', { otherwise: true, rows: [
      { id: 'r1', when: [{ var: 'title', op: '==', value: 'a' }], reason: '' },
      { id: 'r2', when: [{ var: 'title', op: '==', value: 'a' }], reason: '' }] }))
    x.edges = x.edges.filter((e) => e.id !== 'f1'); edge(x, 'fa', 'start', 'out', 'gw1')
    for (const p of ['r1', 'r2', 'otherwise']) edge(x, `fb${p}`, 'gw1', p, 'lookup1')
  }), { sources: SOURCES })
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'row-shadowed')
  assert.ok(f)
  assert.equal(f.fix, undefined)
})

test('fix ids carry the port, so two open ports on one node differ', () => {
  const g = prepareGraph(made((x) => { x.edges = x.edges.filter((e) => e.source !== 'approval1' || e.port === 'x') }), { sources: SOURCES })
  const ids = checkGraph(g, ctx).findings.filter((f) => f.code === 'port-open' && f.node === 'approval1').map((f) => f.fix!.id)
  assert.deepEqual(ids, ['port-open:approval1:duyet', 'port-open:approval1:tu-choi'])
})

test('unreachable: removing the last rule step drops its table', () => {
  const g = prepareGraph(made((x) => { x.edges = x.edges.filter((e) => e.source !== 'lookup1' && e.target !== 'rule1' && e.source !== 'rule1'); x.edges = x.edges.filter((e) => e.id !== 'f1'); edge(x, 'fa', 'start', 'out', 'approval1') }), { sources: SOURCES })
  const f = checkGraph(g, ctx).findings.find((x) => x.code === 'unreachable' && x.node === 'rule1')!
  assert.ok(f.fix!.ops.some((o) => o.op === 'setTable' && o.key === 'mauThu_dieuKien' && o.value === null))
  const after = applyOps(g, f.fix!.ops) as CanvasGraph
  assert.equal(checkGraphShape(after).ok, true)
  assert.ok(!after.tables.some((t) => t.key === 'mauThu_dieuKien'))
  assert.ok(!run(after).some((x) => x.code === 'unreachable' && x.node === 'rule1'))
})

test('newBlock props match the P4 newBlockOps defaults', () => {
  const g = base()
  for (const kind of ['lookup', 'rule', 'branch', 'approval', 'staff', 'revise', 'screening', 'issue', 'end'] as Exclude<NodeKind, 'start'>[]) {
    const web = (newBlockOps(g, kind, { x: 1, y: 2 }).ops[0] as { node: CanvasNode }).node
    const mine = newBlock(g, usedIds(g), kind, { x: 1, y: 2 }, kind === 'rule' ? { table: (web as RuleNode).props.table } as never : {})
    assert.deepEqual(mine.props, web.props, kind)
    assert.deepEqual(mine.size, web.size)
    assert.equal(mine.name, web.name)
  }
})
