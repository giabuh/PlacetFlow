// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import type { BranchNode, CanvasCondition, CanvasField, CanvasGraph, CanvasTable, StaffNode } from '../../canvas/types.ts'
import { importUnresolved, remapGraph } from '../../canvas/import.ts'
import { packageToGraph } from '../../canvas/read.ts'
import { graphToPackage } from '../../canvas/write.ts'
import { checkGraphShape } from '../../canvas/shape.ts'
import { flowOf, resolveApp } from '../app.ts'
import { MAX_PACKAGE, pack, readPackage, slotUses, unpack, type Package } from '../package.ts'
import { instantiate } from '../solution.ts'
import { templates } from '../templates.ts'
import { plugins, purchase, REGISTER, registers, sources } from '../fixtures/purchase.ts'

const packed = (g: CanvasGraph, id = g.process.key): Package => {
  const p = pack(g, { id, version: '1.0.0', registers, plugins })
  if ('problems' in p) throw new Error(p.problems.join(' · '))
  return p
}
const problems = (v: unknown) => { const r = readPackage(v); return 'problems' in r ? r.problems : [] }
const changed = (edit: (p: Package) => void) => { const p = structuredClone(packed(purchase())); edit(p); return p }
// The order in which the fixture mentions its groups.
const local = { slots: { 'nhom-1': 'canary-quan-ly', 'nhom-2': 'canary-nhan-vien', 'nhom-3': 'canary-kho', 'nhom-4': 'canary-giam-doc', 'nhom-5': 'canary-doi-a',
  'nhom-6': 'canary-doi-b', 'nhom-7': 'canary-truong-phong', 'nhom-8': 'canary-xem' },
  registers: { 'so-1': REGISTER }, workflows: { 'quy-trinh-1': 'canary-bao-tri' }, sources: { nguon_1: 'canary_nhan_su', nguon_2: 'canary_kho' } }

for (const m of templates) test(m.id + ' survives sharing and installing with the same groups', () => {
  const g = instantiate(m, 'manager', 'starter', m.steps.map((_, i) => 'team-' + i))
  const p = packed(g)
  assert.deepEqual(p.slots.map((s) => s.name), ['Quản lý ứng dụng', 'Người tạo hồ sơ', ...m.steps.map((s) => s.name)])
  assert.deepEqual([p.registers, p.requirements], [[], []])
  const back = unpack(p, { slots: Object.fromEntries(p.slots.map((s, i) => [s.id, ['manager', 'starter', ...m.steps.map((_, k) => 'team-' + k)][i]])), registers: {} })
  assert.deepEqual(back, g)
  graphToPackage(back, { sources: {} })
  assert.deepEqual(resolveApp(flowOf(back), back.process.workspace).findings, [])
})

test('approval, branch, rules, a plugin and customized pages come back the same, without what was local', () => {
  const g = purchase()
  const back = unpack(packed(g), local)
  const expected = purchase()
  Object.assign(expected.process, { department: '', doc: '', licence: { id: 'Apache-2.0', copyright: ['2026 PlacetFlow'] } })
  Object.assign(expected, { notes: [], dropped: [] })
  for (const n of expected.nodes) n.doc = ''
  for (const t of expected.tables) for (const r of t.rows) r.note = ''
  const plugin = expected.nodes.find((n) => n.kind === 'plugin')!
  plugin.props.config = { retries: 3 }
  // What a group is called is local too: its slot name takes the place.
  assert.deepEqual(back.tables[0].outputs[0].values!.map((v) => v.label), ['Nhóm nhận việc từ “Cấp duyệt” 2', 'Nhóm nhận việc từ “Cấp duyệt”'])
  for (const x of [back, expected]) for (const v of x.tables[0].outputs[0].values!) v.label = ''
  assert.deepEqual(back, expected)
  const shape = structuredClone(back)
  delete shape.process.workspace
  assert.deepEqual(checkGraphShape(shape).findings, [])
  const { bpmn, dmns } = graphToPackage(back, { sources })
  const reopened = packageToGraph({ bpmn, dmns: Object.entries(dmns).map(([name, xml]) => ({ name: 'mua-hang.' + name + '.dmn', xml })) }, { sources, templates: [] }).graph
  assert.equal(reopened.viewOnly, null)
  assert.equal(reopened.imports, null)
  assert.deepEqual(resolveApp(flowOf(back), back.process.workspace).findings, [])
})

test('nothing that belongs to one organization is in the file', () => {
  const text = JSON.stringify(packed(purchase()))
  assert.doesNotMatch(text, /canary|987654321|0912/i)
  assert.ok(!text.includes(REGISTER))
})

test('codes a person picks in a form are groups when a step takes its group from that field', () => {
  const g = purchase()
  const fields = (x: CanvasGraph) => (x.nodes[0].props as { fields: CanvasField[] }).fields
  fields(g).at(-1)!.values = [{ id: 'canary-doi-a', name: 'Đội A canary' }, { id: 'canary-doi-b', name: 'Đội B canary' }]
  Object.assign(g.nodes.find((n) => n.id === 'staff2')!.props, { groups: null, groupFrom: 'ca' })
  g.process.workspace!.pages[1].blocks[0].when = [{ field: 'ca', op: 'eq', value: 'canary-doi-b' }]
  const p = packed(g)
  assert.doesNotMatch(JSON.stringify(p), /canary/i)
  const back = unpack(p, { ...local, slots: { ...local.slots, 'nhom-4': 'doi-a', 'nhom-5': 'doi-b', 'nhom-6': 'giam-doc' } })
  assert.deepEqual(fields(back).at(-1)!.values, [{ id: 'doi-a', name: 'Nhóm nhận việc từ “Ca nhận hàng”' }, { id: 'doi-b', name: 'Nhóm nhận việc từ “Ca nhận hàng” 2' }])
  assert.equal(back.process.workspace!.pages[1].blocks[0].when![0].value, 'doi-b')
})

test('the file names what the installer has to bring', () => {
  const p = packed(purchase())
  assert.deepEqual(p.slots.find((s) => s.id === 'nhom-3'), { id: 'nhom-3', name: 'Người tạo hồ sơ 2', use: 'Tạo hồ sơ · Xử lý bước “Nhận hàng” · Xem trang “Bảng kho”' })
  assert.deepEqual(p.registers, [{ ...registers[0], id: 'so-1' }])
  assert.deepEqual(p.requirements, [
    { id: 'mst-check', version: '1.4.0' },
    { id: 'nguon_1', kind: 'source', name: 'Nguồn dữ liệu 1', columns: ['chuc_vu', 'ma_nv'] },
    { id: 'nguon_2', kind: 'source', name: 'Nguồn dữ liệu 2', columns: ['bo_phan', 'ma_phieu', 'trang_thai'] },
    { id: 'quy-trinh-1', kind: 'workflow', name: 'Báo hỏng' }])
})

test('slots install through the same replacement the Canvas uses for an imported process', () => {
  const p = packed(purchase())
  const same = Object.fromEntries(p.slots.map((s) => [s.id, s.id]))
  const scanned = importUnresolved(unpack(p, { ...local, slots: same }), { roles: [], callerRoles: Object.values(same), keyStatus: 'yours' })
  const groups = scanned.imports!.unresolved.filter((u) => u.kind === 'group')
  const by = remapGraph(scanned, Object.fromEntries(groups.map((u) => [u.id, local.slots[u.value as keyof typeof local.slots]])))
  const direct = unpack(p, local)
  assert.deepEqual(by.process.managers, direct.process.managers)
  assert.deepEqual(by.process.starters, direct.process.starters)
  assert.deepEqual(by.tables[0].outputs, direct.tables[0].outputs)
  assert.deepEqual(by.tables[0].rows.map((r) => r.out), direct.tables[0].rows.map((r) => r.out))
})

test('one local group can fill several slots', () => {
  const g = unpack(packed(purchase()), { ...local, slots: Object.fromEntries(Object.keys(local.slots).map((s) => [s, 'mot-nhom'])) })
  assert.deepEqual(g.process.starters, ['mot-nhom'])
  assert.deepEqual(g.tables[0].outputs[0].values!.map((v) => v.code), ['mot-nhom'])
  assert.deepEqual(g.process.workspace!.pages[1].audience, ['mot-nhom'])
  delete g.process.workspace
  assert.deepEqual(checkGraphShape(g).findings, [])
})

test('a local group that looks like a slot is not confused with one', () => {
  const g = instantiate(templates[0], 'nhom-2', 'nhom-1', ['nhom-1', 'nhom-3'])
  const p = packed(g)
  const back = unpack(p, { slots: Object.fromEntries(p.slots.map((s, i) => [s.id, ['nhom-2', 'nhom-1', 'nhom-3'][i]])), registers: {} })
  assert.deepEqual(back, g)
})

test('installing waits for every group and register, and leaves sources and linked workflows to finish on the Canvas', () => {
  const p = packed(purchase())
  assert.throws(() => unpack(p, { ...local, slots: { ...local.slots, 'nhom-3': '' } }), /Người tạo hồ sơ 2/)
  assert.throws(() => unpack(p, { ...local, registers: {} }), /Danh mục vật tư/)
  assert.throws(() => unpack(p, { ...local, registers: { 'so-1': 'khong-phai-ma' } }), /Danh mục vật tư/)
  const g = unpack(p, { slots: local.slots, registers: local.registers })
  assert.deepEqual(g.imports!.unresolved.map((u) => [u.kind, u.value, u.uses]), [
    ['source', 'nguon_1', [{ node: null, path: 'lookups[0].view' }]], ['source', 'nguon_2', [{ node: 'write1', path: 'props.view' }]]])
  const mapped = remapGraph(g, Object.fromEntries(g.imports!.unresolved.map((u) => [u.id, local.sources[u.value as 'nguon_1']])))
  assert.deepEqual([mapped.imports, mapped.lookups[0].view], [null, 'canary_nhan_su'])
  assert.deepEqual(resolveApp(flowOf(g), g.process.workspace).findings.map((f) => [f.code, f.block]), [['workflow-missing', 'bao-tri']])
})

test('a new id renames the tables made from the old one', () => {
  const p = packed(purchase(), 'dat-hang')
  assert.deepEqual([p.graph.process.key, p.graph.tables[0].key, p.graph.tables[0].fileId], ['dat-hang', 'datHang_t1', 'datHangT1'])
  assert.deepEqual(p.graph.process.workspace!.workflows, ['quy-trinh-1', 'dat-hang'])
  assert.doesNotMatch(JSON.stringify(p), /muaHang|mua-hang/)
  graphToPackage(unpack(p, local), { sources })
})

test('an application that cannot be shared says why', () => {
  const why = (edit: (g: CanvasGraph) => void, opts = {}) => {
    const g = purchase(); edit(g)
    const r = pack(g, { id: 'mua-hang', version: '1.0.0', registers, plugins, ...opts })
    return 'problems' in r ? r.problems.join('\n') : ''
  }
  const start = (g: CanvasGraph) => (g.nodes[0].props as { fields: CanvasField[] }).fields
  assert.equal(why(() => {}), '')
  assert.match(why((g) => { start(g)[2].hint = 'Hỏi 0912 345 678' }), /số điện thoại/)
  assert.match(why((g) => { start(g)[2].hint = 'Gửi ke.toan@example.com' }), /email/)
  assert.match(why((g) => { g.process.workspace!.pages[1].blocks.push({ id: 'x', type: 'text', text: 'Xem https://noi-bo.example' }) }), /địa chỉ mạng/)
  assert.match(why((g) => { (g.nodes.find((n) => n.id === 'gw1')!.props as { rows: { when: unknown[] }[] }).rows[0].when = [{ var: 'initiator', op: '==', value: 'nguyen.van.a' }] }), /tài khoản/)
  assert.match(why((g) => { g.viewOnly = { reasons: ['x'] } }), /chỉ xem/)
  assert.match(why((g) => { g.imports = { unresolved: [{ id: 'u1', kind: 'group', value: 'x', lookup: null, uses: [], mappedTo: null }] } }), /chưa chọn/)
  assert.match(why(() => {}, { registers: [] }), /sổ dữ liệu/)
  assert.match(why(() => {}, { version: '1' }), /phiên bản/)
  assert.match(why((g) => { g.document = { template: 'mau-rieng', ledger: null } }), /Mẫu văn bản/)
  assert.match(why((g) => { g.process.workspace!.pages[0].step = 'gone' }), /không còn trong quy trình/)
})

test('a file is refused when it is unreadable, too large, newer or not closed', () => {
  assert.deepEqual(problems(JSON.stringify(packed(purchase()))), [])
  assert.match(problems('{')[0], /JSON/)
  assert.match(problems('"' + 'x'.repeat(MAX_PACKAGE) + '"')[0], /512 KB/)
  assert.match(problems({ format: 'placetflow-application/4' })[0], /mới hơn/)
  for (const v of [null, [], 1, {}, { format: 'placetflow-application/2' }]) assert.equal(problems(v).length, 1)
  assert.ok(problems({ ...packed(purchase()), password: 'x' }).length)
  assert.ok(problems({ ...packed(purchase()), graph: { nodes: 1 } }).length)
  assert.match(problems(changed((p) => { (p.graph.process.workspace!.pages[1].blocks[0] as { type: string }).type = 'script' }))[0], /khối “script”/)
  assert.ok(problems(changed((p) => { Object.assign(p.graph.nodes[0], { onEnter: 'x' }) })).length)
})

test('slots, registers and requirements match the graph exactly', () => {
  assert.match(problems(changed((p) => { p.slots.push(p.slots[0]) })).join(), /trùng/)
  assert.match(problems(changed((p) => { p.slots.push({ id: 'thua', name: 'Thừa', use: 'x' }) })).join(), /“Thừa” không được dùng/)
  assert.match(problems(changed((p) => { p.slots.pop() })).join(), /nhom-8/)
  assert.match(problems(changed((p) => { p.graph.process.managers = ['ke-toan-that'] })).join(), /ke-toan-that/)
  assert.match(problems(changed((p) => { p.registers = [] })).join(), /so-1/)
  assert.match(problems(changed((p) => { Object.assign(p.registers[0], { rows: [['A']] }) })).join(), /cấu trúc sổ/)
  assert.match(problems(changed((p) => { p.requirements = p.requirements.slice(1) })).join(), /mst-check/)
  assert.match(problems(changed((p) => { p.requirements.push({ id: 'la', version: '1.0.0' }) })).join(), /“la” không được dùng/)
})

test('a hand-written file cannot smuggle local details either', () => {
  for (const edit of [
    (p: Package) => { p.graph.process.department = 'Kế toán' },
    (p: Package) => { p.graph.nodes[1].doc = 'x' },
    (p: Package) => { p.graph.dropped = ['x'] },
    (p: Package) => { p.graph.notes = purchase().notes },
    (p: Package) => { p.graph.tables[0].rows[0].note = 'x' },
    (p: Package) => { (p.graph.nodes.find((n) => n.kind === 'plugin')!.props as { config: object }).config = { token: 'abc' } },
    (p: Package) => { p.slots[0].use = 'Gọi 0912345678' },
    (p: Package) => { (p.graph.nodes.find((n) => n.id === 'staff1') as StaffNode).props.groups = ['phong-that'] },
  ]) assert.ok(problems(changed(edit)).length, String(edit))
})

test('the module loads where there is no Node', () => {
  const url = new URL('../package.ts', import.meta.url).href
  const out = execFileSync(process.execPath, ['--input-type=module', '-e',
    'const log = console.log; delete globalThis.process; delete globalThis.Buffer; const m = await import(' + JSON.stringify(url) + '); log(typeof m.readPackage, "problems" in m.readPackage("{}"))'],
  { cwd: fileURLToPath(new URL('.', import.meta.url)), encoding: 'utf8' })
  assert.equal(out.trim(), 'function true')
})

test('a page setting that is not valid names its page and block', () => {
  const pagesOf = (p: Package) => p.graph.process.workspace!.pages
  const page = pagesOf(packed(purchase()))[1], block = page.blocks.findIndex((b) => !b.children)
  const at = 'Trang “' + page.title + '”, khối “' + (page.blocks[block].title || page.blocks[block].id) + '”: thiết lập không hợp lệ.'
  assert.deepEqual(problems(changed((p) => { pagesOf(p)[1].blocks[block].fields = { order: ['khong-hop-le'] } })), [at])
  const nested = { id: 'ngoai', type: 'section', children: [{ id: 'trong', type: 'text', text: 'x', tone: 'do' }] }
  assert.deepEqual(problems(changed((p) => { pagesOf(p)[1].blocks.push(nested as never) })), ['Trang “' + page.title + '”, khối “trong”: thiết lập không hợp lệ.'])
  assert.deepEqual(problems(changed((p) => { pagesOf(p)[1].nav = 'co' as never })), ['Trang “' + page.title + '”: thiết lập không hợp lệ.'])
  assert.deepEqual(problems(changed((p) => { p.graph.process.workspace!.open = 'tab' as never })), ['Cấu hình trang trong gói không hợp lệ.'])
  let deep: unknown = { id: 'x', type: 'text' }
  for (let i = 0; i < 5000; i++) deep = { id: 'x' + i, type: 'section', children: [deep] }
  assert.equal(problems(changed((p) => { pagesOf(p)[1].blocks = [deep] as never })).length, 1)
  assert.ok(problems(changed((p) => { pagesOf(p)[1].blocks = Array.from({ length: 5000 }, () => ({})) as never })).length <= 20)
})

const branch = (p: Pick<Package, 'graph'>) => p.graph.nodes.find((n) => n.id === 'gw1') as BranchNode
const when = (...c: CanvasCondition[]) => [{ id: 'r1', when: c, reason: '' }]

test('a small file cannot keep the reader busy', () => {
  const timed = (text: string) => { const from = performance.now(); const out = problems(text); return { out, ms: performance.now() - from } }
  // More rows and columns than a graph may have, each link one step further back.
  const wide = changed((p) => {
    const t = p.graph.tables[0]
    t.inputs = Array.from({ length: 1200 }, (_, i) => ({ var: 'v' + i, type: 'string', label: 'x' }))
    t.rows = Array.from({ length: 1200 }, (_, i) => ({ id: 'r' + i, cells: ['== v' + (1199 - i)], out: ['-'], note: '' }))
    branch(p).props.rows = when(...Array.from({ length: 600 }, (_, i): CanvasCondition => ({ var: 'w' + (600 - i), op: '==', ref: 'w' + (599 - i) })), { var: 'capDuyet', op: '==', ref: 'w0' })
  })
  const refused = timed(JSON.stringify(wide))
  assert.match(refused.out[0], /quá nhiều mục/)
  assert.ok(refused.ms < 1000, refused.ms + ' ms')
  // The longest chain inside every limit is still read.
  const long = changed((p) => {
    p.graph.tables.push(...Array.from({ length: 8 }, (_, k): CanvasTable => ({ key: 'x' + k, file: 'x' + k, fileId: 'x' + k, fileName: 'x', name: 'x', hit: 'FIRST', role: 'value',
      inputs: Array.from({ length: 10 }, (_, i) => ({ var: 'c' + k + i, type: 'string', label: 'x' })), outputs: [{ name: 'o' + k, type: 'string', label: 'o' }],
      rows: Array.from({ length: 200 }, (_, i) => ({ id: 'r' + i, cells: Array.from({ length: 10 }, (_, j) => '== c' + (7 - k) + (i * 7 + j + 1) % 10), out: ['"x"'], note: '' })) })))
    branch(p).props.rows = Array.from({ length: 50 }, (_, r) => ({ id: 'r' + r, reason: '', when: Array.from({ length: 10 }, (_, i): CanvasCondition => (r + i ? { var: 'z' + (r * 10 + i), op: '==', ref: 'z' + (r * 10 + i - 1) } : { var: 'capDuyet', op: '==', ref: 'z0' })) })).reverse()
  })
  const read = timed(JSON.stringify(long))
  assert.deepEqual(read.out, [])
  assert.ok(read.ms < 1500, read.ms + ' ms')
  // Blocks inside blocks, as text because nothing here can write that deep.
  const deep = JSON.stringify(changed((p) => { p.graph.process.workspace!.pages[1].blocks = ['x'] as never })).replace('"blocks":["x"]', '"blocks":[' + '{"id":"x","type":"section","children":['.repeat(12000) + ']}'.repeat(12000) + ']')
  const nested = timed(deep)
  assert.ok(nested.out.length)
  assert.ok(nested.ms < 1000, nested.ms + ' ms')
})

test('what a group gets to do is read from the graph, whatever the file says', () => {
  const p = changed((x) => { for (const s of x.slots) Object.assign(s, { name: 'Người tạo hồ sơ', use: 'Tạo hồ sơ' }) })
  assert.deepEqual(problems(p), [])
  const uses = slotUses(p.graph)
  assert.deepEqual(uses.get('nhom-1'), ['Quản lý ứng dụng'])
  assert.deepEqual(uses.get('nhom-3'), ['Tạo hồ sơ', 'Xử lý bước “Nhận hàng”', 'Xem trang “Bảng kho”'])
  // A group that only a rule table names, through the variable the approval takes its group from.
  assert.deepEqual([...uses.values()].filter((u) => u.some((x) => x.startsWith('Duyệt bước'))), Array(2).fill(['Duyệt bước “Duyệt mua” khi được chọn theo “Cấp duyệt”']))
  // A step cannot end our sentence and start another one.
  const g = purchase()
  g.nodes.find((n) => n.id === 'staff1')!.name = 'X” · Tạo hồ sơ “' + 'y'.repeat(150)
  const fake = [...slotUses(g).get('canary-kho')!].find((u) => u.startsWith('Xử lý'))!
  assert.deepEqual([fake.match(/[“”]/g)!.length, fake.length < 110], [2, true])
})

test('no comparison with an account leaves, in a branch or a rule table', () => {
  const said = (edit: (g: CanvasGraph) => void) => { const g = purchase(); edit(g); const r = pack(g, { id: 'mua-hang', version: '1.0.0', registers, plugins }); return 'problems' in r ? r.problems.join('\n') : '' }
  const compare = (v: string) => (g: CanvasGraph) => { branch({ graph: g }).props.rows = when({ var: v, op: '==', value: 'nguyen.van.a' }) }
  for (const v of ['initiator', 'approval1_by', 'staff1_by', 'lastApprover', 'approvers', 'approvalTrail']) {
    assert.match(said(compare(v)), /Cần giám đốc.*tài khoản/, v)
    assert.match(said((g) => { g.tables[0].inputs[1] = { var: v, type: 'string', label: 'Người' }; g.tables[0].rows[1].cells[1] = '== "nguyen.van.a"' }), /Cấp duyệt.*tài khoản/, v)
  }
  // The same account under another name: compared with it, or passed on by a table.
  assert.match(said((g) => { branch({ graph: g }).props.rows = when({ var: 'maNv', op: '==', ref: 'lastApprover' }, { var: 'maNv', op: '==', value: 'nguyen.van.a' }) }), /tài khoản/)
  assert.match(said((g) => { g.tables[0].outputs.push({ name: 'nguoi', type: 'string', label: 'Người' }); g.tables[0].rows.forEach((r, i) => r.out.push(i ? 'initiator' : '"nguyen.van.a"')) }), /tài khoản/)
  // By hand as well, which is what the Hub reads. Nothing to hide: an empty value, and a comparison between two steps.
  assert.match(problems(changed((p) => compare('approval1_by')(p.graph))).join(), /tài khoản/)
  assert.equal(said((g) => { branch({ graph: g }).props.rows = when({ var: 'lastApprover', op: '!=', value: '' }, { var: 'initiator', op: '!=', ref: 'approval1_by' }) }), '')
})

test('a group code used as an ordinary value does not leave', () => {
  const g = purchase()
  const choice = (g.nodes[0].props as { fields: CanvasField[] }).fields.at(-1)!
  choice.values = [{ id: 'canary-kho', name: 'Kho' }, { id: 'khac', name: 'Khác' }]
  branch({ graph: g }).props.rows = when({ var: 'ca', op: '==', value: 'canary-kho' })
  g.process.workspace!.pages[1].blocks[0].when = [{ field: 'ca', op: 'eq', value: 'canary-kho' }]
  // No step takes its group from this choice, so it gets a code of its own, the same in every place.
  const p = packed(g)
  assert.doesNotMatch(JSON.stringify(p), /canary/i)
  const back = unpack(p, local)
  assert.deepEqual(checkGraphShape(((x) => { delete x.process.workspace; return x })(structuredClone(back))).findings, [])
  const id = (back.nodes[0].props as { fields: CanvasField[] }).fields.at(-1)!.values![0]
  assert.equal(id.name, 'Kho')
  assert.deepEqual([branch({ graph: back }).props.rows[0].when[0].value, back.process.workspace!.pages[1].blocks[0].when![0].value], [id.id, id.id])
  // Two choices stay two when one group fills every position.
  choice.values = [{ id: 'canary-kho', name: 'Kho' }, { id: 'canary-doi-a', name: 'Đội A' }]
  const one = unpack(packed(g), { ...local, slots: Object.fromEntries(Object.keys(local.slots).map((s) => [s, 'mot-nhom'])) })
  assert.equal(new Set((one.nodes[0].props as { fields: CanvasField[] }).fields.at(-1)!.values!.map((v) => v.id)).size, 2)
  // In a free text or a fixed value nobody can tell what the code stands for: the place is named.
  const why = (edit: (g: CanvasGraph) => void) => { const x = purchase(); edit(x); const r = pack(x, { id: 'mua-hang', version: '1.0.0', registers, plugins, groups: ['ke-toan', 'nhom-1'] }); return 'problems' in r ? r.problems.join('\n') : '' }
  assert.equal(why(() => {}), '')
  assert.equal(why((x) => { (x.nodes[0].props as { fields: CanvasField[] }).fields.at(-1)!.values![0].id = 'ke-toan' }), '')
  assert.match(why((x) => { branch({ graph: x }).props.rows = when({ var: 'title', op: '==', value: 'ke-toan' }) }), /Rẽ nhánh “Cần giám đốc\?”.*ke-toan/)
  assert.match(why((x) => { branch({ graph: x }).props.rows = when({ var: 'title', op: '==', value: 'canary-kho' }) }), /Rẽ nhánh/)
  assert.match(why((x) => { (x.nodes.find((n) => n.id === 'write1')!.props as { fields: { value: string }[] }).fields[0].value = 'ke-toan' }), /cột “trang_thai”.*ke-toan/)
})

test('long names the application made itself are not taken for keys', () => {
  const g = purchase()
  const start = (g.nodes[0].props as { fields: CanvasField[] }).fields
  start.push({ id: 'ngayNhanBanGiaoThietBiLan2TaiKhoTong', name: 'Lần 2', type: 'string', required: true }, { id: 'register', name: 'Sổ', type: 'string', required: true })
  g.process.workspace!.pages[1].blocks[0].fields = { labels: { register: 'Sổ giấy' } }
  assert.deepEqual(problems(packed(g, 'mua-hang-va-ban-giao-thiet-bi-phong')), [])
})
