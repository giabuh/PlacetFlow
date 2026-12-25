// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { Writable } from 'node:stream'
import type { HTTPMethods } from 'fastify'
import { buildApp } from '../../index.ts'
import type { AuthUser, GwOptions, IdpOptions, IdpResponse } from '../../infra/platform.ts'
import { SYSTEM_ADMIN } from '../users.ts'
import { HttpError } from '../../errors.ts'
import type { KeycloakRole, KeycloakUser, StaffRow, UserListRow } from '../types.ts'

const ADMIN = { id: 'aaaaaaaa-0000-4000-8000-0000000000ee', username: 'quan.tri', name: 'Q', roles: [SYSTEM_ADMIN], token: 'u' }
const CATALOG = ['ban-giam-doc', 'nhan-vien', SYSTEM_ADMIN, 'truong-x']
const NOT_ADMIN = 'Chỉ quản trị hệ thống được dùng chức năng này'
const U1 = 'aaaaaaaa-0000-4000-8000-000000000001'
const ROLE_ID = (n: string): string => `id-${n}`

type TestUser = KeycloakUser & { roles?: string[] }
type TestTask = { id: string; assignee?: string; group?: string }
type HarnessOpts = {
  user?: typeof ADMIN
  users?: TestUser[]
  fail?: (method: string, path: string, body?: unknown) => number | null
  logger?: boolean
  unlisted?: string[]
  units?: { ma_dv: string; ten?: string; nhom_truong?: string | null }[]
  staff?: StaffRow[]
  staffFail?: boolean
  tasks?: TestTask[]
  tasksFail?: boolean
  holders?: KeycloakUser[]
  credentials?: Record<string, { type: string }[]>
}

// A small Keycloak admin API. `fail(method, path)` may return a status to answer instead.
async function harness(t: TestContext, { user = ADMIN, users = [], fail = () => null, logger = false, unlisted = [], units = [{ ma_dv: 'hanh-chinh', nhom_truong: null }], staff = [], staffFail = false, tasks = [], tasksFail = false, holders = [], credentials = {} }: HarnessOpts = {}) {
  const store = new Map<string, KeycloakUser & { enabled: boolean; roles: string[] }>(users.map((u) => [u.id, { enabled: true, roles: [], ...u }]))
  const calls: { path: string; method: string; body: unknown }[] = []
  const idp = async <T = unknown>(path: string, { method = 'GET', body }: IdpOptions = {}): Promise<IdpResponse<T>> => {
    calls.push({ path, method, body })
    const status = fail(method, path, body)
    if (status) return { status, body: { errorMessage: 'nope' } as T, headers: new Headers() }
    const ok = (b: unknown = null, headers: Record<string, string> = {}): IdpResponse<T> => ({ status: 200, body: b as T, headers: new Headers(headers) })
    const url = new URL(path, 'http://x')
    const p = url.pathname
    if (p === '/users/count') return ok(store.size)
    if (p === '/users' && method === 'GET') return ok([...store.values()].map(({ roles, ...u }) => u))
    if (p === '/users' && method === 'POST') {
      const id = `new-${store.size}`
      store.set(id, { id, enabled: true, roles: [], ...(body as Omit<KeycloakUser, 'id'>) })
      return ok(null, { Location: `http://kc/admin/realms/placetflow/users/${id}` })
    }
    let m = p.match(/^\/roles\/([^/]+)\/users$/)
    if (m) { const role = decodeURIComponent(m[1]); return ok([...holders, ...[...store.values()].filter((u) => u.roles.includes(role)).map(({ roles, ...u }) => u)]) }
    if (p === '/roles') return ok([...CATALOG, 'default-roles-placetflow'].filter((n) => !unlisted.includes(n)).map((name) => ({ id: ROLE_ID(name), name, description: 'x' })))
    m = p.match(/^\/users\/([^/]+)\/role-mappings\/realm$/)
    if (m) {
      const u = store.get(m[1])!
      if (method === 'GET') return ok(u.roles.map((name) => ({ id: ROLE_ID(name), name })))
      return ok()
    }
    m = p.match(/^\/users\/([^/]+)\/credentials$/)
    if (m) return ok(credentials[m[1]] ?? [])
    m = p.match(/^\/users\/([^/]+)\/reset-password$/)
    if (m) return ok()
    m = p.match(/^\/users\/([^/]+)$/)
    if (m) {
      const u = store.get(m[1])
      if (!u) return { status: 404, body: null as T, headers: new Headers() }
      if (method === 'PUT') Object.assign(u, body)
      const { roles, ...rep } = u
      return ok(rep)
    }
    throw new Error(`unexpected idp ${method} ${path}`)
  }
  const gwCalls: { path: string; method: string; body: Record<string, unknown>; prefer?: string }[] = []
  const gw = async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
    gwCalls.push({ path: decodeURIComponent(path), method: opts.method ?? 'GET', body: opts.body as Record<string, unknown>, prefer: opts.prefer })
    if (path.startsWith('/workflow/query/tasks')) {
      if (tasksFail) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
      return { data: tasks.filter((x) => ((opts.body as { assignee?: string; candidateUser?: string; candidateGroupIn?: string[] }).assignee ? x.assignee === (opts.body as { assignee?: string }).assignee : (opts.body as { candidateUser?: string }).candidateUser ? false : (opts.body as { candidateGroupIn?: string[] }).candidateGroupIn?.includes(x.group!))) } as T
    }
    if (path.startsWith('/data/ns_don_vi')) return units as T
    if (path.startsWith('/data/ns_can_bo')) {
      if (opts.method === 'POST') {
        if (staffFail) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
        if (!(opts.body as { don_vi?: string }).don_vi || !(opts.body as { chuc_vu?: string }).chuc_vu) throw new HttpError(502, 'null value violates not-null constraint')
        return null as T
      }
      const unit = new URL(path, 'http://x').searchParams.get('don_vi')?.replace('eq.', '')
      return staff.filter((s) => !unit || s.don_vi === unit) as T
    }
    assert.match(path, /^\/data\/vai_tro/)
    return CATALOG.map((ma) => ({ ma })) as T
  }
  const lines: string[] = []
  const stream = new Writable({ write(c, _e, cb) { lines.push(String(c)); cb() } })
  const app = await buildApp({ logger: logger ? { level: 'info', stream } : false, idp, gw, bffToken: async () => 's', verifyUser: async () => user as AuthUser })
  t.after(() => app.close())
  const call = (method: HTTPMethods, url: string, payload?: Record<string, unknown>) => app.inject({ method, url, headers: { authorization: 'Bearer x' }, payload })
  return { call, calls, store, lines, gwCalls, staffWrites: () => gwCalls.filter((c) => c.method === 'POST') }
}

const mutations = (id = 'aaaaaaaa-0000-4000-8000-000000000001'): [HTTPMethods, string, Record<string, unknown>?][] => [
  ['GET', '/api/users'], ['POST', '/api/users', { username: 'abc', firstName: '', lastName: '', email: 'a@x.vn', roles: [] }],
  ['PUT', `/api/users/${id}`, { firstName: 'a', lastName: 'b', email: 'a@x.vn', roles: [] }],
  ['POST', `/api/users/${id}/enabled`, { enabled: false }], ['POST', `/api/users/${id}/password`, { password: 'x' }],
]

test('non-admin gets 403', async (t) => {
  const h = await harness(t, { user: { ...ADMIN, roles: ['nhan-vien'] }, users: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a' }] })
  for (const [method, url, payload] of mutations()) {
    const res = await h.call(method, url, payload)
    assert.equal(res.statusCode, 403, url)
    assert.equal(res.json().message, NOT_ADMIN)
  }
  assert.equal(h.calls.length, 0)
})

test('list hides service accounts and foreign roles', async (t) => {
  const h = await harness(t, { users: [
    { id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a', roles: ['default-roles-placetflow', 'nhan-vien'] },
    { id: 'aaaaaaaa-0000-4000-8000-000000000002', username: 'service-account-placetflow-bff', roles: [] },
  ] })
  const res = await h.call('GET', '/api/users')
  assert.equal(res.statusCode, 200)
  const { rows, total } = res.json()
  assert.deepEqual(rows.map((r: UserListRow) => [r.username, r.roles]), [['a', ['nhan-vien']]])
  assert.equal(total, 2)
})

test('the account that may do everything is told apart, and that is neither given nor taken here (K2.1)', async (t) => {
  const it = 'aaaaaaaa-0000-4000-8000-000000000001'
  const h = await harness(t, { users: [{ id: it, username: 'admin', firstName: 'A', lastName: 'B', email: 'a@x.vn', roles: ['admin', 'nhan-vien'] }] })
  assert.deepEqual((await h.call('GET', '/api/users')).json().rows.map((r: UserListRow) => [r.roles, r.full]), [[['nhan-vien'], true]])
  const put = (roles: string[]) => h.call('PUT', `/api/users/${it}`, { firstName: 'A', lastName: 'B', email: 'a@x.vn', roles })
  assert.equal((await put(['nhan-vien', 'admin'])).statusCode, 400)
  assert.equal((await put(['nhan-vien'])).statusCode, 200)
  assert.ok(!h.calls.some((c) => c.method === 'DELETE' && c.path.includes('role-mappings')), 'saving without it does not take it away')
})

const uid = (n: number) => `aaaaaaaa-0000-4000-8000-${String(n).padStart(12, '0')}`
const CROWD: TestUser[] = [
  { id: uid(1), username: 'binh', firstName: 'Bình', lastName: 'Đặng Thị', email: 'b@x.vn', roles: ['nhan-vien'] },
  { id: uid(2), username: 'an', firstName: 'An', lastName: 'Lê', email: 'an@x.vn', enabled: false, roles: [SYSTEM_ADMIN] },
  { id: uid(3), username: 'chau', firstName: 'Châu', lastName: 'Lê', email: 'c@x.vn', roles: ['nhan-vien'] },
  { id: uid(4), username: 'service-account-x' },
]
const who = async (h: Awaited<ReturnType<typeof harness>>, query: string) => { const { rows, total } = (await h.call('GET', `/api/users?${query}`)).json(); assert.equal(total, rows.length); return rows.map((r: UserListRow) => r.username) }

test('a search needs no accents, in any order of the words; the plain list is paged by Keycloak', async (t) => {
  const h = await harness(t, { users: CROWD })
  for (const q of ['binh', 'Bình', 'dang binh', 'thi dang', 'B@X']) assert.deepEqual(await who(h, `q=${encodeURIComponent(q)}`), ['binh'], q)
  assert.deepEqual(await who(h, 'q=le'), ['an', 'chau'])
  assert.deepEqual(await who(h, 'q=service-account'), [])
  await h.call('GET', '/api/users?page=2')
  assert.ok(h.calls.some((c) => c.path.startsWith('/users?first=20&max=20')))
})

test('the list narrows to a unit, to people in no unit, to a role, to locked accounts and to who administers', async (t) => {
  const h = await harness(t, { users: CROWD, staff: [{ ma_cb: 'binh', don_vi: 'hanh-chinh', chuc_vu: 'x' }, { ma_cb: 'nghi-viec', don_vi: 'hanh-chinh', chuc_vu: 'x' }] })
  assert.deepEqual(await who(h, 'unit=hanh-chinh'), ['binh'])
  assert.deepEqual(await who(h, 'unit='), ['an', 'chau'])
  assert.deepEqual(await who(h, 'role=nhan-vien'), ['binh', 'chau'])
  assert.deepEqual(await who(h, 'role=nhan-vien&unit=&q=chau'), ['chau'])
  assert.deepEqual(await who(h, 'state=locked'), ['an'])
  assert.deepEqual(await who(h, 'state=admin'), ['an'])
  assert.equal((await h.call('GET', '/api/users?state=x')).statusCode, 400)
})

test('a narrowed list is paged, and only the page asks for roles and passwords', async (t) => {
  const h = await harness(t, { users: Array.from({ length: 45 }, (_, i) => ({ id: uid(i + 100), username: `nv${100 + i}` })) })
  const { rows, total } = (await h.call('GET', '/api/users?q=nv&page=3')).json()
  assert.deepEqual([rows.map((r: UserListRow) => r.username), total], [['nv140', 'nv141', 'nv142', 'nv143', 'nv144'], 45])
  assert.equal(h.calls.filter((c) => c.path.endsWith('/credentials')).length, 5)
})

test('a password nobody typed is made, answered once and never logged', async (t) => {
  const h = await harness(t, { logger: true, users: [{ id: U1, username: 'a' }] })
  const res = await h.call('POST', `/api/users/${U1}/password`, {})
  assert.equal(res.statusCode, 200)
  const { password } = res.json()
  assert.match(password, /^[a-km-np-z2-9]{4}(-[a-km-np-z2-9]{4}){2}$/)
  assert.deepEqual(reset(h)[0].body, { type: 'password', value: password, temporary: true })
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.ok(!h.lines.join('').includes(password))
})

test('create maps only catalog roles', async (t) => {
  const h = await harness(t)
  const res = await h.call('POST', '/api/users', { username: 'kiem.tra', firstName: 'K', lastName: 'T', email: 'k@x.vn', roles: ['nhan-vien'] })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json(), { id: 'new-0', username: 'kiem.tra', firstName: 'K', lastName: 'T', email: 'k@x.vn', enabled: true, roles: ['nhan-vien'] })
  const map = h.calls.find((c) => c.path === '/users/new-0/role-mappings/realm' && c.method === 'POST')!
  assert.deepEqual(map.body, [{ id: ROLE_ID('nhan-vien'), name: 'nhan-vien' }])
  const bad = await harness(t)
  const r2 = await bad.call('POST', '/api/users', { username: 'kiem.tra', firstName: '', lastName: '', email: 'a@x.vn', roles: ['realm-admin'] })
  assert.equal(r2.statusCode, 400)
  assert.equal(r2.json().message, 'Vai trò không hợp lệ')
  assert.ok(!bad.calls.some((c) => c.method === 'POST' && c.path === '/users'))
})

const NEW_USER = { username: 'an.moi', firstName: 'An', lastName: 'Lê', email: 'an@x.vn', roles: ['nhan-vien'] }
const reset = (h: { calls: { path: string; body: unknown }[] }) => h.calls.filter((c) => c.path.endsWith('/reset-password'))

test('a new account gets a temporary password when the caller asks, answered once and never logged', async (t) => {
  const h = await harness(t, { logger: true })
  const res = await h.call('POST', '/api/users', { ...NEW_USER, firstPassword: true })
  assert.equal(res.statusCode, 200)
  const { password } = res.json()
  assert.match(password, /^[a-km-np-z2-9]{4}(-[a-km-np-z2-9]{4}){2}$/)
  assert.deepEqual(reset(h).map((c) => [c.path, c.body]), [['/users/new-0/reset-password', { type: 'password', value: password, temporary: true }]])
  assert.equal(res.headers['cache-control'], 'no-store')
  assert.ok(h.lines.some((l) => l.includes('password reset')))
  assert.ok(!h.lines.join('').includes(password))
  assert.notEqual((await h.call('POST', '/api/users', { ...NEW_USER, username: 'an.hai', firstPassword: true })).json().password, password)
})

test('without being asked no password is made: the caller could not show it', async (t) => {
  const h = await harness(t)
  assert.equal('password' in (await h.call('POST', '/api/users', NEW_USER)).json(), false)
  assert.equal(reset(h).length, 0)
})

test('a first password that could not be set still answers the new account, without one', async (t) => {
  const h = await harness(t, { logger: true, fail: (_m, p) => (p.endsWith('/reset-password') ? 500 : null) })
  const res = await h.call('POST', '/api/users', { ...NEW_USER, firstPassword: true })
  assert.equal(res.statusCode, 200)
  assert.deepEqual([res.json().username, res.json().password], ['an.moi', null])
  const tried = (reset(h)[0].body as { value: string }).value
  assert.ok(!h.lines.join('').includes(tried))
})

test('the list says which account has no password, and does not guess when Keycloak does not answer', async (t) => {
  const [a, b] = [U1, 'aaaaaaaa-0000-4000-8000-000000000002']
  const users = [{ id: a, username: 'a' }, { id: b, username: 'b' }]
  const said = async (h: Awaited<ReturnType<typeof harness>>) => (await h.call('GET', '/api/users')).json().rows.map((r: UserListRow) => r.hasPassword)
  assert.deepEqual(await said(await harness(t, { users, credentials: { [a]: [{ type: 'password' }] } })), [true, false])
  assert.deepEqual(await said(await harness(t, { users, fail: (_m, p) => (p.endsWith('/credentials') ? 403 : null) })), [null, null])
})

test('roles outside the catalog are kept', async (t) => {
  const h = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a', roles: ['default-roles-placetflow', 'nhan-vien'] }] })
  const res = await h.call('PUT', '/api/users/aaaaaaaa-0000-4000-8000-000000000001', { firstName: 'a', lastName: 'b', email: 'a@x.vn', roles: ['ban-giam-doc'] })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json().roles, ['ban-giam-doc'])
  const maps = h.calls.filter((c) => c.path === '/users/aaaaaaaa-0000-4000-8000-000000000001/role-mappings/realm' && c.method !== 'GET')
  assert.deepEqual(maps.map((c) => [c.method, (c.body as KeycloakRole[]).map((r) => r.name)]), [['DELETE', ['nhan-vien']], ['POST', ['ban-giam-doc']]])
})

test('self-protection', async (t) => {
  const h = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-0000000000ee', username: 'quan.tri', roles: [SYSTEM_ADMIN] }] })
  const msg = 'Không thể tự khóa hoặc tự gỡ quyền quản trị của mình'
  const lock = await h.call('POST', '/api/users/aaaaaaaa-0000-4000-8000-0000000000ee/enabled', { enabled: false })
  assert.equal(lock.statusCode, 400)
  assert.equal(lock.json().message, msg)
  const drop = await h.call('PUT', '/api/users/aaaaaaaa-0000-4000-8000-0000000000ee', { firstName: 'a', lastName: 'b', email: 'a@x.vn', roles: [] })
  assert.equal(drop.statusCode, 400)
  assert.equal(drop.json().message, msg)
  const keep = await h.call('PUT', '/api/users/aaaaaaaa-0000-4000-8000-0000000000ee', { firstName: 'Mới', lastName: 'b', email: 'a@x.vn', roles: [SYSTEM_ADMIN] })
  assert.equal(keep.statusCode, 200)
  assert.equal(h.store.get('aaaaaaaa-0000-4000-8000-0000000000ee')!.firstName, 'Mới')
})

test('service account is 404', async (t) => {
  const h = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-0000000000a5', username: 'service-account-placetflow-bff' }] })
  for (const [method, url, payload] of mutations('aaaaaaaa-0000-4000-8000-0000000000a5').slice(2)) {
    assert.equal((await h.call(method, url, payload)).statusCode, 404, url)
  }
  assert.ok(!h.calls.some((c) => c.method === 'PUT' || c.path.includes('reset-password')))
})

test('missing user is 404', async (t) => {
  const h = await harness(t)
  for (const [method, url, payload] of mutations('aaaaaaaa-0000-4000-8000-0000000000f0').slice(2)) {
    const res = await h.call(method, url, payload)
    assert.equal(res.statusCode, 404, url)
    assert.equal(res.json().message, 'Không tìm thấy người dùng')
  }
})

test('duplicate is 409', async (t) => {
  const h = await harness(t, { fail: (m, p) => (m === 'POST' && p === '/users' ? 409 : null) })
  const res = await h.call('POST', '/api/users', { username: 'abc', firstName: '', lastName: '', email: 'a@x.vn', roles: [] })
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().message, 'Tên đăng nhập hoặc email đã được dùng')
})

test('weak password is 400 and never logged', async (t) => {
  const h = await harness(t, { logger: true, users: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a' }], fail: (m, p) => (p.endsWith('/reset-password') ? 400 : null) })
  const secret = 'S3cret-Pa55-xyz'
  const res = await h.call('POST', '/api/users/aaaaaaaa-0000-4000-8000-000000000001/password', { password: secret })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().message, 'Mật khẩu cần ít nhất 8 ký tự, không trùng tên đăng nhập hay email')
  assert.deepEqual(h.calls.find((c) => c.path.endsWith('/reset-password'))!.body, { type: 'password', value: secret, temporary: true })
  assert.ok(!h.lines.join('').includes(secret))
  const ok = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a' }] })
  const r2 = await ok.call('POST', '/api/users/aaaaaaaa-0000-4000-8000-000000000001/password', { password: secret })
  assert.deepEqual(r2.json(), { ok: true })
})

test('validation', async (t) => {
  const h = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a' }] })
  const base = { username: 'abc', firstName: 'a', lastName: 'b', email: 'a@x.vn', roles: [] }
  const create = (o: Record<string, unknown>) => h.call('POST', '/api/users', { ...base, ...o })
  for (const username of ['A b', 'ab', 'a'.repeat(61)]) assert.equal((await create({ username })).statusCode, 400, username)
  assert.equal((await create({ email: 'x@' })).statusCode, 400)
  assert.equal((await create({ firstName: 'a'.repeat(101) })).statusCode, 400)
  const empty = await create({ email: '' })
  assert.equal(empty.statusCode, 400)
  assert.equal(empty.json().message, 'Dữ liệu chưa hợp lệ')
  assert.equal((await create({ username: 'service-account-x' })).statusCode, 400)
  assert.ok(!h.calls.some((c) => c.method === 'POST' && c.path === '/users'))
  assert.equal((await h.call('PUT', '/api/users/..%2Froles%2Fx', { firstName: 'a', lastName: 'b', email: 'a@x.vn', roles: [] })).statusCode, 400)
  assert.equal((await h.call('POST', '/api/users/abc/enabled', { enabled: false })).statusCode, 400)
  assert.equal(h.calls.length, 0)
  for (const password of ['', 'a'.repeat(129)]) assert.equal((await h.call('POST', '/api/users/aaaaaaaa-0000-4000-8000-000000000001/password', { password })).statusCode, 400)
  assert.equal((await h.call('GET', `/api/users?q=${'a'.repeat(101)}`)).statusCode, 400)
  for (const page of ['0', 'x']) assert.equal((await h.call('GET', `/api/users?page=${page}`)).statusCode, 400)
})

test('other Keycloak errors are 502', async (t) => {
  const h = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a' }], fail: (m, p) => (m === 'PUT' ? 500 : null) })
  const res = await h.call('POST', '/api/users/aaaaaaaa-0000-4000-8000-000000000001/enabled', { enabled: false })
  assert.equal(res.statusCode, 502)
  assert.equal(res.json().message, 'Hệ thống chưa làm được việc này, hãy thử lại; nếu vẫn lỗi, hãy báo người quản trị hệ thống')
})

test('mapRoles reads the role list once per request', async (t) => {
  const h = await harness(t, { users: [{ id: U1, username: 'a', roles: ['nhan-vien'] }] })
  const res = await h.call('PUT', `/api/users/${U1}`, { firstName: 'a', lastName: 'b', email: 'a@x.vn', roles: ['ban-giam-doc'] })
  assert.equal(res.statusCode, 200)
  assert.equal(h.calls.filter((c) => c.path === '/roles').length, 1)
  assert.deepEqual(h.calls.filter((c) => c.method === 'POST' && c.path.endsWith('role-mappings/realm')).map((c) => c.body), [[{ id: 'id-ban-giam-doc', name: 'ban-giam-doc' }]])
})

test('unknown role at Keycloak is 400, not a missing user', async (t) => {
  const h = await harness(t, { users: [{ id: U1, username: 'a' }], unlisted: ['nhan-vien'] })
  const res = await h.call('PUT', `/api/users/${U1}`, { firstName: 'a', lastName: 'b', email: 'a@x.vn', roles: ['nhan-vien'] })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().message, 'Vai trò không hợp lệ')
})

const EDIT = { firstName: 'Tạm', lastName: 'E2E', email: 'a@x.vn', roles: [] }
const NEW = { username: 'e2e.tam', firstName: 'Tạm', lastName: 'E2E', email: 'a@x.vn', roles: [] }

test('list shows unit and title', async (t) => {
  const h = await harness(t, { staff: [{ ma_cb: 'a', don_vi: 'hanh-chinh', chuc_vu: 'Chuyên viên' }], users: [{ id: U1, username: 'a' }, { id: 'aaaaaaaa-0000-4000-8000-000000000002', username: 'b"\\c' }] })
  const { rows } = (await h.call('GET', '/api/users')).json()
  assert.deepEqual(rows.map((r: UserListRow) => [r.unit, r.title]), [['hanh-chinh', 'Chuyên viên'], [null, '']])
  const reads = h.gwCalls.filter((c) => c.path.startsWith('/data/ns_can_bo'))
  assert.equal(reads.length, 1)
  assert.ok(reads[0].path.includes('ma_cb=in.("a","b\\"\\\\c")'), reads[0].path)
  const none = await harness(t)
  await none.call('GET', '/api/users')
  assert.ok(!none.gwCalls.some((c) => c.path.startsWith('/data/ns_can_bo')))
})

test('create with a unit writes the staff record', async (t) => {
  const h = await harness(t)
  const res = await h.call('POST', '/api/users', { ...NEW, unit: 'hanh-chinh', title: 'Chuyên viên' })
  assert.equal(res.statusCode, 200)
  const [w] = h.staffWrites()
  assert.deepEqual(w.body, { ma_cb: 'e2e.tam', ho_ten: 'E2E Tạm', don_vi: 'hanh-chinh', chuc_vu: 'Chuyên viên' })
  assert.ok(!('bo_mon' in w.body))
  assert.equal(w.path, '/data/ns_can_bo?on_conflict=ma_cb')
  assert.equal(w.prefer, 'resolution=merge-duplicates,return=minimal')
})

test('unknown unit is 400; unit without title is 400', async (t) => {
  const h = await harness(t)
  const a = await h.call('POST', '/api/users', { ...NEW, unit: 'khong-co', title: 'x' })
  assert.equal(a.statusCode, 400)
  assert.equal(a.json().message, 'Đơn vị không tồn tại')
  for (const title of [undefined, '', '  ']) assert.equal((await h.call('POST', '/api/users', { ...NEW, unit: 'hanh-chinh', title })).statusCode, 400)
  assert.ok(!h.calls.some((c) => c.method === 'POST' && c.path === '/users'))
  assert.equal(h.staffWrites().length, 0)
})

test('blank unit for a person with a record is 400', async (t) => {
  const h = await harness(t, { users: [{ id: U1, username: 'a' }], staff: [{ ma_cb: 'a', don_vi: 'hanh-chinh', chuc_vu: 'x' }] })
  const res = await h.call('PUT', `/api/users/${U1}`, { ...EDIT, unit: null })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().message, 'Người đã có hồ sơ chỉ chuyển được sang đơn vị khác, không bỏ trống được')
  assert.ok(!h.calls.some((c) => c.method === 'PUT'))
  const free = await harness(t, { users: [{ id: U1, username: 'a' }] })
  assert.equal((await free.call('PUT', `/api/users/${U1}`, { ...EDIT, unit: null })).statusCode, 200)
  assert.equal(free.staffWrites().length, 0)
})

test('name change follows into ho_ten only when a record exists', async (t) => {
  const h = await harness(t, { users: [{ id: U1, username: 'a' }], staff: [{ ma_cb: 'a', don_vi: 'hanh-chinh', chuc_vu: 'x' }] })
  assert.equal((await h.call('PUT', `/api/users/${U1}`, EDIT)).statusCode, 200)
  assert.deepEqual(h.staffWrites().map((c) => c.body), [{ ma_cb: 'a', ho_ten: 'E2E Tạm', don_vi: 'hanh-chinh', chuc_vu: 'x' }])
  const none = await harness(t, { users: [{ id: U1, username: 'a' }] })
  await none.call('PUT', `/api/users/${U1}`, EDIT)
  assert.equal(none.staffWrites().length, 0)
})

test('empty names give the username as ho_ten', async (t) => {
  const h = await harness(t)
  await h.call('POST', '/api/users', { ...NEW, firstName: '', lastName: ' ', unit: 'hanh-chinh', title: 'x' })
  assert.equal(h.staffWrites()[0].body.ho_ten, 'e2e.tam')
})

test('staff write failing after create is 502', async (t) => {
  const h = await harness(t, { staffFail: true })
  const res = await h.call('POST', '/api/users', { ...NEW, unit: 'hanh-chinh', title: 'x' })
  assert.equal(res.statusCode, 502)
  assert.equal(res.json().message, 'Đã tạo tài khoản nhưng chưa lưu đơn vị, hãy mở người đó trong danh sách để lưu lại')
})

test('managed unit roles are never added or removed', async (t) => {
  const units = [{ ma_dv: 'hanh-chinh', nhom_truong: 'truong-x' }]
  const h = await harness(t, { units, users: [{ id: U1, username: 'a', roles: ['truong-x', 'nhan-vien'] }, { id: 'aaaaaaaa-0000-4000-8000-000000000002', username: 'b', roles: [] }] })
  const res = await h.call('PUT', `/api/users/${U1}`, { ...EDIT, roles: ['ban-giam-doc'] })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json().roles.sort(), ['ban-giam-doc', 'truong-x'])
  const maps = (id: string) => h.calls.filter((c) => c.path === `/users/${id}/role-mappings/realm` && c.method !== 'GET').map((c) => [c.method, (c.body as KeycloakRole[]).map((r) => r.name)])
  assert.deepEqual(maps(U1), [['DELETE', ['nhan-vien']], ['POST', ['ban-giam-doc']]])
  await h.call('PUT', '/api/users/aaaaaaaa-0000-4000-8000-000000000002', { ...EDIT, roles: ['truong-x'] })
  assert.deepEqual(maps('aaaaaaaa-0000-4000-8000-000000000002'), [])
  const c = await h.call('POST', '/api/users', { ...NEW, roles: ['truong-x', 'nhan-vien'] })
  assert.deepEqual(c.json().roles, ['nhan-vien'])
})

// The administrator took her off as approver while her panel was open: the unit has no role any more, so nothing else stops the old copy.
test('a panel opened before somebody else changed the roles changes only what was changed in it', async (t) => {
  const h = await harness(t, { users: [{ id: U1, username: 'a', roles: ['nhan-vien'] }] })
  const maps = () => h.calls.filter((c) => c.path === `/users/${U1}/role-mappings/realm` && c.method !== 'GET').map((c) => [c.method, (c.body as KeycloakRole[]).map((r) => r.name)])
  const stale = await h.call('PUT', `/api/users/${U1}`, { ...EDIT, roles: ['nhan-vien', 'truong-x'], had: ['nhan-vien', 'truong-x'] })
  assert.equal(stale.statusCode, 200)
  assert.deepEqual(stale.json().roles, ['nhan-vien'])
  assert.deepEqual(maps(), [], 'the role taken away meanwhile is not given back')
  const other = await h.call('PUT', `/api/users/${U1}`, { ...EDIT, roles: ['ban-giam-doc'], had: [] })
  assert.deepEqual(other.json().roles.sort(), ['ban-giam-doc', 'nhan-vien'], 'a role given meanwhile is not taken away')
  assert.deepEqual(maps(), [['POST', ['ban-giam-doc']]])
})

test('roles of locked units stay assignable', async (t) => {
  const h = await harness(t, { units: [{ ma_dv: 'hanh-chinh', nhom_truong: 'ban-giam-doc' }], users: [{ id: U1, username: 'a' }] })
  await h.call('PUT', `/api/users/${U1}`, { ...EDIT, roles: ['ban-giam-doc'] })
  assert.deepEqual(h.calls.filter((c) => c.method === 'POST' && c.path.endsWith('role-mappings/realm')).map((c) => (c.body as KeycloakRole[]).map((r) => r.name)), [['ban-giam-doc']])
})

test('every change is logged with the caller, never the password', async (t) => {
  const h = await harness(t, { logger: true, users: [{ id: U1, username: 'a' }] })
  const secret = 'S3cret-Pa55-xyz'
  await h.call('POST', '/api/users', NEW)
  await h.call('PUT', `/api/users/${U1}`, EDIT)
  await h.call('POST', `/api/users/${U1}/enabled`, { enabled: false })
  await h.call('POST', `/api/users/${U1}/password`, { password: secret })
  const log = h.lines.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l.by)
  assert.equal(log.length, 4)
  assert.ok(log.every((l) => l.by === 'quan.tri'))
  assert.ok(!h.lines.join('').includes(secret))
})

test('a role-mapping failure after the profile update is logged as partial', async (t) => {
  const h = await harness(t, { logger: true, users: [{ id: U1, username: 'a', roles: ['nhan-vien'] }], fail: (m, p) => (m === 'POST' && p.endsWith('role-mappings/realm') ? 500 : null) })
  const res = await h.call('PUT', `/api/users/${U1}`, { ...EDIT, roles: ['ban-giam-doc'] })
  assert.equal(res.statusCode, 502)
  const log = h.lines.map((l) => JSON.parse(l) as Record<string, unknown>).filter((l) => l.by)
  assert.equal(log.length, 1)
  assert.equal(log[0].partial, true)
  assert.equal(log[0].by, 'quan.tri')
  assert.equal(log[0].id, U1)
  assert.deepEqual(log[0].added, ['ban-giam-doc'])
  assert.ok(!('password' in log[0]) && !('body' in log[0]))
})

const HEAD = [{ ma_dv: 'mua-hang', ten: 'Phòng Mua hàng', nhom_truong: 'truong-x' }]
const enabledOf = (h: Awaited<ReturnType<typeof harness>>) => h.store.get(U1)!.enabled

test('disabling an approver or a person with open tasks is a 409 that changes nothing; force disables', async (t) => {
  const h = await harness(t, { units: HEAD, users: [{ id: U1, username: 'tp', roles: ['truong-x'] }], tasks: [{ id: 't1', assignee: 'tp' }, { id: 't2', group: 'truong-x' }] })
  const res = await h.call('POST', `/api/users/${U1}/enabled`, { enabled: false })
  assert.equal(res.statusCode, 409)
  assert.deepEqual({ ...res.json() as Record<string, unknown>, message: 0 }, { code: 'DANG_DUYET', message: 0, units: [{ id: 'mua-hang', name: 'Phòng Mua hàng' }], openTasks: 2, openTasksMore: false })
  assert.equal(enabledOf(h), true)
  assert.equal((await h.call('POST', `/api/users/${U1}/enabled`, { enabled: false, force: true })).statusCode, 200)
  assert.equal(enabledOf(h), false)
  assert.equal((await h.call('POST', `/api/users/${U1}/enabled`, { enabled: true })).statusCode, 200)
})

test('a full page of tasks is reported as more than that', async (t) => {
  const many = Array.from({ length: 100 }, (_, i) => ({ id: `t${i}`, assignee: 'tp' }))
  const h = await harness(t, { units: HEAD, users: [{ id: U1, username: 'tp', roles: ['truong-x'] }], tasks: many })
  const body = (await h.call('POST', `/api/users/${U1}/enabled`, { enabled: false })).json()
  assert.deepEqual([body.openTasks, body.openTasksMore], [100, true])
  assert.match(body.message, /còn hơn 100 việc/)
})

test('a head group another enabled person holds does not count as the user\'s tasks', async (t) => {
  const h = await harness(t, { units: HEAD, users: [{ id: U1, username: 'tp', roles: ['truong-x'] }], tasks: [{ id: 't2', group: 'truong-x' }], holders: [{ id: U1, username: 'tp' }, { id: 'o', username: 'khac', enabled: true }] })
  assert.equal((await h.call('POST', `/api/users/${U1}/enabled`, { enabled: false })).json().openTasks, 0)
})

test('a failed task count still warns (openTasks null); nothing to warn about disables as before', async (t) => {
  const h = await harness(t, { users: [{ id: U1, username: 'tp' }], tasksFail: true })
  const res = await h.call('POST', `/api/users/${U1}/enabled`, { enabled: false })
  assert.equal(res.statusCode, 409)
  assert.equal(res.json().openTasks, null)
  assert.equal(enabledOf(h), true)
  const quiet = await harness(t, { users: [{ id: U1, username: 'tp' }] })
  assert.equal((await quiet.call('POST', `/api/users/${U1}/enabled`, { enabled: false })).statusCode, 200)
  assert.equal(enabledOf(quiet), false)
})
