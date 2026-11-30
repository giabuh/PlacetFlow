// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Who wrote in the team chat, as a person of the organization (spec §4): their Mattermost account, their Keycloak account,
// then an access token issued to them by token exchange (infra/platform.ts tokenFor), so every read runs under their own
// row-level security, as on the web. Mattermost signs people in through Keycloak ("GitLab" SSO, integrations/chat.ts):
// the account is taken only when both the name (mmUsername) and the SSO id (first 13 hex digits of the Keycloak id) match.
import { mmUsername } from '../integrations/chat.ts'

const PERSON_MS = 10 * 60_000
const EARLY_MS = 30_000
const enc = encodeURIComponent

// mmUsername puts a "u" before names Mattermost keeps for itself or that do not start with a letter.
export const candidates = (name) => [...new Set([name, ...(name.startsWith('u') ? [name.slice(1)] : [])])]
export function sameId(kcId, authData) {
  const hex = String(kcId ?? '').replace(/-/g, '')
  return /^[0-9a-f]{32}$/i.test(hex) && String(parseInt(hex.slice(0, 13), 16)) === String(authData ?? '')
}

export function createDanhTinh({ mm, idp, exchange, verifyUser, now = Date.now }) {
  const people = new Map() // Mattermost user id → { at, name, kc } (kc null: not a company account)
  const tokens = new Map() // Keycloak id → { user, until }

  async function lookUp(mmUserId) {
    const hit = people.get(mmUserId)
    if (hit && now() - hit.at < PERSON_MS) return hit
    const u = await mm('GET', `/users/${enc(mmUserId)}`)
    let kc = null
    if (u && u.auth_service === 'gitlab' && !u.is_bot) {
      for (const name of candidates(u.username)) {
        const res = await idp(`/users?username=${enc(name)}&exact=true`)
        const found = (res.status === 200 && Array.isArray(res.body) ? res.body : [])
          .find((k) => mmUsername(k.username) === u.username && sameId(k.id, u.auth_data))
        if (found) { kc = { id: found.id, username: found.username }; break }
      }
    }
    const entry = { at: now(), name: u?.username ?? '', kc }
    people.set(mmUserId, entry)
    return entry
  }

  // The person as the routes see req.user ({ username, name, roles, token, ... }), or null for a chat account that is not a
  // company account.
  async function nguoi(mmUserId) {
    const { kc } = await lookUp(mmUserId)
    if (!kc) return null
    const hit = tokens.get(kc.id)
    if (hit && now() < hit.until) return hit.user
    const t = await exchange(kc.id)
    const user = await verifyUser(`Bearer ${t.access_token}`)
    tokens.set(kc.id, { user, until: now() + t.expires_in * 1000 - EARLY_MS })
    return user
  }

  return { nguoi, ten: (mmUserId) => people.get(mmUserId)?.name ?? '' }
}
