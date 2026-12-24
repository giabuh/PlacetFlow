// SPDX-License-Identifier: Apache-2.0
// Tests for the graph shape check: one mutation per rule group, each asserting the path and the reason.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { checkGraphShape } from '../shape.ts'
import { defaultWorkspace } from '../../studio/workspace.ts'

type ShapeNode = {
  id: string; kind: string; name: string; position: { x: number; y: number }; size: { w: number; h: number }
  doc?: string
  props: Record<string, unknown> & {
    fields?: Record<string, unknown>[]
    rows?: { id: string; when: Record<string, unknown>[]; reason: string }[]
    decisions?: string[]
    groups?: unknown[]
  }
  parts: Record<string, unknown>
  timer: { id: string; duration: string; edge: string | null } | null
  [key: string]: unknown
}
type ShapeEdge = { id: string; source: string; port: string; target: string; label: string; [key: string]: unknown }
type ShapeGraph = {
  format?: string
  process: { key: string; keySource: string; name: string; description: string; department: string; managers: unknown[]; starters: unknown[] | null; licence: { id: string; copyright: unknown[] } | null; doc: string }
  layout: string
  viewOnly: { reasons: unknown[] } | null
  lookups: { order: number; name: string; view: string; column: string; from: string }[]
  tables: { key: string; file: string; fileId: string; fileName: string; name: string; hit: string; role: string; inputs: unknown[]; outputs: Record<string, unknown>[]; rows: { id: string; cells: unknown[]; out: unknown[]; note: string }[] }[]
  screening: { criteria: unknown[]; normal: unknown[]; fields: unknown[]; context: unknown[]; attachment: boolean } | null
  document: { template: string | null; ledger: { amount: string; unit: string } | null } | null
  nodes: ShapeNode[]
  edges: ShapeEdge[]
  notes: Record<string, unknown>[]
  imports: { unresolved: ({ id: string; kind: string; value: string; lookup: string | null; uses: unknown[]; mappedTo: string | null })[] } | null
  dropped: unknown[]
}

const minimal = (): ShapeGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const nodeOf = (g: ShapeGraph, id: string) => g.nodes.find((n) => n.id === id)
const plain = (id: string, kind: string, props: ShapeNode['props'] = {}): ShapeNode => ({ id, kind, name: id, position: { x: 0, y: 0 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null })
const cond = (var_ = 'cb_found') => ({ var: var_, op: '==', value: true })
const branch = (rows: { id: string; when: Record<string, unknown>[]; reason: string }[]) => plain('gw1', 'branch', { rows, otherwise: true })
const expectFinding = (g: unknown, path: string, reason: string) => {
  const r = checkGraphShape(g)
  assert.equal(r.ok, false)
  const hit = r.findings.find((f) => f.jsonPath === path && f.message.endsWith(`: ${reason}`))
  assert.ok(hit, `no finding ${path}: ${reason} in ${JSON.stringify(r.findings.map((f) => f.message))}`)
  assert.equal(hit.severity, 'error')
  assert.equal(hit.code, 'shape')
  return hit
}

test('minimal graph passes', () => {
  assert.deepEqual(checkGraphShape(minimal()), { ok: true, findings: [] })
})

test('objects need exactly their keys', () => {
  const g = minimal()
  g.nodes[1].extra = 1
  delete g.nodes[1].doc
  g.nodes[1].props.more = 1
  expectFinding(g, 'nodes[1].extra', 'thuộc tính không được hỗ trợ')
  expectFinding(g, 'nodes[1].doc', 'thiếu thuộc tính')
  const hit = expectFinding(g, 'nodes[1].props.more', 'thuộc tính không được hỗ trợ')
  assert.equal(hit.node, 'approval1')
})

test('caps', () => {
  const g = minimal()
  for (let i = 0; i < 201; i++) g.nodes.push(plain(`n${i}`, 'lookup'))
  expectFinding(g, 'nodes', 'quá nhiều mục (tối đa 200)')
  const b = minimal()
  b.nodes.push(branch(Array.from({ length: 51 }, (_, i) => ({ id: `r${i}`, when: [cond()], reason: '' }))))
  expectFinding(b, 'nodes[8].props.rows', 'quá nhiều mục (tối đa 50)')
  const c = minimal()
  c.nodes.push(branch([{ id: 'r1', when: Array.from({ length: 11 }, () => cond()), reason: '' }]))
  expectFinding(c, 'nodes[8].props.rows[0].when', 'quá nhiều mục (tối đa 10)')
})

test('input caps hold at the limit and fail one past it', () => {
  const enumField = () => ({ id: 'e', name: 'e', type: 'enum', required: false, values: [] as unknown[] })
  const unresolved = () => ({ id: 'u1', kind: 'group', value: 'x', lookup: null, uses: [] as unknown[], mappedTo: null })
  const scr = (g: ShapeGraph) => (g.screening = { criteria: [], normal: [], fields: [], context: [], attachment: false })
  // [path, cap, getter of the array to pad (creating its parent when the fixture lacks it)]
  const caps: [string, number, (g: ShapeGraph) => unknown[]][] = [
    ['edges', 400, (g) => g.edges], ['notes', 100, (g) => g.notes], ['tables', 9, (g) => g.tables], ['lookups', 20, (g) => g.lookups],
    ['tables[0].inputs', 10, (g) => g.tables[0].inputs], ['tables[0].outputs', 50, (g) => g.tables[0].outputs],
    ['tables[0].rows', 200, (g) => g.tables[0].rows], ['tables[0].rows[0].cells', 10, (g) => g.tables[0].rows[0].cells],
    ['tables[0].rows[0].out', 50, (g) => g.tables[0].rows[0].out],
    ['graph.screening.criteria', 50, (g) => scr(g).criteria], ['graph.screening.normal', 50, (g) => scr(g).normal],
    ['graph.screening.fields', 50, (g) => scr(g).fields], ['graph.screening.context', 50, (g) => scr(g).context],
    ['graph.viewOnly.reasons', 20, (g) => (g.viewOnly = { reasons: [] }).reasons],
    ['process.managers', 20, (g) => g.process.managers], ['process.starters', 20, (g) => (g.process.starters = [])],
    ['process.licence.copyright', 50, (g) => (g.process.licence = { id: 'apache-2.0', copyright: [] }).copyright],
    ['nodes[1].props.groups', 20, (g) => g.nodes[1].props.groups!],
    ['nodes[0].props.fields', 100, (g) => g.nodes[0].props.fields!],
    ['nodes[0].props.fields[0].values', 200, (g) => (g.nodes[0].props.fields = [enumField()])[0].values as unknown[]],
    ['graph.imports.unresolved', 100, (g) => (g.imports = { unresolved: [] }).unresolved],
    ['graph.imports.unresolved[0].uses', 200, (g) => (g.imports = { unresolved: [unresolved()] }).unresolved[0].uses],
    ['dropped', 50, (g) => g.dropped],
  ]
  for (const [path, cap, arr] of caps) {
    for (const over of [false, true]) {
      const g = minimal()
      const a = arr(g)
      a.length = 0
      while (a.length < cap + (over ? 1 : 0)) a.push(0) // junk items add other findings, never a cap finding
      const hit = checkGraphShape(g).findings.some((f) => f.jsonPath === path && f.message.includes(": quá nhiều mục"))
      assert.ok(hit === over, `${path} at ${cap + (over ? 1 : 0)}: cap finding ${hit}`)
    }
  }
})

test('mappedTo can only be null: the server sets it, never the client', () => {
  const g = minimal()
  g.imports = { unresolved: [{ id: 'u1', kind: 'group', value: 'x', lookup: null, uses: [], mappedTo: 'x' }] }
  expectFinding(g, 'graph.imports.unresolved[0].mappedTo', 'giá trị không được hỗ trợ')
  g.imports.unresolved[0].mappedTo = null
  assert.ok(checkGraphShape(g).ok)
})

test('ids and uniqueness', () => {
  let g = minimal()
  g.nodes[1].id = 'a b'
  expectFinding(g, 'nodes[1].id', 'mã không hợp lệ')
  g = minimal()
  g.nodes.push(branch([{ id: 'R1', when: [cond()], reason: '' }]))
  expectFinding(g, 'nodes[8].props.rows[0].id', 'mã không hợp lệ')
  g = minimal()
  g.nodes.push(plain('lookup1', 'lookup'))
  expectFinding(g, 'nodes[8].id', 'trùng mã "lookup1"')
  g = minimal()
  g.nodes[5].id = 'moTa'
  expectFinding(g, 'nodes[5].id', 'trùng mã "moTa"')
  g = minimal()
  g.nodes.push(branch([{ id: 'a', when: [cond()], reason: '' }, { id: 'a', when: [cond()], reason: '' }]))
  expectFinding(g, 'nodes[8].props.rows[1].id', 'trùng mã "a"')
  g = minimal()
  g.tables.push({ ...structuredClone(g.tables[0]), file: 'x' })
  expectFinding(g, 'tables[1].key', 'trùng mã "mauThu_dieuKien"')
  g = minimal()
  g.lookups.push({ ...g.lookups[0] })
  expectFinding(g, 'lookups[1].name', 'trùng mã "cb"')
  g = minimal()
  g.nodes[0].props.fields![1].id = 'title'
  expectFinding(g, 'nodes[0].props.fields[1].id', 'trùng mã "title"')
})

test('strings', () => {
  let g = minimal()
  g.nodes[1].name = 'x'.repeat(201)
  expectFinding(g, 'nodes[1].name', 'quá dài (tối đa 200 ký tự)')
  g = minimal()
  g.nodes[1].name = '${x}'
  expectFinding(g, 'nodes[1].name', 'không được chứa ${ hoặc #{')
  g = minimal()
  g.notes.push({ id: 'note1', text: '#{x}', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null })
  expectFinding(g, 'notes[0].text', 'không được chứa ${ hoặc #{')
  g = minimal()
  g.tables[0].rows[0].cells[0] = '== "${x}"'
  assert.equal(checkGraphShape(g).ok, true)
  g = minimal()
  g.nodes[1].name = 'é'
  expectFinding(g, 'nodes[1].name', 'chứa ký tự điều khiển hoặc không chuẩn Unicode NFC')
  g = minimal()
  g.nodes[1].doc = '\u0007'
  expectFinding(g, 'nodes[1].doc', 'chứa ký tự điều khiển hoặc không chuẩn Unicode NFC')
  g = minimal()
  g.process.licence = { id: 'MIT; rm', copyright: [] }
  expectFinding(g, 'process.licence.id', 'mã không hợp lệ')
})

test('numbers', () => {
  let g = minimal()
  g.nodes[1].position.x = 1e7
  expectFinding(g, 'nodes[1].position.x', 'phải là số trong khoảng ±1000000')
  g = minimal()
  g.nodes[1].size.w = NaN
  expectFinding(g, 'nodes[1].size.w', 'phải là số trong khoảng ±1000000')
  g = minimal()
  g.nodes[1].size.h = 0
  expectFinding(g, 'nodes[1].size.h', 'phải là số trong khoảng ±1000000')
})

test('kind rules', () => {
  let g = minimal()
  g.nodes[1].props.decisions = ['tu-choi']
  expectFinding(g, 'nodes[1].props.decisions', 'giá trị không được hỗ trợ')
  g = minimal()
  g.nodes[1].props.decisions = ['tu-choi', 'duyet']
  expectFinding(g, 'nodes[1].props.decisions', 'giá trị không được hỗ trợ')
  g = minimal()
  g.edges[0].source = 'lookup1'
  g.edges[0].port = 'duyet'
  expectFinding(g, 'edges[0].port', 'đường ra không có trên khối này')
  g = minimal()
  g.edges[0].target = 'nope'
  expectFinding(g, 'edges[0].target', 'trỏ tới khối không có')
  g = minimal()
  g.notes.push({ id: 'note1', text: '', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: 'note1Link' })
  expectFinding(g, 'notes[0].linkId', 'sai kiểu dữ liệu')
  g = minimal()
  g.nodes[0].props.fields![0].type = 'bogus'
  expectFinding(g, 'nodes[0].props.fields[0].type', 'giá trị không được hỗ trợ')
  g = minimal()
  g.nodes[0].props.fields![0] = { id: 'e', name: 'e', type: 'enum', required: false }
  expectFinding(g, 'nodes[0].props.fields[0].values', 'thiếu thuộc tính')
  g = minimal()
  g.nodes[7].timer!.edge = 'f1'
  expectFinding(g, 'nodes[7].timer.edge', 'trỏ tới khối không có')
  g = minimal()
  g.nodes.push(branch([{ id: 'r1', when: [{ var: 'x', op: '==' }], reason: '' }]))
  expectFinding(g, 'nodes[8].props.rows[0].when[0].value', 'thiếu thuộc tính')
})

test('nesting deeper than 8 levels is refused first', () => {
  const g = minimal()
  g.nodes.push(branch([{ id: 'r1', when: [{ var: 'x', op: '==', value: [[[1]]] }], reason: '' }]))
  const r = checkGraphShape(g)
  assert.equal(r.findings.length, 1)
  assert.ok(r.findings[0].message.endsWith('các phần lồng nhau quá sâu'))
  assert.ok(!r.findings[0].message.includes('nodes['))
})

test('stops at 20 findings', () => {
  const g = minimal()
  for (const n of [...g.nodes, ...g.edges] as Record<string, unknown>[]) { n.name = '${x}'; n.doc = '${y}'; n.label = '${z}' }
  const r = checkGraphShape(g)
  assert.equal(r.findings.length, 20)
  assert.equal(r.ok, false)
})

test('non-objects do not throw', () => {
  for (const v of [null, 1, 'x', [], {}]) assert.equal(checkGraphShape(v).ok, false)
})

test('a rejected node list yields one finding and no endpoint noise', () => {
  const g = minimal()
  for (let i = 0; i < 193; i++) g.nodes.push(plain(`n${i}`, 'lookup'))
  g.notes.push({ id: 'note1', text: '', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: 'start', linkId: 'note1Link' })
  const r = checkGraphShape(g)
  assert.deepEqual(r.findings.map((f) => [f.jsonPath, f.message]), [['nodes', 'Bản thiết kế có chỗ chưa hợp lệ: quá nhiều mục (tối đa 200)']])
})

test('licence lines may not end in a dash', () => {
  let g = minimal()
  g.process.licence = { id: 'MIT-', copyright: [] }
  expectFinding(g, 'process.licence.id', 'mã không hợp lệ')
  g = minimal()
  g.process.licence = { id: 'MIT', copyright: ['ok', 'Foo -'] }
  expectFinding(g, 'process.licence.copyright[1]', 'mã không hợp lệ')
})

test('table rows match their columns', () => {
  let g = minimal()
  g.tables[0].rows[0].cells = []
  expectFinding(g, 'tables[0].rows[0].cells', 'số ô không khớp với số cột vào')
  g = minimal()
  g.tables[0].rows[0].out.push('"x"')
  expectFinding(g, 'tables[0].rows[0].out', 'số ô không khớp với số cột ra')
})

test('timer edge agrees with the timer port edge', () => {
  const g = minimal()
  g.nodes[7].timer!.edge = null
  expectFinding(g, 'nodes[7].timer.edge', 'trỏ tới khối không có')
})

test('types', () => {
  let g = minimal()
  g.format = 'x'
  expectFinding(g, 'graph.format', 'giá trị không được hỗ trợ')
  g = minimal()
  delete g.format
  assert.equal(checkGraphShape(g).findings.length, 1)
  g = minimal()
  g.nodes.push(branch([{ id: 'r1', when: [{ var: 'x', op: '==', value: 1, ref: 'y' }], reason: '' }]))
  expectFinding(g, 'nodes[8].props.rows[0].when[0].ref', 'thuộc tính không được hỗ trợ')
  g = minimal()
  g.nodes.push(branch([{ id: 'r1', when: [{ var: 'x', op: '=', value: 1 }], reason: '' }]))
  expectFinding(g, 'nodes[8].props.rows[0].when[0].op', 'giá trị không được hỗ trợ')
  g = minimal()
  g.lookups[0].order = 1.5
  expectFinding(g, 'lookups[0].order', 'sai kiểu dữ liệu')
})

test('depth boundary: 8 passes, 9 fails with the path', () => {
  const g = minimal()
  g.nodes.push(branch([{ id: 'r1', when: [{ var: 'x', op: '==', value: 1 }], reason: '' }]))
  assert.equal(checkGraphShape(g).ok, true)
  g.nodes[8].props.rows![0].when[0].value = [[]]
  const r = checkGraphShape(g)
  assert.equal(r.findings[0].jsonPath, 'nodes[8].props.rows[0].when[0].value[0]')
  assert.ok(r.findings[0].message.endsWith('các phần lồng nhau quá sâu'))
})

test('lookup data objects are reserved by rank', () => {
  const g = minimal()
  g.lookups[0].order = 2
  g.notes.push({ id: 'lookup_1_cb', text: '', position: { x: 0, y: 0 }, size: { w: 200, h: 90 }, attachedTo: null, linkId: null })
  expectFinding(g, 'notes[0].id', 'trùng mã "lookup_1_cb"')
})

test('licence id may not contain a double dash', () => {
  const g = minimal()
  g.process.licence = { id: 'GPL-2.0--x', copyright: [] }
  expectFinding(g, 'process.licence.id', 'mã không hợp lệ')
})

test('timer edge pointing at another edge, and a timer port edge without a timer', () => {
  let g = minimal()
  g.nodes[7].timer!.edge = 'f5'
  expectFinding(g, 'nodes[7].timer.edge', 'trỏ tới khối không có')
  g = minimal()
  g.nodes[7].timer = null
  expectFinding(g, 'edges[8].port', 'đường ra không có trên khối này')
})

test('depth 8 really nests to 8', () => {
  const g = minimal()
  g.nodes.push(branch([{ id: 'r1', when: [{ var: 'x', op: '==', value: [] }], reason: '' }]))
  const r = checkGraphShape(g)
  assert.ok(r.findings.every((f) => !f.message.endsWith('các phần lồng nhau quá sâu')))
  assert.equal(r.findings[0].jsonPath, 'nodes[8].props.rows[0].when[0].value')
  assert.ok(r.findings[0].message.endsWith(': sai kiểu dữ liệu'))
})

test('output values: valid lists pass, bad ones fail at outputs[i].values', () => {
  const withValues = (type: string, values: unknown[], role = 'value') => {
    const g = minimal()
    g.tables[0].role = role
    g.tables[0].outputs[0] = { name: 'reason', type, label: '', values }
    return g
  }
  const fails = (g: ShapeGraph, path: string) => {
    const r = checkGraphShape(g)
    assert.equal(r.ok, false)
    assert.ok(r.findings.some((f) => f.jsonPath!.startsWith(path)), JSON.stringify(r.findings.map((f) => f.jsonPath)))
  }
  const P = 'tables[0].outputs[0].values'
  const ok = [{ from: 'group', code: 'ban-giam-doc', label: 'BGĐ' }, { from: 'choice', code: 'thiet-bi', field: 'loaiChi', label: 'Thiết bị' },
    { from: 'custom', code: 'truong-phong', label: 'T' }, { from: 'data', var: 'cb_nhom', label: 'N' }]
  assert.deepEqual(checkGraphShape(withValues('string', ok)), { ok: true, findings: [] })
  assert.deepEqual(checkGraphShape(withValues('string', [])), { ok: true, findings: [] })
  assert.deepEqual(checkGraphShape(withValues('number', [{ from: 'custom', code: 2 }])), { ok: true, findings: [] })
  assert.deepEqual(checkGraphShape(withValues('boolean', [{ from: 'custom', code: true, label: 'Có' }, { from: 'custom', code: false, label: 'Không' }])), { ok: true, findings: [] })
  fails(withValues('string', ok, 'reasons'), P)
  fails(withValues('string', [ok[0], ok[0]]), P)
  fails(withValues('string', [{ from: 'custom', code: 'Ban GD', label: '' }]), P)
  fails(withValues('number', [{ from: 'custom', code: 'x', label: '' }]), P)
  fails(withValues('boolean', [{ from: 'custom', code: true }, { from: 'custom', code: false }, { from: 'custom', code: true }]), P)
  fails(withValues('number', [{ from: 'data', var: 'cb_nhom', label: '' }]), P)
})

test('page blocks nest as deep as the workspace allows, and hostile depth is still refused', () => {
  const withBlocks = (blocks: unknown) => {
    const g = JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
    g.process.workspace = { ...defaultWorkspace(), pages: [{ id: 'x', kind: 'custom', title: 'X', audience: [], nav: true, blocks }] }
    return checkGraphShape(g).findings.map((f) => f.jsonPath)
  }
  const nested = (levels: number): unknown => (levels === 1 ? { id: 'b1', type: 'records', fields: { hide: ['phone'], labels: { title: 'Tên' } } } : { id: `b${levels}`, type: 'section', children: [nested(levels - 1)] })
  assert.deepEqual(withBlocks([nested(2)]), [])
  assert.deepEqual(withBlocks([nested(4)]), [])
  assert.deepEqual(withBlocks([nested(5)]), ['process.workspace'])
  let deep: unknown = {}
  for (let i = 0; i < 100_000; i++) deep = { a: deep }
  assert.deepEqual(withBlocks([{ id: 'b', type: 'records', fields: deep }]), ['process.workspace'])
  assert.deepEqual(withBlocks(deep), ['process.workspace'])
})
