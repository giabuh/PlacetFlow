// SPDX-License-Identifier: Apache-2.0
import type { ExecutionContext } from '@cloudflare/workers-types'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import worker from '../src/worker/index.ts'
import { sessionCookie, sessionOf, isMaintainer } from '../src/worker/auth.ts'
import { guardWrite, readJson } from '../src/worker/http.ts'
import type { HubEnv } from '../src/worker/types.ts'
import { fakeD1 } from './fake-d1.ts'

const env = (over: Partial<HubEnv> = {}): HubEnv => ({ DB: fakeD1(), SESSION_SECRET: 's'.repeat(32), HUB_MAINTAINERS: '7, 9', HUB_TEST_LOGIN: '1', GITHUB_CLIENT_ID: 'cid', ...over } as HubEnv)
const cookieFrom = (res: Response) => res.headers.get('set-cookie')!.split(';')[0]

test('a session cookie round-trips and a tampered one is refused', async () => {
  const e = env()
  const c = (await sessionCookie(e, { id: 7, login: 'bao' })).split(';')[0]
  assert.deepEqual(await sessionOf(new Request('https://hub.test/', { headers: { cookie: c } }), e), { id: 7, login: 'bao' })
  const bad = c.slice(0, -2) + (c.endsWith('A') ? 'BB' : 'AA')
  assert.equal(await sessionOf(new Request('https://hub.test/', { headers: { cookie: bad } }), e), null)
})

test('maintainers are matched by numeric id', () => {
  assert.equal(isMaintainer(env(), 9), true)
  assert.equal(isMaintainer(env(), 8), false)
  assert.equal(isMaintainer(env({ HUB_MAINTAINERS: '' }), 0), false)
})

test('test login works on localhost only and only when enabled', async () => {
  const ok = await worker.fetch(new Request('http://localhost:8787/auth/test?id=7&login=bao'), env(), {} as ExecutionContext)
  assert.equal(ok.status, 302)
  assert.ok(cookieFrom(ok).startsWith('hub_s='))
  assert.equal((await worker.fetch(new Request('https://hub.workers.dev/auth/test?id=7&login=bao'), env(), {} as ExecutionContext)).status, 404)
  assert.equal((await worker.fetch(new Request('http://localhost:8787/auth/test?id=7&login=bao'), env({ HUB_TEST_LOGIN: '' }), {} as ExecutionContext)).status, 404)
})

test('login redirects to GitHub with a state cookie', async () => {
  const res = await worker.fetch(new Request('https://hub.test/auth/login'), env(), {} as ExecutionContext)
  assert.equal(res.status, 302)
  const loc = new URL(res.headers.get('location')!)
  assert.equal(loc.origin + loc.pathname, 'https://github.com/login/oauth/authorize')
  assert.equal(loc.searchParams.get('redirect_uri'), 'https://hub.test/auth/callback')
  assert.ok(res.headers.get('set-cookie')!.includes('hub_state='))
})

test('callback with a wrong state is refused', async () => {
  const res = await worker.fetch(new Request('https://hub.test/auth/callback?code=x&state=a', { headers: { cookie: 'hub_state=b' } }), env(), {} as ExecutionContext)
  assert.equal(res.status, 400)
})

test('guardWrite wants POST+JSON or DELETE, always from the same origin', () => {
  const r = (h: Record<string, string>, m = 'POST') => new Request('https://hub.test/api/x', { method: m, headers: h, body: m === 'POST' ? '{}' : undefined })
  assert.doesNotThrow(() => guardWrite(r({ origin: 'https://hub.test', 'content-type': 'application/json' })))
  assert.doesNotThrow(() => guardWrite(r({ origin: 'https://hub.test' }, 'DELETE')))
  assert.throws(() => guardWrite(r({ origin: 'https://evil.test', 'content-type': 'application/json' })), /không hợp lệ/)
  assert.throws(() => guardWrite(r({ origin: 'https://evil.test' }, 'DELETE')), /không hợp lệ/)
  assert.throws(() => guardWrite(r({ origin: 'https://hub.test', 'content-type': 'text/plain' })), /không hợp lệ/)
  assert.throws(() => guardWrite(r({ origin: 'https://hub.test' }, 'GET')), /không hợp lệ/)
})

test('readJson refuses oversize and non-JSON bodies', async () => {
  await assert.rejects(readJson(new Request('https://h/', { method: 'POST', body: 'x'.repeat(11) }), 10), /quá lớn/)
  await assert.rejects(readJson(new Request('https://h/', { method: 'POST', body: 'nope' }), 100), /không phải JSON/)
})

test('every response carries the security headers and unknown paths answer 404 JSON', async () => {
  const res = await worker.fetch(new Request('https://hub.test/api/khong-co'), env(), {} as ExecutionContext)
  assert.equal(res.status, 404)
  assert.match(res.headers.get('content-security-policy')!, /default-src 'self'/)
  assert.equal((await res.json() as { message: string }).message, 'Không tìm thấy')
})

test('logout needs a same-origin JSON POST; test login refuses a non-positive id', async () => {
  const post = (headers: Record<string, string>) => worker.fetch(new Request('https://hub.test/auth/logout', { method: 'POST', headers, body: '{}' }), env(), {} as ExecutionContext)
  assert.equal((await post({ 'content-type': 'application/json', origin: 'https://evil.test' })).status, 403)
  assert.equal((await post({ 'content-type': 'application/json', origin: 'https://hub.test' })).status, 204)
  assert.equal((await worker.fetch(new Request('http://localhost:8787/auth/test?id=0&login=bao'), env(), {} as ExecutionContext)).status, 400)
})
