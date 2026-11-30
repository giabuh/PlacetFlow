// SPDX-License-Identifier: Apache-2.0
// Who wrote in the team chat, as a person of the organization (spec §4): their Mattermost account, their Keycloak account,
// then an access token issued to them by token exchange (infra/platform.ts tokenFor), so every read runs under their own
// row-level security, as on the web. Mattermost signs people in through Keycloak ("GitLab" SSO, integrations/chat.ts):
// the account is taken only when both the name (mmUsername) and the SSO id (first 13 hex digits of the Keycloak id) match.
import { mmUsername } from '../integrations/chat.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { IdpCall, MattermostClient, TokenExchangeCall, VerifyUserCall } from './types.ts'

const PERSON_MS = 10 * 60_000
const EARLY_MS = 30_000
const enc = encodeURIComponent

type MmUser = { id?: string; username: string; auth_service?: string; auth_data?: string; is_bot?: boolean }
type KcUser = { id: string; username: string }
type PersonCache = { at: number; name: string; kc: KcUser | null }

// mmUsername puts a "u" before names Mattermost keeps for itself or that do not start with a letter.
export const candidates = (name: string): string[] => [...new Set([name, ...(name.startsWith('u') ? [name.slice(1)] : [])])]
export function sameId(kcId: unknown, authData: unknown): boolean {
  const hex = String(kcId ?? '').replace(/-/g, '')
  return /^[0-9a-f]{32}$/i.test(hex) && String(parseInt(hex.slice(0, 13), 16)) === String(authData ?? '')
}

export function createDanhTinh<U = AuthUser>({ mm, idp, exchange, verifyUser, now = Date.now }: {
  mm: MattermostClient
  idp: IdpCall
  exchange: TokenExchangeCall
  verifyUser: VerifyUserCall<U>
  now?: () => number
}): { nguoi: (mmUserId: string) => Promise<U | null>; ten: (mmUserId: string) => string } {
  const people = new Map<string, PersonCache>() // Mattermost user id → { at, name, kc } (kc null: not a company account)
  const tokens = new Map<string, { user: U; until: number }>() // Keycloak id → { user, until }

  async function lookUp(mmUserId: string): Promise<PersonCache> {
    const hit = people.get(mmUserId)
    if (hit && now() - hit.at < PERSON_MS) return hit
    const u = await mm('GET', `/users/${enc(mmUserId)}`) as MmUser | null
    let kc: KcUser | null = null
    if (u && u.auth_service === 'gitlab' && !u.is_bot) {
      for (const name of candidates(u.username)) {
        const res = await idp<KcUser[]>(`/users?username=${enc(name)}&exact=true`)
        const found = (res.status === 200 && Array.isArray(res.body) ? res.body : [])
          .find((k) => mmUsername(k.username) === u.username && sameId(k.id, u.auth_data))
        if (found) { kc = { id: found.id, username: found.username }; break }
      }
    }
    const entry: PersonCache = { at: now(), name: u?.username ?? '', kc }
    people.set(mmUserId, entry)
    return entry
  }

  // The person as the routes see req.user ({ username, name, roles, token, ... }), or null for a chat account that is not a
  // company account.
  async function nguoi(mmUserId: string): Promise<U | null> {
    const { kc } = await lookUp(mmUserId)
    if (!kc) return null
    const hit = tokens.get(kc.id)
    if (hit && now() < hit.until) return hit.user
    const t = await exchange(kc.id)
    const user = await verifyUser(`Bearer ${t.access_token}`)
    tokens.set(kc.id, { user, until: now() + t.expires_in! * 1000 - EARLY_MS })
    return user
  }

  return { nguoi, ten: (mmUserId: string) => people.get(mmUserId)?.name ?? '' }
}
