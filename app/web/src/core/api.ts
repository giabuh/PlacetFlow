// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
import Keycloak from 'keycloak-js'
import { apiError } from './api-error.ts'

export const kc = new Keycloak({
  url: import.meta.env.VITE_KEYCLOAK_URL ?? `${location.origin}/auth`,
  realm: 'placetflow',
  clientId: 'placetflow-web',
})

export async function api(path, { method = 'GET', body, headers = {}, raw = false } = {}) {
  await kc.updateToken(30)
  const isJson = body !== undefined && !(body instanceof Blob)
  const res = await fetch(`/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${kc.token}`, ...(isJson && { 'Content-Type': 'application/json' }), ...headers },
    body: isJson ? JSON.stringify(body) : body,
  })
  if (!res.ok) throw apiError(res.status, await res.json().catch(() => null))
  if (raw) return res.blob()
  return res.headers.get('content-type')?.includes('json') ? res.json() : res.blob()
}

// The live screen's server push: the body of a text/event-stream response, to be read by features/ban-sao/stream.js. The token
// is refreshed on every call, so each reconnect carries a fresh one.
export async function stream(path, { signal } = {}) {
  await kc.updateToken(30)
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${kc.token}`, Accept: 'text/event-stream' }, signal })
  if (!res.ok) throw apiError(res.status, await res.json().catch(() => null))
  return res.body
}
