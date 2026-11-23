// SPDX-License-Identifier: Apache-2.0
// One confidential Keycloak client per plugin (client credentials only). Every call is limited to clients named plugin-<id>:
// the gateway lets the users service account reach /clients, so this guard is what keeps it off every other client.
const CLIENT_ID = /^plugin-[a-z0-9]+(-[a-z0-9]+)*$/
const enc = encodeURIComponent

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
    return Array.isArray(body) && body[0] ? body[0].id : null
  }
  const secretOf = async (uuid, method) => (await ok(`/clients/${uuid}/client-secret`, { method }, 'client secret')).body.value

  return {
    async ensure(id) {
      const clientId = clientIdOf(id)
      if (await find(clientId)) return { clientId, secret: null, created: false }
      const made = await idp('/clients', { method: 'POST', body: {
        clientId, publicClient: false, serviceAccountsEnabled: true,
        standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false,
      } })
      // 409: another request created it first; treat as existing.
      if (made.status === 409) return { clientId, secret: null, created: false }
      if (made.status < 200 || made.status >= 300) throw new Error(`keycloak create client: HTTP ${made.status}`)
      const uuid = await find(clientId)
      if (!uuid) throw new Error('keycloak create client: not found after create')
      // The service account must carry no realm role (default-roles would otherwise grant it more than the plugin needs).
      const { body: user } = await ok(`/clients/${uuid}/service-account-user`, undefined, 'service account')
      const { body: roles } = await ok(`/users/${user.id}/role-mappings/realm`, undefined, 'role mappings')
      if (roles?.length) await ok(`/users/${user.id}/role-mappings/realm`, { method: 'DELETE', body: roles }, 'remove roles')
      return { clientId, secret: await secretOf(uuid, 'GET'), created: true }
    },
    async regenerate(id) {
      const clientId = clientIdOf(id)
      const uuid = await find(clientId)
      if (!uuid) throw new Error(`keycloak client ${clientId} not found`)
      return { clientId, secret: await secretOf(uuid, 'POST') }
    },
  }
}
