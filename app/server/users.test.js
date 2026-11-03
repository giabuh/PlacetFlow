// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Writable } from 'node:stream'
import { buildApp } from './index.js'
import { SYSTEM_ADMIN } from './users.js'

const ADMIN = { id: 'aaaaaaaa-0000-4000-8000-0000000000ee', username: 'quan.tri', name: 'Q', roles: [SYSTEM_ADMIN], token: 'u' }
const CATALOG = ['ban-giam-doc', 'nhan-vien', SYSTEM_ADMIN]
const NOT_ADMIN = 'Chỉ quản trị hệ thống được dùng chức năng này'
const U1 = 'aaaaaaaa-0000-4000-8000-000000000001'
const ROLE_ID = (n) => `id-${n}`

// A small Keycloak admin API. `fail(method, path)` may return a status to answer instead.
async function harness(t, { user = ADMIN, users = [], fail = () => null, logger = false, unlisted = [] } = {}) {
  const store = new Map(users.map((u) => [u.id, { enabled: true, roles: [], ...u }]))
  const calls = []
  const idp = async (path, { method = 'GET', body } = {}) => {
    calls.push({ path, method, body })
    const status = fail(method, path, body)
    if (status) return { status, body: { errorMessage: 'nope' }, headers: new Headers() }
    const ok = (b = null, headers = {}) => ({ status: 200, body: b, headers: new Headers(headers) })
    const url = new URL(path, 'http://x')
    const p = url.pathname
    if (p === '/users/count') return ok(store.size)
    if (p === '/users' && method === 'GET') return ok([...store.values()].map(({ roles, ...u }) => u))
    if (p === '/users' && method === 'POST') {
      const id = `new-${store.size}`
      store.set(id, { id, enabled: true, roles: [], ...body })
      return ok(null, { Location: `http://kc/admin/realms/dxos/users/${id}` })
    }
    if (p === '/roles') return ok([...CATALOG, 'default-roles-dxos'].filter((n) => !unlisted.includes(n)).map((name) => ({ id: ROLE_ID(name), name, description: 'x' })))
    let m
    m = p.match(/^\/users\/([^/]+)\/role-mappings\/realm$/)
    if (m) {
      const u = store.get(m[1])
      if (method === 'GET') return ok(u.roles.map((name) => ({ id: ROLE_ID(name), name })))
      return ok()
    }
    m = p.match(/^\/users\/([^/]+)\/reset-password$/)
    if (m) return ok()
    m = p.match(/^\/users\/([^/]+)$/)
    if (m) {
      const u = store.get(m[1])
      if (!u) return { status: 404, body: null, headers: new Headers() }
      if (method === 'PUT') Object.assign(u, body)
      const { roles, ...rep } = u
      return ok(rep)
    }
    throw new Error(`unexpected idp ${method} ${path}`)
  }
  const gw = async (_t, path) => {
    assert.match(path, /^\/data\/vai_tro/)
    return CATALOG.map((ma) => ({ ma }))
  }
  const lines = []
  const stream = new Writable({ write(c, _e, cb) { lines.push(String(c)); cb() } })
  const app = await buildApp({ logger: logger ? { level: 'info', stream } : false, idp, gw, bffToken: async () => 's', verifyUser: async () => user })
  t.after(() => app.close())
  const call = (method, url, payload) => app.inject({ method, url, headers: { authorization: 'Bearer x' }, payload })
  return { call, calls, store, lines }
}

const mutations = (id = 'aaaaaaaa-0000-4000-8000-000000000001') => [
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
    { id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a', roles: ['default-roles-dxos', 'nhan-vien'] },
    { id: 'aaaaaaaa-0000-4000-8000-000000000002', username: 'service-account-dxos-bff', roles: [] },
  ] })
  const res = await h.call('GET', '/api/users')
  assert.equal(res.statusCode, 200)
  const { rows, total } = res.json()
  assert.deepEqual(rows.map((r) => [r.username, r.roles]), [['a', ['nhan-vien']]])
  assert.equal(total, 2)
})

test('search text is encoded', async (t) => {
  const h = await harness(t)
  const q = 'Đặng %&#'
  await h.call('GET', `/api/users?q=${encodeURIComponent(q)}&page=2`)
  const list = h.calls.find((c) => c.path.startsWith('/users?'))
  assert.ok(list.path.includes(`search=${encodeURIComponent(q)}`))
  assert.ok(list.path.includes('first=20&max=20'))
})

test('create maps only catalog roles', async (t) => {
  const h = await harness(t)
  const res = await h.call('POST', '/api/users', { username: 'kiem.tra', firstName: 'K', lastName: 'T', email: 'k@x.vn', roles: ['nhan-vien'] })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json(), { id: 'new-0', username: 'kiem.tra', firstName: 'K', lastName: 'T', email: 'k@x.vn', enabled: true, roles: ['nhan-vien'] })
  const map = h.calls.find((c) => c.path === '/users/new-0/role-mappings/realm' && c.method === 'POST')
  assert.deepEqual(map.body, [{ id: ROLE_ID('nhan-vien'), name: 'nhan-vien' }])
  const bad = await harness(t)
  const r2 = await bad.call('POST', '/api/users', { username: 'kiem.tra', firstName: '', lastName: '', email: 'a@x.vn', roles: ['realm-admin'] })
  assert.equal(r2.statusCode, 400)
  assert.equal(r2.json().message, 'Vai trò không hợp lệ')
  assert.ok(!bad.calls.some((c) => c.method === 'POST' && c.path === '/users'))
})

test('roles outside the catalog are kept', async (t) => {
  const h = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a', roles: ['default-roles-dxos', 'nhan-vien'] }] })
  const res = await h.call('PUT', '/api/users/aaaaaaaa-0000-4000-8000-000000000001', { firstName: 'a', lastName: 'b', email: 'a@x.vn', roles: ['ban-giam-doc'] })
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json().roles, ['ban-giam-doc'])
  const maps = h.calls.filter((c) => c.path === '/users/aaaaaaaa-0000-4000-8000-000000000001/role-mappings/realm' && c.method !== 'GET')
  assert.deepEqual(maps.map((c) => [c.method, c.body.map((r) => r.name)]), [['DELETE', ['nhan-vien']], ['POST', ['ban-giam-doc']]])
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
  assert.equal(h.store.get('aaaaaaaa-0000-4000-8000-0000000000ee').firstName, 'Mới')
})

test('service account is 404', async (t) => {
  const h = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-0000000000a5', username: 'service-account-dxos-bff' }] })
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
  assert.equal(res.json().message, 'Mật khẩu chưa đạt yêu cầu của hệ thống')
  assert.deepEqual(h.calls.find((c) => c.path.endsWith('/reset-password')).body, { type: 'password', value: secret, temporary: true })
  assert.ok(!h.lines.join('').includes(secret))
  const ok = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a' }] })
  const r2 = await ok.call('POST', '/api/users/aaaaaaaa-0000-4000-8000-000000000001/password', { password: secret })
  assert.deepEqual(r2.json(), { ok: true })
})

test('validation', async (t) => {
  const h = await harness(t, { users: [{ id: 'aaaaaaaa-0000-4000-8000-000000000001', username: 'a' }] })
  const base = { username: 'abc', firstName: 'a', lastName: 'b', email: 'a@x.vn', roles: [] }
  const create = (o) => h.call('POST', '/api/users', { ...base, ...o })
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
  assert.equal(res.json().message, 'Nền tảng từ chối yêu cầu')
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
