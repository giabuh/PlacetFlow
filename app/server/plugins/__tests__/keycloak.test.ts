// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import type { IdpOptions } from '../../infra/platform.ts'
import { pluginClients, clientIdOf } from '../keycloak.ts'

// A small stateful Keycloak: one optional client, its service account's realm roles, and an optional failing step.
const FLAGS = { publicClient: false, serviceAccountsEnabled: true, standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false }
const fake = ({ existing = null, failOnce = null }: { existing?: Record<string, unknown> | null; failOnce?: string | null } = {}) => {
  const calls: Array<{ method: string; path: string; body: unknown }> = []
  const st = { client: existing, roles: [{ name: 'default-roles-placetflow' }], failOnce }
  const idp = async (path: string, { method = 'GET', body }: IdpOptions = {}) => {
    calls.push({ method, path, body })
    const key = `${method} ${path.replace(/^\/users\/[^/]+/, '/users/U')}`
    if (st.failOnce === key) { st.failOnce = null; return { status: 500, body: null } }
    if (method === 'GET' && path.startsWith('/clients?clientId=')) return { status: 200, body: st.client ? [st.client] : [] }
    if (method === 'POST' && path === '/clients') { st.client = { ...body as Record<string, unknown> }; return { status: 201, body: null } }
    if (method === 'PUT' && path.startsWith('/clients/')) { st.client = { ...body as Record<string, unknown> }; return { status: 204, body: null } }
    if (method === 'DELETE' && /^\/clients\/[^/]+$/.test(path)) { st.client = null; return { status: 204, body: null } }
    if (path.endsWith('/service-account-user')) return { status: 200, body: { id: 'uid-1' } }
    if (path.endsWith('/role-mappings/realm') && method === 'GET') return { status: 200, body: st.roles }
    if (path.endsWith('/role-mappings/realm') && method === 'DELETE') { st.roles = []; return { status: 204, body: null } }
    if (path.endsWith('/client-secret')) return { status: 200, body: { value: 's3cret' } }
    return { status: 404, body: null }
  }
  return { idp, calls, st }
}

test('ensure creates a client whose id is its clientId, locks it, strips realm roles and returns the secret', async () => {
  const { idp, calls, st } = fake()
  const r = await pluginClients(idp).ensure('mst-check')
  assert.deepEqual(r, { clientId: 'plugin-mst-check', secret: 's3cret', created: true })
  const post = calls.find((c) => c.method === 'POST')!
  assert.deepEqual(post.body, { id: 'plugin-mst-check', clientId: 'plugin-mst-check', publicClient: false, serviceAccountsEnabled: true,
    standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false })
  assert.ok(calls.some((c) => c.method === 'GET' && c.path === '/clients/plugin-mst-check/service-account-user'))
  assert.ok(calls.some((c) => c.path === '/clients/plugin-mst-check/client-secret'))
  assert.deepEqual(st.roles, [])
})

test('ensure on a locked-down existing client creates nothing, reveals no secret and strips roles', async () => {
  const locked = { id: 'plugin-x', clientId: 'plugin-x', publicClient: false, serviceAccountsEnabled: true, standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false }
  const { idp, calls, st } = fake({ existing: locked })
  assert.deepEqual(await pluginClients(idp).ensure('x'), { clientId: 'plugin-x', secret: null, created: false })
  assert.equal(calls.filter((c) => c.method === 'POST' || c.method === 'PUT').length, 0)
  assert.deepEqual(st.roles, [])
})

test('an existing client with any flow on is refused, with no secret call', async () => {
  for (const flag of ['standardFlowEnabled', 'directAccessGrantsEnabled', 'implicitFlowEnabled']) {
    const rep = { id: 'plugin-x', clientId: 'plugin-x', publicClient: false, serviceAccountsEnabled: true, standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false, [flag]: true }
    const { idp, calls } = fake({ existing: rep })
    await assert.rejects(pluginClients(idp).ensure('x'), /Client plugin-x/)
    assert.equal(calls.filter((c) => c.path.endsWith('client-secret') || c.method !== 'GET').length, 0)
  }
  await assert.rejects(pluginClients(fake({ existing: { id: 'plugin-x', clientId: 'plugin-x', publicClient: true, serviceAccountsEnabled: false } }).idp).ensure('x'), /Client plugin-x/)
})

test('a failed strip is repaired by the next ensure', async () => {
  const f = fake({ failOnce: 'DELETE /users/U/role-mappings/realm' })
  const c = pluginClients(f.idp)
  await assert.rejects(c.ensure('x'), /HTTP 500/)
  assert.equal(f.st.roles.length, 1)
  const r = await c.ensure('x')
  assert.equal(r.created, false)
  assert.deepEqual(f.st.roles, [])
})

test('a 409 on create is checked like an existing client', async () => {
  const f = fake()
  const mk = (flow: boolean) => async (p: string, o: IdpOptions = {}) => (o.method === 'POST' && p === '/clients'
    ? (f.st.client = { id: 'plugin-x', clientId: 'plugin-x', ...FLAGS, standardFlowEnabled: flow }, { status: 409, body: null })
    : f.idp(p, o))
  await assert.rejects(pluginClients(mk(true)).ensure('x'), /Client plugin-x/)
  f.st.client = null
  assert.equal((await pluginClients(mk(false)).ensure('x')).created, false)
  assert.deepEqual(f.st.roles, [])
})

test('regenerate posts a new secret; an unknown client throws', async () => {
  const { idp, calls } = fake({ existing: { id: 'plugin-x', clientId: 'plugin-x' } })
  assert.deepEqual(await pluginClients(idp).regenerate('x'), { clientId: 'plugin-x', secret: 's3cret' })
  assert.deepEqual(calls.at(-1), { method: 'POST', path: '/clients/plugin-x/client-secret', body: undefined })
  await assert.rejects(pluginClients(fake().idp).regenerate('x'), /not found/)
})

test('a non-2xx from Keycloak throws', async () => {
  const idp = async () => ({ status: 500, body: null })
  await assert.rejects(pluginClients(idp).ensure('x'), /HTTP 500/)
})

test('a bad id throws before any Keycloak call', async () => {
  let called = 0
  const c = pluginClients(async () => { called++; return { status: 200, body: [] } })
  assert.throws(() => clientIdOf('../evil'), /must start with plugin-/)
  for (const bad of ['../evil', 'A', '', 'a b', '-x']) {
    await assert.rejects(c.ensure(bad), /must start with plugin-/)
    await assert.rejects(c.regenerate(bad), /must start with plugin-/)
  }
  assert.equal(called, 0)
})

test('a plugin id fits Keycloak client.id varchar(36): 29 characters pass, 30 throw before any call', async () => {
  assert.equal(clientIdOf('a'.repeat(29)), 'plugin-' + 'a'.repeat(29))
  assert.equal(clientIdOf('a'.repeat(29)).length, 36)
  let called = 0
  const c = pluginClients(async () => { called++; return { status: 200, body: [] } })
  assert.throws(() => clientIdOf('a'.repeat(30)), /29/)
  await assert.rejects(c.ensure('a'.repeat(30)), /29/)
  await assert.rejects(c.regenerate('a'.repeat(30)), /29/)
  assert.equal(called, 0)
})

test('remove deletes exactly the client plugin-<id>; a missing client is a success; a failure throws; other prefixes are refused', async () => {
  const locked = { id: 'plugin-x', clientId: 'plugin-x', ...FLAGS }
  const a = fake({ existing: locked })
  assert.deepEqual(await pluginClients(a.idp).remove('x'), { removed: true })
  assert.deepEqual(a.calls.filter((c) => c.method === 'DELETE'), [{ method: 'DELETE', path: '/clients/plugin-x', body: undefined }])
  const none = fake()
  assert.deepEqual(await pluginClients(none.idp).remove('x'), { removed: false })
  assert.ok(!none.calls.some((c) => c.method === 'DELETE'))
  const bad = fake({ existing: locked, failOnce: 'DELETE /clients/plugin-x' })
  await assert.rejects(pluginClients(bad.idp).remove('x'), /delete client: HTTP 500/)
  // A client whose internal id is not its clientId (a UUID) is not touched.
  const odd = fake({ existing: { ...locked, id: '0f2b8c3e-0000-4000-8000-000000000000' } })
  await assert.rejects(pluginClients(odd.idp).remove('x'), /unexpected id/)
  assert.ok(!odd.calls.some((c) => c.method === 'DELETE'))
  for (const id of ['', '../realm-management', 'a'.repeat(30)]) await assert.rejects(pluginClients(fake().idp).remove(id))
})
