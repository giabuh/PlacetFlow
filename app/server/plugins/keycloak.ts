// SPDX-License-Identifier: Apache-2.0
// One confidential Keycloak client per plugin (client credentials only). The client's id is its clientId (plugin-<id>), so every
// admin path is /clients/plugin-<id>/...; the gateway (platform/apisix/apisix.yaml) lets the users service account reach only those.
import type { IdpOptions } from '../infra/platform.ts'
import type { PluginIdp, PluginKeycloakClients } from './types.ts'

const CLIENT_ID = /^plugin-[a-z0-9]+(-[a-z0-9]+)*$/
const enc = encodeURIComponent
// The flags a plugin client is created with and must keep.
const FLAGS = { publicClient: false, serviceAccountsEnabled: true, standardFlowEnabled: false, directAccessGrantsEnabled: false, implicitFlowEnabled: false }
const locked = (rep: Record<string, unknown>): boolean => Object.entries(FLAGS).every(([k, v]) => rep[k] === v)

export function clientIdOf(id: string): string {
  const clientId = 'plugin-' + id
  if (!String(id).length || !CLIENT_ID.test(clientId)) throw new Error('plugin client id must start with plugin-')
  // Keycloak's client.id column is varchar(36) and the client is created with id = clientId.
  if (String(id).length > 29) throw new Error('plugin id must have at most 29 characters')
  return clientId
}

export function pluginClients(idp: PluginIdp): PluginKeycloakClients {
  const ok = async (path: string, opts: IdpOptions | undefined, what: string) => {
    const res = await idp(path, opts)
    if (res.status < 200 || res.status >= 300) throw new Error(`keycloak ${what}: HTTP ${res.status}`)
    return res
  }
  const find = async (clientId: string): Promise<Record<string, unknown> | null> => {
    const { body } = await ok(`/clients?clientId=${enc(clientId)}`, undefined, 'find client')
    return Array.isArray(body) && body[0] ? body[0] as Record<string, unknown> : null
  }
  const secretOf = async (clientId: string, method: string): Promise<string | undefined> =>
    ((await ok(`/clients/${clientId}/client-secret`, { method }, 'client secret')).body as { value?: string } | null)?.value
  // Default realm roles off the service account; idempotent, so a half-finished create is repaired by the next ensure.
  const strip = async (clientId: string): Promise<void> => {
    const { body: user } = await ok(`/clients/${clientId}/service-account-user`, undefined, 'service account')
    const { body: roles } = await ok(`/users/${(user as { id: string }).id}/role-mappings/realm`, undefined, 'role mappings')
    if ((roles as unknown[] | null)?.length) await ok(`/users/${(user as { id: string }).id}/role-mappings/realm`, { method: 'DELETE', body: roles }, 'remove roles')
  }

  return {
    async ensure(id: string) {
      const clientId = clientIdOf(id)
      let rep = await find(clientId)
      let created = false
      if (!rep) {
        const made = await idp('/clients', { method: 'POST', body: { id: clientId, clientId, ...FLAGS } })
        if (made.status === 409) rep = await find(clientId) // another request created it first
        else if (made.status < 200 || made.status >= 300) throw new Error(`keycloak create client: HTTP ${made.status}`)
        else created = true
        rep ??= await find(clientId)
      }
      // An existing client that is not locked down is never adopted: the admin must fix or delete it in Keycloak.
      if (created ? false : !rep || !locked(rep)) throw new Error(`Client ${clientId} trong Keycloak đang cho phép đăng nhập hoặc không phải client dịch vụ; hãy xóa hoặc sửa client này rồi cài lại tiện ích.`)
      await strip(clientId)
      return { clientId, secret: created ? await secretOf(clientId, 'GET') : null, created }
    },
    // Deletes only the client plugin-<id> (clientIdOf refuses any other prefix); one that is already gone is a success, so a retry works.
    async remove(id: string) {
      const clientId = clientIdOf(id)
      const rep = await find(clientId)
      if (!rep) return { removed: false }
      if (rep.clientId !== clientId || rep.id !== clientId) throw new Error(`keycloak client ${clientId} has an unexpected id; refusing to delete`)
      await ok(`/clients/${clientId}`, { method: 'DELETE' }, 'delete client')
      return { removed: true }
    },
    async regenerate(id: string) {
      const clientId = clientIdOf(id)
      if (!(await find(clientId))) throw new Error(`keycloak client ${clientId} not found`)
      return { clientId, secret: await secretOf(clientId, 'POST') }
    },
  }
}
