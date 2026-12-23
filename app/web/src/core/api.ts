// SPDX-License-Identifier: Apache-2.0
import Keycloak from 'keycloak-js'
import { noteAction } from './account-action.ts'
import { apiError, noAnswer } from './api-error.ts'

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
kc.onActionUpdate = noteAction

// An ended session clears the refresh token (keycloak-js); any other failure is the network. Signing in again needs a reload.
const freshToken = () => kc.updateToken(30).catch(() => {
  throw new Error(kc.refreshToken ? 'Chưa kết nối được máy chủ đăng nhập. Hãy kiểm tra mạng rồi thử lại.' : 'Phiên đăng nhập đã hết. Tải lại trang để đăng nhập lại.')
})

// sent: whether the request may have changed something.
async function ask(path: string, init: RequestInit, sent: boolean): Promise<Response> {
  const res = await fetch(`/api${path}`, init).catch((e) => lost(e, sent))
  if (res.ok) return res
  const body = await res.json().catch(() => null)
  throw !body && res.status >= 500 ? noAnswer(sent, res.status) : apiError(res.status, body)
}
// Every browser has its own words for a broken connection. An aborted request is no failure: it keeps its name.
function lost(e: unknown, sent: boolean): never {
  throw (e as Error | null)?.name === 'AbortError' ? e : noAnswer(sent)
}

export async function api<T = unknown>(path: string, { method = 'GET', body, headers = {}, raw = false }: ApiOptions = {}): Promise<T> {
  await freshToken()
  const isJson = body !== undefined && !(body instanceof Blob)
  const sent = method !== 'GET'
  const res = await ask(path, {
    method,
    headers: { Authorization: `Bearer ${kc.token}`, ...(isJson && { 'Content-Type': 'application/json' }), ...headers },
    body: isJson ? JSON.stringify(body) : (body as BodyInit | undefined),
  }, sent)
  const json = !raw && res.headers.get('content-type')?.includes('json')
  return (json ? res.json() : res.blob()).catch((e) => lost(e, sent)) as Promise<T>
}

// The live screen's server push: the body of a text/event-stream response, to be read by features/ban-sao/stream.ts. The token
// is refreshed on every call, so each reconnect carries a fresh one. With a body it is a POST: what a person typed never goes in the address.
export async function stream(path: string, { signal, body }: { signal?: AbortSignal; body?: unknown } = {}): Promise<ReadableStream<Uint8Array> | null> {
  await freshToken()
  const res = await ask(path, { headers: { Authorization: `Bearer ${kc.token}`, Accept: 'text/event-stream', ...(body !== undefined && { 'Content-Type': 'application/json' }) }, signal,
    ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }) }, false)
  return res.body
}
