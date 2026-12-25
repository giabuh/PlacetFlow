// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shouldSeed, checkShape, seed, remaining } from '../data/demo-seed/runner.mts'
import type { DemoFetch, DemoScenario, DemoStep } from '../data/demo-seed/runner.mts'

test('shouldSeed: only demo installs of the two sample organizations', () => {
  assert.equal(shouldSeed({}), true)
  assert.equal(shouldSeed({ DEMO_ORG: 'truong' }), true)
  assert.equal(shouldSeed({ DEMO_DATA: 'false' }), false)
  assert.equal(shouldSeed({ DEMO_PACK: 'doanh-nghiep' }), false)   // app/goi pack installs its own data
  assert.equal(shouldSeed({ DEMO_PACK: 'mac-dinh' }), true)
  assert.equal(shouldSeed({ DEMO_PACK: 'truong' }), true)
})

test('checkShape rejects duplicate titles and bare bo-sung', () => {
  const row = (title: string, steps: DemoStep[] = [], end = 'cho-duyet'): DemoScenario => ({ owner: 'a', process: 'p', values: { title }, steps, end })
  assert.doesNotThrow(() => checkShape([row('A'), row('B')]))
  assert.throws(() => checkShape([row('A'), row('A')]), /A/)
  assert.throws(() => checkShape([row('A', [{ by: 'b', decision: 'bo-sung' }], 'cho-bo-sung')]), /comment/)
  assert.throws(() => checkShape([row('A', [], 'xong')]), /end/)
})

test('an installation that was interrupted gets the samples it lacks; one in use gets nothing', () => {
  const row = (title: string, needs?: 'node-red'): DemoScenario => ({ owner: 'a', process: 'p', values: { title }, end: 'cho-duyet', ...(needs && { needs }) })
  const all = [row('A'), row('B'), row('C', 'node-red')]
  const left = (titles: string[]) => remaining(all, titles).map((s) => s.values.title)
  assert.deepEqual(left([]), ['A', 'B', 'C'])
  assert.deepEqual(left(['A']), ['B', 'C'])
  assert.deepEqual(left(['A', 'B']), [], 'only what this installation cannot run')
  assert.deepEqual(left(['A', 'Đề nghị thật']), [], 'somebody works here')
})

test('samples whose process this installation does not have are told in one line', async () => {
  const fake: DemoFetch = async (url) => ({ status: 200, ok: true, json: async () => (url.includes('/token') ? { access_token: 't', expires_in: 300 } : url.endsWith('/processes') ? [{ id: 'p:1', key: 'p' }] : {}) })
  const lines: string[] = []
  const scenarios: DemoScenario[] = ['A', 'B'].map((title) => ({ owner: 'a', process: 'x', values: { title }, steps: [], end: 'cho-duyet', needs: 'node-red' }))
  assert.deepEqual(await seed({ base: 'http://x', password: 'pw', scenarios, log: (l) => lines.push(String(l)), fetch: fake, pollMs: 0 }), { done: 0, skipped: 2, failed: 0 })
  assert.deepEqual(lines.filter((l) => !l.startsWith('Seed')), ['2 đề nghị mẫu cần quy trình của phần Node-RED, không có trong bản này nên không nạp. Đây không phải lỗi.'])
})

test('seed replays submit and one decision through the API', async () => {
  const calls: string[] = []
  const fake: DemoFetch = async (url, init = {}) => {
    calls.push(`${init.method ?? 'GET'} ${new URL(url).pathname}`)
    const json = (body: unknown) => ({ status: 200, ok: true, json: async () => body })
    if (url.includes('/token')) return json({ access_token: 't', expires_in: 300 })
    if (url.endsWith('/api/processes')) return json([{ id: 'p:1:1', key: 'p' }])
    if (url.endsWith('/api/requests')) return json({ process_instance_id: 'pi1' })
    if (url.endsWith('/api/tasks') && !init.method) return json([{ id: 'k1', title: 'A' }])
    return json({})
  }
  const scenarios: DemoScenario[] = [{ owner: 'a', process: 'p', values: { title: 'A' }, steps: [{ by: 'b', decision: 'duyet', comment: 'ok' }], end: 'da-duyet' }]
  const r = await seed({ base: 'http://x', password: 'pw', scenarios, log: () => {}, fetch: fake, pollMs: 0 })
  assert.equal(r.done, 1)
  assert.ok(calls.includes('POST /api/requests'))
  assert.ok(calls.includes('POST /api/tasks/k1'))
})

test('every owner uploads their own copy of the sample file: the server refuses somebody else\'s', async () => {
  const sent: string[] = []
  const user = (init: RequestInit) => String((init.headers as Record<string, string>).Authorization).replace('Bearer ', '')
  const fake: DemoFetch = async (url, init = {}) => {
    const json = (body: unknown, ok = true) => ({ status: ok ? 200 : 400, ok, json: async () => body })
    if (url.includes('/token')) return json({ access_token: (init.body as URLSearchParams).get('username'), expires_in: 300 })
    if (url.endsWith('/api/processes')) return json([{ id: 'p:1:1', key: 'p' }])
    if (url.endsWith('/api/files')) { sent.push('file ' + user(init)); return json({ key: user(init) + '/de-cuong.pdf' }) }
    const { values } = JSON.parse(init.body as string)
    return json({}, values.attachment === user(init) + '/de-cuong.pdf')
  }
  const scenarios: DemoScenario[] = [['a', 'A'], ['b', 'B'], ['a', 'C']].map(([owner, title]) => ({ owner, process: 'p', values: { title }, steps: [], end: 'cho-duyet', attachment: 'de-cuong' }))
  assert.deepEqual(await seed({ base: 'http://x', password: 'pw', scenarios, log: () => {}, fetch: fake, pdf: 'x', pollMs: 0 }), { done: 3, skipped: 0, failed: 0 })
  assert.deepEqual(sent, ['file a', 'file b'])
})

test('seed skips every scenario quickly when no process is ever deployed', async () => {
  const fake: DemoFetch = async (url) => ({ status: 200, ok: true,
    json: async () => (url.includes('/token') ? { access_token: 't', expires_in: 300 } : []) })
  const scenarios: DemoScenario[] = ['A', 'B', 'C'].map((title) => ({ owner: 'a', process: 'p', values: { title }, steps: [], end: 'cho-duyet' }))
  const t0 = Date.now()
  const r = await seed({ base: 'http://x', password: 'pw', scenarios, log: () => {}, fetch: fake, pollMs: 0, waitMs: 50 })
  assert.deepEqual(r, { done: 0, skipped: 3, failed: 3 })
  assert.ok(Date.now() - t0 < 2000)
})
