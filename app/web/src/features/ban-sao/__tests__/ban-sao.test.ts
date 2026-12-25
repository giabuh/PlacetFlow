// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { exportName, factsOf, groupsOf, kindLabel, linkGroupTitle, propLabel, propValue, sourceLabel } from '../ban-sao.ts'
import * as F from '../../../../dev/fixtures.ts'
import { UNITS, STAFF, CATEGORIES, VENDORS, BUDGETS } from '../../../../../data/doanh-nghiep/seed.mts'

const KINDS = ['Organization', 'Unit', 'Person', 'Role', 'Process', 'Step', 'Rule', 'DataSource', 'Request', 'Decision', 'Document', 'Budget', 'Vendor', 'Category', 'Record', 'Policy', 'Clause']

test('kinds, fields and links read in Vietnamese and the words of the organization; one that is not known keeps its name', () => {
  for (const k of KINDS) assert.notEqual(kindLabel(k), k)
  assert.deepEqual([kindLabel('Unit'), kindLabel('Request'), propLabel('limit'), propLabel('mystery')], ['Đơn vị', 'Đề nghị', 'Hạn mức', 'mystery'])
  assert.deepEqual([propValue('limit', 600_000_000), propValue('revoked', false), propValue('code', null), propValue('submittedAt', '2026-03-01T03:00:00Z')], ['600.000.000 đ', 'Không', '—', '01/03/2026'])
  assert.deepEqual([linkGroupTitle('memberOf', 'vao'), linkGroupTitle('la', 'vao')], ['Người của đơn vị', 'la (từ)'])
  assert.equal(sourceLabel({ kind: 'view', ref: 'ns_can_bo' }), 'Danh sách nhân sự nội bộ')
  assert.ok(![sourceLabel({ kind: 'bpmn' }), sourceLabel({ kind: 'dmn' }), sourceLabel({ kind: 'keycloak' })].some((s) => /BPMN|DMN|SSO/.test(s)))
})

test('the facts of a thing: at most four, money as money, no code; what the reader may not see is left out', () => {
  assert.deepEqual(factsOf({ kind: 'Request', props: { code: 'x', amount: 71_000_000, submittedAt: '2026-03-01T03:00:00Z', sentBack: 0 } }).map((f) => f.value), ['71.000.000 đ', '01/03/2026', '0'])
  const unit = factsOf({ kind: 'Unit', props: { code: 'mkt' } }, { nam: 2026, head_label: null, han_muc: 100, da_duyet: 20, dang_cho: 0, so_de_nghi: 3 })
  assert.deepEqual(unit.map((f) => [f.label, f.value]), [['Hạn mức năm 2026', '100 đ'], ['Đã duyệt', '20 đ'], ['Đang chờ duyệt', '0 đ'], ['Đề nghị trong năm', '3']], 'no head is left out, not called missing')
  assert.deepEqual(factsOf({ kind: 'Unit', props: {} }, { nam: 2026, head_label: 'Trưởng Kho vận', han_muc: null, da_duyet: null, dang_cho: null, so_de_nghi: null }).map((f) => [f.label, f.value]), [['Vai trò duyệt', 'Trưởng Kho vận']])
})

test('links are grouped by what they mean, in the order they come; file names carry the day', () => {
  const l = (canh: string, key: string) => ({ canh, huong: 'vao', key, kind: 'Person', label: key })
  assert.deepEqual(groupsOf([l('memberOf', 'a'), l('hasRole', 'b'), l('memberOf', 'c')]).map((g) => g.links.map((x) => x.key)), [['a', 'c'], ['b']])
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

test('the mock twin has people of the seed in their units', () => {
  const people = F.TWIN.nodes.filter((n) => n.kind === 'Person')
  assert.ok(people.length >= 5)
  for (const p of people) {
    const s = STAFF.find((x) => `Person:${x.ma_cb}` === p.key)
    assert.ok(s && s.ho_ten === p.label, p.key)
    assert.ok(F.TWIN.edges.some((e) => e.src === p.key && e.kind === 'memberOf' && e.dst === `Unit:${p.props.unit}`))
  }
})
