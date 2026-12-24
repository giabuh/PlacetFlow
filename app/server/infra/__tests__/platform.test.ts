// SPDX-License-Identifier: Apache-2.0
// S3 goes through the gateway's /storage route with the service token, keys never leave the bucket, and the gateway's 429/503
// reach the user in words of their own. fetch is stubbed: the token endpoint answers a service token, the rest is recorded.
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import type { AddressInfo } from 'node:net'
import { getFile, putFile, ensureBucket, gw } from '../platform.ts'
import type { HttpError } from '../../errors.ts'

const STORAGE = `${process.env.S3_URL ?? `${process.env.GATEWAY_URL ?? 'http://gateway:9080'}/storage`}/attachments`
let calls: { url: string; init: RequestInit }[] = []
let answer: () => Response = () => new Response('ok')
beforeEach(() => { calls = []; answer = () => new Response('ok') })
const realFetch = globalThis.fetch
globalThis.fetch = (async (url: string | URL, init: RequestInit = {}) => {
  if (String(url).endsWith('/protocol/openid-connect/token')) return Response.json({ access_token: 'svc', expires_in: 300 })
  calls.push({ url: String(url), init })
  return answer()
}) as typeof fetch
const auth = (i: number) => (calls[i].init.headers as Record<string, string>).Authorization

test('getFile, putFile and ensureBucket call /storage on the gateway with the service token', async () => {
  await getFile('u-1/a.pdf')
  await putFile('u-1/b.pdf', 'x', 'application/pdf', 'nguyễn')
  await ensureBucket()
  assert.deepEqual(calls.map((c) => [c.init.method ?? 'GET', c.url]), [['GET', `${STORAGE}/u-1/a.pdf`], ['PUT', `${STORAGE}/u-1/b.pdf`], ['PUT', STORAGE]])
  assert.deepEqual([auth(0), auth(1), auth(2)], ['Bearer svc', 'Bearer svc', 'Bearer svc'])
  const h = calls[1].init.headers as Record<string, string>
  assert.deepEqual([h['Content-Type'], h['x-amz-meta-owner']], ['application/pdf', encodeURIComponent('nguyễn')])
})

test('a key with a dot segment, in any spelling, never leaves the bucket and reads as missing', async () => {
  for (const key of ['../data/x', 'a/..', '%2e%2e/data', 'a/%2E%2e%2Fdata', 'a\\..\\data', './a', 'a?b', 'a%23b', '%zz', 'a/.\t./data', 'a/.\n./data', 'a/%09./x']) {
    await assert.rejects(getFile(key), (e: HttpError) => e.status === 404, key)
    await assert.rejects(putFile(key, 'x', 'text/plain'), (e: HttpError) => e.status === 404, key)
  }
  assert.equal(calls.length, 0)
  await getFile('u-1/t%E1%BB%87p..pdf') // dots inside a name are fine
  assert.equal(calls.length, 1)
})

test('storage: a missing file is a 404, the gateway rate limit a 429 with its own words, an outage a clear 502', async () => {
  answer = () => new Response('', { status: 404 })
  await assert.rejects(getFile('u/a'), (e: HttpError) => e.status === 404 && e.message === 'Không tìm thấy tệp')
  answer = () => new Response('', { status: 429 })
  await assert.rejects(getFile('u/a'), (e: HttpError) => e.status === 429 && /quá nhiều yêu cầu/.test(e.message) && e.detail === 'GET storage u/a -> 429')
  answer = () => new Response('', { status: 503 })
  await assert.rejects(putFile('u/a', 'x', 'text/plain'), (e: HttpError) => e.status === 502 && /tạm thời chưa sẵn sàng/.test(e.message))
})

test('gw: 429 is a 429 the user can act on, 503 a 502 that says the platform is down, the rest a sentence with a next step', async () => {
  const status = async (code: number) => {
    answer = () => new Response('{}', { status: code })
    return gw('t', '/data/x').then(() => null, (e: HttpError) => [e.status, e.message, e.detail])
  }
  assert.deepEqual(await status(429), [429, 'Hệ thống đang nhận quá nhiều yêu cầu, vui lòng đợi một lát rồi thử lại', 'GET /data/x -> 429 {}'])
  assert.deepEqual(await status(503), [502, 'Hệ thống tạm thời chưa sẵn sàng, vui lòng thử lại sau ít phút', 'GET /data/x -> 503 {}'])
  assert.deepEqual(await status(500), [502, 'Hệ thống chưa làm được việc này, hãy thử lại; nếu vẫn lỗi, hãy báo người quản trị hệ thống', 'GET /data/x -> 500 {}'])
  assert.deepEqual(await status(404), [404, 'Không tìm thấy mục này, có thể mục vừa bị xóa hoặc thay đổi; hãy tải lại trang', 'GET /data/x -> 404 {}'])
  assert.deepEqual(await status(403), [403, 'Hệ thống không cho phép việc này; nếu bạn cần làm, hãy báo người quản trị hệ thống', 'GET /data/x -> 403 {}'])
  assert.equal(auth(0), 'Bearer t')
})

test('gw names the path of a refused call and never its query, which can hold what a person typed', async () => {
  answer = () => new Response('{}', { status: 500 })
  await assert.rejects(gw('t', '/data/register_row?code=eq.rieng-tu&limit=2'), (e: HttpError) => e.detail === 'GET /data/register_row -> 500 {}')
  await assert.rejects(gw('t', '/data/' + 'a'.repeat(300) + '?x=1'), (e: HttpError) => e.detail === `GET /data/${'a'.repeat(194)}… -> 500 {}`)
})

test('gw keeps what the engine says about a lost race, which comes after two ids and a name', async () => {
  const id = 'ffffffff-ffff-ffff-ffff-ffffffffffff'
  answer = () => Response.json({ message: 'Internal server error', exception: `ActivityInstanceEntity[id=${id}, activityId=approve, activityName=${'Bước '.repeat(50)}, executionId=${id}, definitionId=pfapp-0123456789abcdef:1:${id}] was updated by another transaction concurrently` }, { status: 500 })
  await assert.rejects(gw('t', '/workflow/runtime/tasks/x', { method: 'POST', body: {} }), (e: HttpError) => /by another transaction/.test(String(e.detail)))
})

test('gw asks once more for a read whose connection broke before any answer, and never sends a write twice', async (t) => {
  const seen: string[] = []
  let broken = 1
  // A real server, for the errors a real connection gives.
  const server = http.createServer((req, res) => {
    seen.push(req.method + ' ' + req.url)
    if (seen.length > broken) return void res.end('[1]')
    if (req.url !== '/data/half') return void req.socket.destroy()
    res.writeHead(200, { 'content-length': 10 }).write('[1', () => req.socket.destroy())
  })
  await new Promise<void>((r) => { server.listen(0, '127.0.0.1', r) })
  const stub = globalThis.fetch
  t.after(() => { globalThis.fetch = stub; server.closeAllConnections(); server.close() })
  globalThis.fetch = ((url: string, init: RequestInit) => realFetch('http://127.0.0.1:' + (server.address() as AddressInfo).port + url.slice((process.env.GATEWAY_URL ?? 'http://gateway:9080').length), init)) as typeof fetch
  const sent = async (method: string, path: string, times = 1) => {
    seen.length = 0; broken = times
    return [await gw('t', path, { method, ...(method !== 'GET' && { body: {} }) }).catch(() => 'failed'), seen.length]
  }
  assert.deepEqual(await sent('GET', '/data/x'), [[1], 2])
  assert.deepEqual(await sent('POST', '/workflow/query/historic-process-instances'), [[1], 2], 'the engine takes its queries by POST')
  assert.deepEqual(await sent('GET', '/data/x', 9), ['failed', 2], 'once more, not until it works')
  assert.deepEqual(await sent('GET', '/data/half'), ['failed', 1], 'an answer had begun')
  for (const [method, path] of [['POST', '/workflow/runtime/process-instances'], ['POST', '/workflow/runtime/tasks/1'], ['POST', '/data/rpc/x'], ['POST', '/data/x'], ['PATCH', '/data/x'], ['PUT', '/workflow/repository/process-definitions/x'], ['DELETE', '/data/x']])
    assert.deepEqual(await sent(method, path), ['failed', 1], method + ' ' + path)
})
