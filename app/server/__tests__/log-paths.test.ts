// SPDX-License-Identifier: Apache-2.0
// What a person types can be in an address. The server's own log names the path of a request and never its query.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Writable } from 'node:stream'
import { buildApp, type AppDeps } from '../index.ts'
import { HttpError } from '../errors.ts'

type Line = { level: number; time: number; reqId?: string; msg: string; responseTime?: number; req?: { method: string; url: string }; res?: { statusCode: number } }

test('a log line has the request id, method, path, status and time, and nothing of the query', async (t) => {
  const MARK = 'dau-hieu-rieng-tu'
  const raw: string[] = []
  const stream = new Writable({ write(chunk, _e, done) { raw.push(chunk.toString()); done() } })
  const app = await buildApp({ logger: { stream, level: 'info' }, bffToken: async () => 'svc', gw: async () => { throw new Error('down') },
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return { username: 'nv', name: 'NV', roles: [], token: 'x' } } } as unknown as AppDeps)
  t.after(() => app.close())
  const get = (url: string, headers = {}) => app.inject({ method: 'GET', url, headers })
  const seen = async (url: string, headers = {}) => {
    raw.length = 0
    const { statusCode } = await get(url, headers)
    assert.doesNotMatch(raw.join(''), new RegExp(MARK), url)
    return { statusCode, lines: raw.map((l) => JSON.parse(l) as Line) }
  }
  const auth = { authorization: 'Bearer x' }
  const { lines } = await seen('/healthz?q=' + MARK)
  const [incoming, done] = [lines.find((l) => l.req)!, lines.find((l) => l.res)!]
  assert.deepEqual([incoming.req!.method, incoming.req!.url, done.res!.statusCode], ['GET', '/healthz', 200])
  assert.ok(incoming.reqId && incoming.reqId === done.reqId && incoming.time && typeof done.responseTime === 'number')
  // Refused, failed and unknown addresses take other ways to the log.
  assert.equal((await seen('/api/users?q=' + MARK)).statusCode, 401)
  assert.equal((await seen('/api/roles?q=' + MARK, auth)).statusCode, 500)
  const unknown = await seen('/khong-co?q=' + MARK)
  assert.equal(unknown.statusCode, 404)
  assert.ok(unknown.lines.some((l) => l.msg === 'Route GET:/khong-co not found'))
})
