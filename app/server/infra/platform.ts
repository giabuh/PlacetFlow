// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Calls into Tier 1. Everything goes through the API gateway, except S3 (see putFile).
import { createRemoteJWKSet, jwtVerify } from 'jose'
import { HttpError } from '../errors.ts'

const GATEWAY = process.env.GATEWAY_URL ?? 'http://gateway:9080'
const REALM = `${process.env.KEYCLOAK_URL ?? 'http://keycloak:8080/auth'}/realms/placetflow`
const S3 = process.env.S3_URL ?? 'http://storage:8333'
const BUCKET = 'attachments'

export const jwks = createRemoteJWKSet(new URL(`${REALM}/protocol/openid-connect/certs`))

// Plugin clients (Keycloak client ids "plugin-*") may only call /api/plugin/; user tokens may not call it.
export const classifyAzp = (payload) => (typeof payload?.azp === 'string' && payload.azp.startsWith('plugin-') ? 'plugin' : 'user')
export const authKind = (url) => (url.startsWith('/api/plugin/') ? 'plugin' : url.startsWith('/api/') ? 'user' : null)

async function verifyToken(header, keys = jwks) {
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) throw new HttpError(401, 'Chưa đăng nhập')
  try {
    return { token, payload: (await jwtVerify(token, keys, { issuer: process.env.TOKEN_ISSUER })).payload }
  } catch {
    throw new HttpError(401, 'Phiên đăng nhập không hợp lệ')
  }
}

// keys: the signing keys to verify against (a test passes a local set).
export async function verifyUser(header, keys) {
  const { token, payload } = await verifyToken(header, keys)
  if (classifyAzp(payload) === 'plugin') throw new HttpError(403, 'Tài khoản plugin không được gọi API này')
  // Family name first, as Vietnamese is written: Keycloak's own name claim is "given family".
  return { token, id: payload.sub, username: payload.preferred_username, name: [payload.family_name, payload.given_name].filter(Boolean).join(' ') || payload.name || payload.preferred_username, exp: payload.exp, azp: payload.azp, roles: payload.realm_access?.roles ?? [], email: payload.email, firstName: payload.given_name, lastName: payload.family_name,
    // Step-up evidence (device spec 4.2): Keycloak sets acr "passkey" and a fresh auth_time (seconds) after the passkey prompt.
    acr: typeof payload.acr === 'string' ? payload.acr : null, authTime: Number.isFinite(payload.auth_time) ? payload.auth_time : null, sid: typeof payload.sid === 'string' ? payload.sid : null }
}

export async function verifyPlugin(header) {
  const { token, payload } = await verifyToken(header)
  if (classifyAzp(payload) !== 'plugin') throw new HttpError(403, 'Chỉ plugin mới được gọi API này')
  return { token, clientId: payload.azp, pluginId: payload.azp.slice('plugin-'.length) }
}

// Client-credentials tokens for the BFF (workflow), cached until near expiry.
const cache = new Map()
export async function serviceToken(clientId, secret) {
  const hit = cache.get(clientId)
  if (hit && Date.now() < hit.exp) return hit.token
  const res = await fetch(`${REALM}/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'client_credentials', client_id: clientId, client_secret: secret }),
  })
  if (!res.ok) throw new Error(`token for ${clientId}: HTTP ${res.status}`)
  const t = await res.json()
  cache.set(clientId, { token: t.access_token, exp: Date.now() + (t.expires_in - 30) * 1000 })
  return t.access_token
}
export const bffToken = () => serviceToken('placetflow-bff', process.env.BFF_CLIENT_SECRET)
export const usersToken = () => serviceToken('placetflow-users', process.env.USERS_CLIENT_SECRET)

// An access token for a person, issued to placetflow-bff by Keycloak's token exchange (scripts/setup-chat.sh grants it) so the chat
// assistant reads as the person who asked. audience placetflow-web: the token gets placetflow-web's mappers (database role app_user)
// like a sign-in token; without it the token would carry placetflow-bff's app_service role. The gateway's service-only routes
// refuse it (they want the service account itself). Not cached here: the caller keeps it until near expiry.
export async function tokenFor(userId) {
  const res = await fetch(`${REALM}/protocol/openid-connect/token`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:token-exchange', client_id: 'placetflow-bff',
      client_secret: process.env.BFF_CLIENT_SECRET, requested_subject: userId, audience: 'placetflow-web',
      requested_token_type: 'urn:ietf:params:oauth:token-type:access_token' }),
    signal: AbortSignal.timeout(5000),
  })
  if (!res.ok) throw new Error(`token exchange: HTTP ${res.status}`)
  return res.json()
}

// Keycloak admin API through the gateway. Unlike gw(), it hands back every HTTP status for the caller to map.
export async function idp(path, { method = 'GET', body } = {}) {
  const headers = { Authorization: `Bearer ${await usersToken()}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  const res = await fetch(`${GATEWAY}/identity${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await res.text()
  let parsed = null
  try { parsed = text ? JSON.parse(text) : null } catch { parsed = text }
  return { status: res.status, body: parsed, headers: res.headers }
}

export async function gw(token, path, { method = 'GET', body, form, raw = false, prefer } = {}) {
  const headers = { Authorization: `Bearer ${token}` }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  // A PATCH that needs the changed rows back (or a guard's miss as []) names its Prefer.
  if (path.startsWith('/data/') && (method === 'POST' || prefer)) headers.Prefer = prefer ?? 'return=representation'
  const res = await fetch(GATEWAY + path, {
    method,
    headers,
    body: form ?? (body === undefined ? undefined : JSON.stringify(body)),
  })
  const text = await res.text()
  if (!res.ok) {
    const err = new HttpError(res.status === 404 || res.status === 403 ? res.status : 502, 'Nền tảng từ chối yêu cầu')
    // The path can carry a user-typed key: keep the log line bounded.
    const shown = path.length > 200 ? `${path.slice(0, 200)}…` : path
    err.detail = `${method} ${shown} -> ${res.status} ${text.slice(0, 300)}`
    throw err
  }
  if (raw) return text
  return text ? JSON.parse(text) : null
}

// shortcut: S3 is reached inside the Docker network without signing (Tier 1 storage has no auth yet);
// switch to signed S3 requests when storage gets an identity config.
export async function ensureBucket() {
  const res = await fetch(`${S3}/${BUCKET}`, { method: 'PUT' })
  if (!res.ok && res.status !== 409) throw new Error(`create bucket: HTTP ${res.status}`)
}

// owner: the uploader's username, kept as object metadata (URI-encoded: fetch refuses header values outside Latin-1).
export async function putFile(key, body, type, owner) {
  const headers = { 'Content-Type': type, ...(owner && { [OWNER]: encodeURIComponent(owner) }) }
  const res = await fetch(`${S3}/${BUCKET}/${key}`, { method: 'PUT', body, headers })
  if (!res.ok) throw new Error(`S3 put: HTTP ${res.status}`)
}

const OWNER = 'x-amz-meta-owner'
// A stored file (a getFile response) uploaded by this user; a file stored before owners were recorded belongs to nobody.
export const ownedBy = (res, username) => Boolean(username) && res?.headers?.get?.(OWNER) === encodeURIComponent(username)
// getFile for a key the caller typed or sent: someone else's file reads as missing.
export const ownFile = (getFile, username) => async (key) => {
  const res = await getFile(key)
  if (!ownedBy(res, username)) { await res?.body?.cancel?.(); throw new HttpError(404, 'Không tìm thấy tệp') }
  return res
}

export async function getFile(key) {
  const res = await fetch(`${S3}/${BUCKET}/${key}`)
  if (res.status === 404) throw new HttpError(404, 'Không tìm thấy tệp')
  if (!res.ok) throw new Error(`S3 get: HTTP ${res.status}`)
  return res
}
