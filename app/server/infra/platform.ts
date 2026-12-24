// SPDX-License-Identifier: Apache-2.0
// Calls into Tier 1. Everything goes through the API gateway.
import { createRemoteJWKSet, jwtVerify } from 'jose'
import type { JWTPayload } from 'jose'
import { HttpError } from '../errors.ts'

export type AuthUser = {
  token: string
  id: string
  username: string
  name: string
  exp: number | undefined
  azp: string | undefined
  roles: string[]
  email: string | undefined
  firstName: string | undefined
  lastName: string | undefined
  acr: string | null
  authTime: number | null
  sid: string | null
}

export type AuthPlugin = {
  token: string
  clientId: string
  pluginId: string
}

export type GwOptions = {
  method?: string
  body?: unknown
  form?: BodyInit
  raw?: boolean
  prefer?: string
}

export type IdpOptions = {
  method?: string
  body?: unknown
}

export type IdpResponse<T = unknown> = {
  status: number
  body: T
  headers: Headers
}

export type TokenExchangeResponse = {
  access_token: string
  expires_in?: number
  token_type?: string
  [key: string]: unknown
}

type KeycloakPayload = JWTPayload & {
  preferred_username?: string
  family_name?: string
  given_name?: string
  name?: string
  azp?: string
  realm_access?: { roles?: string[] }
  email?: string
  acr?: unknown
  auth_time?: unknown
  sid?: unknown
}

type VerifyKeys = Parameters<typeof jwtVerify>[1]

const GATEWAY = process.env.GATEWAY_URL ?? 'http://gateway:9080'
const REALM = `${process.env.KEYCLOAK_URL ?? 'http://keycloak:8080/auth'}/realms/placetflow`
const S3 = process.env.S3_URL ?? `${GATEWAY}/storage`
const BUCKET = 'attachments'

export const jwks = createRemoteJWKSet(new URL(`${REALM}/protocol/openid-connect/certs`))

// Plugin clients (Keycloak client ids "plugin-*") may only call /api/plugin/; user tokens may not call it.
export const classifyAzp = (payload: { azp?: unknown } | null | undefined): 'plugin' | 'user' =>
  (typeof payload?.azp === 'string' && payload.azp.startsWith('plugin-') ? 'plugin' : 'user')
export const authKind = (url: string): 'plugin' | 'user' | null =>
  (url.startsWith('/api/plugin/') ? 'plugin' : url.startsWith('/api/') ? 'user' : null)

async function verifyToken(header: string | undefined, keys: VerifyKeys = jwks): Promise<{ token: string; payload: KeycloakPayload }> {
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) throw new HttpError(401, 'Chưa đăng nhập')
  try {
    return { token, payload: (await jwtVerify(token, keys, { issuer: process.env.TOKEN_ISSUER })).payload as KeycloakPayload }
  } catch {
    throw new HttpError(401, 'Phiên đăng nhập không hợp lệ')
  }
}

// keys: the signing keys to verify against (a test passes a local set).
export async function verifyUser(header: string | undefined, keys?: VerifyKeys): Promise<AuthUser> {
  const { token, payload } = await verifyToken(header, keys)
  if (classifyAzp(payload) === 'plugin') throw new HttpError(403, 'Tài khoản của tiện ích không được gọi API này')
  // Family name first, as Vietnamese is written: Keycloak's own name claim is "given family".
  return { token, id: payload.sub as string, username: payload.preferred_username as string, name: [payload.family_name, payload.given_name].filter(Boolean).join(' ') || payload.name || (payload.preferred_username as string), exp: payload.exp, azp: payload.azp, roles: payload.realm_access?.roles ?? [], email: payload.email, firstName: payload.given_name, lastName: payload.family_name,
    // Step-up evidence (device spec 4.2): Keycloak sets acr "passkey" and a fresh auth_time (seconds) after the passkey prompt.
    acr: typeof payload.acr === 'string' ? payload.acr : null, authTime: Number.isFinite(payload.auth_time) ? (payload.auth_time as number) : null, sid: typeof payload.sid === 'string' ? payload.sid : null }
}

export async function verifyPlugin(header: string | undefined): Promise<AuthPlugin> {
  const { token, payload } = await verifyToken(header)
  if (classifyAzp(payload) !== 'plugin') throw new HttpError(403, 'Chỉ tiện ích mới được gọi API này')
  return { token, clientId: payload.azp as string, pluginId: (payload.azp as string).slice('plugin-'.length) }
}

// Client-credentials tokens for the BFF (workflow), cached until near expiry.
const cache = new Map<string, { token: string; exp: number }>()
export async function serviceToken(clientId: string, secret: string): Promise<string> {
  const hit = cache.get(clientId)
  if (hit && Date.now() < hit.exp) return hit.token
  const res = await fetch(`${REALM}/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: secret }),
  })
  if (!res.ok) throw new Error(`token for ${clientId}: HTTP ${res.status}`)
  const t = await res.json() as { access_token: string; expires_in: number }
  cache.set(clientId, { token: t.access_token, exp: Date.now() + (t.expires_in - 30) * 1000 })
  return t.access_token
}
export const bffToken = (): Promise<string> => serviceToken('placetflow-bff', process.env.BFF_CLIENT_SECRET as string)
export const usersToken = (): Promise<string> => serviceToken('placetflow-users', process.env.USERS_CLIENT_SECRET as string)

// An access token for a person, issued to placetflow-bff by Keycloak's token exchange (scripts/setup-chat.sh grants it) so the chat
// assistant reads as the person who asked. audience placetflow-web: the token gets placetflow-web's mappers (database role app_user)
// like a sign-in token; without it the token would carry placetflow-bff's app_service role. The gateway's service-only routes
// refuse it (they want the service account itself). Not cached here: the caller keeps it until near expiry.
export async function tokenFor(userId: string): Promise<TokenExchangeResponse> {
  const res = await fetch(`${REALM}/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange', client_id: 'placetflow-bff',
      client_secret: process.env.BFF_CLIENT_SECRET as string, requested_subject: userId, audience: 'placetflow-web',
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token' }),
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`token exchange: HTTP ${res.status}`)
  return res.json() as Promise<TokenExchangeResponse>
}

// Keycloak admin API through the gateway. Unlike gw(), it hands back every HTTP status for the caller to map.
export async function idp<T = unknown>(path: string, { method = 'GET', body }: IdpOptions = {}): Promise<IdpResponse<T>> {
  const headers: Record<string, string> = { Authorization: `Bearer ${await usersToken()}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${GATEWAY}/identity${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text()
  let parsed: unknown = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: res.status, body: parsed as T, headers: res.headers }
}

// The gateway may close an idle connection just as a request goes out on it. A read is then sent once more. A write never is: it may
// have arrived. The engine takes its queries by POST. A refused or slow connection is an outage, not this.
const BROKEN = new Set(['UND_ERR_SOCKET', 'ECONNRESET', 'EPIPE'])
const isRead = (method: string, path: string) => method === 'GET' || (method === 'POST' && path.startsWith('/workflow/query/'))

export async function gw(token: string, path: string, opts: GwOptions & { raw: true }): Promise<string>
export async function gw<T = unknown>(token: string, path: string, opts?: GwOptions): Promise<T>
export async function gw(token: string, path: string, { method = 'GET', body, form, raw = false, prefer }: GwOptions = {}): Promise<unknown> {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  // A PATCH that needs the changed rows back (or a guard's miss as []) names its Prefer.
  if (path.startsWith('/data/') && (method === 'POST' || prefer)) headers.Prefer = prefer ?? 'return=representation'
  const send = () => fetch(GATEWAY + path, {
    method,
    headers,
    body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
  })
  const res = await send().catch((err) => {
    if (!isRead(method, path) || !BROKEN.has(err.cause?.code)) throw err
    return send()
  })
  const text = await res.text()
  if (!res.ok) {
    const err = refused(res.status)
    // The query can hold what a person typed, so it is left out. The path can carry a key: keep the log line bounded.
    const [where] = path.split('?')
    const shown = where.length > 200 ? `${where.slice(0, 200)}…` : where
    // Long enough for what callers look for: the engine names two ids and a step before it says that another transaction was first.
    err.detail = `${method} ${shown} -> ${res.status} ${text.slice(0, 1000)}`
    throw err
  }
  if (raw) return text
  return text ? JSON.parse(text) : null
}

const BUSY = 'Hệ thống đang nhận quá nhiều yêu cầu, vui lòng đợi một lát rồi thử lại'
const DOWN = 'Hệ thống tạm thời chưa sẵn sàng, vui lòng thử lại sau ít phút'
export const REFUSED = 'Hệ thống chưa làm được việc này, hãy thử lại; nếu vẫn lỗi, hãy báo người quản trị hệ thống'
const FORBIDDEN = 'Hệ thống không cho phép việc này; nếu bạn cần làm, hãy báo người quản trị hệ thống'
const GONE = 'Không tìm thấy mục này, có thể mục vừa bị xóa hoặc thay đổi; hãy tải lại trang'
// The gateway's rate limit (429) and an unavailable service (503) get their own words. A 503 stays a 502: callers read a
// 503 as "this definition cannot be read" and skip it (requests/routes.ts), which an outage must not look like.
const refused = (status: number): HttpError =>
  status === 429 ? new HttpError(429, BUSY) : status === 503 ? new HttpError(502, DOWN)
    : status === 404 ? new HttpError(404, GONE) : status === 403 ? new HttpError(403, FORBIDDEN) : new HttpError(502, REFUSED)

// S3 through the gateway (/storage admits only the BFF's service account). The key stays inside the bucket: fetch and nginx
// both resolve dot segments (also %2e, %2F and \ forms), which would turn a file call into a service-token call elsewhere.
async function s3(key: string, init: RequestInit = {}): Promise<Response> {
  let plain: string
  try { plain = decodeURIComponent(key) } catch { plain = '..' }
  const url = `${S3}/${BUCKET}${key ? `/${key}` : ''}`
  // URL parsing drops tabs and newlines before it resolves dots (".\t." is ".."): also check where fetch would really go.
  if (/[?#\x00-\x1f\x7f]/.test(plain) || plain.split(/[\\/]/).some((s) => s === '.' || s === '..')
    || (key && !new URL(url).pathname.startsWith(`${new URL(`${S3}/${BUCKET}`).pathname}/`))) throw new HttpError(404, 'Không tìm thấy tệp')
  const res = await fetch(url, { ...init, headers: { ...init.headers as Record<string, string>, Authorization: `Bearer ${await bffToken()}` } })
  if (res.status === 429 || res.status === 503) {
    await res.body?.cancel()
    throw Object.assign(refused(res.status), { detail: `${init.method ?? 'GET'} storage ${key.slice(0, 200)} -> ${res.status}` })
  }
  return res
}

export async function ensureBucket(): Promise<void> {
  const res = await s3('', { method: 'PUT' })
  if (!res.ok && res.status !== 409) throw new Error(`create bucket: HTTP ${res.status}`)
}

// owner: the uploader's username, kept as object metadata (URI-encoded: fetch refuses header values outside Latin-1).
export async function putFile(key: string, body: BodyInit, type: string, owner?: string): Promise<void> {
  const headers: Record<string, string> = { 'Content-Type': type, ...(owner && { [OWNER]: encodeURIComponent(owner) }) }
  const res = await s3(key, { method: 'PUT', body, headers })
  if (!res.ok) throw new Error(`S3 put: HTTP ${res.status}`)
}

const OWNER = 'x-amz-meta-owner'
// A stored file (a getFile response) uploaded by this user; a file stored before owners were recorded belongs to nobody.
export const ownedBy = (res: { headers?: { get?: (name: string) => string | null } } | null | undefined, username: string | undefined): boolean =>
  Boolean(username) && res?.headers?.get?.(OWNER) === encodeURIComponent(username as string)
// getFile for a key the caller typed or sent: someone else's file reads as missing.
export const ownFile = (getFile: (key: string) => Promise<Response>, username: string | undefined) => async (key: string): Promise<Response> => {
  const res = await getFile(key)
  if (!ownedBy(res, username)) { await res?.body?.cancel?.(); throw new HttpError(404, 'Không tìm thấy tệp') }
  return res
}

export async function getFile(key: string): Promise<Response> {
  const res = await s3(key)
  if (res.status === 404) throw new HttpError(404, 'Không tìm thấy tệp')
  if (!res.ok) throw new Error(`S3 get: HTTP ${res.status}`)
  return res
}
