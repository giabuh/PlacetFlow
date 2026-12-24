// SPDX-License-Identifier: Apache-2.0
// Findings and fixes for the allowed values of a rule-table output (spec 2026-11-09-output-values, "Checks").
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkGraph } from '../check.ts'
import { importUnresolved, remapGraph } from '../import.ts'
import { applyOps } from '../../../web/src/features/canvas/model/ops.ts'
import type { ApprovalNode, BranchNode, CanvasCheckCtx, CanvasFinding, CanvasGraph, CanvasOutputValue, CanvasTable, CanvasTableRow, StartNode } from '../types.ts'

const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const col = (thu_tu: number) => ({ kieu: 'text', thu_tu })
const sources = { can_bo: { cot: { ma_cb: col(1), don_vi: col(2), nhom: col(3) }, ca_nhan: true, cot_nhom_duyet: ['nhom'] } }
const ctx: CanvasCheckCtx = { sources, templates: [], roles: ['phong-a', 'ban-giam-doc'], callerGroups: [], isNewKey: false }
const node = (g: CanvasGraph, id: string) => g.nodes.find((n) => n.id === id)!
const out = (values: CanvasOutputValue[]) => ({ name: 'capDuyet', type: 'string' as const, label: 'Cấp duyệt', values })
const GROUP: CanvasOutputValue = { from: 'group', code: 'ban-giam-doc', label: 'Ban Giám đốc' }
const table = (values: CanvasOutputValue[], rows?: CanvasTableRow[]): CanvasTable => ({
  key: 'bangCap', file: 'bang-cap', fileId: 'bangCap', fileName: 'Bảng cấp', name: 'Bảng cấp', hit: 'FIRST', role: 'value',
  inputs: [{ var: 'soTien', type: 'number', label: 'Số tiền' }], outputs: [out(values)],
  rows: rows ?? [{ id: 'r1', cells: ['> 5'], out: ['"ban-giam-doc"'], note: '' }, { id: 'r2', cells: ['-'], out: ['"ban-giam-doc"'], note: '' }],
})
// minimal + a value-table Rule between the lookup and the reasons Rule; the approval reads its group from the result.
const graph = (values: CanvasOutputValue[] = [GROUP], rows?: CanvasTableRow[], mutate: (g: CanvasGraph) => unknown = () => {}) => {
  const g = minimal()
  g.tables.push(table(values, rows))
  g.nodes.push({ id: 'rule2', kind: 'rule', name: 'Tính cấp', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { table: 'bangCap' }, parts: {}, timer: null })
  g.edges.find((e) => e.id === 'f2')!.target = 'rule2'
  g.edges.push({ id: 'f2b', source: 'rule2', port: 'out', target: 'rule1', label: '' });
  (node(g, 'approval1') as ApprovalNode).props.groups = null;
  (node(g, 'approval1') as ApprovalNode).props.groupFrom = 'capDuyet'
  mutate(g)
  return g
}
const find = (g: CanvasGraph, code: string, c: CanvasCheckCtx = ctx) => checkGraph(g, c).findings.filter((f) => f.code === code)
const no = (g: CanvasGraph, code: string, c?: CanvasCheckCtx) => assert.deepEqual(find(g, code, c), [])
const apply = (g: CanvasGraph, f: CanvasFinding): CanvasGraph => applyOps(g, f.fix!.ops)

test('the sample graph is clean of value findings', () => {
  const codes = checkGraph(graph(), ctx).findings.map((f) => f.code)
  for (const c of ['cell-value-gone', 'choice-gone', 'value-group-gone', 'value-choice-gone', 'value-data-gone', 'output-twice', 'approver-result-invalid', 'table-no-otherwise', 'group-column', 'undefined-var']) assert.ok(!codes.includes(c), c)
})

test('cell-value-gone: a cell outside the list fires, an unfilled one does not', () => {
  const [f] = find(graph([GROUP], [{ id: 'r1', cells: ['> 5'], out: ['"da-xoa"'], note: '' }, { id: 'r2', cells: ['-'], out: ['"ban-giam-doc"'], note: '' }]), 'cell-value-gone')
  assert.equal(f.message, 'Quy tắc 1 của bảng "Bảng cấp" dùng một giá trị đã bị xoá khỏi "Cấp duyệt".')
  assert.equal(f.node, 'rule2')
  no(graph([GROUP], [{ id: 'r1', cells: ['> 5'], out: ['""'], note: '' }, { id: 'r2', cells: ['-'], out: ['"ban-giam-doc"'], note: '' }]), 'cell-value-gone')
})

test('choice-gone: a branch on an enum field or an output, and a table condition', () => {
  const branch = (v: string, value: string) => (g: CanvasGraph) => {
    g.nodes.push({ id: 'gw1', kind: 'branch', name: 'Rẽ', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { rows: [{ id: 'r1', when: [{ var: v, op: '==', value }], reason: '' }], otherwise: true }, parts: {}, timer: null })
  }
  const enumField = (g: CanvasGraph) => (node(g, 'start') as StartNode).props.fields.push({ id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }] })
  const [f] = find(graph([GROUP], undefined, (g) => { enumField(g); branch('loai', 'b')(g) }), 'choice-gone')
  assert.equal(f.message, 'Bước "Rẽ" đang chọn một giá trị đã bị xoá khỏi "Loại": hãy chọn lại')
  no(graph([GROUP], undefined, (g) => { enumField(g); branch('loai', 'a')(g) }), 'choice-gone')
  assert.equal(find(graph([GROUP], undefined, branch('capDuyet', 'truong-phong')), 'choice-gone').length, 1)
  no(graph([GROUP], undefined, branch('capDuyet', 'ban-giam-doc')), 'choice-gone')
  // a rule table comparing the output with a value no longer in the list
  const cond = (value: string) => (g: CanvasGraph) => g.tables.find((t) => t.key === 'mauThu_dieuKien')!.inputs.push({ var: 'capDuyet', type: 'string', label: '' }) && g.tables.find((t) => t.key === 'mauThu_dieuKien')!.rows.forEach((r) => r.cells.push(`== "${value}"`))
  assert.match(find(graph([GROUP], undefined, cond('zz')), 'choice-gone')[0].message, /^Quy tắc 1 của bảng ".*" so với một lựa chọn đã bị xoá khỏi "Cấp duyệt": hãy chọn lại$/)
  no(graph([GROUP], undefined, cond('ban-giam-doc')), 'choice-gone')
})

test('value-group-gone honours the org list and the import scan', () => {
  const g = graph([{ from: 'group', code: 'cu', label: 'Nhóm cũ' }, GROUP], [{ id: 'r1', cells: ['-'], out: ['"ban-giam-doc"'], note: '' }])
  assert.match(find(g, 'value-group-gone')[0].message, /^Nhóm "Nhóm cũ" không còn trong .+ này, nhưng "Cấp duyệt" vẫn dùng\.$/)
  no(g, 'value-group-gone', { ...ctx, roles: null })
  const scanned = importUnresolved(g, { roles: ctx.roles!, callerRoles: ['phong-a'], keyStatus: 'yours', sources })
  const u = scanned.imports!.unresolved.find((x) => x.kind === 'group' && x.value === 'cu')
  assert.ok(u)
  no(scanned, 'value-group-gone')
  // remapping it rewrites the list and the cells
  const done = remapGraph(scanned, { [u.id]: 'phong-a' })
  assert.ok(done.tables.find((t) => t.key === 'bangCap')!.outputs[0].values!.some((v) => v.code === 'phong-a'))
})

test('value-choice-gone', () => {
  const v: CanvasOutputValue[] = [{ from: 'choice', code: 'thiet-bi', field: 'loai', label: 'Thiết bị' }, GROUP]
  assert.equal(find(graph(v), 'value-choice-gone').length, 1)
  const withField = (g: CanvasGraph) => (node(g, 'start') as StartNode).props.fields.push({ id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'thiet-bi', name: 'Thiết bị' }] })
  no(graph(v, undefined, withField), 'value-choice-gone')
})

test('value-data-gone: gone column has no fix, a missing input column gets one', () => {
  const data = { from: 'data' as const, var: 'cb_nhom', label: 'Nhóm của người gửi' }
  const rows = [{ id: 'r1', cells: ['-'], out: ['cb_nhom'], note: '' }]
  const gone = find(graph([{ ...data, var: 'cb_ma_cb' }], rows), 'value-data-gone')
  assert.equal(gone.length, 1)
  assert.equal(gone[0].fix, undefined)
  const [f] = find(graph([data], rows), 'value-data-gone')
  assert.equal(f.fix!.ops.length, 1)
  const fixed = apply(graph([data], rows), f)
  no(fixed, 'value-data-gone')
  assert.deepEqual(fixed.tables.find((t) => t.key === 'bangCap')!.rows[0].cells, ['-', '-'])
  assert.equal(find(graph([data], rows, (g) => g.tables.find((t) => t.key === 'bangCap')!.inputs.push({ var: 'cb_nhom', type: 'string', label: '' }) && g.tables.find((t) => t.key === 'bangCap')!.rows[0].cells.push('-')), 'value-data-gone').length, 0)
})

test('output-twice', () => {
  const g = graph([GROUP], undefined, (x) => {
    x.tables.push({ ...table([GROUP]), key: 'bangHai', name: 'Bảng hai' })
    x.nodes.push({ ...node(x, 'rule2'), id: 'rule3', props: { table: 'bangHai' } } as CanvasGraph['nodes'][number])
  })
  assert.equal(find(g, 'output-twice').length, 1)
  no(graph([GROUP], undefined, (x) => x.tables.push({ ...table([GROUP]), key: 'bangHai', name: 'Bảng hai' })), 'output-twice') // no block uses it
  assert.match(find(g, 'output-twice')[0].message, /^Hai bảng cùng tính ra "Cấp duyệt"/)
  no(graph(), 'output-twice')
})

test('approver-result-invalid and group-column', () => {
  const custom: CanvasOutputValue[] = [{ from: 'custom', code: 'truong-phong', label: 'Trưởng phòng' }, GROUP]
  const [a] = find(graph(custom), 'approver-result-invalid')
  assert.match(a.message, /^Khối ".+" lấy người duyệt từ "Cấp duyệt", /)
  assert.match(a.message, /nhưng giá trị "Trưởng phòng" không phải nhóm\.$/)
  const noCatch = graph([GROUP], [{ id: 'r1', cells: ['> 5'], out: ['"ban-giam-doc"'], note: '' }])
  assert.match(find(noCatch, 'approver-result-invalid')[0].message, /nhưng bảng "Bảng cấp" chưa có dòng Còn lại\.$/)
  const blank = graph([GROUP], [{ id: 'r1', cells: ['> 5'], out: ['"ban-giam-doc"'], note: '' }, { id: 'r2', cells: ['-'], out: ['""'], note: '' }])
  assert.match(find(blank, 'approver-result-invalid')[0].message, /nhưng dòng Còn lại của bảng "Bảng cấp" chưa chọn giá trị\.$/)
  no(graph(), 'approver-result-invalid')
  no(graph(), 'group-column')
  // an output that is not a Lựa chọn column keeps the old finding
  const plain = graph([GROUP], undefined, (g) => { delete g.tables.find((t) => t.key === 'bangCap')!.outputs[0].values })
  assert.equal(find(plain, 'group-column').length, 1)
})

test('table-no-otherwise replaces undefined-var for a value table, and its fix clears it', () => {
  const g = graph([GROUP], [{ id: 'r1', cells: ['> 5'], out: ['"ban-giam-doc"'], note: '' }])
  const [f] = find(g, 'table-no-otherwise')
  assert.match(f.message, /^Bảng "Bảng cấp" chưa có dòng Còn lại: .* không khớp quy tắc nào sẽ không có ".+"\.$/)
  assert.deepEqual(find(g, 'undefined-var').filter((x) => x.var === 'capDuyet'), [])
  const fixed = apply(g, f)
  no(fixed, 'table-no-otherwise')
  assert.deepEqual(fixed.tables.find((t) => t.key === 'bangCap')!.rows.at(-1), { id: 'r2', cells: ['-'], out: ['""'], note: '' })
})

test('a single quote in a typed branch value is unsafe', () => {
  const g = graph([GROUP], undefined, (x) => x.nodes.push({ id: 'gw1', kind: 'branch', name: 'Rẽ', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { rows: [{ id: 'r1', when: [{ var: 'title', op: '==', value: "O'Neil" }], reason: '' }], otherwise: true }, parts: {}, timer: null }))
  assert.equal(find(g, 'text-unsafe').length, 1)
})

test('a branch on a Lựa chọn output against every listed code needs no "Còn lại"', () => {
  const two: CanvasOutputValue[] = [GROUP, { from: 'custom', code: 'truong-phong', label: 'Trưởng phòng' }]
  const branch = (codes: string[]) => (g: CanvasGraph) => g.nodes.push({ id: 'gw1', kind: 'branch', name: 'Rẽ', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { rows: codes.map((value, i) => ({ id: `r${i + 1}`, when: [{ var: 'capDuyet', op: '==', value }], reason: '' })), otherwise: false }, parts: {}, timer: null })
  assert.equal(find(graph(two, undefined, branch(['ban-giam-doc', 'truong-phong'])), 'branch-otherwise').length, 0)
  assert.equal(find(graph(two, undefined, branch(['ban-giam-doc'])), 'branch-otherwise').length, 1)
})

const brNode = (v: string, value: string) => (g: CanvasGraph) => g.nodes.push({ id: 'gw1', kind: 'branch', name: 'Rẽ', position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props: { rows: [{ id: 'r1', when: [{ var: v, op: '==', value }], reason: '' }], otherwise: false }, parts: {}, timer: null })
const CHOICE = (code: string) => ({ from: 'choice' as const, field: 'f1', code, label: code })

test('C1: approverEligible refuses COLLECT, empty and unlisted cells', async () => {
  const { approverEligible } = await import('../output-values.ts')
  const t = table([GROUP])
  const o = t.outputs[0]
  assert.equal(approverEligible(t, o), true)
  assert.equal(approverEligible({ ...t, hit: 'COLLECT' }, o), false)
  assert.equal(approverEligible({ ...t, rows: [{ id: 'r1', cells: ['> 5'], out: ['""'], note: '' }, t.rows[1]] }, o), false)
  assert.equal(approverEligible({ ...t, rows: [{ id: 'r1', cells: ['> 5'], out: ['"da-xoa"'], note: '' }, t.rows[1]] }, o), false)
})

test('C2: a branch over every listed value still needs Còn lại when a cell is empty or no catch-all', () => {
  const two: CanvasOutputValue[] = [GROUP, { from: 'custom', code: 'khac', label: 'Khác' }]
  const both = (g: CanvasGraph) => { brNode('capDuyet', 'ban-giam-doc')(g); (g.nodes.at(-1) as BranchNode).props.rows.push({ id: 'r2', when: [{ var: 'capDuyet', op: '==', value: 'khac' }], reason: '' }) }
  const rows = (a: string, b: string): CanvasTableRow[] => [{ id: 'r1', cells: ['> 5'], out: [a], note: '' }, { id: 'r2', cells: ['-'], out: [b], note: '' }]
  no(graph(two, rows('"ban-giam-doc"', '"khac"'), both), 'branch-otherwise')
  assert.equal(find(graph(two, rows('"ban-giam-doc"', '""'), both), 'branch-otherwise').length, 1)
  assert.equal(find(graph(two, rows('"ban-giam-doc"', '"zzz"'), both), 'branch-otherwise').length, 1)
  assert.equal(find(graph(two, [rows('"ban-giam-doc"', '"khac"')[0]], both), 'branch-otherwise').length, 1)
})

test('C9 + C13: a data value opens the set; an empty condition value is never choice-gone', () => {
  const data: CanvasOutputValue = { from: 'data', var: 'cb_nhom', label: 'N' }
  no(graph([GROUP, data], undefined, brNode('capDuyet', 'zzz')), 'choice-gone')
  assert.equal(find(graph([GROUP], undefined, brNode('capDuyet', 'zzz')), 'choice-gone').length, 1)
  no(graph([GROUP], undefined, brNode('capDuyet', '')), 'choice-gone')
})

test('C12: table-no-otherwise skips COLLECT tables', () => {
  const g = graph([GROUP], [{ id: 'r1', cells: ['> 5'], out: ['"ban-giam-doc"'], note: '' }])
  assert.equal(find(g, 'table-no-otherwise').length, 1)
  g.tables.find((t) => t.key === 'bangCap')!.hit = 'COLLECT'
  no(g, 'table-no-otherwise')
})

test('C4: the Còn lại fix switches UNIQUE to FIRST', () => {
  const g = graph([GROUP], [{ id: 'r1', cells: ['> 5'], out: ['"ban-giam-doc"'], note: '' }], (x) => { x.tables.find((t) => t.key === 'bangCap')!.hit = 'UNIQUE' })
  const r = apply(g, find(g, 'table-no-otherwise')[0])
  assert.equal(r.tables.find((t) => t.key === 'bangCap')!.hit, 'FIRST')
})

test('C8: cell-value-gone also covers number outputs', () => {
  const g = graph([GROUP], undefined, (x) => {
    const t = x.tables.find((y) => y.key === 'bangCap')!
    t.outputs.push({ name: 'diem', type: 'number', label: 'Điểm', values: [{ from: 'custom', code: 1, label: 'Một' }] })
    t.rows.forEach((r) => r.out.push('2'))
  })
  assert.equal(find(g, 'cell-value-gone').length, 2)
})

test('C5 + C6: remapping a group onto an existing code drops the duplicate and rewrites conditions and cells', () => {
  const custom: CanvasOutputValue = { from: 'custom', code: 'phong-a', label: 'A' }
  const g = graph([GROUP, custom, { from: 'group', code: 'phong-x', label: '' }], undefined, (x) => {
    brNode('capDuyet', 'phong-x')(x)
    x.tables.push({ key: 't2', role: 'value', hit: 'FIRST', name: 't2', inputs: [{ var: 'capDuyet', type: 'string', label: '' }], outputs: [{ name: 'z', type: 'string', label: '', values: null }], rows: [{ id: 'r1', cells: ['== "phong-x"'], out: ['"1"'], note: '' }, { id: 'r2', cells: ['!= "phong-x"'], out: ['"2"'], note: '' }] } as unknown as CanvasTable)
  })
  g.imports = { unresolved: [{ id: 'u1', kind: 'group', value: 'phong-x', lookup: null, uses: [{ node: null, path: 'tables[bangCap].outputs[0].values' }], mappedTo: null }] }
  const r = remapGraph(g, { u1: 'phong-a' })
  assert.deepEqual(r.tables.find((t) => t.key === 'bangCap')!.outputs[0].values!.map((v) => v.code), ['ban-giam-doc', 'phong-a'])
  assert.equal((node(r, 'gw1') as BranchNode).props.rows[0].when[0].value, 'phong-a')
  assert.deepEqual(r.tables.find((t) => t.key === 't2')!.rows.map((x) => x.cells[0]), ['== "phong-a"', '!= "phong-a"'])
})

test('cell-value: a number compared with nothing is an error; text and filled numbers are not', () => {
  const rest = { id: 'r2', cells: ['-'], out: ['"ban-giam-doc"'], note: '' }
  const [f] = find(graph([GROUP], [{ id: 'r1', cells: ['== ""'], out: ['"ban-giam-doc"'], note: '' }, rest]), 'cell-value')
  assert.deepEqual([f.severity, f.node, f.table, f.row, f.var], ['error', 'rule2', 'bangCap', 'r1', 'soTien'])
  no(graph(), 'cell-value')
})
