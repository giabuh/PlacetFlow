// SPDX-License-Identifier: Apache-2.0
// Tests for the import-time unresolved entries and the remap (spec §5.9).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { importUnresolved, remapGraph } from '../import.ts'
import { checkGraph } from '../check.ts'
import { HttpError } from '../../errors.ts'
import type { ApprovalNode, BranchNode, CanvasGraph, CanvasUnresolvedKind, CanvasUnresolvedUse } from '../types.ts'

const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const col = (kieu: string, n: number) => ({ kieu, thu_tu: n })
const SOURCES = { can_bo: { cot: { ma_cb: col('text', 1), don_vi: col('text', 2), luong: col('number', 3) }, ca_nhan: true, cot_nhom_duyet: [] } }
const ctx = { sources: SOURCES, templates: ['phieu-xac-nhan-chung'], roles: null, callerGroups: [], isNewKey: false }
const opts = (o: Partial<Parameters<typeof importUnresolved>[1]> = {}) => ({ roles: ['phong-a', 'quan-tri-quy-trinh'], callerRoles: ['phong-a'], keyStatus: 'yours', sources: SOURCES, ...o })
const imp = (g: CanvasGraph, o?: Partial<Parameters<typeof importUnresolved>[1]>) => importUnresolved(g, opts(o))
const entries = (g: CanvasGraph) => g.imports?.unresolved ?? []
const refuse = (fn: () => unknown, message: string) => assert.throws(fn, (e) => e instanceof HttpError && e.status === 400 && e.message === message)

test('a clean graph gets no entry', () => assert.equal(imp(minimal()).imports, null))

test('group: unknown codes in starters, managers and node groups, in first-seen order', () => {
  const g = minimal()
  g.process.starters = ['zz']
  g.process.managers = ['phong-a', 'zz'];
  (g.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.groups = ['zz', 'yy']
  const u = entries(imp(g))
  assert.deepEqual(u.map((x) => [x.id, x.kind, x.value, x.mappedTo]), [['u1', 'group', 'zz', null], ['u2', 'group', 'yy', null]])
  assert.deepEqual(u[0].uses, [{ node: null, path: 'process.starters' }, { node: null, path: 'process.managers' }, { node: 'approval1', path: 'props.groups' }])
})

test('roles null adds no group entry', () => {
  const g = minimal()
  g.process.starters = ['zz']
  assert.equal(imp(g, { roles: null }).imports, null)
})

test('column: a table input whose type differs from the column kind', () => {
  const g = minimal()
  g.tables[0].inputs.push({ var: 'cb_luong', type: 'string', label: '' }, { var: 'cb_don_vi', type: 'string', label: '' }, { var: 'cb_found', type: 'boolean', label: '' })
  const u = entries(imp(g))
  assert.deepEqual(u, [{ id: 'u1', kind: 'column', value: 'luong', lookup: 'cb', uses: [{ node: null, path: 'tables[mauThu_dieuKien].inputs' }], mappedTo: null }])
})

test('key: only when the key belongs to another group', () => {
  const u = entries(imp(minimal(), { keyStatus: 'other' }))
  assert.deepEqual(u.map((x) => [x.kind, x.value, x.uses]), [['key', 'mau-thu', [{ node: null, path: 'process.key' }]]])
})

test('managers: empty, admin, or sharing nothing with the caller on a new key', () => {
  const mk = (managers: string[], o?: Partial<Parameters<typeof importUnresolved>[1]>) => { const g = minimal(); g.process.managers = managers; return entries(imp(g, o)) }
  assert.deepEqual(mk([], { roles: null }).map((x) => x.value), [''])
  assert.deepEqual(mk(['quan-tri-quy-trinh', 'phong-a']).map((x) => x.value), ['quan-tri-quy-trinh, phong-a'])
  assert.equal(mk(['phong-b'], { keyStatus: 'new', roles: null })[0].value, 'phong-b')
  assert.equal(mk(['phong-b'], { keyStatus: 'yours', roles: null }).length, 0)
  assert.equal(mk(['phong-a'], { keyStatus: 'new' }).length, 0)
})

test('order is group, column, key, managers; ids continue after the largest; uses join an existing entry', () => {
  const g = minimal()
  g.process.managers = []
  g.process.starters = ['zz']
  g.tables[0].inputs.push({ var: 'cb_luong', type: 'string', label: '' })
  g.imports = { unresolved: [{ id: 'u7', kind: 'group', value: 'zz', lookup: null, uses: [{ node: null, path: 'process.managers' }], mappedTo: null }] }
  const u = entries(imp(g, { keyStatus: 'other' }))
  assert.deepEqual(u.map((x) => [x.id, x.kind]), [['u7', 'group'], ['u8', 'column'], ['u9', 'key'], ['u10', 'managers']])
  assert.deepEqual(u[0].uses, [{ node: null, path: 'process.managers' }, { node: null, path: 'process.starters' }])
})

test('a view-only graph is unchanged and the input is never mutated', () => {
  const v = minimal()
  v.viewOnly = { reasons: ['x'] }
  v.process.starters = ['zz']
  assert.deepEqual(imp(v), v)
  const g = minimal()
  g.process.starters = ['zz']
  const before = structuredClone(g)
  imp(g)
  assert.deepEqual(g, before)
})

const withEntries = (kind: CanvasUnresolvedKind, value: string, lookup: string | null, uses: CanvasUnresolvedUse[], mutate: (g: CanvasGraph) => unknown = () => {}) => {
  const g = minimal()
  mutate(g)
  g.imports = { unresolved: [{ id: 'u1', kind, value, lookup, uses, mappedTo: null }] }
  return g
}

test('remap group replaces and drops later duplicates', () => {
  const g = withEntries('group', 'zz', null, [{ node: null, path: 'process.starters' }, { node: null, path: 'process.managers' }, { node: 'approval1', path: 'props.groups' }], (x) => {
    x.process.starters = ['zz', 'phong-a']
    x.process.managers = ['zz', 'phong-a'];
    (x.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.groups = ['phong-a', 'zz']
  })
  const r = remapGraph(g, { u1: 'phong-a' })
  assert.deepEqual(r.process.starters, ['phong-a'])
  assert.deepEqual(r.process.managers, ['phong-a'])
  assert.deepEqual((r.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.groups, ['phong-a'])
  assert.equal(r.imports, null)
})

test('remap source, template, key and managers', () => {
  assert.equal(remapGraph(withEntries('source', 'x', 'cb', [{ node: null, path: 'lookups[0].view' }]), { u1: 'hoc_phan' }).lookups[0].view, 'hoc_phan')
  assert.equal(remapGraph(withEntries('template', 'x', null, [{ node: null, path: 'document.template' }]), { u1: 'mau-moi' }).document!.template, 'mau-moi')
  const k = remapGraph(withEntries('key', 'mau-thu', null, [{ node: null, path: 'process.key' }]), { u1: 'Tên khác ✓' })
  assert.deepEqual([k.process.name, k.process.keySource], ['Tên khác ✓', 'name'])
  assert.deepEqual(remapGraph(withEntries('managers', '', null, [{ node: null, path: 'process.managers' }]), { u1: 'phong-b' }).process.managers, ['phong-b'])
})

test('remap column reaches every place a variable is held', () => {
  const g = withEntries('column', 'ma_cb', 'cb', [{ node: null, path: 'lookups[0].column' }], (x) => {
    x.tables[0].inputs.push({ var: 'cb_ma_cb', type: 'string', label: '' })
    x.screening = { criteria: [], normal: [], fields: ['cb_ma_cb', 'other'], context: ['cb_ma_cb'], attachment: false }
    x.document!.ledger = { amount: 'cb_ma_cb', unit: 'cb_ma_cb' }
    x.lookups.push({ order: 2, name: 'x', view: 'can_bo', column: 'ma_cb', from: 'cb_ma_cb' });
    (x.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.groupFrom = 'cb_ma_cb'
    x.nodes.push({ id: 'gw1', kind: 'branch', name: 'g', position: { x: 0, y: 0 }, size: { w: 1, h: 1 }, doc: '', timer: null, parts: {},
      props: { otherwise: false, rows: [{ id: 'r1', reason: '', when: [{ var: 'cb_ma_cb', op: '==', ref: 'cb_ma_cb' }, { var: 'a', op: '==', value: 'cb_ma_cb' }] }] } })
  })
  const r = remapGraph(g, { u1: 'ma_nv' })
  assert.equal(r.lookups[0].column, 'ma_nv')
  assert.equal(r.lookups[1].from, 'cb_ma_nv')
  assert.equal(r.tables[0].inputs.at(-1)!.var, 'cb_ma_nv')
  assert.deepEqual(r.screening!.fields, ['cb_ma_nv', 'other'])
  assert.deepEqual(r.screening!.context, ['cb_ma_nv'])
  assert.deepEqual(r.document!.ledger, { amount: 'cb_ma_nv', unit: 'cb_ma_nv' })
  assert.equal((r.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.groupFrom, 'cb_ma_nv')
  assert.deepEqual((r.nodes.find((n) => n.id === 'gw1') as BranchNode).props.rows[0].when, [{ var: 'cb_ma_nv', op: '==', ref: 'cb_ma_nv' }, { var: 'a', op: '==', value: 'cb_ma_cb' }])
  assert.equal(JSON.stringify(g).includes('ma_nv'), false)
})

test('a partial remap keeps the other entries untouched', () => {
  const g = minimal()
  g.imports = { unresolved: [
    { id: 'u1', kind: 'template', value: 'a', lookup: null, uses: [], mappedTo: null },
    { id: 'u2', kind: 'template', value: 'b', lookup: null, uses: [], mappedTo: null }] }
  const r = remapGraph(g, { u1: 'c' })
  assert.deepEqual(r.imports!.unresolved.map((u) => [u.id, u.mappedTo]), [['u2', null]])
})

test('refusals', () => {
  const g = withEntries('group', 'zz', null, [])
  const NO = 'Mục cần thay không có trong gói đã nạp', BAD = 'Giá trị thay không hợp lệ'
  for (const m of [null, [], 'x', { u9: 'a' }, { __proto__: null, u9: 'a' }, Object.create({ u1: 'a' })]) refuse(() => remapGraph(g, m), NO)
  refuse(() => remapGraph(minimal(), { u1: 'a' }), NO)
  refuse(() => remapGraph(g, Object.fromEntries(Array.from({ length: 101 }, (_, i) => [`u${i}`, 'a']))), NO)
  for (const v of ['', 1, null, 'A', 'a'.repeat(201), 'a\u0000', 'a${b}', 'é', '\ud800']) refuse(() => remapGraph(g, { u1: v }), BAD)
  refuse(() => remapGraph(withEntries('source', 'x', null, []), { u1: 'Bad' }), BAD)
  refuse(() => remapGraph(withEntries('template', 'x', null, []), { u1: 'a_b' }), BAD)
  refuse(() => remapGraph(withEntries('key', 'x', null, []), { u1: 'a#{b}' }), BAD)
  assert.doesNotThrow(() => remapGraph(withEntries('key', 'x', null, []), { u1: 'Tên Có Dấu' }))
})

test('remapping every entry clears the unresolved error', () => {
  const g = minimal()
  g.process.managers = ['zz']
  g.process.starters = ['zz']
  g.tables[0].inputs.push({ var: 'cb_luong', type: 'string', label: '' })
  const withEntriesAdded = imp(g, { keyStatus: 'new', callerRoles: ['phong-a'] })
  const ids = entries(withEntriesAdded).map((u) => u.id)
  assert.ok(ids.length >= 3)
  assert.ok(checkGraph(withEntriesAdded, ctx).findings.some((f) => f.code === 'unresolved'))
  const mapping = Object.fromEntries(entries(withEntriesAdded).map((u) => [u.id, { group: 'phong-a', column: 'don_vi', managers: 'phong-a' }[u.kind as 'group' | 'column' | 'managers']]))
  const r = remapGraph(withEntriesAdded, mapping)
  assert.equal(r.imports, null)
  assert.equal(checkGraph(r, ctx).findings.some((f) => f.code === 'unresolved'), false)
})

test('remap refuses a mapping when the graph holds no entries', () => refuse(() => remapGraph(minimal(), {}), 'Mục cần thay không có trong gói đã nạp'))

test('remap refuses a use path naming a lookup the graph does not have', () => {
  for (const [kind, path] of [['source', 'lookups[5].view'], ['column', 'lookups[5].column']] as [CanvasUnresolvedKind, string][]) {
    refuse(() => remapGraph(withEntries(kind, 'x', 'cb', [{ node: null, path }]), { u1: 'ab' }), 'Mục cần thay không có trong gói đã nạp')
  }
})

test('an inherited column name adds no column entry', () => {
  const g = minimal()
  g.tables[0].inputs.push({ var: 'cb_constructor', type: 'string', label: '' })
  assert.equal(imp(g).imports, null)
})

test('a column remap onto a column the table already uses is refused', () => {
  const g = withEntries('column', 'ma_cb', 'cb', [], (x) => x.tables[0].inputs.push({ var: 'cb_ma_cb', type: 'string', label: '' }, { var: 'cb_don_vi', type: 'string', label: '' }))
  refuse(() => remapGraph(g, { u1: 'don_vi' }), 'Giá trị thay không hợp lệ')
  assert.doesNotThrow(() => remapGraph(g, { u1: 'luong' }))
})

test('two columns of one table mapped to the same name are refused', () => {
  const g = minimal()
  g.tables[0].inputs.push({ var: 'cb_luong', type: 'number', label: '' }, { var: 'cb_ma_cb', type: 'string', label: '' })
  g.imports = { unresolved: [
    { id: 'u1', kind: 'column', value: 'luong', lookup: 'cb', uses: [], mappedTo: null },
    { id: 'u2', kind: 'column', value: 'ma_cb', lookup: 'cb', uses: [], mappedTo: null }] }
  refuse(() => remapGraph(g, { u1: 'don_vi', u2: 'don_vi' }), 'Giá trị thay không hợp lệ')
  assert.doesNotThrow(() => remapGraph(g, { u1: 'don_vi', u2: 'ho_ten' }))
})

const twoColumns = (inputs: string[]) => {
  const g = minimal()
  g.tables[0].inputs.push(...inputs.map((v) => ({ var: v, type: 'string' as const, label: '' })))
  g.imports = { unresolved: [
    { id: 'u1', kind: 'column', value: 'luong', lookup: 'cb', uses: [], mappedTo: null },
    { id: 'u2', kind: 'column', value: 'ma_cb', lookup: 'cb', uses: [], mappedTo: null }] }
  return g
}
const vars = (g: CanvasGraph) => g.tables[0].inputs.map((i) => i.var)

test('a chained column mapping that merges two variables is refused', () => {
  refuse(() => remapGraph(twoColumns(['cb_luong', 'cb_ma_cb']), { u1: 'ma_cb', u2: 'ma_cb' }), 'Giá trị thay không hợp lệ')
})

test('a chain that keeps variables apart renames each from its original name', () => {
  assert.deepEqual(vars(remapGraph(twoColumns(['cb_luong', 'cb_ma_cb']), { u1: 'ma_cb', u2: 'x' })), ['cb_found', 'cb_ma_cb', 'cb_x'])
})

test('a swap of two columns works', () => {
  assert.deepEqual(vars(remapGraph(twoColumns(['cb_luong', 'cb_ma_cb']), { u1: 'ma_cb', u2: 'luong' })), ['cb_found', 'cb_ma_cb', 'cb_luong'])
})

test('a duplicate the table already had is not blamed on the mapping', () => {
  const g = twoColumns(['cb_luong', 'cb_don_vi', 'cb_don_vi'])
  assert.deepEqual(vars(remapGraph(g, { u1: 'x' })), ['cb_found', 'cb_x', 'cb_don_vi', 'cb_don_vi'])
})
