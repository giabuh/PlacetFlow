// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { checkResult, inputsFor, resultVariables } from '../broker.ts'
import type { PluginAcquireResponse, PluginDecl, PluginManifest, PluginRow, PluginRunRow } from '../types.ts'

const GOOD = JSON.parse(readFileSync(new URL('./fixtures/mst-check.json', import.meta.url), 'utf8')) as Extract<PluginManifest, { schema: 1 }>
const OTHER: PluginManifest = { ...GOOD, id: 'other', title: 'Khác' }
const row = (manifest: PluginManifest = GOOD, enabled = true): PluginRow => ({ id: manifest.id, version: manifest.version, manifest, enabled })
const DECL: PluginDecl = { task: 'plugin1', plugin: 'mst-check', major: 1, config: { allowBranch: 'yes', secretCfg: 'x' }, inputs: { taxCode: 'mst', hidden: 'soTien' } }
const VARS = [{ name: 'initiator', value: 'a.nguyen' }, { name: 'soTien', value: 5000 }, { name: 'mst', value: '0300588569' }]
type FakeJob = { id: string; processInstanceId: string; processDefinitionId: string; elementId: string; retries: number; lockOwner?: string }
const JOB: FakeJob = { id: 'job1', processInstanceId: 'pi-1', processDefinitionId: 'def:1:1', elementId: 'plugin1', retries: 3 }

type HarnessOpts = {
  plugins?: PluginRow[]
  pluginId?: string
  jobs?: FakeJob[]
  locked?: FakeJob[]
  declOf?: (svc: string, defId: string, elId: string) => Promise<PluginDecl | null>
  failLog?: boolean
  flowableError?: boolean
  lookupError?: boolean
  varsError?: boolean
}

async function harness(t: TestContext, { plugins = [row()], pluginId = 'mst-check', jobs = [JOB], locked: preLocked = [], declOf, failLog, flowableError, lookupError, varsError }: HarnessOpts = {}) {
  const table = new Map(plugins.map((r) => [r.id, r]))
  const calls: Array<{ path: string; body: Record<string, unknown> | undefined }> = []
  const runs: PluginRunRow[] = []
  const queue = [...jobs]
  // what Flowable holds: jobs locked by a worker, readable by id
  const locked = new Map(preLocked.map((j) => [j.id, j]))
  const gw = async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
    calls.push({ path, body: opts.body as Record<string, unknown> | undefined })
    if (path.startsWith('/data/plugin_run')) { if (failLog) throw new Error('db down'); runs.push(opts.body as PluginRunRow); return null as T }
    if (path.startsWith('/data/plugin?id=eq.')) { const r = table.get(decodeURIComponent(path.split('eq.')[1])); return r ? [r] as T : [] as T }
    if (path === '/workflow-jobs/acquire/jobs') return queue.splice(0, 1).map((j) => (locked.set(j.id, { ...j, lockOwner: (opts.body as { workerId: string }).workerId }), j)) as T
    if (path.startsWith('/workflow-jobs/jobs/') && lookupError) throw new HttpError(502, 'flowable down')
    if (path.startsWith('/workflow-jobs/jobs/')) { const j = locked.get(path.split('/').pop()!); if (!j) throw new HttpError(404, 'x'); return j as T }
    if (path.startsWith('/workflow/runtime/process-instances/')) { if (varsError) throw new Error('vars down'); return VARS as T }
    if (/\/workflow-jobs\/acquire\/jobs\/[^/]+\/(complete|fail)$/.test(path)) { if (flowableError) throw Object.assign(new Error('flowable'), { status: 502 }); locked.delete(path.split('/').at(-2)!); return null as T }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'svc', verifyUser: async () => { throw new HttpError(403, 'Tài khoản người dùng') },
    verifyPlugin: async (h) => { if (h !== 'Bearer t') throw new HttpError(403, 'Chỉ tiện ích mới được gọi API này'); return { pluginId, clientId: `plugin-${pluginId}`, token: 'x' } },
    declOf: declOf ?? (async () => DECL) })
  t.after(() => app.close())
  const post = (url: string, payload?: string | object | Buffer, headers: Record<string, string> = { authorization: 'Bearer t' }) => app.inject({ method: 'POST', url, headers, payload })
  const flowable = () => calls.filter((c) => c.path.startsWith('/workflow-jobs') || c.path.startsWith('/workflow/'))
  return { post, calls, runs, flowable, app, table }
}
const OK = { port: 'valid', writes: { normalized: '0300588569' } }

test('a disabled, unknown or empty plugin id is refused and Flowable is never called', async (t) => {
  for (const [plugins, pluginId] of [[[row(GOOD, false)], 'mst-check'], [[], 'mst-check'], [[row()], '']] as [PluginRow[], string][]) {
    const { post, flowable } = await harness(t, { plugins, pluginId })
    for (const url of ['/api/plugin/jobs/acquire', '/api/plugin/jobs/j/complete', '/api/plugin/jobs/j/fail']) assert.equal((await post(url, OK)).statusCode, 403)
    assert.deepEqual(flowable(), [])
  }
})

test('a user token is refused on the broker', async (t) => {
  const { post, flowable } = await harness(t)
  assert.equal((await post('/api/plugin/jobs/acquire', {}, { authorization: 'Bearer user' })).statusCode, 403)
  assert.deepEqual(flowable(), [])
})

test('acquire asks for the plugin topic only and returns just the bound inputs and declared config', async (t) => {
  const { post, calls } = await harness(t)
  const res = await post('/api/plugin/jobs/acquire', {})
  assert.equal(res.statusCode, 200)
  assert.deepEqual(calls.find((c) => c.path === '/workflow-jobs/acquire/jobs')!.body, { topic: 'plugin.mst-check.v1', workerId: 'plugin-mst-check', lockDuration: 'PT5M', numberOfTasks: 1 })
  // soTien is bound by the declaration but not declared in reads, secretCfg is not declared in config: neither leaves the BFF.
  assert.deepEqual(res.json(), { jobs: [{ jobId: 'job1', config: { allowBranch: 'yes' }, inputs: { taxCode: '0300588569' } }] })
  const text = res.body
  for (const leak of ['initiator', 'a.nguyen', '5000', 'pi-1', 'processInstanceId']) assert.ok(!text.includes(leak), leak)
})

test('no job gives an empty list', async (t) => {
  const { post } = await harness(t, { jobs: [] })
  assert.deepEqual((await post('/api/plugin/jobs/acquire', {})).json(), { jobs: [] })
})

test('a declaration that does not match the plugin fails the job and hands out nothing', async (t) => {
  const { post, calls, runs } = await harness(t, { declOf: async () => ({ ...DECL, plugin: 'other' }) })
  assert.deepEqual((await post('/api/plugin/jobs/acquire', {})).json(), { jobs: [] })
  const f = calls.find((c) => c.path.endsWith('/job1/fail'))!
  assert.equal(f.body!.retries, 2)
  assert.equal(runs[0].outcome, 'failed')
})

test('complete: Flowable gets the typed result variables, a done run is logged', async (t) => {
  const { post, calls, runs } = await harness(t)
  await post('/api/plugin/jobs/acquire', {})
  const res = await post('/api/plugin/jobs/job1/complete', OK)
  assert.equal(res.statusCode, 200)
  assert.deepEqual(res.json(), { ok: true })
  assert.deepEqual(calls.find((c) => c.path === '/workflow-jobs/acquire/jobs/job1/complete')!.body, { workerId: 'plugin-mst-check', variables: [
    { name: 'pl_plugin1_port', type: 'string', value: 'valid' }, { name: 'pl_plugin1_normalized', type: 'string', value: '0300588569' }] })
  assert.equal(runs.length, 1)
  assert.deepEqual({ o: runs[0].outcome, p: runs[0].port, i: runs[0].inputs, id: runs[0].plugin_id }, { o: 'done', p: 'valid', i: { taxCode: '0300588569' }, id: 'mst-check' })
  // the job is finished: it cannot be completed twice
  assert.equal((await post('/api/plugin/jobs/job1/complete', OK)).statusCode, 404)
})

test('a 5xx on the job lookup is passed on and neither completes nor fails the job', async (t) => {
  const { post, calls } = await harness(t, { jobs: [], locked: [{ ...JOB, lockOwner: 'plugin-mst-check' }], lookupError: true })
  assert.equal((await post('/api/plugin/jobs/job1/complete', OK)).statusCode, 502)
  assert.equal((await post('/api/plugin/jobs/job1/fail', { message: 'x' })).statusCode, 502)
  assert.ok(!calls.some((c) => /\/(complete|fail)$/.test(c.path)))
})

test('a failed variable read for the run log still completes the job, logged with empty inputs', async (t) => {
  const { post, runs } = await harness(t, { jobs: [], locked: [{ ...JOB, lockOwner: 'plugin-mst-check' }], varsError: true })
  assert.equal((await post('/api/plugin/jobs/job1/complete', OK)).statusCode, 200)
  assert.deepEqual(runs.map((r) => [r.outcome, r.inputs]), [['done', {}]])
})

test('a failing run log does not change the 200', async (t) => {
  const { post } = await harness(t, { failLog: true })
  await post('/api/plugin/jobs/acquire', {})
  assert.equal((await post('/api/plugin/jobs/job1/complete', OK)).statusCode, 200)
})

test('an invalid result is 400, fails the job with the reason and logs rejected', async (t) => {
  const bad = [
    { port: 'nope', writes: { normalized: 'x' } },
    { port: 'valid', writes: { normalized: 'x', extra: 'y' } },
    { port: 'valid', writes: { normalized: 'x'.repeat(2001) } },
    { port: 'valid', writes: { normalized: 'x', port: 'invalid' } },
    { port: 'valid', writes: { normalized: 5 } },
    { port: 'valid', writes: {} },
    { port: 'valid', writes: { normalized: 'x' }, extra: 1 },
    { port: 'valid' },
    [],
  ]
  for (const body of bad) {
    const { post, calls, runs } = await harness(t)
    await post('/api/plugin/jobs/acquire', {})
    const res = await post('/api/plugin/jobs/job1/complete', body)
    assert.equal(res.statusCode, 400, JSON.stringify(body))
    assert.ok(!calls.some((c) => c.path.endsWith('/job1/complete')))
    const f = calls.find((c) => c.path.endsWith('/job1/fail'))!
    assert.deepEqual({ w: f.body!.workerId, r: f.body!.retries, t: f.body!.retryTimeout, m: f.body!.errorMessage }, { w: 'plugin-mst-check', r: 2, t: 'PT1M', m: (res.json() as { message: string }).message })
    assert.equal(runs[0].outcome, 'rejected')
  }
})

test('long writes must be safe integers', () => {
  const m = { ports: [{ id: 'a' }], writes: [{ id: 'n', type: 'long' as const }] }
  assert.deepEqual(checkResult(m, { port: 'a', writes: { n: 5 } }), { port: 'a', writes: { n: 5 } })
  for (const n of [2 ** 53, 1.5, '5', null, NaN]) assert.throws(() => checkResult(m, { port: 'a', writes: { n } }), HttpError)
  assert.deepEqual(resultVariables('t', m, { port: 'a', writes: { n: 5 } }), [{ name: 'pl_t_port', type: 'string', value: 'a' }, { name: 'pl_t_n', type: 'long', value: 5 }])
})

test('inputsFor maps only the bound inputs, missing is null', () => {
  assert.deepEqual(inputsFor({ inputs: { a: 'x', b: 'gone' } }, { x: 1, y: 2 }), { a: 1, b: null })
})

test('plugin A can neither complete nor fail plugin B\'s job, nor a job nobody acquired', async (t) => {
  // one app, two plugins: B acquires, then A (same BFF) tries to touch the job
  let who = 'other'
  const table = new Map([[GOOD.id, row()], [OTHER.id, row(OTHER)]])
  const calls: string[] = []
  const gw = async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
    calls.push(path)
    if (path.startsWith('/data/plugin_run')) return null as T
    if (path.startsWith('/data/plugin?id=eq.')) return [table.get(decodeURIComponent(path.split('eq.')[1]))] as T
    if (path === '/workflow-jobs/acquire/jobs') return (opts.body as { topic: string }).topic === 'plugin.other.v1' ? [JOB] as T : [] as T
    if (path.startsWith('/workflow-jobs/jobs/')) return path.endsWith('/job1') ? { ...JOB, lockOwner: 'plugin-other' } as T : (() => { throw new HttpError(404, 'x') })()
    if (path.startsWith('/workflow/runtime/')) return VARS as T
    return null as T
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'svc', verifyUser: async () => ({}) as AuthUser, verifyPlugin: async () => ({ pluginId: who, clientId: `plugin-${who}`, token: 'x' }),
    declOf: async () => ({ ...DECL, plugin: 'other' }) })
  t.after(() => app.close())
  const post = (url: string, payload: Record<string, unknown>) => app.inject({ method: 'POST', url, headers: { authorization: 'Bearer t' }, payload })
  assert.equal((await post('/api/plugin/jobs/acquire', {})).json<PluginAcquireResponse>().jobs[0].jobId, 'job1')
  who = 'mst-check'
  calls.length = 0
  assert.equal((await post('/api/plugin/jobs/job1/complete', OK)).statusCode, 403)
  assert.equal((await post('/api/plugin/jobs/job1/fail', { message: 'x' })).statusCode, 403)
  assert.equal((await post('/api/plugin/jobs/never/complete', OK)).statusCode, 404)
  assert.ok(calls.includes('/workflow-jobs/jobs/job1'))
  assert.ok(!calls.some((p) => /\/(complete|fail)$/.test(p)))
})

test('a job locked by another worker is 403, an unknown job 404, and the lookup path is the job GET', async (t) => {
  const { post, calls } = await harness(t, { jobs: [], locked: [{ ...JOB, lockOwner: 'bff-1' }] })
  assert.equal((await post('/api/plugin/jobs/job1/complete', OK)).statusCode, 403)
  assert.equal((await post('/api/plugin/jobs/job1/fail', { message: 'x' })).statusCode, 403)
  assert.equal((await post('/api/plugin/jobs/nope/complete', OK)).statusCode, 404)
  assert.ok(calls.some((c) => c.path === '/workflow-jobs/jobs/job1') && calls.some((c) => c.path === '/workflow-jobs/jobs/nope'))
  assert.ok(!calls.some((c) => /\/(complete|fail)$/.test(c.path)))
})

test('a job acquired before a restart (no in-process state) can still be completed', async (t) => {
  const { post, calls } = await harness(t, { jobs: [], locked: [{ ...JOB, lockOwner: 'plugin-mst-check' }] })
  assert.equal((await post('/api/plugin/jobs/job1/complete', OK)).statusCode, 200)
  assert.ok(calls.some((c) => c.path === '/workflow-jobs/acquire/jobs/job1/complete'))
})

test('an upgraded major cannot finish a job acquired under the old topic', async (t) => {
  const h = await harness(t)
  await h.post('/api/plugin/jobs/acquire', {})
  h.table.set('mst-check', row({ ...GOOD, version: '2.0.0' }))
  assert.equal((await h.post('/api/plugin/jobs/job1/complete', OK)).statusCode, 403)
  assert.ok(!h.calls.some((c) => c.path.endsWith('/job1/complete')))
})

test('fail hands the job back with retries - 1 (min 0) and PT1M', async (t) => {
  for (const [retries, want] of [[3, 2], [0, 0]]) {
    const { post, calls, runs } = await harness(t, { jobs: [{ ...JOB, retries }] })
    await post('/api/plugin/jobs/acquire', {})
    assert.equal((await post('/api/plugin/jobs/job1/fail', { message: 'tra cứu lỗi' })).statusCode, 200)
    assert.deepEqual(calls.find((c) => c.path.endsWith('/job1/fail'))!.body, { workerId: 'plugin-mst-check', errorMessage: 'tra cứu lỗi', retries: want, retryTimeout: 'PT1M' })
    assert.equal(runs[0].outcome, 'failed')
  }
})

test('fail needs a message of at most 500 characters', async (t) => {
  const { post } = await harness(t)
  await post('/api/plugin/jobs/acquire', {})
  for (const body of [{}, { message: '' }, { message: 5 }, { message: 'x'.repeat(501) }, undefined]) assert.equal((await post('/api/plugin/jobs/job1/fail', body)).statusCode, 400)
})

test('a Flowable error is never reported as success, and the job stays held for a retry', async (t) => {
  const h = await harness(t, { flowableError: true })
  await h.post('/api/plugin/jobs/acquire', {})
  const res = await h.post('/api/plugin/jobs/job1/complete', OK)
  assert.ok(res.statusCode >= 500)
  assert.equal(h.runs.length, 0)
})

test('the request body limit holds', async (t) => {
  const { post } = await harness(t)
  await post('/api/plugin/jobs/acquire', {})
  assert.equal((await post('/api/plugin/jobs/job1/complete', { port: 'valid', writes: { normalized: 'x'.repeat(300 * 1024) } })).statusCode, 413)
})

test('a maximal valid result fits the body limit even with every Vietnamese letter escaped', async (t) => {
  const WIDE: typeof GOOD = { ...GOOD, writes: Array.from({ length: 20 }, (_, i) => ({ id: `w${i}`, label: `Kết quả ${i}`, type: 'string' })) }
  const { post } = await harness(t, { plugins: [row(WIDE)] })
  await post('/api/plugin/jobs/acquire', {})
  const writes = Object.fromEntries(WIDE.writes.map((w) => [w.id, 'ệ'.repeat(2000)]))
  // As Python's json.dumps sends it: every non-ASCII character as \uXXXX.
  const payload = JSON.stringify({ port: 'valid', writes }).replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`)
  assert.ok(payload.length > 128 * 1024)
  const res = await post('/api/plugin/jobs/job1/complete', payload, { authorization: 'Bearer t', 'content-type': 'application/json' })
  assert.equal(res.statusCode, 200)
})

const training: PluginManifest = JSON.parse(readFileSync(new URL('./fixtures/training-tools.json', import.meta.url), 'utf8'))
const codeJob = { ...DECL, plugin: training.id, version: training.version, operation: 'checkCode',
  config: { format: 'digits', price: 42 }, inputs: { code: 'mst', sessions: 'soTien' } }

test('schema 2 dispatches only the pinned operation and refuses another action’s result', async (t) => {
  const { post } = await harness(t, { plugins: [row(training)], pluginId: training.id, declOf: async () => codeJob })
  const response = await post('/api/plugin/jobs/acquire', {})
  assert.deepEqual(response.json(), { jobs: [{ jobId: 'job1', operation: 'checkCode', version: '1.0.0', config: { format: 'digits' }, inputs: { code: '0300588569' } }] })
  assert.equal((await post('/api/plugin/jobs/job1/complete', { port: 'done', writes: { fee: 42 } })).statusCode, 400)
})

test('a package update cannot silently redirect a pinned operation', async (t) => {
  const { post, runs } = await harness(t, { plugins: [row(training)], pluginId: training.id, declOf: async () => ({ ...codeJob, version: '1.0.1' }) })
  assert.deepEqual((await post('/api/plugin/jobs/acquire', {})).json(), { jobs: [] })
  assert.equal(runs[0].outcome, 'failed')
})

test('only a successful authenticated poll makes an installation ready, invalidated by reinstallation or timeout',async t => {
  const {readiness} = await import('../readiness.ts')
  const {app,post,flowable} = await harness(t,{jobs:[]})
  const poll = (version:string) => post('/api/plugin/jobs/acquire',{}, {authorization:'Bearer t','x-placetflow-version':version})
  assert.equal((await poll('3.4.5')).statusCode,409)
  assert.deepEqual(flowable(),[])
  assert.equal(readiness(app,row()),'offline')
  await post('/api/plugin/jobs/acquire',{})
  assert.equal(readiness(app,row()),'unverified')
  assert.equal((await poll(GOOD.version)).statusCode,200)
  assert.equal(readiness(app,row()),'ready')
  assert.equal(readiness({},row()),'offline')
  assert.equal(readiness(app,{...row(),updated_at:'new'}),'offline')
  assert.equal(readiness(app,row(),Date.now()+90_001),'offline')
})
