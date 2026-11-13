// SPDX-License-Identifier: Apache-2.0
import { test, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { Writable } from 'node:stream'
import { createCipheriv, hkdfSync } from 'node:crypto'
import { buildApp } from '../../index.js'
import { HttpError } from '../../errors.js'
import { encryptKey, decryptKey, validateAi, thuAi, viewOf } from '../config.js'
import { createLamGiup } from '../../tro-ly/lam-giup.js'
import { applyAiSettings, providerOf, fallbackOf, modelOf, effortOf, activeKey } from '../llm.js'

const KEY = 'sk-ant-api03-SECRETSECRETSECRET1234'
const ENV = { BFF_CLIENT_SECRET: 'bff-secret' }
afterEach(() => applyAiSettings(null))

test('encryption round-trips, is salted, and a changed secret reads as no key (with a warning, not the key)', () => {
  const a = encryptKey(KEY, ENV)
  assert.match(a, /^v1:[^:]+:[^:]+:[^:]+$/)
  assert.ok(!a.includes(KEY))
  assert.notEqual(a, encryptKey(KEY, ENV))
  assert.equal(decryptKey(a, ENV), KEY)
  assert.equal(decryptKey(a, { AI_CONFIG_SECRET: 'other' }, { warn() {} }), null)
  const warns = []
  assert.equal(decryptKey(a, { BFF_CLIENT_SECRET: 'x' }, { warn: (...m) => warns.push(m) }), null)
  assert.ok(!JSON.stringify(warns).includes(KEY))
  assert.equal(decryptKey('v1:junk', ENV, { warn() {} }), null)
  assert.equal(decryptKey(null, ENV), null)
  assert.throws(() => encryptKey(KEY, {}), (e) => e instanceof HttpError && e.status === 400)
})

test('AI_CONFIG_SECRET wins over BFF_CLIENT_SECRET', () => {
  const blob = encryptKey(KEY, { AI_CONFIG_SECRET: 'a', BFF_CLIENT_SECRET: 'b' })
  assert.equal(decryptKey(blob, { AI_CONFIG_SECRET: 'a' }), KEY)
  assert.equal(decryptKey(blob, { BFF_CLIENT_SECRET: 'b' }, { warn() {} }), null)
})

test('validateAi: mode, model, effort and key are checked; defaults fill the rest', () => {
  assert.deepEqual(validateAi({ cheDo: 'local' }), { cheDo: 'local', claudeModel: 'claude-haiku-5-5', claudeEffort: 'low', khoaApi: null, xoaKhoa: false })
  assert.equal(validateAi({ cheDo: 'fallback', khoaApi: `  ${KEY} ` }).khoaApi, KEY)
  for (const bad of [null, { cheDo: 'x' }, { cheDo: 'local', claudeModel: 'gpt-4' }, { cheDo: 'local', claudeModel: 'claude-A b' }, { cheDo: 'local', claudeEffort: 'max' },
    { cheDo: 'local', khoaApi: 'short' }, { cheDo: 'local', khoaApi: 'a'.repeat(21) + ' b' }, { cheDo: 'local', khoaApi: 'a'.repeat(301) }, { cheDo: 'local', khoaApi: 5 },
    { cheDo: 'local', xoaKhoa: 'yes' }, { cheDo: 'local', khoaApi: KEY, xoaKhoa: true }]) {
    assert.throws(() => validateAi(bad), (e) => e.status === 400, JSON.stringify(bad))
  }
})

test('runtime settings win for process.env only; an own env keeps the old rules', () => {
  const own = { LLM_PROVIDER: 'anthropic', ANTHROPIC_MODEL: 'claude-opus-5-5' }
  applyAiSettings({ cheDo: 'local', claudeModel: 'claude-sonnet-5-5', claudeEffort: 'high', apiKey: KEY })
  assert.equal(providerOf(), 'ollama')
  assert.equal(providerOf(own), 'anthropic')
  assert.equal(modelOf(own), 'claude-opus-5-5')
  assert.equal(fallbackOf(), null)
  applyAiSettings({ cheDo: 'fallback', claudeModel: 'claude-sonnet-5-5', claudeEffort: 'high', apiKey: KEY })
  assert.equal(providerOf(), 'ollama')
  assert.equal(fallbackOf(), 'anthropic')
  assert.equal(effortOf(), 'high')
  applyAiSettings({ cheDo: 'external', claudeModel: 'claude-sonnet-5-5', claudeEffort: 'high', apiKey: KEY })
  assert.equal(providerOf(), 'anthropic')
  assert.equal(modelOf(), 'claude-sonnet-5-5')
  assert.equal(activeKey(), KEY)
  applyAiSettings(null)
  assert.equal(providerOf(), process.env.LLM_PROVIDER || 'ollama')
})

test('thuAi: fixed Vietnamese notes by status, the original error text never shows', async () => {
  const run = (err) => thuAi({ khoaApi: KEY }, { env: {}, makeClient: () => ({ messages: { create: async () => { if (err) throw err } } }) })
  assert.deepEqual(await run(null), { ok: true, note: 'Gọi thử thành công' })
  const cases = [[401, 'Khóa không hợp lệ'], [403, 'Khóa không có quyền dùng model này'], [404, 'Khóa không có quyền dùng model này'],
    [429, 'Anthropic đang quá tải, thử lại sau'], [529, 'Anthropic đang quá tải, thử lại sau'], [500, 'Không kết nối được Anthropic'], [undefined, 'Không kết nối được Anthropic']]
  for (const [status, note] of cases) {
    const r = await run(Object.assign(new Error(`bad ${KEY}`), { status }))
    assert.deepEqual(r, { ok: false, note })
  }
  await assert.rejects(thuAi({}, { env: {} }), (e) => e.status === 400)
  await assert.rejects(thuAi({ khoaApi: KEY, claudeModel: 'x' }, { env: {} }), (e) => e.status === 400)
})

// --- through the routes, with a fake gateway holding the row ---
async function fixture(t, { roles = ['quan-tri-he-thong'], env = ENV, makeAnthropic } = {}) {
  const state = { row: null, writes: [], logs: '' }
  const stream = new Writable({ write(chunk, _e, cb) { state.logs += chunk; cb() } })
  const app = await buildApp({ logger: { level: 'debug', stream }, env, makeAnthropic,
    verifyUser: async () => ({ username: 'root', name: 'Root', roles, token: 'user' }),
    bffToken: async () => 'service',
    gw: async (_t, path, opts = {}) => {
      if (!path.startsWith('/data/cau_hinh_ai')) return []
      if (opts.method === 'POST') { state.writes.push(opts); state.row = opts.body; return [state.row] }
      return state.row ? [state.row] : []
    } })
  t.after(() => app.close())
  const call = (url, body, method = 'GET') => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(body && { payload: body }) })
  return { state, call }
}

test('GET /api/admin/ai: defaults to local; only quan-tri-he-thong', async (t) => {
  const { call } = await fixture(t)
  const res = await call('/api/admin/ai')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual({ ...res.json(), ollamaModel: 0 }, { cheDo: 'local', claudeModel: 'claude-haiku-5-5', claudeEffort: 'low', khoaHong: false, coKhoa: false, khoaDuoi: null, nguonKhoa: null,
    ollamaModel: 0, daLuu: false, capNhatLuc: null, capNhatBoi: null, models: ['claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5'], efforts: ['low', 'medium', 'high'] })
  const other = await fixture(t, { roles: ['ban-giam-doc'] })
  for (const [url, body, m] of [['/api/admin/ai', null, 'GET'], ['/api/admin/ai', { cheDo: 'local' }, 'PUT'], ['/api/admin/ai/thu', {}, 'POST']]) {
    assert.equal((await other.call(url, body, m)).statusCode, 403, url)
  }
  assert.deepEqual(other.state.writes, [])
})

test('PUT /api/admin/ai: the key is stored encrypted, applied at once, and never in a response or a log', async (t) => {
  const { state, call } = await fixture(t)
  const put = await call('/api/admin/ai', { cheDo: 'external', claudeModel: 'claude-sonnet-5-5', claudeEffort: 'medium', khoaApi: KEY }, 'PUT')
  assert.equal(put.statusCode, 200, put.body)
  const view = put.json()
  assert.deepEqual([view.cheDo, view.coKhoa, view.khoaDuoi, view.nguonKhoa, view.daLuu, view.capNhatBoi], ['external', true, '1234', 'giao-dien', true, 'root'])
  assert.equal(state.writes[0].body.cap_nhat_boi, 'root')
  assert.ok(!JSON.stringify(state.row).includes(KEY), 'only ciphertext is stored')
  assert.equal(decryptKey(state.row.khoa_ma_hoa, ENV), KEY)
  assert.equal(providerOf(), 'anthropic')
  assert.equal(activeKey(), KEY)
  // Saving again without a key keeps it; the screen never gets it back.
  const keep = await call('/api/admin/ai', { cheDo: 'fallback' }, 'PUT')
  assert.equal(keep.statusCode, 200, keep.body)
  assert.equal(decryptKey(state.row.khoa_ma_hoa, ENV), KEY)
  assert.equal(fallbackOf(), 'anthropic')
  // A bad key and a wrong body are refused without echoing the key.
  const bad = await call('/api/admin/ai', { cheDo: 'local', khoaApi: `${KEY} x` }, 'PUT')
  assert.equal(bad.statusCode, 400)
  const get = await call('/api/admin/ai')
  const status = await call('/api/admin/status')
  for (const r of [put, keep, bad, get, status]) assert.ok(!r.body.includes(KEY) && !r.body.includes('SECRETSECRET'), r.body)
  assert.ok(!state.logs.includes('SECRETSECRET'), 'the key is in no log line')
  assert.ok(state.logs.includes('AI settings changed'))
})

test('PUT /api/admin/ai: xoaKhoa removes it; external or fallback without any key is 400; no secret means no key is stored', async (t) => {
  const { state, call } = await fixture(t)
  assert.equal((await call('/api/admin/ai', { cheDo: 'external' }, 'PUT')).statusCode, 400)
  assert.equal(state.writes.length, 0)
  await call('/api/admin/ai', { cheDo: 'local', khoaApi: KEY }, 'PUT')
  const del = await call('/api/admin/ai', { cheDo: 'local', xoaKhoa: true }, 'PUT')
  assert.equal(del.statusCode, 200)
  assert.deepEqual([state.row.khoa_ma_hoa, state.row.khoa_duoi, del.json().coKhoa], [null, null, false])
  const res = await call('/api/admin/ai', { cheDo: 'fallback', xoaKhoa: true }, 'PUT')
  assert.equal(res.statusCode, 400)
  assert.match(res.json().message ?? res.body, /khóa API của Anthropic/)
  const noSecret = await fixture(t, { env: {} })
  const r = await noSecret.call('/api/admin/ai', { cheDo: 'local', khoaApi: KEY }, 'PUT')
  assert.equal(r.statusCode, 400)
  assert.ok(!r.body.includes('SECRETSECRET'))
  assert.equal(noSecret.state.writes.length, 0)
})

test('PUT /api/admin/ai: a key from .env counts, and is shown as its last 4 characters from the env', async (t) => {
  const { call } = await fixture(t, { env: { ...ENV, ANTHROPIC_API_KEY: 'sk-ant-from-env-ABCD' } })
  const res = await call('/api/admin/ai', { cheDo: 'fallback' }, 'PUT')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual([res.json().nguonKhoa, res.json().khoaDuoi], ['env', 'ABCD'])
})

test('POST /api/admin/ai/thu: uses the key sent, answers a fixed note, never the key', async (t) => {
  const seen = []
  const { call } = await fixture(t, { makeAnthropic: (apiKey) => ({ messages: { create: async (req) => { seen.push({ apiKey, req }); throw Object.assign(new Error(apiKey), { status: 401 }) } } }) })
  const res = await call('/api/admin/ai/thu', { khoaApi: KEY, claudeModel: 'claude-sonnet-5-5' }, 'POST')
  assert.deepEqual(res.json(), { ok: false, note: 'Khóa không hợp lệ' })
  assert.equal(seen[0].apiKey, KEY)
  assert.equal(seen[0].req.model, 'claude-sonnet-5-5')
  assert.ok(!res.body.includes('SECRETSECRET'))
  assert.equal((await call('/api/admin/ai/thu', {}, 'POST')).statusCode, 400)
})

test('a key with a non-ASCII character is refused (it would break the request header)', () => {
  for (const khoaApi of ['sk-ant-' + 'é'.repeat(20), `sk-ant-api03-${'x'.repeat(20)}\u00a0z`]) {
    assert.throws(() => validateAi({ cheDo: 'local', khoaApi }), (e) => e.status === 400)
  }
})

test('a stored key that cannot be read shows as khoaHong, silently (the warning is given once at startup)', () => {
  const row = { che_do: 'external', khoa_ma_hoa: encryptKey(KEY, ENV), khoa_duoi: '1234' }
  const warns = []
  const orig = console.warn
  console.warn = (...m) => warns.push(m)
  let v
  try { v = viewOf(row, { BFF_CLIENT_SECRET: 'changed' }) } finally { console.warn = orig }
  assert.equal(v.khoaHong, true)
  assert.equal(v.coKhoa, false)
  assert.equal(warns.length, 0)
  assert.equal(viewOf(row, ENV).khoaHong, false)
  assert.equal(viewOf(null, ENV).khoaHong, false)
})

test('tampered ciphertext, a cut tag or a different purpose (AAD) is not accepted', () => {
  const [v, iv, tag, ct] = encryptKey(KEY, ENV).split(':')
  const log = { warn() {} }
  assert.equal(decryptKey([v, iv, Buffer.from(tag, 'base64').subarray(0, 8).toString('base64'), ct].join(':'), ENV, log), null)
  assert.equal(decryptKey([v, iv, tag, Buffer.from('x' + ct).toString('base64')].join(':'), ENV, log), null)
  const flipped = Buffer.from(ct, 'base64')
  flipped[0] ^= 1
  assert.equal(decryptKey([v, iv, tag, flipped.toString('base64')].join(':'), ENV, log), null, 'one byte changed')
  const encKey = Buffer.from(hkdfSync('sha256', ENV.BFF_CLIENT_SECRET, 'placetflow-ai-config-v1', 'placetflow/ai-key', 32))
  const other = createCipheriv('aes-256-gcm', encKey, Buffer.from(iv, 'base64'), { authTagLength: 16 })
  other.setAAD(Buffer.from('another-purpose'))
  const oct = Buffer.concat([other.update(KEY, 'utf8'), other.final()])
  assert.equal(decryptKey(['v1', iv, other.getAuthTag().toString('base64'), oct.toString('base64')].join(':'), ENV, log), null, 'different AAD')
})

test('the assistant reads Claude at each call: saving settings changes it without a restart', async () => {
  const reply = (a) => async () => ({ content: '', tool_calls: [{ function: { name: 'chon_viec', arguments: JSON.stringify(a) } }] })
  const lg = createLamGiup({ chat: reply({ viec: 'khong-ro' }), claudeOf: () => (fallbackOf() === 'anthropic' ? reply({ viec: 'xep-viec' }) : null), log: { warn() {} } })
  const get = async (p) => (p === '/api/tasks' ? [] : null)
  const ask = () => lg.thu({ text: 'duyệt', trang: { loai: 'hop-viec' }, get, post: async () => null })
  assert.equal((await ask()).hanhDong, undefined, 'local: Claude is not asked')
  applyAiSettings({ cheDo: 'fallback', claudeModel: 'claude-haiku-5-5', claudeEffort: 'low', apiKey: KEY })
  assert.equal((await ask()).aiNgoai, true, 'fallback: Claude picks the task')
  applyAiSettings({ cheDo: 'local', claudeModel: 'claude-haiku-5-5', claudeEffort: 'low', apiKey: KEY })
  assert.equal((await ask()).aiNgoai, undefined, 'back to local: Claude is not asked again')
})
