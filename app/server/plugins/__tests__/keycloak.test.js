// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { pluginClients, clientIdOf } from '../keycloak.js'

// A small stateful Keycloak: one optional client, its service account's realm roles, and an optional failing step.
const fake = ({ existing = null, failOnce = null } = {}) => {
  const calls = []
  const st = { client: existing, roles: [{ name: 'default-roles-placetflow' }], failOnce }
  const idp = async (path, { method = 'GET', body } = {}) => {
    calls.push({ method, path, body })
    const key = `${method} ${path.replace(/^\/users\/[^/]+/, '/users/U')}`
    if (st.failOnce === key) { st.failOnce = null; return { status: 500, body: null } }
    if (method === 'GET' && path.startsWith('/clients?clientId=')) return { status: 200, body: st.client ? [st.client] : [] }
    if (method === 'POST' && path === '/clients') { st.client = { ...body }; return { status: 201, body: null } }
    if (method === 'PUT' && path.startsWith('/clients/')) { st.client = { ...body }; return { status: 204, body: null } }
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
  const post = calls.find((c) => c.method === 'POST')
  assert.deepEqual(post.body, { id: 'plugin-mst-check', clientId: 'plugin-mst-check', publicClient: false, serviceAccountsEnabled: true,
    standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false })
  assert.ok(calls.some((c) => c.method === 'GET' && c.path === '/clients/plugin-mst-check/service-account-user'))
  assert.ok(calls.some((c) => c.path === '/clients/plugin-mst-check/client-secret'))
  assert.deepEqual(st.roles, [])
})

test('ensure on an existing client turns its flows off, strips roles, creates nothing and reveals no secret', async () => {
  const { idp, calls, st } = fake({ existing: { id: 'plugin-x', clientId: 'plugin-x', standardFlowEnabled: true, implicitFlowEnabled: true, directAccessGrantsEnabled: true, serviceAccountsEnabled: false } })
  const r = await pluginClients(idp).ensure('x')
  assert.deepEqual(r, { clientId: 'plugin-x', secret: null, created: false })
  assert.equal(calls.filter((c) => c.method === 'POST').length, 0)
  assert.equal(st.client.standardFlowEnabled, false)
  assert.equal(st.client.implicitFlowEnabled, false)
  assert.equal(st.client.directAccessGrantsEnabled, false)
  assert.equal(st.client.serviceAccountsEnabled, true)
  assert.deepEqual(st.roles, [])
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

test('a 409 on create is repaired like an existing client', async () => {
  const f = fake()
  const idp = async (p, o = {}) => (o.method === 'POST' && p === '/clients'
    ? (f.st.client = { id: 'plugin-x', clientId: 'plugin-x', standardFlowEnabled: true }, { status: 409, body: null })
    : f.idp(p, o))
  const r = await pluginClients(idp).ensure('x')
  assert.equal(r.created, false)
  assert.equal(f.st.client.standardFlowEnabled, false)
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
