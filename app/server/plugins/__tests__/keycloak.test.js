// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { pluginClients, clientIdOf } from '../keycloak.js'

const fake = (existing) => {
  const calls = []
  let made = false
  const idp = async (path, { method = 'GET', body } = {}) => {
    calls.push({ method, path, body })
    if (method === 'GET' && path.startsWith('/clients?clientId=')) return { status: 200, body: existing || made ? [{ id: 'uuid-1' }] : [] }
    if (method === 'POST' && path === '/clients') { made = true; return { status: 201, body: null } }
    if (path.endsWith('/service-account-user')) return { status: 200, body: { id: 'uid-1' } }
    if (path.endsWith('/role-mappings/realm') && method === 'GET') return { status: 200, body: [{ name: 'default-roles-placetflow' }] }
    if (path.endsWith('/client-secret')) return { status: 200, body: { value: 's3cret' } }
    return { status: 204, body: null }
  }
  return { idp, calls }
}

test('ensure creates a locked-down client, strips realm roles and returns the secret', async () => {
  const { idp, calls } = fake(false)
  const r = await pluginClients(idp).ensure('mst-check')
  assert.deepEqual(r, { clientId: 'plugin-mst-check', secret: 's3cret', created: true })
  const post = calls.find((c) => c.method === 'POST')
  assert.deepEqual(post.body, { clientId: 'plugin-mst-check', publicClient: false, serviceAccountsEnabled: true,
    standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false })
  assert.ok(calls.some((c) => c.method === 'GET' && c.path === '/clients/uuid-1/service-account-user'))
  const del = calls.find((c) => c.method === 'DELETE')
  assert.equal(del.path, '/users/uid-1/role-mappings/realm')
  assert.deepEqual(del.body, [{ name: 'default-roles-placetflow' }])
})

test('ensure on an existing client does not create or reveal anything', async () => {
  const { idp, calls } = fake(true)
  const r = await pluginClients(idp).ensure('mst-check')
  assert.deepEqual(r, { clientId: 'plugin-mst-check', secret: null, created: false })
  assert.equal(calls.filter((c) => c.method !== 'GET').length, 0)
})

test('regenerate posts a new secret; an unknown client throws', async () => {
  const { idp, calls } = fake(true)
  assert.deepEqual(await pluginClients(idp).regenerate('x'), { clientId: 'plugin-x', secret: 's3cret' })
  assert.deepEqual(calls.at(-1), { method: 'POST', path: '/clients/uuid-1/client-secret', body: undefined })
  await assert.rejects(pluginClients(fake(false).idp).regenerate('x'), /not found/)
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
