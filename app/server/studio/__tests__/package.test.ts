// SPDX-License-Identifier: Apache-2.0
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import type { CanvasField, CanvasGraph, StaffNode } from '../../canvas/types.ts'
import { importUnresolved, remapGraph } from '../../canvas/import.ts'
import { packageToGraph } from '../../canvas/read.ts'
import { graphToPackage } from '../../canvas/write.ts'
import { checkGraphShape } from '../../canvas/shape.ts'
import { flowOf, resolveApp } from '../app.ts'
import { MAX_PACKAGE, pack, readPackage, unpack, type Package } from '../package.ts'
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
  assert.deepEqual(p.slots.find((s) => s.id === 'nhom-3'), { id: 'nhom-3', name: 'Người tạo hồ sơ 2', use: 'Tạo hồ sơ · Bước “Nhận hàng” · Xem trang “Bảng kho”' })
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
