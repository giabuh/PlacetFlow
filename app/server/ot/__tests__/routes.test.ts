// SPDX-License-Identifier: Apache-2.0
// Sensor readings in (signed, insert only) and the device page out, through the real app with a fake gateway.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import type { AddressInfo } from 'node:net'
import assert from 'node:assert/strict'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { createLive } from '../../ekg/live.ts'
import { signature } from '../../integrations/webhook.ts'
import { parseReadings } from '../routes.ts'
process.env.BFF_CLIENT_SECRET ??= 'test-secret'

const SECRET = 'bi-mat-thu'
const NOW = Date.parse('2026-12-03T02:00:00Z')
const reading = (over: Record<string, unknown> = {}) => ({ thietBi: 'phong-may-chu', chiSo: 'nhiet-do', giaTri: 24.5, donVi: '°C', luc: new Date().toISOString(), ...over })
const BOSS = { username: 'giamdoc', roles: ['ban-giam-doc'], token: 'user' }

type Call = { token: string; path: string; body: unknown }

async function harness(t: TestContext, { secret = SECRET, user = BOSS, ghi }: { secret?: string; user?: typeof BOSS; ghi?: unknown } = {}) {
  const calls: Call[] = []
  const otLive = createLive({ kinds: ['ot'] })
  const gw = async (token: string, path: string, opts: GwOptions = {}) => {
    calls.push({ token, path, body: opts.body })
    if (path === '/data/rpc/ot_ghi') return ghi ?? { nhan: 1, boQua: 0, vuot: [] }
    if (path === '/data/rpc/ot_tong_quan') return { coSoLieu: true, thietBi: [{ id: 'phong-may-chu', ten: 'Phòng máy chủ', chiSo: [] }] }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', env: { OT_INGEST_SECRET: secret }, otLive,
    liveTiming: { heartbeatMs: 50, maxMs: 400 }, ekgSync: { run: async () => ({}), touch() {}, start() {} },
    verifyUser: async (header: string | undefined) => { if (!header) throw new HttpError(401, 'Chưa đăng nhập'); return user as AuthUser } } as unknown as AppDeps)
  t.after(() => app.close())
  const post = (body: string, sig: string | null = signature(secret, body)) => app.inject({ method: 'POST', url: '/ot/chi-so',
    headers: { 'content-type': 'application/json', ...(sig !== null && { 'x-placetflow-signature': sig }) }, payload: body })
  return { app, calls, post, otLive }
}

test('parseReadings keeps a good batch and refuses anything else', () => {
  const at = new Date(NOW - 60_000).toISOString()
  assert.deepEqual(parseReadings(JSON.stringify({ chiSo: [reading({ luc: at })] }), NOW), [{ thietBi: 'phong-may-chu', chiSo: 'nhiet-do', giaTri: 24.5, donVi: '°C', luc: at }])
  assert.equal(parseReadings(JSON.stringify({ chiSo: [reading({ luc: at, donVi: undefined })] }), NOW)[0].donVi, '')
  const bad = [
    'not json', '{}', '{"chiSo": []}', JSON.stringify({ chiSo: Array.from({ length: 201 }, () => reading({ luc: at })) }),
    ...[{ thietBi: 'Phòng' }, { chiSo: '' }, { giaTri: '24' }, { giaTri: null }, { giaTri: 1e12 }, { donVi: 'x'.repeat(17) }, { luc: 'hôm qua' },
      { luc: new Date(NOW - 25 * 3600_000).toISOString() }, { luc: new Date(NOW + 10 * 60_000).toISOString() }]
      .map((o) => JSON.stringify({ chiSo: [reading({ luc: at, ...o })] })),
  ]
  for (const raw of bad) assert.throws(() => parseReadings(raw, NOW), (e: HttpError) => e.status === 400, raw)
})

test('with no OT_INGEST_SECRET the door is closed and nothing is written', async (t) => {
  const { post, calls } = await harness(t, { secret: '' })
  const res = await post(JSON.stringify({ chiSo: [reading()] }), signature('', JSON.stringify({ chiSo: [reading()] })))
  assert.equal(res.statusCode, 404)
  assert.equal(calls.length, 0)
})

test('a missing or wrong signature is refused before anything is read', async (t) => {
  const { post, calls } = await harness(t)
  const body = JSON.stringify({ chiSo: [reading()] })
  for (const sig of [null, 'sha256=00', signature('khac', body), signature(SECRET, body + ' ')]) assert.equal((await post(body, sig)).statusCode, 401)
  assert.equal(calls.length, 0)
})

test('a signed batch is written through ot_ghi only and pokes the live hub', async (t) => {
  const { post, calls, otLive } = await harness(t, { ghi: { nhan: 1, boQua: 1, vuot: [] } })
  const heard: string[] = []
  otLive.subscribe('x', (e) => heard.push(e.loai))
  // Whitespace in the signed bytes must not matter: the signature is over what was sent, not a re-serialization.
  const body = `{ "chiSo": [${JSON.stringify(reading())}, ${JSON.stringify(reading({ thietBi: 'khong-co' }))}] }`
  const res = await post(body)
  assert.equal(res.statusCode, 202)
  assert.deepEqual(res.json(), { nhan: 1, boQua: 1 })
  assert.deepEqual(calls.map((c) => [c.token, c.path]), [['service', '/data/rpc/ot_ghi']])
  assert.equal((calls[0].body as { p: { chiSo: unknown[] } }).p.chiSo.length, 2)
  assert.deepEqual(heard, ['ot'])
})

test('a batch that writes nothing new does not poke the page', async (t) => {
  const { post, otLive } = await harness(t, { ghi: { nhan: 0, boQua: 0, vuot: [] } })
  const heard: string[] = []
  otLive.subscribe('x', (e) => heard.push(e.loai))
  assert.equal((await post(JSON.stringify({ chiSo: [reading()] }))).statusCode, 202)
  assert.deepEqual(heard, [])
})

test('a bad batch with a good signature is a 400', async (t) => {
  const { post, calls } = await harness(t)
  assert.equal((await post(JSON.stringify({ chiSo: [reading({ giaTri: 'nóng' })] }))).statusCode, 400)
  assert.equal(calls.length, 0)
})

test('a breach reaches the incident handler and its failure never fails the ingest', async (t) => {
  const vuot = [{ thietBi: 'phong-may-chu', tenThietBi: 'Phòng máy chủ', chiSo: 'nhiet-do', tenChiSo: 'Nhiệt độ', giaTri: 31, donVi: '°C', luc: new Date().toISOString(),
    toiThieu: null, toiDa: 27, quyTrinh: 'mua-sam', nguoiDeNghi: 'qt.quytrinh', mau: { title: 'x' } }]
  const { post, calls } = await harness(t, { ghi: { nhan: 1, boQua: 0, vuot } })
  const res = await post(JSON.stringify({ chiSo: [reading({ giaTri: 31 })] }))
  assert.equal(res.statusCode, 202)
  // The fake gateway refuses the claim: logged, not thrown.
  assert.deepEqual(calls.map((c) => c.path), ['/data/rpc/ot_ghi', '/data/rpc/ot_mo_su_co'])
})

test('the device page is for leaders and process admins, read with the service token', async (t) => {
  const staff = await harness(t, { user: { username: 'nv.kho', roles: ['nhan-vien'], token: 'user' } })
  for (const url of ['/api/thiet-bi', '/api/thiet-bi/truc-tiep']) assert.equal((await staff.app.inject({ url, headers: { authorization: 'Bearer x' } })).statusCode, 403)
  assert.equal((await staff.app.inject({ url: '/api/thiet-bi' })).statusCode, 401)
  const boss = await harness(t)
  const res = await boss.app.inject({ url: '/api/thiet-bi', headers: { authorization: 'Bearer x' } })
  assert.equal(res.statusCode, 200)
  assert.equal(res.json().coSoLieu, true)
  assert.deepEqual(boss.calls.map((c) => [c.token, c.path]), [['service', '/data/rpc/ot_tong_quan']])
})

test('the live stream greets, forwards an ot event and ends', async (t) => {
  const { app, otLive } = await harness(t)
  await app.listen({ port: 0, host: '127.0.0.1' })
  const res = await fetch(`http://127.0.0.1:${(app.server.address() as AddressInfo).port}/api/thiet-bi/truc-tiep`, { headers: { authorization: 'Bearer x' } })
  assert.equal(res.headers.get('content-type'), 'text/event-stream; charset=utf-8')
  const reader = res.body!.getReader()
  let text = ''
  const first = new TextDecoder().decode((await reader.read()).value)
  assert.match(first, /event: chao/)
  otLive.publish({ loai: 'ot' })
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    text += new TextDecoder().decode(value)
  }
  assert.match(text, /event: ot\ndata: \{"loai":"ot","at":"/)
  assert.equal(otLive.size(), 0, 'the slot is freed when the stream ends')
})
