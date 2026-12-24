// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Writable } from 'node:stream'
import type { HTTPMethods } from 'fastify'
import { buildApp } from '../../index.ts'
import type { AuthUser, GwOptions, IdpOptions, IdpResponse } from '../../infra/platform.ts'
import { SYSTEM_ADMIN } from '../users.ts'
import { holdersWith } from '../units.ts'
import { watching } from '../../insights/watch.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { isProtected, slug, uniqueCode, lockOf, managedRoles } from '../model.ts'
import type { KeycloakCallOptions, KeycloakUser, RoleAdminRow, RoleRow, UnitRow, UnitSummary } from '../types.ts'

test('slug folds Vietnamese text into a code', () => {
  assert.equal(slug('Phòng Hành chính', 'don-vi'), 'phong-hanh-chinh')
  assert.equal(slug('Đội Kỹ thuật – Điện', 'don-vi'), 'doi-ky-thuat-dien')
  assert.equal(slug('***', 'vai-tro'), 'vai-tro')
  const long = slug('abcdefgh '.repeat(8).slice(0, 70), 'x')
  assert.ok(long.length <= 40 && !long.endsWith('-'), long)
})

test('uniqueCode adds a counter and still fits', () => {
  assert.equal(uniqueCode('ke-toan', new Set(['ke-toan', 'ke-toan-2'])), 'ke-toan-3')
  const base = 'a'.repeat(60)
  const code = uniqueCode(base, new Set([base]))
  assert.ok(code.length <= 60 && code !== base, code)
})

test('protected roles', () => {
  for (const r of ['admin', 'nhan-vien', 'ban-giam-doc', 'quan-tri-quy-trinh', 'quan-tri-he-thong', 'offline_access', 'uma_authorization', 'default-roles-placetflow']) assert.ok(isProtected(r), r)
  assert.ok(!isProtected('tp-hanh-chinh'))
})

test('lock reasons and managed roles', () => {
  assert.equal(lockOf({ ma_dv: 'a', nhom_truong: 'ban-giam-doc' }, []), 'system')
  const shared = [{ ma_dv: 'a', nhom_truong: 'tp-x' }, { ma_dv: 'b', nhom_truong: 'tp-x' }]
  assert.deepEqual(shared.map((u) => lockOf(u, shared)), ['shared', 'shared'])
  assert.equal(lockOf({ ma_dv: 'a', nhom_truong: 'TP Hành chính' }, []), 'unsupported')
  assert.equal(lockOf({ ma_dv: 'a', nhom_truong: '' }, []), null)
  assert.equal(lockOf({ ma_dv: 'a', nhom_truong: null }, []), null)
  const all = [...shared, { ma_dv: 'c', nhom_truong: 'tp-c' }, { ma_dv: 'd', nhom_truong: 'ban-giam-doc' }, { ma_dv: 'e', nhom_truong: null }]
  assert.deepEqual([...managedRoles(all)], ['tp-c'])
})

// ---- routes ----
const ADMIN = { id: 'aaaaaaaa-0000-4000-8000-0000000000ee', username: 'quan.tri', name: 'Q', roles: [SYSTEM_ADMIN], token: 'u' }
const NOT_ADMIN = 'Chỉ quản trị hệ thống được dùng chức năng này'
const PARTIAL = 'Mới lưu được một phần, hãy bấm Lưu lại'
const TAIL = '; đổi vai trò của từng người ở trang Người và đơn vị'
const uid = (n: number): string => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`
const HUNG = uid(1), LAN = uid(2), SVC = uid(3), LOCKED = uid(4), MAI = uid(5)
const USERS: KeycloakUser[] = [
  { id: HUNG, username: 'hung', firstName: 'Hùng', lastName: 'Trần' },
  { id: LAN, username: 'lan', firstName: 'Lan', lastName: 'Lê' },
  { id: SVC, username: 'service-account-x' },
  { id: LOCKED, username: 'khoa', firstName: 'K', lastName: 'K', enabled: false },
  { id: MAI, username: 'mai', firstName: '', lastName: '' },
]

type HarnessOpts = {
  user?: typeof ADMIN
  units?: UnitRow[]
  labels?: RoleRow[]
  roles?: Record<string, string[]>
  pending?: number
  fail?: (method: string, path: string, body?: unknown) => number | null
  logger?: boolean
  many?: number
}

// Fake Keycloak (users, roles, holders) and PostgREST (units, staff, labels). `fail(method, path)` may answer a status.
async function harness(t: TestContext, { user = ADMIN, units = [], labels = [], roles = {}, pending = 0, fail = () => null, logger = false, many = 0 }: HarnessOpts = {}) {
  const kcRoles = new Map<string, { id: string; holders: Set<string>; description?: string }>(Object.entries(roles).map(([name, holders]) => [name, { id: `id-${name}`, holders: new Set(holders) }]))
  const people = new Map<string, KeycloakUser>(USERS.map((u) => [u.id, { enabled: true, ...u }]))
  const db: { units: UnitRow[]; labels: RoleRow[]; members: string[] } = { units: units.map((u) => ({ nhom_truong: null, ...u })), labels: [...labels], members: [] }
  const calls: string[] = []
  const reply = <T = unknown>(status: number, body: unknown = null, headers: Record<string, string> = {}) => ({ status, body, headers: new Headers(headers) }) as IdpResponse<T>
  const idp = async <T = unknown>(path: string, { method = 'GET', body }: IdpOptions = {}): Promise<IdpResponse<T>> => {
    calls.push(`${method} ${path}`)
    const f = fail(method, path, body)
    if (f) return reply(f)
    const { pathname: p } = new URL(path, 'http://x')
    let m: RegExpMatchArray | null
    if (p === '/roles' && method === 'GET') return reply(200, [...kcRoles].map(([name, r]) => ({ id: r.id, name })).concat([{ id: 'id-nhan-vien', name: 'nhan-vien' }, { id: 'id-d', name: 'default-roles-placetflow' }]))
    if (p === '/roles' && method === 'POST') {
      if (kcRoles.has((body as { name: string }).name)) return reply(409)
      kcRoles.set((body as { name: string }).name, { id: `id-${(body as { name: string }).name}`, holders: new Set(), description: (body as { description?: string }).description })
      return reply(201)
    }
    if ((m = p.match(/^\/roles\/([^/]+)\/users$/))) {
      const r = kcRoles.get(m[1])
      if (!r) return reply(404)
      const list = [...r.holders].map((id) => people.get(id)!)
      for (let i = 0; i < many; i++) list.push({ id: `x${i}`, username: `x${i}` })
      const max = Number(new URL(path, 'http://x').searchParams.get('max'))
      return reply(200, list.slice(0, max))
    }
    if ((m = p.match(/^\/roles\/([^/]+)$/))) return kcRoles.has(m[1]) ? reply(200, { id: kcRoles.get(m[1])!.id, name: m[1] }) : reply(404)
    if ((m = p.match(/^\/users\/([^/]+)$/))) return people.has(m[1]) ? reply(200, people.get(m[1])) : reply(404)
    if ((m = p.match(/^\/users\/([^/]+)\/role-mappings\/realm$/)) && method !== 'GET') {
      for (const rep of body as { id: string; name: string }[]) {
        const r = kcRoles.get(rep.name)!
        if (rep.id !== r.id) return reply(400)
        r.holders[method === 'POST' ? 'add' : 'delete'](m[1])
      }
      return reply(204)
    }
    throw new Error(`unexpected idp ${method} ${path}`)
  }
  const gw = async <T = unknown>(_t: string, path: string, { method = 'GET', body, prefer }: GwOptions = {}): Promise<T> => {
    calls.push(`${method} ${path}`)
    const f = fail(method, path, body)
    if (f) throw Object.assign(new Error('refused'), { status: 502, detail: 'boom' })
    const url = new URL(path, 'http://x')
    const p = url.pathname
    const eq = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, '')
    if (p === '/data/ns_don_vi') {
      if (method === 'GET') return db.units.map((u) => ({ ...u })) as T
      if (method === 'POST') { db.units.push({ nhom_truong: null, ...(body as UnitRow) }); return [body] as T }
      const u = db.units.find((x) => x.ma_dv === eq('ma_dv'))!
      Object.assign(u, body)
      return null as T
    }
    if (p === '/data/ns_can_bo') return db.members.map((don_vi) => ({ don_vi })) as T
    if (p === '/data/vai_tro') {
      if (method === 'GET') return db.labels.map((l) => ({ ...l })) as T
      assert.equal(url.searchParams.get('on_conflict'), 'ma')
      assert.equal(prefer, 'resolution=merge-duplicates,return=minimal')
      db.labels = db.labels.filter((l) => l.ma !== (body as RoleRow).ma).concat([body as RoleRow])
      return null as T
    }
    if (p === '/workflow/query/tasks') { assert.equal(method, 'POST'); return { total: pending, candidateGroup: (body as { candidateGroup?: string }).candidateGroup } as T }
    throw new Error(`unexpected gw ${method} ${path}`) // loadConfig also lands here and falls back to the default words
  }
  const lines: string[] = []
  const stream = new Writable({ write(c, _e, cb) { lines.push(String(c)); cb() } })
  const app = await buildApp({ logger: logger ? { level: 'info', stream } : false, idp, gw, bffToken: async () => 's', verifyUser: async () => user as AuthUser })
  t.after(() => app.close())
  const call = (method: HTTPMethods, url: string, payload?: Record<string, unknown>) => app.inject({ method, url, headers: { authorization: 'Bearer x' }, payload })
  const holders = (r: string) => [...(kcRoles.get(r)?.holders ?? [])].sort()
  const unit = (ma: string) => db.units.find((u) => u.ma_dv === ma)
  const label = (ma: string) => db.labels.find((l) => l.ma === ma)
  const writes = () => calls.filter((c) => !c.startsWith('GET') && !c.startsWith('POST /workflow'))
  return { call, calls, db, kcRoles, holders, unit, label, lines, writes }
}

const UNITS = [{ ma_dv: 'hc', ten: 'Phòng Hành chính' }, { ma_dv: 'kt', ten: 'Kế toán', nhom_truong: 'truong-kt' }]

test('non-admin gets 403 and nothing is called', async (t) => {
  const h = await harness(t, { user: { ...ADMIN, roles: ['nhan-vien'] }, units: UNITS })
  const routes: [HTTPMethods, string, Record<string, unknown>?][] = [['GET', '/api/units'], ['POST', '/api/units', { ten: 'A', approvers: [] }], ['PUT', '/api/units/hc', { ten: 'A' }],
    ['GET', '/api/role-admin'], ['POST', '/api/role-admin', { ten: 'A', phong_ban: '' }], ['PUT', '/api/role-admin/x', { ten: 'A', phong_ban: '' }]]
  for (const [m, u, b] of routes) {
    const res = await h.call(m, u, b)
    assert.equal(res.statusCode, 403, u)
    assert.equal(res.json().message, NOT_ADMIN)
  }
  assert.equal(h.calls.length, 0)
})

test('GET /api/units shows approvers, counts, locks and the fallback', async (t) => {
  const h = await harness(t, {
    units: [...UNITS, { ma_dv: 'bgd', ten: 'Ban', nhom_truong: 'ban-giam-doc' }, { ma_dv: 'm', ten: 'M', nhom_truong: 'truong-gone' }, { ma_dv: 'z', ten: 'Z' }],
    labels: [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '' }], roles: { 'truong-kt': [HUNG, LOCKED], 'ban-giam-doc': [LAN] },
  })
  h.db.members.push('kt', 'kt', 'hc')
  const res = await h.call('GET', '/api/units')
  assert.equal(res.statusCode, 200)
  const { rows, fallback } = res.json()
  assert.equal(fallback, 'Ban Giám đốc')
  const by = Object.fromEntries(rows.map((r: UnitSummary) => [r.ma, r]))
  assert.deepEqual(by.kt, { ma: 'kt', ten: 'Kế toán', role: 'truong-kt', approvers: [
    { id: HUNG, username: 'hung', name: 'Trần Hùng', enabled: true }, { id: LOCKED, username: 'khoa', name: 'K K', enabled: false }], members: 2, locked: null, roleMissing: false })
  assert.equal(by.hc.members, 1)
  assert.equal(by.hc.role, null)
  assert.deepEqual(by.hc.approvers, [])
  assert.equal(by.bgd.locked, 'system')
  assert.equal(by.m.roleMissing, true)
  assert.equal(by.z.members, 0)
})

test('POST /api/units derives a unique code, rejects bad or taken codes', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'phong-hanh-chinh', ten: 'Cũ' }] })
  const res = await h.call('POST', '/api/units', { ten: 'Phòng Hành chính', approvers: [] })
  assert.equal(res.statusCode, 200)
  assert.equal(res.json().ma, 'phong-hanh-chinh-2')
  assert.equal(h.unit('phong-hanh-chinh-2')!.ten, 'Phòng Hành chính')
  assert.equal((await h.call('POST', '/api/units', { ten: 'X', ma: 'A B', approvers: [] })).statusCode, 400)
  const dup = await h.call('POST', '/api/units', { ten: 'X', ma: 'phong-hanh-chinh', approvers: [] })
  assert.equal(dup.statusCode, 409)
  assert.equal(dup.json().message, 'Mã đơn vị đã được dùng')
  assert.equal((await h.call('POST', '/api/units', { ten: 'X', ma: 'moi', approvers: [] })).json().ma, 'moi')
  assert.equal(h.db.units.length, 3)
})

test('first approver creates truong-<ma> in order', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'Đơn vị X' }] })
  const res = await h.call('PUT', '/api/units/x', { ten: 'Đơn vị X', approvers: [HUNG] })
  assert.equal(res.statusCode, 200)
  assert.equal(res.json().role, 'truong-x')
  assert.equal(res.json().approvers[0].username, 'hung')
  const seq = h.writes()
  assert.deepEqual(h.calls.filter((c) => c.includes('/roles/truong-x') && !c.includes('/users')).slice(0, 1), ['GET /roles/truong-x'])
  assert.deepEqual(seq.map((c) => c.split('?')[0]), ['POST /roles', 'POST /data/vai_tro', `POST /users/${HUNG}/role-mappings/realm`, 'PATCH /data/ns_don_vi'])
  assert.deepEqual(h.label('truong-x'), { ma: 'truong-x', ten: 'Trưởng Đơn vị X', phong_ban: 'Đơn vị X' })
  assert.equal(h.unit('x')!.nhom_truong, 'truong-x')
  assert.deepEqual(h.holders('truong-x'), [HUNG])
})

test('changing heads keeps the role and moves holders', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], roles: { 'truong-x': [HUNG] } })
  const res = await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })
  assert.equal(res.statusCode, 200)
  const seq = h.writes().map((c) => c.split('?')[0])
  assert.ok(seq.indexOf(`POST /users/${LAN}/role-mappings/realm`) < seq.indexOf(`DELETE /users/${HUNG}/role-mappings/realm`))
  assert.ok(!seq.includes('POST /roles') && !seq.includes('PATCH /data/ns_don_vi'))
  assert.equal(h.unit('x')!.nhom_truong, 'truong-x')
  assert.deepEqual(h.holders('truong-x'), [LAN])
})

test('failure while removing old holders leaves a superset', async (t) => {
  let down = true
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], roles: { 'truong-x': [HUNG] }, fail: (m) => (m === 'DELETE' && down ? 500 : null) })
  const res = await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })
  assert.equal(res.statusCode, 502)
  assert.equal(res.json().message, PARTIAL)
  assert.deepEqual(h.holders('truong-x'), [HUNG, LAN].sort())
  down = false
  assert.equal((await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })).statusCode, 200)
  assert.deepEqual(h.holders('truong-x'), [LAN])
})

test('missing role is recreated on save', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'tp-x' }] })
  const res = await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })
  assert.equal(res.statusCode, 200)
  assert.ok(h.kcRoles.has('tp-x'))
  assert.deepEqual(h.holders('tp-x'), [LAN])
  assert.equal(h.unit('x')!.nhom_truong, 'tp-x')
})

test('truong-<ma> taken by another unit gets a suffix', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X' }, { ma_dv: 'y', ten: 'Y', nhom_truong: 'truong-x' }], roles: { 'truong-x': [] } })
  const res = await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })
  assert.equal(res.json().role, 'truong-x-2')
  assert.deepEqual(h.holders('truong-x'), [])
})

test('locked unit refuses approvers with the reason, but still renames', async (t) => {
  const h = await harness(t, {
    units: [{ ma_dv: 's', ten: 'S', nhom_truong: 'ban-giam-doc' }, { ma_dv: 'a', ten: 'A', nhom_truong: 'tp-x' }, { ma_dv: 'b', ten: 'Đơn B', nhom_truong: 'tp-x' }, { ma_dv: 'u', ten: 'U', nhom_truong: 'TP Hành chính' }],
  })
  const msg = async (ma: string) => { const r = await h.call('PUT', `/api/units/${ma}`, { ten: 'T', approvers: [LAN] }); assert.equal(r.statusCode, 400); return r.json().message }
  assert.equal(await msg('s'), `Vai trò duyệt của đơn vị này là vai trò hệ thống${TAIL}`)
  assert.equal(await msg('a'), `Vai trò duyệt của đơn vị này dùng chung với đơn vị Đơn B${TAIL}`)
  assert.equal(await msg('u'), `Vai trò duyệt của đơn vị này có mã không hỗ trợ${TAIL}`)
  assert.equal(h.writes().length, 0)
  const ok = await h.call('PUT', '/api/units/s', { ten: 'Ban mới' })
  assert.equal(ok.statusCode, 200)
  assert.equal(h.unit('s')!.ten, 'Ban mới')
  assert.equal(h.writes().length, 1)
  assert.equal((await h.call('PUT', '/api/units/nope', { ten: 'T' })).statusCode, 404)
})

test('approver checks run before any change', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X' }] })
  const put = (approvers: string[]) => h.call('PUT', '/api/units/x', { ten: 'X', approvers })
  const off = await put([LAN, LOCKED])
  assert.equal(off.statusCode, 400)
  assert.equal(off.json().message, 'Tài khoản đã khóa không thể làm người duyệt')
  assert.equal((await put([SVC])).statusCode, 404)
  assert.equal((await put([uid(99)])).statusCode, 404)
  assert.equal((await put(Array.from({ length: 11 }, (_, i) => uid(100 + i)))).statusCode, 400)
  assert.equal((await put([LAN, LAN])).statusCode, 400)
  assert.equal((await put(['nope'])).statusCode, 400)
  assert.equal(h.writes().length, 0)
})

test('ten must be 1-100 printable characters', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X' }] })
  for (const ten of ['', '   ', 'a'.repeat(101), 'a\u0007b', 'a\nb']) {
    assert.equal((await h.call('POST', '/api/units', { ten, approvers: [] })).statusCode, 400, JSON.stringify(ten))
    assert.equal((await h.call('PUT', '/api/units/x', { ten })).statusCode, 400)
  }
  assert.equal(h.writes().length, 0)
})

test('emptying with pending tasks is 409', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], roles: { 'truong-x': [HUNG] }, pending: 2 })
  const res = await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [] })
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().message, 'Còn 2 việc đang chờ người duyệt của đơn vị này. Hãy chọn người duyệt mới, hoặc đợi xử lý xong rồi bỏ trống.')
  assert.equal(h.writes().length, 0)
})

test('emptying without pending clears nhom_truong before removing holders', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], labels: [{ ma: 'truong-x', ten: 'Trưởng X', phong_ban: 'X' }], roles: { 'truong-x': [HUNG, LAN] } })
  const res = await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [] })
  assert.equal(res.statusCode, 200)
  const seq = h.writes()
  assert.ok(seq.findIndex((c) => c.startsWith('PATCH /data/ns_don_vi')) < seq.findIndex((c) => c.startsWith('DELETE')))
  assert.equal(seq.filter((c) => c.startsWith('DELETE')).length, 2)
  assert.equal(h.unit('x')!.nhom_truong, null)
  assert.deepEqual(h.holders('truong-x'), [])
  assert.ok(h.label('truong-x'))
  assert.ok(h.kcRoles.has('truong-x'))
})

test('rename relabels an unlocked role only', async (t) => {
  const h = await harness(t, {
    units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }, { ma_dv: 's', ten: 'S', nhom_truong: 'ban-giam-doc' }, { ma_dv: 'n', ten: 'N' }],
    roles: { 'truong-x': [HUNG] }, labels: [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '' }],
  })
  assert.equal((await h.call('PUT', '/api/units/x', { ten: 'Mới' })).statusCode, 200)
  assert.deepEqual(h.label('truong-x'), { ma: 'truong-x', ten: 'Trưởng Mới', phong_ban: 'Mới' })
  await h.call('PUT', '/api/units/s', { ten: 'S2' })
  await h.call('PUT', '/api/units/n', { ten: 'N2' })
  assert.equal(h.label('ban-giam-doc')!.ten, 'Ban Giám đốc')
  assert.equal(h.db.labels.length, 2)
})

test('role-admin list', async (t) => {
  const h = await harness(t, {
    units: [{ ma_dv: 'x', ten: 'Đơn vị X', nhom_truong: 'truong-x' }],
    labels: [{ ma: 'truong-x', ten: 'Trưởng X', phong_ban: 'X' }, { ma: 'ban-giam-doc', ten: 'Ban', phong_ban: '' }, { ma: 'ke-toan', ten: 'Kế toán', phong_ban: 'TC' }, { ma: 'Bad Code', ten: 'Bad', phong_ban: '' }],
    roles: { 'truong-x': [HUNG], 'ban-giam-doc': [], 'ke-toan': [LAN], 'chua-co': [] }, many: 100,
  })
  const res = await h.call('GET', '/api/role-admin')
  assert.equal(res.statusCode, 200)
  const { rows, unlabeled } = res.json()
  const by = Object.fromEntries(rows.map((r: RoleAdminRow) => [r.ma, r]))
  assert.equal(by['truong-x'].kind, 'unit')
  assert.equal(by['truong-x'].unit, 'x')
  assert.equal(by['ban-giam-doc'].kind, 'system')
  assert.equal(by['ke-toan'].kind, 'custom')
  assert.equal(by['ke-toan'].holders, '100+')
  assert.equal(by['Bad Code'].holders, null)
  assert.deepEqual(unlabeled, ['chua-co'])
  assert.ok(h.calls.some((c) => c === 'GET /roles/ke-toan/users?first=0&max=101'))
  assert.equal(by['ke-toan'].steps, null, 'the processes could not be read: the list still answers, and says so')
})

test('a role says in which steps of the processes in use it is named; a group taken from data names nobody', async () => {
  const xml = (steps: string) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn"><process id="p">${steps}</process></definitions>`
  const docs: Record<string, string> = { 'mua:1': xml('<userTask id="a" name="Kế toán kiểm tra" flowable:candidateGroups="ke-toan, thu-quy"/><userTask id="b" flowable:candidateGroups="${donVi_truong}"/>'), 'nghi:1': xml('<userTask id="c" name="Nhận đơn" flowable:candidateGroups="thu-quy"/>') }
  const { stepsByRole } = watching({ gw: (async (_: string, path: string) => (path.startsWith('/workflow/repository/process-definitions') ? { data: [{ id: 'mua:1', key: 'mua', name: 'Mua sắm', version: 1 }, { id: 'nghi:1', key: 'nghi', name: 'Nghỉ phép', version: 1 }], total: 2 } : [])) as never, definitionXml: async (_, id) => parseXml(docs[id]!) })
  assert.deepEqual(Object.fromEntries(await stepsByRole('s')), { 'ke-toan': [{ process: 'Mua sắm', step: 'Kế toán kiểm tra' }], 'thu-quy': [{ process: 'Mua sắm', step: 'Kế toán kiểm tra' }, { process: 'Nghỉ phép', step: 'Nhận đơn' }] })
})

test('role-admin counts exactly 100 holders as a number', async (t) => {
  const h = await harness(t, { labels: [{ ma: 'ke-toan', ten: 'K', phong_ban: '' }], roles: { 'ke-toan': [LAN] }, many: 99 })
  assert.equal((await h.call('GET', '/api/role-admin')).json().rows[0].holders, 100)
})

test('role-admin create derives a unique code', async (t) => {
  const h = await harness(t, { roles: {} })
  const a = await h.call('POST', '/api/role-admin', { ten: 'Kế toán', phong_ban: '' })
  assert.equal(a.statusCode, 200)
  assert.equal(a.json().ma, 'ke-toan')
  assert.ok(h.kcRoles.has('ke-toan'))
  assert.deepEqual(h.label('ke-toan'), { ma: 'ke-toan', ten: 'Kế toán', phong_ban: '' })
  const b = await h.call('POST', '/api/role-admin', { ten: 'Kế toán', phong_ban: 'TC' })
  assert.equal(b.json().ma, 'ke-toan-2')
  const order = h.writes().map((c) => c.split('?')[0])
  assert.deepEqual(order.slice(0, 2), ['POST /roles', 'POST /data/vai_tro'])
})

test('a second role of the same name in the same group is refused, made or renamed; its own name stays allowed', async (t) => {
  const h = await harness(t, { labels: [{ ma: 'ke-toan', ten: 'Kế toán', phong_ban: 'TC' }, { ma: 'kho', ten: 'Kho', phong_ban: 'TC' }], roles: { 'ke-toan': [], kho: [] } })
  const twin = await h.call('POST', '/api/role-admin', { ten: ' kế toán', phong_ban: 'TC' })
  assert.deepEqual([twin.statusCode, twin.json().message], [409, 'Đã có vai trò tên kế toán trong nhóm TC. Hãy đặt tên khác.'])
  assert.equal((await h.call('PUT', '/api/role-admin/kho', { ten: 'Ke toan', phong_ban: 'TC' })).statusCode, 409)
  assert.deepEqual(h.writes(), [])
  assert.equal((await h.call('PUT', '/api/role-admin/kho', { ten: 'Kho', phong_ban: 'TC' })).statusCode, 200)
})

test('role-admin rename', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], roles: { 'truong-x': [], 'moi-tao': [] } })
  const put = (ma: string, ten = 'Tên') => h.call('PUT', `/api/role-admin/${ma}`, { ten, phong_ban: 'P' })
  assert.equal((await put('khong-co')).statusCode, 404)
  const unit = await put('truong-x')
  assert.equal(unit.statusCode, 400)
  assert.equal(unit.json().message, 'Vai trò của đơn vị đổi tên cùng đơn vị đó, ở trang Người và đơn vị')
  assert.equal(h.db.labels.length, 0)
  const ok = await put('moi-tao')
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(h.label('moi-tao'), { ma: 'moi-tao', ten: 'Tên', phong_ban: 'P' })
  assert.equal((await put('moi-tao', 'Tên 2')).statusCode, 200)
  assert.equal(h.db.labels.length, 1)
  assert.equal(h.label('moi-tao')!.ten, 'Tên 2')
})

test('every change is logged with the caller', async (t) => {
  const h = await harness(t, { logger: true, units: [{ ma_dv: 'x', ten: 'X' }], roles: { 'a-b': [] } })
  const before = () => h.lines.filter((l) => l.includes('quan.tri')).length
  const steps: [HTTPMethods, string, Record<string, unknown>][] = [
    ['POST', '/api/units', { ten: 'Mới', approvers: [] }], ['PUT', '/api/units/x', { ten: 'X2', approvers: [LAN] }],
    ['POST', '/api/role-admin', { ten: 'Vai', phong_ban: '' }], ['PUT', '/api/role-admin/a-b', { ten: 'N', phong_ban: '' }],
  ]
  for (const [m, u, b] of steps) {
    const n = before()
    assert.equal((await h.call(m, u, b)).statusCode, 200, u)
    assert.equal(before() - n, 1, `${m} ${u}`)
  }
})

// ---- fix round 1 ----
const auditLines = (h: { lines: string[] }) => h.lines.filter((l) => l.includes('organization changed'))

test('a rename with pending tasks is refused before any write', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], labels: [{ ma: 'truong-x', ten: 'Trưởng X', phong_ban: 'X' }], roles: { 'truong-x': [HUNG] }, pending: 1 })
  const res = await h.call('PUT', '/api/units/x', { ten: 'Mới', approvers: [] })
  assert.equal(res.statusCode, 409)
  assert.equal(h.writes().length, 0)
  assert.equal(h.unit('x')!.ten, 'X')
  assert.equal(h.label('truong-x')!.ten, 'Trưởng X')
})

test('a label failure is a partial save, and saving again repairs the label', async (t) => {
  let down = true
  const h = await harness(t, { logger: true, units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], labels: [{ ma: 'truong-x', ten: 'Trưởng X', phong_ban: 'X' }], roles: { 'truong-x': [HUNG] },
    fail: (m, p) => (down && m === 'POST' && p.startsWith('/data/vai_tro') ? 500 : null) })
  const res = await h.call('PUT', '/api/units/x', { ten: 'Mới' })
  assert.equal(res.statusCode, 502)
  assert.equal(res.json().message, PARTIAL)
  assert.equal(h.unit('x')!.ten, 'Mới')
  assert.equal(h.label('truong-x')!.ten, 'Trưởng X')
  const lines = auditLines(h)
  assert.equal(lines.length, 1)
  assert.ok(lines[0].includes('quan.tri') && lines[0].includes('"partial":true') && lines[0].includes('"unit":"x"'))
  down = false
  assert.equal((await h.call('PUT', '/api/units/x', { ten: 'Mới' })).statusCode, 200)
  assert.equal(h.label('truong-x')!.ten, 'Trưởng Mới')
})

test('a partial save audit names the users changed so far', async (t) => {
  const h = await harness(t, { logger: true, units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], roles: { 'truong-x': [HUNG] }, fail: (m) => (m === 'DELETE' ? 500 : null) })
  await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })
  const [line] = auditLines(h)
  assert.ok(line.includes(`"added":["${LAN}"]`) && line.includes('"removed":[]'), line)
})

test('a failing mapping or nhom_truong write is a partial save', async (t) => {
  const maps = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], roles: { 'truong-x': [HUNG] }, fail: (m, p) => (m === 'POST' && p.includes('role-mappings') ? 500 : null) })
  const a = await maps.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })
  assert.equal(a.json().message, PARTIAL)
  const patch = await harness(t, { units: [{ ma_dv: 'x', ten: 'X' }], fail: (m, p) => (m === 'PATCH' && p.startsWith('/data/ns_don_vi') ? 500 : null) })
  const b = await patch.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })
  assert.equal(b.statusCode, 502)
  assert.equal(b.json().message, PARTIAL)
  assert.deepEqual(patch.holders('truong-x'), [LAN]) // the new head already holds the role: a superset
})

test('POST with a failing approver step says the unit was created', async (t) => {
  const h = await harness(t, { fail: (m, p) => (m === 'POST' && p.includes('role-mappings') ? 500 : null) })
  const res = await h.call('POST', '/api/units', { ten: 'Mới', ma: 'moi', approvers: [LAN] })
  assert.equal(res.statusCode, 502)
  assert.equal(res.json().message, 'Đã tạo đơn vị nhưng chưa lưu xong người duyệt, hãy chọn lại người duyệt')
  assert.ok(h.unit('moi'))
})

test('an existing truong-<ma> with holders is not taken over', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X' }], roles: { 'truong-x': [HUNG] } })
  const res = await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })
  assert.equal(res.json().role, 'truong-x-2')
  assert.deepEqual(h.holders('truong-x'), [HUNG])
  assert.deepEqual(h.holders('truong-x-2'), [LAN])
  const empty = await harness(t, { units: [{ ma_dv: 'x', ten: 'X' }], roles: { 'truong-x': [] } })
  assert.equal((await empty.call('PUT', '/api/units/x', { ten: 'X', approvers: [LAN] })).json().role, 'truong-x')
})

test('emptying is audited, and a unit with a missing role can be renamed', async (t) => {
  const h = await harness(t, { logger: true, units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }, { ma_dv: 'm', ten: 'M', nhom_truong: 'gone' }], roles: { 'truong-x': [HUNG] } })
  assert.equal((await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [] })).statusCode, 200)
  assert.equal(auditLines(h).length, 1)
  assert.ok(auditLines(h)[0].includes('quan.tri') && auditLines(h)[0].includes(HUNG))
  const res = await h.call('PUT', '/api/units/m', { ten: 'M2' })
  assert.equal(res.statusCode, 200)
  assert.equal(res.json().roleMissing, true)
  assert.equal(h.unit('m')!.ten, 'M2')
  assert.ok(!h.label('gone')) // no label for a role that does not exist
})

test('role-admin never creates a protected code', async (t) => {
  const h = await harness(t, {})
  const res = await h.call('POST', '/api/role-admin', { ten: 'Default roles abc', phong_ban: '' })
  assert.equal(res.statusCode, 200)
  assert.ok(!isProtected(res.json().ma), res.json().ma)
  assert.ok(h.kcRoles.has(res.json().ma))
})

test('role-admin create: a concurrent code is 409, a label failure says the role exists', async (t) => {
  const clash = await harness(t, { fail: (m, p) => (m === 'POST' && p === '/roles' ? 409 : null) })
  const a = await clash.call('POST', '/api/role-admin', { ten: 'Kế toán', phong_ban: '' })
  assert.equal(a.statusCode, 409)
  assert.equal(a.json().message, 'Mã vai trò vừa được dùng, hãy thử lại')
  const nolabel = await harness(t, { fail: (m, p) => (m === 'POST' && p.startsWith('/data/vai_tro') ? 500 : null) })
  const b = await nolabel.call('POST', '/api/role-admin', { ten: 'Kế toán', phong_ban: '' })
  assert.equal(b.statusCode, 502)
  assert.equal(b.json().message, 'Đã tạo vai trò nhưng chưa lưu tên hiển thị; hãy đặt tên ở mục Chưa có tên hiển thị')
  assert.ok(nolabel.kcRoles.has('ke-toan'))
})

test('role-admin holder counts leave out service accounts', async (t) => {
  const h = await harness(t, { labels: [{ ma: 'ke-toan', ten: 'K', phong_ban: '' }], roles: { 'ke-toan': [LAN, SVC] } })
  assert.equal((await h.call('GET', '/api/role-admin')).json().rows[0].holders, 1)
})

test('emptying always clears nhom_truong, even for a role with no holders or a missing role', async (t) => {
  for (const roles of [{ 'truong-x': [] }, {}] as Record<string, string[]>[]) {
    const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], roles })
    const res = await h.call('PUT', '/api/units/x', { ten: 'X', approvers: [] })
    assert.equal(res.statusCode, 200)
    assert.equal(h.unit('x')!.nhom_truong, null)
    assert.ok(h.writes().some((c) => c.startsWith('PATCH /data/ns_don_vi')))
    assert.ok(!h.writes().some((c) => c.startsWith('DELETE')))
    assert.equal(h.db.labels.length, roles['truong-x'] ? 1 : 0)
    const busy = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], roles, pending: 3 })
    const r2 = await busy.call('PUT', '/api/units/x', { ten: 'X', approvers: [] })
    assert.equal(r2.statusCode, 409)
    assert.equal(busy.writes().length, 0)
  }
})

// ---- final review fixes ----
test('an unchanged approver list never blocks a rename, even with a disabled or locked holder', async (t) => {
  const h = await harness(t, {
    units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }, { ma_dv: 's', ten: 'S', nhom_truong: 'ban-giam-doc' }],
    roles: { 'truong-x': [HUNG, LOCKED], 'ban-giam-doc': [LAN] },
  })
  const res = await h.call('PUT', '/api/units/x', { ten: 'X mới', approvers: [LOCKED, HUNG] })
  assert.equal(res.statusCode, 200)
  assert.equal(h.unit('x')!.ten, 'X mới')
  assert.ok(!h.writes().some((c) => c.includes('role-mappings')))
  const locked = await h.call('PUT', '/api/units/s', { ten: 'S mới', approvers: [LAN] })
  assert.equal(locked.statusCode, 200)
  assert.equal(h.unit('s')!.ten, 'S mới')
})

test('adding a disabled user to an unchanged list is refused with no write', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'x', ten: 'X', nhom_truong: 'truong-x' }], roles: { 'truong-x': [HUNG] } })
  const res = await h.call('PUT', '/api/units/x', { ten: 'Y', approvers: [HUNG, LOCKED] })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().message, 'Tài khoản đã khóa không thể làm người duyệt')
  assert.equal(h.writes().length, 0)
})

test('holdersWith lists a role\'s people without service accounts; an unknown role gives null', async () => {
  const kc = async (_req: Record<string, never>, path: string, _o?: IdpOptions, opts?: KeycloakCallOptions) => {
    if (path.startsWith('/roles/ghost/')) { assert.equal(opts!.notFound, 'role'); throw Object.assign(new Error('x'), { status: 404 }) }
    if (path.startsWith('/roles/boom/')) throw Object.assign(new Error('x'), { status: 500 })
    return { body: [{ username: 'alice' }, { username: 'service-account-x' }, { id: 'no-name' }] as unknown as KeycloakUser[] }
  }
  const holders = holdersWith(kc)
  assert.deepEqual(await holders({}, 'r'), [{ username: 'alice' }, { id: 'no-name' }])
  assert.equal(await holders({}, 'ghost'), null)
  await assert.rejects(holders({}, 'boom'), { status: 500 })
})
