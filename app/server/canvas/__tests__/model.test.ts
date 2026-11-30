// SPDX-License-Identifier: Apache-2.0
// Tests for the canvas graph model helpers and the check entry point.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  portsOf, nextId, partId, fillIds, endRenames, renameNodes, deriveKey, baseOf, followKey, isSimpleRow, isDmnReadable,
  usedIds, hiddenPlan, hiddenTable, effectiveExceptionNote, sortCanonical, prepareGraph, varKind, withoutGuards,
} from '../model.ts'
import { checkFiles } from '../check.ts'
import type { ApprovalNode, BranchNode, CanvasBranchRow, CanvasCondition, CanvasEdge, CanvasGraph, CanvasLookup, CanvasNode, EndNode, NodeKind, RuleNode } from '../types.ts'

const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const sources = { can_bo: { cot: { ma_cb: { kieu: 'text', thu_tu: 1 }, don_vi: { kieu: 'text', thu_tu: 2 } }, ca_nhan: true, cot_nhom_duyet: [] } }
const node = (id: string, kind: NodeKind, props: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): CanvasNode => ({ id, kind, name: id, position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null, ...extra } as CanvasNode)
const edge = (id: string, source: string, port: string, target: string): CanvasEdge => ({ id, source, port, target, label: '' })
const withBranch = (rows: CanvasBranchRow[], otherwise = true): CanvasGraph => {
  const g = minimal()
  g.nodes.push(node('gw1', 'branch', { rows, otherwise }))
  return g
}
const reasonRow: CanvasBranchRow = { id: 'hi', when: [{ var: 'cb_don_vi', op: '==', value: 'A' }], reason: 'Lý do' }

test('portsOf follows the kinds table', () => {
  assert.deepEqual(portsOf(node('s', 'start')), ['out'])
  assert.deepEqual(portsOf(node('e', 'end', { outcome: 'approved' })), [])
  assert.deepEqual(portsOf(node('i', 'issue')), ['issued', 'failed'])
  assert.deepEqual(portsOf(node('i', 'issueTask')), ['out'])
  assert.deepEqual(portsOf(node('b', 'branch', { rows: [{ id: 'a' }, { id: 'b' }], otherwise: true })), ['a', 'b', 'otherwise'])
  assert.deepEqual(portsOf(node('a', 'approval', { decisions: ['duyet', 'bo-sung'] })), ['duyet', 'bo-sung'])
  assert.deepEqual(portsOf(minimal().nodes.find((n) => n.id === 'screen1')!), ['out', 'timer'])
})

test('nextId takes one more than the largest match', () => {
  assert.equal(nextId(new Set(['gw1', 'gw3', 'gwEntryTp']), 'gw'), 'gw4')
  assert.equal(nextId(new Set(), 'gw'), 'gw1')
})

test('partId appends the smallest free integer and records the result', () => {
  const used = new Set(['approval1Gw'])
  assert.equal(partId('approval1', 'Gw', used), 'approval1Gw2')
  assert.ok(used.has('approval1Gw2'))
})

test('fillIds fills ids in the contract order', () => {
  const g = minimal()
  const copy = structuredClone(g.nodes.find((n) => n.id === 'approval1')!)
  Object.assign(copy, { id: '', parts: { gateway: '', doneFlow: '' } })
  g.nodes.push(copy)
  g.edges.push({ ...edge('', 'approval1', 'duyet', 'end-approved') }, { ...edge('', 'approval1', 'tu-choi', 'end-rejected') })
  g.notes.push({ id: 'note1', text: 't', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: 'approval1', linkId: '' })
  g.notes.push({ id: 'note2', text: 't', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: '' })
  g.nodes.find((n) => n.id === 'screen1')!.timer!.edge = null
  const f = fillIds(g)
  const added = f.nodes.at(-1)!
  assert.equal(added.id, 'approval2')
  assert.deepEqual(added.parts, { gateway: 'approval2Gw', doneFlow: 'approval2Done' })
  assert.deepEqual(f.edges.slice(-2).map((e) => e.id), ['f10', 'f11'])
  assert.equal(f.notes[0].linkId, 'note1Link')
  assert.equal(f.notes[1].linkId, null)
  assert.equal(f.nodes.find((n) => n.id === 'screen1')!.timer!.edge, 'f4')
  assert.equal(g.edges.at(-1)!.id, '', 'input is not mutated')
})

test('end renames: ends whose id disagrees with the outcome move to the smallest free id', () => {
  const g = minimal()
  g.nodes.push(node('end2', 'end', { outcome: 'approved' }));
  (g.nodes.find((n) => n.id === 'end-rejected') as EndNode).props.outcome = 'approved'
  g.notes.push({ id: 'note1', text: '', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: 'end2', linkId: 'note1Link' })
  g.edges.push(edge('f10', 'approval1', 'bo-sung', 'end2'))
  const r = endRenames(g)
  assert.deepEqual([...r], [['end-rejected', 'end-approved-2'], ['end2', 'end-approved-3']])
  const h = renameNodes(g, r)
  assert.ok(h.nodes.some((n) => n.id === 'end-approved-3'))
  assert.equal(h.edges.find((e) => e.id === 'f7')!.target, 'end-approved-2')
  assert.equal(h.edges.find((e) => e.id === 'f10')!.target, 'end-approved-3')
  assert.equal(h.notes[0].attachedTo, 'end-approved-3')
})

test('keys: deriveKey and baseOf', () => {
  const g = minimal()
  g.process.keySource = 'name'
  g.process.name = 'Duyệt tờ trình'
  assert.equal(deriveKey(g), 'duyet-to-trinh')
  assert.equal(deriveKey(minimal()), 'mau-thu')
  assert.equal(baseOf('duyet-to-trinh'), 'duyetToTrinh')
  assert.equal(baseOf('nhap'), 'nhapX')
  const b = baseOf(`${'abcdefghi-'.repeat(7)}`.slice(0, 70))
  assert.ok(b.length <= 55 && /[a-zA-Z0-9]$/.test(b))
})

test('followKey renames generated table keys and their references', () => {
  const g = minimal()
  g.process.keySource = 'name'
  g.process.name = 'Đề nghị mới'
  const f = followKey(g)
  assert.equal(f.process.key, 'de-nghi-moi')
  assert.equal(f.tables[0].key, 'deNghiMoi_dieuKien')
  assert.equal((f.nodes.find((n) => n.id === 'rule1') as RuleNode).props.table, 'deNghiMoi_dieuKien')
  assert.equal(followKey(minimal()).tables[0].key, 'mauThu_dieuKien')
})

test('isSimpleRow', () => {
  assert.equal(isSimpleRow({ id: 'a', when: [{ var: 'hangMuc', op: '==', value: 'a' }], reason: '' } as CanvasBranchRow), true)
  for (const when of [[{ var: 'a', op: '==', value: 1.5 }], [{ var: 'a', op: '<', ref: 'b' }],
    [{ var: 'a', op: '==', value: 1 }, { var: 'b', op: '==', value: 2 }], [{ var: 'a', op: '==', value: "it's" }]] as CanvasCondition[][]) {
    assert.equal(isSimpleRow({ id: 'a', when, reason: '' } as CanvasBranchRow), false)
  }
  assert.equal(isSimpleRow({ id: 'a', when: [{ var: 'a', op: '==', value: 'a' }], reason: 'x' } as CanvasBranchRow), false)
})

test('withoutGuards drops only the guards hiddenTable adds back', () => {
  const lookups = [{ name: 'cb' }, { name: 'dm' }] as CanvasLookup[]
  const found = (l: string): CanvasCondition => ({ var: `${l}_found`, op: '==', value: true })
  const row = (when: CanvasCondition[], reason = 'x'): CanvasBranchRow => ({ id: 'a', when, reason })
  assert.deepEqual(withoutGuards(lookups, [row([found('cb'), { var: 'a', op: '<', ref: 'cb_x' }, found('dm')])]),
    [row([{ var: 'a', op: '<', ref: 'cb_x' }, found('dm')])])
  assert.deepEqual(withoutGuards(lookups, [row([found('cb')])]), [row([found('cb')])])
  // Stripped, the row would be simple and lose its table, and with it the guard.
  const simple = [row([found('cb'), { var: 'cb_x', op: '==', value: 'a' }], '')]
  assert.deepEqual(withoutGuards(lookups, simple), simple)
})

test('isDmnReadable', () => {
  const g = minimal()
  for (const v of ['initiator', 'title', 'cb_found', 'cb_don_vi']) assert.equal(isDmnReadable(g, v), true, v)
  for (const v of ['note', 'decision']) assert.equal(isDmnReadable(g, v), false, v)
})

test('varKind', () => {
  const g = minimal()
  assert.equal(varKind(g, sources, 'soTien'), 'number')
  assert.equal(varKind(g, sources, 'cb_found'), 'boolean')
  assert.equal(varKind(g, sources, 'cb_don_vi'), 'string')
  assert.equal(varKind(g, sources, 'reason'), 'string')
  assert.equal(varKind(g, sources, 'nope'), null)
})

test('hiddenPlan allocates keys and files', () => {
  const g = withBranch([reasonRow])
  const p = hiddenPlan(g)
  assert.equal(p.branches.gw1.key, 'mauThu_nhanh1')
  assert.equal(p.branches.gw1.file, 't1')
  assert.equal(p.branches.gw1.fileId, 'mauThuT1')
  assert.equal(p.branches.gw1.reason, true)

  const v = withBranch([reasonRow])
  v.tables.push({ key: 'mauThu_t1', file: 'x', fileId: 'x', fileName: 'x', name: 'x', hit: 'FIRST', role: 'value', inputs: [],
    outputs: [{ name: 'nhanh1', type: 'string', label: '' }], rows: [] })
  assert.equal(hiddenPlan(v).branches.gw1.key, 'mauThu_nhanh2')

  const k = prepareGraph(withBranch([reasonRow]), { sources })
  k.tables.find((t) => t.role === 'branch')!.key = 'mauThu_nhanh7'
  k.nodes.find((n) => n.id === 'gw1')!.parts.dmn!.table = 'mauThu_nhanh7'
  assert.equal(hiddenPlan(k).branches.gw1.key, 'mauThu_nhanh7')

  const s = prepareGraph(withBranch([reasonRow]), { sources });
  (s.nodes.find((n) => n.id === 'gw1') as BranchNode).props.rows = [{ id: 'a', when: [{ var: 'title', op: '==', value: 'a' }], reason: '' }]
  const sp = hiddenPlan(s)
  assert.deepEqual(sp.branches, {})
  assert.deepEqual(sp.remove, ['mauThu_nhanh1'])
})

test('hiddenTable derives the table from the branch', () => {
  const g = withBranch([reasonRow])
  const entry = hiddenPlan(g).branches.gw1
  const t = hiddenTable(g, g.nodes.find((n) => n.id === 'gw1') as BranchNode, entry, sources)
  assert.deepEqual(t.inputs, [{ var: 'cb_found', type: 'boolean', label: 'Tìm thấy cb' }, { var: 'cb_don_vi', type: 'string', label: 'don_vi' }])
  assert.deepEqual(t.rows.map(({ cells, out }) => ({ cells, out })), [
    { cells: ['== true', '== "A"'], out: ['"hi"', '"Lý do"'] }, { cells: ['-', '-'], out: ['"khac"', '""'] }])
  assert.deepEqual(t.outputs.map((o) => o.name), ['nhanh1', 'lyDoChuyenCap'])
  assert.equal(t.hit, 'FIRST')
  assert.equal(t.role, 'branch')
})

test('effectiveExceptionNote', () => {
  const g = minimal();
  (g.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.exceptionNote = false
  assert.equal(effectiveExceptionNote(g, 'approval1'), true)
  assert.equal(effectiveExceptionNote(g, 'lookup1'), false)
  const h = minimal()
  h.nodes.push(node('approval2', 'approval', { groups: ['a'], groupFrom: null, decisions: ['duyet'], exceptionNote: false }, { parts: { gateway: 'g', doneFlow: 'd' } }))
  h.edges = h.edges.map((e) => (e.id === 'f6' ? { ...e, target: 'approval2' } : e));
  (h.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.exceptionNote = false
  assert.equal(effectiveExceptionNote(h, 'approval1'), false)
})

test('sortCanonical orders nodes, edges, notes and tables', () => {
  const g = minimal()
  const sorted = sortCanonical(g)
  g.nodes.reverse()
  g.edges.reverse()
  g.tables.unshift({ ...g.tables[0], key: 'zz', file: 'zz' }, { ...g.tables[0], key: 'aa', file: 'aa' })
  g.notes.push({ id: 'b', text: '', position: { x: 0, y: 0 }, size: { w: 1, h: 1 }, attachedTo: null, linkId: null },
    { id: 'a', text: '', position: { x: 0, y: 0 }, size: { w: 1, h: 1 }, attachedTo: null, linkId: null })
  const s = sortCanonical(g)
  assert.deepEqual(s.nodes, sorted.nodes)
  assert.deepEqual(s.edges, sorted.edges)
  assert.deepEqual(s.nodes.map((n) => n.id), ['start', 'approval1', 'end-approved', 'end-rejected', 'issue1', 'lookup1', 'rule1', 'screen1'])
  assert.deepEqual(s.notes.map((n) => n.id), ['a', 'b'])
  assert.deepEqual(s.tables.map((t) => t.key), ['aa', 'mauThu_dieuKien', 'zz'])
})

test('prepareGraph numbers lookups 1..n in their order', () => {
  const g = minimal()
  g.lookups = [{ ...g.lookups[0], order: 5, name: 'b' }, { ...g.lookups[0], order: 2 }]
  const p = prepareGraph(g, { sources })
  assert.deepEqual(p.lookups.map((l) => [l.order, l.name]), [[1, 'cb'], [2, 'b']])
  assert.deepEqual(prepareGraph(p, { sources }), p)
})

test('minimal.json is already canonical', () => {
  const g = minimal()
  assert.deepEqual(prepareGraph(g, { sources }), g)
})

test('prepareGraph is idempotent and writes the hidden table', () => {
  const once = prepareGraph(minimal(), { sources })
  assert.deepEqual(prepareGraph(once, { sources }), once)
  const b = prepareGraph(withBranch([reasonRow]), { sources })
  assert.deepEqual(prepareGraph(b, { sources }), b)
  assert.deepEqual(b.nodes.find((n) => n.id === 'gw1')!.parts.dmn, { task: 'gw1Dmn', table: 'mauThu_nhanh1', flow: 'gw1DmnDone' })
  assert.equal(b.tables.find((t) => t.key === 'mauThu_nhanh1')!.role, 'branch')
})

test('checkFiles flags only files over 256 KB', () => {
  const big = (n: number) => ({ name: 'a.bpmn20.xml', xml: 'x'.repeat(n) })
  assert.equal(checkFiles([big(256 * 1024 + 1)]).length, 1)
  assert.equal(checkFiles([big(256 * 1024 + 1)])[0].code, 'file-size')
  assert.equal(checkFiles([big(256 * 1024)]).length, 0)
})

test('usedIds reserves lookup data objects by rank', () => {
  const g = minimal()
  g.lookups[0].order = 2
  const used = usedIds(g)
  assert.ok(used.has('lookup_1_cb'))
  assert.ok(!used.has('lookup_2_cb'))
})
