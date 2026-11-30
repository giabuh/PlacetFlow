// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { FastifyInstance, InjectOptions } from 'fastify'
import { createWebCards } from '../the-web.ts'
import { harness, tool } from './helper.ts'
import type { WebCardConfirmResponse, WebCardKind, WebCardSpec } from '../types.ts'

const line = (field: string) => ({ field, label: field, after: 'x' })
const card = (over: Partial<WebCardSpec> = {}): WebCardSpec => ({ kind: 'to-chuc', title: 'T', lines: [line('name')], calls: [{ method: 'PUT', path: '/api/units/a', body: { name: 'n' } }], ...over })

test('put refuses what the kind does not allow', () => {
  const s = createWebCards()
  assert.throws(() => s.put('u', card({ kind: 'nope' as WebCardKind })))
  assert.throws(() => s.put('u', card({ calls: [{ method: 'DELETE', path: '/api/units/a' }] })))
  assert.throws(() => s.put('u', card({ calls: [{ method: 'PUT', path: '/api/units/a\\b' }] })))
  assert.throws(() => s.put('u', card({ calls: Array.from({ length: 21 }, () => card().calls[0]) })))
  assert.throws(() => s.put('u', card({ calls: [{ method: 'PUT', path: '/api/units/a', body: { name: 'n', other: 1 } }] })), /not shown/)
  for (const kind of ['to-chuc', 'cau-hinh', 'plugin', 'lien-thong', 'ban-tin', 'van-ban', 'quy-che', 'quy-trinh'] as WebCardKind[]) {
    assert.throws(() => s.put('u', card({ kind, calls: [{ method: 'POST', path: '/api/users/x/password', body: {} }] })), kind)
  }
  assert.ok(s.put('u', card({ calls: [{ method: 'POST', path: '/api/users/x/enabled' }] })).id)
})

test('get/take: other person, expiry, single use, max 20', () => {
  let t = 0
  const s = createWebCards({ now: () => t })
  const { id } = s.put('u', card())
  assert.equal(s.get('v', id), null)
  assert.equal(s.take('v', id), null)
  assert.equal(s.get('u', id)!.calls[0].path, '/api/units/a')
  assert.equal(s.get('u', id)!.lines[0].field, undefined)
  assert.ok(s.take('u', id))
  assert.equal(s.take('u', id), null)
  const b = s.put('u', card()).id
  t = 1_800_001
  assert.equal(s.get('u', b), null)
  t = 0
  const ids = Array.from({ length: 21 }, () => s.put('w', card()).id)
  assert.equal(s.get('w', ids[0]), null)
  assert.ok(s.get('w', ids[20]))
  assert.equal(s.drop('w', ids[20]), true)
  assert.equal(s.drop('w', ids[20]), false)
})

type InjectOpts = { method?: string; url?: string; headers?: Record<string, string | undefined>; payload?: unknown }
type MockReply = { statusCode: number; body: string; json: <T = unknown>() => T }
type MockApp = Omit<FastifyInstance, 'inject'> & { inject: (o: InjectOpts) => Promise<MockReply> }
type HarnessMock = Omit<Awaited<ReturnType<typeof harness>>, 'app'> & { app: MockApp }
// Routes cannot be added once the app listens, so the card's own calls are answered by a stand-in for app.inject.
const standIn = (app: FastifyInstance, answer: (o: InjectOpts) => Promise<MockReply>) => { const real = app.inject.bind(app); (app as unknown as MockApp).inject = (o) => (typeof o === 'object' && o.url?.startsWith('/api/units/') ? answer(o) : real(o as InjectOptions)) }
const reply = (statusCode: number, body: Record<string, unknown> = {}): MockReply => ({ statusCode, body: JSON.stringify(body), json: <T = unknown>() => body as T })
const hdr = (u = 'u1') => ({ authorization: `Bearer web-${u}` })
const lay = (name: string, spec: WebCardSpec) => tool({ name, run: async (_a, c) => ({ text: JSON.stringify(c.webCard.put(spec)) }) })
const laid = async (call: Awaited<ReturnType<typeof harness>>['call'], name: string) => JSON.parse((await call(name)).json.result.content[0].text) as { id: string; url: string; expiresAt: number }

test('routes: show, confirm once, other person 404, MCP token 403, log row', async (t) => {
  const hits: Array<[string | undefined, unknown]> = []
  const gw = async () => null
  const { app, call, rows } = await harness(t, { tools: [lay('lay', card())], gw, azpOf: (tok) => (tok.startsWith('web-mcp-') ? 'placetflow-mcp' : undefined) })
  standIn(app, async (o) => { hits.push([o.headers!.authorization, o.payload]); return reply(200) })
  const c = await laid(call, 'lay')
  assert.match(c.url, /\/#\/xac-nhan\//)
  const g = await app.inject({ url: `/api/the/${c.id}`, headers: hdr() })
  assert.equal(g.statusCode, 200)
  assert.deepEqual(Object.keys(g.json()).sort(), ['calls', 'expiresAt', 'id', 'kind', 'lines', 'title'])
  assert.equal((await app.inject({ url: `/api/the/${c.id}`, headers: hdr('u2') })).statusCode, 404)
  assert.equal((await app.inject({ method: 'POST', url: `/api/the/${c.id}/xac-nhan`, headers: hdr('u2') })).statusCode, 404)
  assert.equal((await app.inject({ url: `/api/the/${c.id}`, headers: { authorization: 'Bearer web-mcp-u1' } })).statusCode, 403)
  const [a, b] = await Promise.all([1, 2].map(() => app.inject({ method: 'POST', url: `/api/the/${c.id}/xac-nhan`, headers: hdr() })))
  assert.deepEqual([a.statusCode, b.statusCode].sort(), [200, 404])
  const ok = [a, b].find((r) => r.statusCode === 200)!.json()
  assert.deepEqual(ok, { results: [{ method: 'PUT', path: '/api/units/a', status: 200, message: '' }] })
  assert.deepEqual(hits, [['Bearer web-u1', { name: 'n' }]])
  assert.equal((await app.inject({ url: `/api/the/${c.id}`, headers: hdr() })).statusCode, 404)
  const log = rows().find((r) => r.lenh === 'xac-nhan-web')
  assert.ok(log, JSON.stringify(rows()))
  assert.ok(!JSON.stringify(log).includes('"n"'))
})

test('routes: a failing call stops the rest; a throw is 500; drop', async (t) => {
  const seen: string[] = []
  const three = card({ kind: 'to-chuc', lines: [line('name')], calls: [
    { method: 'PUT', path: '/api/units/a', body: { name: '1' } }, { method: 'PUT', path: '/api/units/b', body: { name: '2' } }, { method: 'PUT', path: '/api/units/c', body: { name: '3' } }] })
  const { app, call } = await harness(t, { tools: [lay('three', three), lay('bad', card())] })
  standIn(app, async (o) => { seen.push(o.url!.slice(-1)); return o.url!.endsWith('b') ? reply(422, { message: 'Sai' }) : reply(200) })
  const c = await laid(call, 'three')
  const r = await app.inject({ method: 'POST', url: `/api/the/${c.id}/xac-nhan`, headers: hdr() })
  assert.deepEqual(r.json<WebCardConfirmResponse>().results.map((x) => x.status), [200, 422, null])
  assert.equal(r.json<WebCardConfirmResponse>().results[1].message, 'Sai')
  assert.deepEqual(seen, ['a', 'b'])
  const d = await laid(call, 'bad')
  assert.equal((await app.inject({ method: 'POST', url: `/api/the/${d.id}/bo`, headers: hdr('u2') })).statusCode, 404)
  assert.equal((await app.inject({ method: 'POST', url: `/api/the/${d.id}/bo`, headers: hdr() })).statusCode, 204)
  assert.equal((await app.inject({ url: `/api/the/${d.id}`, headers: hdr() })).statusCode, 404)
})

test('routes: an inject throw is status 500 and stops', async (t) => {
  const { app, call } = await harness(t, { tools: [lay('lay', card({ calls: [card().calls[0], { method: 'PUT', path: '/api/units/b', body: { name: 'n' } }] }))] }) as HarnessMock
  const real = app.inject.bind(app)
  const ran: string[] = []
  app.inject = async (o) => { if (!o.url?.startsWith('/api/units')) return real(o); ran.push(o.url); throw new Error('boom') }
  const c = await laid(call, 'lay')
  const r = await real({ method: 'POST', url: `/api/the/${c.id}/xac-nhan`, headers: hdr() })
  assert.deepEqual(r.json<WebCardConfirmResponse>().results.map((x) => x.status), [500, null])
  assert.deepEqual(ran, ['/api/units/a'])
})

test('routes: a data-linking card on an ordinary task runs nothing; a system process task runs', async (t) => {
  const ran: string[] = []
  const spec = (id: string): WebCardSpec => ({ kind: 'lien-thong', title: 'T', lines: [{ field: 'values', label: 'v', after: 'x' }], calls: [{ method: 'POST', path: `/api/tasks/${id}`, body: { values: { decision: 'duyet' } } }] })
  const { app, call } = await harness(t, { tools: [lay('plain', spec('t1')), lay('sys', spec('t2'))] }) as HarnessMock
  const real = app.inject.bind(app)
  app.inject = async (o) => {
    if (!o.url?.startsWith('/api/tasks/')) return real(o)
    ran.push(`${o.method} ${o.url}`)
    return o.method === 'GET' ? reply(200, { processKey: o.url.endsWith('t2') ? 'xac-nhan-lien-thong' : 'nghi-phep' }) : reply(200)
  }
  const p = await laid(call, 'plain')
  const r = await real({ method: 'POST', url: `/api/the/${p.id}/xac-nhan`, headers: hdr() })
  assert.equal(r.statusCode, 409)
  assert.deepEqual(ran, ['GET /api/tasks/t1'])
  const s = await laid(call, 'sys')
  const ok = await real({ method: 'POST', url: `/api/the/${s.id}/xac-nhan`, headers: hdr() })
  assert.equal(ok.statusCode, 200)
  assert.deepEqual(ran.slice(1), ['GET /api/tasks/t2', 'POST /api/tasks/t2'])
})

test('mcp off: no card routes', async (t) => {
  const { app } = await harness(t, { mcpEnabled: false })
  assert.equal((await app.inject({ url: '/api/the/x', headers: hdr() })).statusCode, 404)
})

test('a card path with a query string is refused', () => {
  const store = createWebCards()
  assert.throws(() => store.put('u1', { kind: 'to-chuc', title: 't', lines: [{ field: 'name', label: 'Tên', after: 'x' }],
    calls: [{ method: 'PUT', path: '/api/units/a?force=1', body: { name: 'x' } }] }), /not allowed/)
})
