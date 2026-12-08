// SPDX-License-Identifier: Apache-2.0
// The route of spec §5 and §10, on the harness of routes.test.ts: a small PostgREST, a stub model, no platform writes.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Writable } from 'node:stream'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import type { ChatFn } from '../../ai/types.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
const ADMIN = { username: 'quan.tri', name: 'Q', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'user' }
const URL_ = '/api/admin/builder/suggest'
const DESCRIPTION = 'Nhân viên gửi đề nghị mua thiết bị kèm số tiền'
const P1 = { name: 'Đề nghị mua', fields: [{ name: 'Nội dung', type: 'string', required: true }] }
const answering = (args: Record<string, unknown>): ChatFn => async () => ({ tool_calls: [{ function: { name: 'propose_process', arguments: args } }] })
async function harness(t: TestContext, { user = ADMIN, chat = answering(P1), provider = () => 'anthropic', logger = false }: { user?: Partial<AuthUser>; chat?: ChatFn; provider?: () => string; logger?: boolean | Record<string, unknown> } = {}) {
  const calls: Array<{ path: string; method: string }> = []
  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    calls.push({ path, method: opts.method ?? 'GET' })
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '', ten_mau: 'x' }]
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger, gw, bffToken: async () => 'service', verifyUser: async () => user, chat, provider } as unknown as AppDeps)
  t.after(() => app.close())
  const post = (payload: Record<string, unknown>) => app.inject({ method: 'POST', url: URL_, headers: { authorization: 'Bearer t' }, payload })
  return { post, calls }
}
const body = (more?: Record<string, unknown>) => ({ description: DESCRIPTION, part: 1, ...more })
test('an administrator gets the part, with no key the answer shape does not name', async (t) => {
  const { post, calls } = await harness(t)
  const res = await post(body())
  assert.equal(res.statusCode, 200, res.body)
  const answer = res.json()
  assert.deepEqual(Object.keys(answer).sort(), ['notes', 'openErrors', 'part', 'spec', 'status'])
  assert.deepEqual([answer.part, answer.status, answer.spec.name, answer.spec.document], [1, 'ok', 'Đề nghị mua', { template: '' }])
  assert.deepEqual(answer.spec.managers, [])
  assert.ok(calls.every((c) => c.method === 'GET'), 'only reads')
})
test('pendingRoles join the catalog the model is shown, once; a bad list is a 400', async (t) => {
  const prompts: string[] = []
  const chat: ChatFn = async (...a) => { prompts.push(JSON.stringify(a)); return answering(P1)(...a) }
  const { post } = await harness(t, { chat })
  const pendingRoles = [{ ma: 'truong-kho', ten: 'Trưởng Kho', phong_ban: 'Kho' }, { ma: 'ban-giam-doc', ten: 'Tên lạ', phong_ban: '' }]
  assert.equal((await post(body({ part: 3, pendingRoles }))).statusCode, 200)
  assert.match(prompts[0], /truong-kho: Trưởng Kho/)
  assert.equal(prompts[0].split('ban-giam-doc:').length, 2, 'a catalog role is not duplicated')
  assert.doesNotMatch(prompts[0], /Tên lạ/)
  assert.equal((await post(body({ pendingRoles: [{ ma: 'admin', ten: 'A' }] }))).statusCode, 400)
})
test('403 without the role; 400 on short, long or a wrong part; the length is read after trim and NFC', async (t) => {
  const staff = await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } })
  assert.equal((await staff.post(body())).statusCode, 403)
  const { post } = await harness(t)
  for (const bad of [{ description: 'ngắn' }, { description: ' '.repeat(50) }, { description: 'x'.repeat(4001) }, { description: 5 }, { part: 4 }, { part: '1' }]) {
    assert.equal((await post(body(bad))).statusCode, 400, JSON.stringify(bad).slice(0, 40))
  }
  assert.equal((await post(body({ description: 'x'.repeat(20) }))).statusCode, 200)
  assert.equal((await post(body({ description: `  ${'x'.repeat(4000)}\n` }))).statusCode, 200)
  assert.equal((await post(body({ description: 'é'.repeat(4000) }))).statusCode, 200, 'decomposed text counts as what it is')
})
test('the limit is 12 a minute on this route', async (t) => {
  const { post } = await harness(t)
  for (let i = 0; i < 12; i++) assert.equal((await post(body())).statusCode, 200, `call ${i + 1}`)
  assert.equal((await post(body())).statusCode, 429)
})
test('busy only on Ollama, only while a call is in flight, and the gate reopens after a failure', async (t) => {
  // Waits on the model being reached, not on a clock: the suite runs files side by side.
  let release: () => void, reached: () => void
  const hold = new Promise<void>((r) => { release = r })
  const inModel = new Promise<void>((r) => { reached = r })
  let throwNext = false
  const chat: ChatFn = async (...a) => { if (throwNext) throw new Error('down'); reached!(); await hold; return answering(P1)(...a) }
  const local = await harness(t, { chat, provider: () => 'ollama' })
  const first = local.post(body())
  await inModel
  const second = await local.post(body())
  assert.equal(second.statusCode, 429)
  assert.deepEqual(second.json().code, 'busy')
  release!()
  assert.equal((await first).statusCode, 200)
  throwNext = true
  assert.equal((await local.post(body())).statusCode, 503)
  throwNext = false
  assert.equal((await local.post(body())).statusCode, 200, 'the gate does not stick')
  let open: () => void, entered = 0, both2: () => void
  const held = new Promise<void>((r) => { open = r })
  const twoIn = new Promise<void>((r) => { both2 = r })
  const cloud = await harness(t, { chat: async (...a) => { if (++entered === 2) both2!(); await held; return answering(P1)(...a) } })
  const both = [cloud.post(body()), cloud.post(body())]
  await twoIn
  open!()
  assert.deepEqual((await Promise.all(both)).map((r) => r.statusCode), [200, 200], 'no model shared, no gate')
})
test('the log line holds counts: no description, arguments, spec, notes or unmatched', async (t) => {
  const MARK = 'DAU-HIEU-RIENG-TU'
  const lines: string[] = []
  const stream = new Writable({ write(chunk, _e, done) { lines.push(chunk.toString()); done() } })
  const chat = answering({ ...P1, managers: ['x'], name: `Tên ${MARK}`, description: `Mô tả ${MARK}`, fields: [{ name: `Mục ${MARK}`, type: 'lạ' }] })
  const { post } = await harness(t, { chat, logger: { stream, level: 'info' } })
  assert.equal((await post(body({ description: `Mô tả có ${MARK} của một người` }))).statusCode, 200)
  const down = await harness(t, { chat: async () => { throw new Error(`lỗi ${MARK}`) }, logger: { stream, level: 'info' } })
  assert.deepEqual([(await down.post(body({ description: `Mô tả có ${MARK} của một người` }))).statusCode], [503])
  const text = lines.join('')
  assert.doesNotMatch(text, new RegExp(MARK))
  const line = lines.map((l) => JSON.parse(l)).find((l) => l.msg === 'process suggestion')
  assert.deepEqual(line.triedNeverSet, ['managers'])
  assert.deepEqual(line.kept, { fields: 1, lookups: 0, rules: 0, approvals: 0 })
  assert.equal(line.descriptionLength, `Mô tả có ${MARK} của một người`.length)
})
test('no deploy path: the assistant\'s modules import no deploy, no build, no routes file', () => {
  for (const file of ['suggest.ts', 'proposal.ts', 'proposal-prompts.ts', 'proposal-repair.ts']) {
    const fileUrl = new URL(`../${file}`, import.meta.url)
    const text = readFileSync(fileUrl, 'utf8')
    // Resolved, so '../builder/build.ts' from inside builder/ is caught like './build.ts'.
    const imports = [...text.matchAll(/from '([^']+)'/g)].map((m) => new URL(m[1], fileUrl).href)
    for (const banned of ['workflow/deploy.ts', 'builder/build.ts', 'builder/routes.ts', 'builder/try.ts']) assert.ok(!imports.includes(new URL(`../../${banned}`, import.meta.url).href), `${file} imports server/${banned}`)
    assert.doesNotMatch(text, /method: '(POST|PUT|DELETE|PATCH)'/, file)
  }
})
