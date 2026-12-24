// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { loadOrg, clearOrgCache, readinessOf, orgFindings } from '../org.ts'
import { perStep } from '../per-step.ts'
import { HttpError } from '../../errors.ts'
import { readFileSync } from 'node:fs'
import { packageToGraph } from '../read.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { labelCtx } from '../structure.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { IdpOptions } from '../../infra/platform.ts'
import type { KeycloakCallOptions, KeycloakUser, WarnLogger } from '../../org/types.ts'
import type { CanvasFinding, CanvasGraph, CanvasViewOnly } from '../types.ts'

const log = { warn: () => {} }
function stubs({ failAfter = Infinity } = {}) {
  const calls: string[] = []
  const gw = async (_s: string, path: string) => {
    calls.push(path)
    if (calls.length > failAfter) throw new HttpError(502, 'down')
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'admin', ten: 'A' }, { ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }, { ma: 'quan-tri-quy-trinh', ten: 'Quản trị' }, { ma: 'ghost', ten: 'Ma' }]
    if (path.startsWith('/data/ns_don_vi')) return [{ ma_dv: 'dv1', ten: 'Đơn vị 1', nhom_truong: 'ban-giam-doc' }, { ma_dv: 'dv2', ten: 'Đơn vị 2', nhom_truong: null }]
    return [{ ma_cb: 'alice', don_vi: 'dv1' }, { ma_cb: 'bob', don_vi: null }]
  }
  const kc = async (_req: { log: WarnLogger }, path: string, _o?: IdpOptions, opts?: KeycloakCallOptions): Promise<{ body: KeycloakUser[] }> => {
    calls.push(path)
    if (path.startsWith('/users')) return { body: [{ id: 'k1', username: 'alice', email: 'a@x.vn', firstName: 'Alice' }, { id: 'k2', username: 'bob', email: 'b@x.vn' }, { id: 'k3', username: 'service-account-x' }] }
    if (path.startsWith('/roles/ghost/')) throw new HttpError(404, opts!.notFound!)
    return { body: [{ username: 'alice', id: 'k1' }] }
  }
  return { gw, kc, calls }
}

test('loadOrg maps the reads, counts 0 for an unknown role, keeps no personal data', async () => {
  clearOrgCache()
  const { gw, kc } = stubs()
  const org = await loadOrg({ gw, svc: 's', kc, log })
  assert.deepEqual(org.roles.map((r) => r.ma), ['ban-giam-doc', 'quan-tri-quy-trinh', 'ghost'])
  assert.deepEqual(org.holders, { 'ban-giam-doc': 1, 'quan-tri-quy-trinh': 1, ghost: 0 })
  assert.deepEqual(org.units, [{ ma: 'dv1', ten: 'Đơn vị 1', head: 'ban-giam-doc' }, { ma: 'dv2', ten: 'Đơn vị 2', head: null }])
  assert.equal(org.usersWithoutUnit, 1)
  const text = JSON.stringify(org) + JSON.stringify(readinessOf(org, { roles: ['ban-giam-doc'] }))
  for (const s of ['alice', 'bob', 'Alice', 'a@x.vn', 'b@x.vn', 'k1', 'k2']) assert.ok(!text.includes(s), s)
})

test('cache: no new request within the TTL, a new one after clearOrgCache', async () => {
  clearOrgCache()
  const { gw, kc, calls } = stubs()
  await loadOrg({ gw, svc: 's', kc, log })
  const n = calls.length
  await loadOrg({ gw, svc: 's', kc, log })
  assert.equal(calls.length, n)
  clearOrgCache()
  await loadOrg({ gw, svc: 's', kc, log })
  assert.ok(calls.length > n)
})

test('concurrent callers share one read', async () => {
  clearOrgCache()
  const one = stubs()
  await loadOrg({ gw: one.gw, svc: 's', kc: one.kc, log })
  clearOrgCache()
  const two = stubs()
  await Promise.all([loadOrg({ gw: two.gw, svc: 's', kc: two.kc, log }), loadOrg({ gw: two.gw, svc: 's', kc: two.kc, log })])
  assert.equal(two.calls.length, one.calls.length)
})

test('a failing read serves the last value after the TTL, rejects when there is none', async (t) => {
  clearOrgCache()
  const bad = stubs({ failAfter: 0 })
  await assert.rejects(loadOrg({ gw: bad.gw, svc: 's', kc: bad.kc, log }))
  const ok = stubs()
  const first = await loadOrg({ gw: ok.gw, svc: 's', kc: ok.kc, log })
  const now = Date.now()
  t.mock.method(Date, 'now', () => now + 61_000)
  const warns: unknown[][] = []
  const second = await loadOrg({ gw: bad.gw, svc: 's', kc: bad.kc, log: { warn: (...a: unknown[]) => warns.push(a) } })
  assert.equal(second, first)
  assert.equal(warns[0][1], 'organization read failed, serving the last value')
})

const ORG = {
  roles: [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }, { ma: 'quan-tri-quy-trinh', ten: 'Quản trị' }, { ma: 'ghost', ten: 'Ma' }],
  holders: { 'ban-giam-doc': 2, 'quan-tri-quy-trinh': 1, ghost: 0 },
  units: [{ ma: 'dv1', ten: 'Đơn vị 1', head: 'ban-giam-doc' }, { ma: 'dv2', ten: 'Đơn vị 2', head: null }],
  usersWithoutUnit: 3,
}

test('readinessOf', () => {
  assert.deepEqual(readinessOf(ORG, { roles: ['quan-tri-quy-trinh', 'ban-giam-doc', 'quan-tri-he-thong'] }), {
    units: 2, unitsWithoutHead: [{ ma: 'dv2', ten: 'Đơn vị 2' }], usersWithoutUnit: 3,
    rolesWithoutHolder: [{ ma: 'ghost', ten: 'Ma' }], myGroups: ['ban-giam-doc'], canManageOrg: true,
  })
  assert.equal(readinessOf(ORG, { roles: [] }).canManageOrg, false)
})

const node = (id: string, kind: string, props: Record<string, unknown>) => ({ id, kind, props })
const graph = (nodes: ReturnType<typeof node>[], starters: string[] | null = null, viewOnly: CanvasViewOnly | null = null) => ({ viewOnly, process: { starters }, nodes }) as unknown as CanvasGraph
const LC = labelCtx({ roleList: [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }, { ma: 'ghost', ten: 'Ma' }], terms: {} })
const codes = (fs: CanvasFinding[]) => fs.map((f) => f.code + (f.node ? `@${f.node}` : ''))

test('orgFindings: role without holder', () => {
  assert.deepEqual(orgFindings(graph([node('a', 'approval', { groups: ['ban-giam-doc'], groupFrom: null })]), ORG, LC), [])
  const fs = orgFindings(graph([node('a', 'approval', { groups: ['ghost', 'ghost'], groupFrom: null }), node('s', 'staff', { groups: ['ghost'], groupFrom: null })], ['ghost', 'unknown']), ORG, LC)
  assert.deepEqual(codes(fs), ['org-role-no-holder', 'org-role-no-holder@a', 'org-role-no-holder@s'])
  assert.equal(fs[0].message, 'Nhóm "Ma" chưa có ai giữ: không ai trong nhóm này tạo được hồ sơ')
  assert.equal(fs[1].message, 'Nhóm "Ma" chưa có ai giữ: không ai nhận được việc')
  assert.equal(fs[0].severity, 'warning')
})

test('orgFindings: groupFrom gives both unit warnings in table order', () => {
  const g = graph([node('a', 'approvalTask', { groups: null, groupFrom: 'cb_nhom' })])
  const fs = orgFindings(g, ORG, LC)
  assert.deepEqual(codes(fs), ['org-unit-no-head@a', 'org-user-no-unit@a'])
  assert.equal(fs[0].message, '1 đơn vị chưa có trưởng: việc từ đó chuyển cho nhóm "Ban Giám đốc"')
  assert.equal(fs[1].message, '3 người hiện chưa thuộc đơn vị nào')
  assert.deepEqual(orgFindings(g, { ...ORG, units: [ORG.units[0]], usersWithoutUnit: 0 }, LC), [])
})

test('one group with people in it is enough for a step', () => {
  assert.deepEqual(orgFindings(graph([node('a', 'approval', { groups: ['ghost', 'ban-giam-doc'], groupFrom: null })]), ORG, LC), [])
})

test('what is missing around the head of a unit is one remark on the step, with its repair', () => {
  const g = { ...graph([node('a', 'approval', { groups: null, groupFrom: 'cb_nhom' }), node('b', 'approval', { groups: null, groupFrom: 'capDuyet' })]), lookups: [{ name: 'cb' }] } as unknown as CanvasGraph
  const risk = { severity: 'warning', code: 'group-may-be-empty', node: 'a', message: 'Nếu người gửi chưa thuộc đơn vị nào, …', fix: { label: 'x', ops: [] } } as unknown as CanvasFinding
  const [only, ...rest] = perStep(g, [risk, ...orgFindings(g, ORG, LC)])
  assert.equal(only.message, 'Nếu người gửi chưa thuộc đơn vị nào, …. 3 người hiện chưa thuộc đơn vị nào. 1 đơn vị chưa có trưởng: việc từ đó chuyển cho nhóm "Ban Giám đốc"')
  assert.ok(only.fix)
  assert.deepEqual(codes(rest), ['org-unit-no-head@b', 'org-user-no-unit@b'], 'a step told by a rule keeps its own')
  assert.deepEqual(codes(perStep(g, orgFindings(g, ORG, LC)).filter((f) => f.node === 'a')), ['org-unit-no-head@a'], 'another group stands in for a sender without a unit')
})

test('orgFindings: the de-nghi-chung package gives both unit warnings', () => {
  const read = (n: string) => ({ name: n, xml: readFileSync(new URL(`../../../examples/de-nghi-chung/${n}`, import.meta.url), 'utf8') })
  const { graph } = packageToGraph({ bpmn: read('de-nghi-chung.bpmn20.xml').xml, dmns: [read('de-nghi-chung.dieu-kien.dmn')] }, { sources: SOURCES, templates: availableTemplates() })
  const fs = orgFindings(graph, ORG, LC)
  const ids = graph.nodes.filter((n) => (n.props as { groupFrom?: string | null }).groupFrom).map((n) => n.id)
  assert.ok(ids.length > 0)
  assert.deepEqual(codes(fs.filter((f) => f.code.startsWith('org-unit') || f.code.startsWith('org-user'))), ids.flatMap((id) => [`org-unit-no-head@${id}`, `org-user-no-unit@${id}`]))
})

test('orgFindings: view-only graph gives nothing', () => {
  assert.deepEqual(orgFindings(graph([node('a', 'approval', { groups: null, groupFrom: 'x_y' })], ['ghost'], { reasons: ['r'] }), ORG, LC), [])
})

test('a blank unit head counts as no head', async () => {
  clearOrgCache()
  const { gw, kc } = stubs()
  const blank = async (s: string, path: string) => (path.startsWith('/data/ns_don_vi') ? [{ ma_dv: 'a', ten: 'A', nhom_truong: '' }, { ma_dv: 'b', ten: 'B', nhom_truong: '  ' }] : gw(s, path))
  const org = await loadOrg({ gw: blank, svc: 's', kc, log })
  assert.deepEqual(org.units.map((u) => u.head), [null, null])
})

test('a load that started before clearOrgCache does not refill the cache', async () => {
  clearOrgCache()
  const { gw, kc, calls } = stubs()
  let release!: () => void
  const gate = new Promise<void>((r) => { release = r })
  const slow = async (s: string, path: string) => { await gate; return gw(s, path) }
  const pending = loadOrg({ gw: slow, svc: 's', kc, log })
  clearOrgCache()
  release()
  await pending
  const n = calls.length
  await loadOrg({ gw, svc: 's', kc, log })
  assert.ok(calls.length > n)
})

test('loadOrg: a unit head that is not a string counts as no head', async () => {
  clearOrgCache()
  const { kc } = stubs()
  const gw = async (_s: string, path: string) => path.startsWith('/data/ns_don_vi') ? [{ ma_dv: 'a', ten: 'A', nhom_truong: 5 }, { ma_dv: 'b', ten: 'B', nhom_truong: ' ' }, { ma_dv: 'c', ten: 'C', nhom_truong: ' x ' }]
    : path.startsWith('/data/vai_tro') ? [] : []
  const org = await loadOrg({ gw, svc: 's', kc, log })
  assert.deepEqual(org.units.map((u) => u.head), [null, null, 'x'])
})
