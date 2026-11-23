// SPDX-License-Identifier: Apache-2.0
// One confidential Keycloak client per plugin (client credentials only). The client's id is its clientId (plugin-<id>), so every
// admin path is /clients/plugin-<id>/...; the gateway (platform/apisix/apisix.yaml) lets the users service account reach only those.
const CLIENT_ID = /^plugin-[a-z0-9]+(-[a-z0-9]+)*$/
const enc = encodeURIComponent
// The flags a plugin client must keep, re-applied on every ensure.
const FLAGS = { publicClient: false, serviceAccountsEnabled: true, standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false }

export function clientIdOf(id) {
  const clientId = 'plugin-' + id
  if (!String(id).length || !CLIENT_ID.test(clientId)) throw new Error('plugin client id must start with plugin-')
  return clientId
}

export function pluginClients(idp) {
  const ok = async (path, opts, what) => {
    const res = await idp(path, opts)
    if (res.status < 200 || res.status >= 300) throw new Error(`keycloak ${what}: HTTP ${res.status}`)
    return res
  }
  const find = async (clientId) => {
    const { body } = await ok(`/clients?clientId=${enc(clientId)}`, undefined, 'find client')
    return Array.isArray(body) && body[0] ? body[0] : null
  }
  const secretOf = async (clientId, method) => (await ok(`/clients/${clientId}/client-secret`, { method }, 'client secret')).body?.value
  // Idempotent repair: flags back to the locked-down set, default realm roles off the service account.
  const lock = async (clientId, rep) => {
    await ok(`/clients/${clientId}`, { method: 'PUT', body: { ...rep, id: clientId, clientId, ...FLAGS } }, 'update client')
    const { body: user } = await ok(`/clients/${clientId}/service-account-user`, undefined, 'service account')
    const { body: roles } = await ok(`/users/${user.id}/role-mappings/realm`, undefined, 'role mappings')
    if (roles?.length) await ok(`/users/${user.id}/role-mappings/realm`, { method: 'DELETE', body: roles }, 'remove roles')
  }

  return {
    async ensure(id) {
      const clientId = clientIdOf(id)
      let rep = await find(clientId)
      let created = false
      if (!rep) {
        const made = await idp('/clients', { method: 'POST', body: { id: clientId, clientId, ...FLAGS } })
        if (made.status === 409) rep = await find(clientId) // another request created it first
        else if (made.status < 200 || made.status >= 300) throw new Error(`keycloak create client: HTTP ${made.status}`)
        else created = true
        rep ??= (await find(clientId)) ?? { id: clientId, clientId }
      }
      await lock(clientId, rep)
      return { clientId, secret: created ? await secretOf(clientId, 'GET') : null, created }
    },
    async regenerate(id) {
      const clientId = clientIdOf(id)
      if (!(await find(clientId))) throw new Error(`keycloak client ${clientId} not found`)
      return { clientId, secret: await secretOf(clientId, 'POST') }
    },
  }
}
