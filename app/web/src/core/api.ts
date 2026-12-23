// SPDX-License-Identifier: Apache-2.0
import Keycloak from 'keycloak-js'
import { apiError } from './api-error.ts'

export type ApiOptions = {
  method?: string
  body?: unknown
  headers?: Record<string, string>
  raw?: boolean
}

export const mockApi = false

export const kc = new Keycloak({
  url: import.meta.env.VITE_KEYCLOAK_URL ?? `${location.origin}/auth`,
  realm: 'placetflow',
  clientId: 'placetflow-web',
})

// An ended session clears the refresh token (keycloak-js); any other failure is the network. Signing in again needs a reload.
const freshToken = () => kc.updateToken(30).catch(() => {
  throw new Error(kc.refreshToken ? 'Chưa kết nối được máy chủ đăng nhập. Hãy kiểm tra mạng rồi thử lại.' : 'Phiên đăng nhập đã hết. Tải lại trang để đăng nhập lại.')
})

export async function api<T = unknown>(path: string, { method = 'GET', body, headers = {}, raw = false }: ApiOptions = {}): Promise<T> {
  await freshToken()
  const isJson = body !== undefined && !(body instanceof Blob)
  const res = await fetch(`/api${path}`, {
    method,
    headers: { Authorization: `Bearer ${kc.token}`, ...(isJson && { 'Content-Type': 'application/json' }), ...headers },
    body: isJson ? JSON.stringify(body) : (body as BodyInit | undefined),
  })
  if (!res.ok) throw apiError(res.status, await res.json().catch(() => null))
  if (raw) return res.blob() as Promise<T>
  return res.headers.get('content-type')?.includes('json') ? res.json() as Promise<T> : res.blob() as Promise<T>
}

// The live screen's server push: the body of a text/event-stream response, to be read by features/ban-sao/stream.ts. The token
// is refreshed on every call, so each reconnect carries a fresh one. With a body it is a POST: what a person typed never goes in the address.
export async function stream(path: string, { signal, body }: { signal?: AbortSignal; body?: unknown } = {}): Promise<ReadableStream<Uint8Array> | null> {
  await freshToken()
  const res = await fetch(`/api${path}`, { headers: { Authorization: `Bearer ${kc.token}`, Accept: 'text/event-stream', ...(body !== undefined && { 'Content-Type': 'application/json' }) }, signal,
    ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }) })
  if (!res.ok) throw apiError(res.status, await res.json().catch(() => null))
  return res.body
}
