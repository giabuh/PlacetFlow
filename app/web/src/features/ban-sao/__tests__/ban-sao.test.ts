// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createDrag } from '../drag.ts'
import { GROUPS, DEFAULT_GROUPS, nodeClasses, groupOf, groupCounts, visibleGraph, kindLabel, edgeLabel, addLinks, summaryLine, exportName, propLabel, propValue, formatPropValue, sourceLabel, linkGroupTitle, nodeInsights, MAX_DRAWN } from '../ban-sao.ts'
import * as F from '../../../../dev/fixtures.ts'
import { UNITS, STAFF, CATEGORIES, VENDORS, BUDGETS } from '../../../../../data/doanh-nghiep/seed.mts'

const KINDS = ['Organization', 'Unit', 'Person', 'Role', 'Process', 'Step', 'Rule', 'DataSource', 'Request', 'Decision', 'Document', 'Budget', 'Vendor', 'Category', 'Record', 'Policy', 'Clause']

test('every kind has a group with token classes only, and a Vietnamese label', () => {
  for (const k of KINDS) {
    assert.ok(groupOf(k).classes.split(' ').length === 2, k)
    assert.notEqual(kindLabel(k), k)
  }
  assert.equal(groupOf('Budget').classes, 'fill-amber-tint stroke-amber')
  assert.equal(groupOf('Unit').name, 'tổ chức')
  assert.equal(groupOf('Nope').name, 'dữ liệu')
  assert.equal(GROUPS.length, 5)
  assert.ok(GROUPS.every((g) => !/#|rgb|\[/.test(g.classes)))
})

test('labels follow the organization terms and unknown kinds fall back to the raw name', () => {
  assert.equal(kindLabel('Unit'), 'Đơn vị')
  assert.equal(kindLabel('Request'), 'Đề nghị')
  assert.equal(edgeLabel('ofUnit'), 'của đơn vị')
  assert.equal(edgeLabel('memberOf'), 'thuộc')
  assert.equal(edgeLabel('x'), 'x')
  assert.equal(propLabel('limit'), 'Hạn mức')
  assert.equal(propLabel('mystery'), 'mystery')
  assert.equal(propValue('limit', 600_000_000), '600.000.000 đ')
  assert.equal(propValue('revoked', false), 'Không')
  assert.equal(propValue('code', null), '—')
})

test('addLinks adds the new ends and edges, never twice, and refuses all-or-nothing past the cap', () => {
  const shown = { nodes: [{ key: 'A', kind: 'Unit', label: 'A', an: 2 }], edges: [] }
  const links = [{ canh: 'ofUnit', huong: 'vao', key: 'B', kind: 'Request', label: 'B' }, { canh: 'hasRole', huong: 'ra', key: 'C', kind: 'Role', label: 'C' }]
  const r = addLinks(shown, 'A', links)
  assert.deepEqual(r.nodes.map((n) => n.key), ['A', 'B', 'C'])
  assert.deepEqual(r.edges, [{ src: 'B', dst: 'A', kind: 'ofUnit' }, { src: 'A', dst: 'C', kind: 'hasRole' }])
  assert.deepEqual(addLinks(r, 'A', links).nodes.length, 3)
  assert.equal(addLinks(r, 'A', links).edges.length, 2)
  const full = addLinks(shown, 'A', links, 2)
  assert.equal(full.refused, true)
  assert.equal(full.nodes, shown.nodes)
  assert.equal(MAX_DRAWN, 300)
})

test('summary line and file names', () => {
  assert.equal(summaryLine(5, 4, false), '5 mục, 4 liên kết.')
  assert.match(summaryLine(150, 9, true), /Chỉ hiện 150 mục đầu của khung\.$/)
  assert.equal(exportName('jsonld', '', '2026-11-07'), 'ban-sao-2026-11-07.jsonld')
  assert.equal(exportName('ngsi', '2026-01-15', '2026-11-07'), 'ban-sao-2026-01-15.ngsi.jsonld')
})

test('the mock twin follows seed.mts and the BPMN step ids', () => {
  const keys = new Set(F.TWIN.nodes.map((n) => n.key))
  for (const u of UNITS) assert.ok(keys.has(`Unit:${u.ma_dv}`) && F.TWIN.nodes.find((n) => n.key === `Unit:${u.ma_dv}`)!.label === u.ten, u.ma_dv)
  for (const c of CATEGORIES) assert.equal(F.TWIN.nodes.find((n) => n.key === `Category:${c.ma}`)?.label, c.ten)
  for (const v of VENDORS) assert.equal(F.TWIN.nodes.find((n) => n.key === `Vendor:${v.ma_ncc}`)?.label, v.ten.replace(' (mẫu)', '') + ' (mẫu)')
  for (const b of BUDGETS.filter((x) => x.nam === 2026 && x.don_vi !== 'cskh')) assert.equal(F.TWIN.nodes.find((n) => n.key === `Budget:${b.don_vi}:2026`)?.props.limit, b.han_muc)
  for (const p of ['mua-sam', 'thanh-toan', 'tam-ung']) {
    const xml = readFileSync(new URL(`../../../../../processes/doanh-nghiep/${p}.bpmn20.xml`, import.meta.url), 'utf8')
    for (const id of [...xml.matchAll(/<userTask id="([^"]+)"/g)].map((m) => m[1])) assert.ok(keys.has(`Step:${p}:${id}`), `${p}:${id}`)
  }
})

test('mock answers: skeleton, role-based sight, search, node, date and export shapes', () => {
  const k = F.banSaoKhung('lead')
  assert.ok(k.nodes.length <= 150 && k.nodes.some((n) => n.key === 'Unit:mkt') && k.nodes.some((n) => n.key === 'Process:mua-sam'))
  assert.ok(k.nodes.every((n) => !['Request', 'Decision', 'Document', 'Record'].includes(n.kind)))
  assert.ok(k.nodes.find((n) => n.key === 'Unit:mkt')!.an > 0)
  assert.ok(k.edges.every((e) => k.nodes.some((n) => n.key === e.src) && k.nodes.some((n) => n.key === e.dst)))
  assert.ok(!F.banSaoKhung('admin').nodes.some((n) => n.kind === 'Budget'))
  assert.ok(!F.banSaoKhung('lead', '2026-01-15').nodes.some((n) => n.key === 'Unit:mh'))
  assert.throws(() => F.banSaoKhung('ctsv'), /Chỉ ban giám đốc/)
  assert.throws(() => F.banSaoKhung('lead', '2999-01-01'), /Thiếu hoặc sai thông tin/)
  assert.ok(F.banSaoTim('lead', 'MARKETING').items.some((i) => i.key === 'Unit:mkt'))
  assert.throws(() => F.banSaoTim('lead', 'm'), /Thiếu/)
  const n = F.banSaoNut('lead', 'Unit:mkt')
  assert.deepEqual(Object.keys(n), ['node', 'links', 'total', 'limited'])
  assert.deepEqual(Object.keys(n.node), ['key', 'kind', 'label', 'props', 'nguon', 'tu'])
  assert.ok(n.links.some((l) => l.kind === 'Request' && l.huong === 'vao'))
  assert.throws(() => F.banSaoNut('admin', 'Budget:mkt:2026'), /Không tìm thấy/)
  assert.ok((F.banSaoXuat('lead', 'jsonld') as { '@context': Record<string, unknown> })['@context'].org && Array.isArray((F.banSaoXuat('lead', 'jsonld') as { '@graph': unknown[] })['@graph']))
  assert.ok(Array.isArray(F.banSaoXuat('lead', 'ngsi')))
})

test('a node has exactly one stroke colour and a width, in every group and state', () => {
  const kinds = GROUPS.map((g) => g.kinds[0])
  for (const kind of kinds) for (const state of [{}, { selected: true }, { pulsing: true }, { selected: true, pulsing: true }]) {
    const c = nodeClasses(kind, state).split(' ')
    assert.equal(c.filter((x) => /^stroke-(?!\d)/.test(x)).length, 1, `${kind} ${JSON.stringify(state)}`)
    assert.equal(c.filter((x) => /^stroke-\d$/.test(x)).length, 1)
    assert.equal(c.filter((x) => x.startsWith('fill-')).length, 1)
    assert.equal(c.includes('stroke-charcoal'), !!state.selected && !state.pulsing)
    assert.equal(c.includes('stroke-red'), !!state.pulsing)
    assert.equal(c.includes('stroke-2'), !!(state.selected || state.pulsing))
    assert.equal(c.includes('animate-pulse'), !!state.pulsing)
  }
  assert.equal(nodeClasses('Process'), 'fill-paper stroke-violet stroke-1')
})

test('a drag suppresses only the click after it, and the keyboard is never blocked', () => {
  const d = createDrag()
  d.down(10, 10, { x: 0, y: 0 })
  assert.equal(d.move(12, 11), null)
  assert.equal(d.moved, false)
  assert.deepEqual(d.move(30, 10), { dx: 20, dy: 0, pan: { x: 0, y: 0 } })
  assert.equal(d.moved, true)
  d.up()
  assert.equal(d.moved, true) // the click that ends the drag is still ignored
  d.settle()
  assert.equal(d.moved, false) // then Enter and click select again
  assert.equal(d.move(99, 99), null)
  d.down(0, 0, { x: 1, y: 1 })
  assert.equal(d.moved, false)
})

test('the mock twin has people of the seed in their units', () => {
  const people = F.TWIN.nodes.filter((n) => n.kind === 'Person')
  assert.ok(people.length >= 5)
  for (const p of people) {
    const s = STAFF.find((x) => `Person:${x.ma_cb}` === p.key)
    assert.ok(s && s.ho_ten === p.label, p.key)
    assert.ok(F.TWIN.edges.some((e) => e.src === p.key && e.kind === 'memberOf' && e.dst === `Unit:${p.props.unit}`))
  }
})

test('groups: a bar colour each; tổ chức, tiền and bên ngoài are on by default', () => {
  assert.deepEqual(GROUPS.map((g) => g.bar), ['fill-blue', 'fill-violet', 'fill-amber', 'fill-green', 'fill-steel'])
  assert.equal(groupOf('Vendor').bar, 'fill-green')
  assert.equal(groupOf('Nope').bar, 'fill-steel')
  assert.deepEqual(DEFAULT_GROUPS, ['tổ chức', 'tiền', 'bên ngoài'])
})

test('what is drawn: groups that are on, pinned nodes always, an edge only between drawn nodes; counts per group', () => {
  const nodes = [{ key: 'Unit:mkt', kind: 'Unit' }, { key: 'Step:a', kind: 'Step' }, { key: 'Budget:mkt', kind: 'Budget' }, { key: 'DataSource:x', kind: 'DataSource' }]
  const edges = [{ src: 'Budget:mkt', dst: 'Unit:mkt' }, { src: 'Step:a', dst: 'Unit:mkt' }, { src: 'DataSource:x', dst: 'Budget:mkt' }]
  const on = new Set(DEFAULT_GROUPS)
  const a = visibleGraph({ nodes, edges }, on)
  assert.deepEqual(a.nodes.map((n) => n.key), ['Unit:mkt', 'Budget:mkt'])
  assert.deepEqual(a.edges, [edges[0]])
  const b = visibleGraph({ nodes, edges }, on, new Set(['Step:a']))
  assert.deepEqual(b.nodes.map((n) => n.key), ['Unit:mkt', 'Step:a', 'Budget:mkt'])
  assert.deepEqual(b.edges, [edges[0], edges[1]])
  assert.deepEqual(visibleGraph({ nodes, edges }, new Set()), { nodes: [], edges: [] })
  assert.deepEqual(groupCounts(nodes).map(({ name, count }) => [name, count]),
    [['tổ chức', 1], ['quy trình', 1], ['tiền', 1], ['bên ngoài', 0], ['dữ liệu', 1]])
  assert.equal(groupCounts(nodes)[0].classes, 'fill-blue-tint stroke-blue')
})

test('node panel helpers: human-friendly unit resolution, source labels, directional group titles and person insights', () => {
  const nodes = [
    { key: 'Unit:bgd', kind: 'Unit', label: 'Ban Giám đốc', props: { code: 'bgd' } },
    { key: 'Role:ban-giam-doc', kind: 'Role', label: 'Ban Giám đốc', props: { code: 'ban-giam-doc' } },
    { key: 'Step:mua-sam:bgd', kind: 'Step', label: 'Ban Giám đốc duyệt', props: {} },
    { key: 'Process:mua-sam', kind: 'Process', label: 'Đề nghị mua sắm', props: {} },
    { key: 'Person:cb:giamdoc', kind: 'Person', label: 'Đỗ Minh Quân', props: { unit: 'bgd', position: 'Giám đốc' } },
  ]
  const edges = [
    { src: 'Person:cb:giamdoc', dst: 'Unit:bgd', kind: 'memberOf' },
    { src: 'Person:cb:giamdoc', dst: 'Role:ban-giam-doc', kind: 'hasRole' },
    { src: 'Step:mua-sam:bgd', dst: 'Role:ban-giam-doc', kind: 'reviewedBy' },
    { src: 'Process:mua-sam', dst: 'Step:mua-sam:bgd', kind: 'hasStep' },
  ]
  assert.equal(formatPropValue('unit', 'bgd', nodes), 'Ban Giám đốc (bgd)')
  assert.equal(sourceLabel({ kind: 'view', ref: 'ns_can_bo' }), 'Danh sách nhân sự nội bộ')
  assert.equal(linkGroupTitle('by', 'vao'), 'Lịch sử ra quyết định phê duyệt')
  assert.equal(linkGroupTitle('memberOf', 'ra'), 'Đơn vị công tác')
  const panel = {
    node: nodes[4],
    links: [
      { canh: 'hasRole', huong: 'ra', key: 'Role:ban-giam-doc', kind: 'Role', label: 'Ban Giám đốc' },
      { canh: 'memberOf', huong: 'ra', key: 'Unit:bgd', kind: 'Unit', label: 'Ban Giám đốc' },
      { canh: 'by', huong: 'vao', key: 'Decision:1', kind: 'Decision', label: 'Duyệt — Quảng cáo · 02/11/2025' },
    ],
    total: 393,
    limited: true,
  }
  const ins = nodeInsights(panel, { nodes, edges })
  assert.ok(ins.kpis.some((k) => k.label === 'Quyết định đã xử lý' && k.value === '391'))
  assert.ok(ins.highlights.some((h) => h.title.includes('Thẩm quyền') && h.text.includes('Đề nghị mua sắm')))
  assert.ok(ins.highlights.some((h) => h.tone === 'warn'))
})
