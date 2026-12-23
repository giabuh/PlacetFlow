// SPDX-License-Identifier: Apache-2.0
// A sync sends the whole projected graph in one call; a failure is recorded where the panel can say so; runs never overlap; a
// burst of changes after start makes one run, and before start none.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createSync } from '../sync.ts'
import { noRules } from '../../../test/support/shown.ts'
import type { GwOptions } from '../../infra/platform.ts'
import type { EkgSyncResult, GwFn, SourcesData } from '../types.ts'

const ROWS: SourcesData = { units: [], staff: [], budgets: [], history: [], registry: [], records: {}, sources: [], roles: [], users: [], processes: [],
  instances: [], openTasks: [], documents: [], revoked: [] }
const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

type HarnessOver = {
  refuse?: boolean
  warn?: (o: unknown, m?: string) => void
  read?: () => Promise<SourcesData>
  reconcile?: (svc: string, rows: SourcesData, at: string) => Promise<void>
  verify?: (svc: string) => Promise<unknown>
}

function harness(over: HarnessOver = {}) {
  const posts: Array<{ path: string; body?: unknown }> = []
  const gw: GwFn = async (_token, path, opts?: GwOptions) => {
    posts.push({ path, body: opts?.body })
    if (path === '/data/rpc/ekg_sync') {
      if (over.refuse) throw Object.assign(new Error('Nền tảng từ chối yêu cầu'), { detail: 'POST /data/rpc/ekg_sync -> 400 bad edge' })
      return { nodes: 1, edges: 0, inserted: 1, closed: 0, version: 1, at: (opts!.body as { p: { at: string } }).p.at }
    }
    if (path === '/data/rpc/ekg_sync_error') return null
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const sync = createSync({ gw, shown: noRules, bffToken: async () => 'service', idp: async () => ({ status: 200, body: [] }), log: { warn: over.warn ?? (() => {}) },
    orgName: 'CÔNG TY MẪU', read: over.read ?? (async () => ROWS), debounceMs: 5, everyMs: 60_000, reconcile: over.reconcile, verify: over.verify })
  return { sync, posts }
}

test('a run sends the whole projected graph with its time in one call', async () => {
  const { sync, posts } = harness()
  assert.equal((await sync.run()).inserted, 1)
  assert.equal(posts.length, 1)
  const { p } = posts[0].body as { p: { at: string; nodes: unknown[]; edges: unknown[]; grants: unknown[] } }
  assert.ok(!Number.isNaN(Date.parse(p.at)))
  assert.deepEqual(p.nodes, [{ key: 'Organization:org', kind: 'Organization', label: 'CÔNG TY MẪU', scope: 'org', props: {}, source: { kind: 'derived' } }])
  assert.deepEqual([p.edges, p.grants], [[], []])
})

test('a refused sync records its error and still fails; touch never throws', async () => {
  const { sync, posts } = harness({ refuse: true })
  await assert.rejects(sync.run(), /từ chối/)
  assert.deepEqual(posts.at(-1), { path: '/data/rpc/ekg_sync_error', body: { p: { error: 'POST /data/rpc/ekg_sync -> 400 bad edge' } } })
  assert.doesNotThrow(() => sync.touch())
})

test('runs never overlap: a second run waits for the first', async () => {
  let active = 0
  let most = 0
  const read = async () => { active++; most = Math.max(most, active); await wait(10); active--; return ROWS }
  const { sync, posts } = harness({ read })
  await Promise.all([sync.run(), sync.run(), sync.run()])
  assert.equal(most, 1)
  assert.equal(posts.length, 3)
})

test('touch does nothing before start, then one run follows a burst of changes', async () => {
  let reads = 0
  const { sync } = harness({ read: async () => { reads++; return ROWS } })
  sync.touch()
  await wait(20)
  assert.equal(reads, 0)
  sync.start()
  await wait(20)
  assert.equal(reads, 1, 'start runs once')
  sync.touch()
  sync.touch()
  sync.touch()
  await wait(30)
  assert.equal(reads, 2)
})

test('after a written graph the proposals follow it; their failure never fails the sync; a refused graph reconciles nothing', async () => {
  const seen: Array<[string, SourcesData, string]> = []
  let readAt: string | null = null
  const read = async () => { await wait(5); readAt = new Date().toISOString(); return ROWS }
  await harness({ read, reconcile: async (svc, rows, at) => { seen.push([svc, rows, at]) } }).sync.run()
  assert.deepEqual(seen.map(([svc, rows]) => [svc, rows]), [['service', ROWS]])
  assert.ok(seen[0][2] < readAt!, 'with the time taken before the read, so a decision during the read is not reopened')
  const warned: Array<string | undefined> = []
  const failing = harness({ reconcile: async () => { throw new Error('flowable down') }, warn: (_o, m) => warned.push(m) })
  assert.equal((await failing.sync.run()).inserted, 1)
  assert.deepEqual(warned, ['ekg reconcile failed'])
  const none: number[] = []
  await assert.rejects(harness({ refuse: true, reconcile: async () => { none.push(1) } }).sync.run())
  assert.deepEqual(none, [])
})

test('the live event fires right after the graph is written, before reconcile and index', async () => {
  const order: string[] = []
  const gw: GwFn = async (_t, path) => { order.push(path); return { inserted: 1 } }
  await createSync({ gw, shown: noRules, bffToken: async () => 'service', idp: async () => ({}) as { status: number; body: unknown }, log: { warn() {} }, read: async () => ROWS,
    reconcile: async () => { order.push('reconcile') }, index: async () => { order.push('index') }, onSynced: () => { order.push('live') } }).run()
  assert.deepEqual(order, ['/data/rpc/ekg_sync', 'live', 'reconcile', 'index'])
})

test('the index hook gets the service token after sync and reconcile; its failure leaves the result and writes one warning', async () => {
  const order: string[] = []
  const base = { reconcile: async () => { order.push('reconcile') } }
  const gw: GwFn = async (_t, path) => { order.push(path); return { inserted: 1 } }
  const mk = (index: (svc: string) => Promise<void>, warn: (o: unknown, m?: string) => void) => createSync({ gw, shown: noRules, bffToken: async () => 'service', idp: async () => ({}) as { status: number; body: unknown }, log: { warn }, read: async () => ROWS,
    reconcile: base.reconcile, index })
  const seen: string[] = []
  await mk(async (svc) => { seen.push(svc); order.push('index') }, () => {}).run()
  assert.deepEqual(seen, ['service'])
  assert.deepEqual(order, ['/data/rpc/ekg_sync', 'reconcile', 'index'])
  const warned: Array<string | undefined> = []
  assert.equal((await mk(async () => { throw new Error('ollama down') }, (_o, m) => warned.push(m)).run()).inserted, 1)
  assert.deepEqual(warned, ['ekg index failed'])
})

test('onSynced hears the written counts after a good sync; its failure never fails the sync', async () => {
  const seen: EkgSyncResult[] = []
  const gw: GwFn = async (_t, path, opts) => (path === '/data/rpc/ekg_sync' ? { inserted: 2, closed: 0, version: 3 } : null)
  const mk = (onSynced: (w: EkgSyncResult) => void) => createSync({ gw, shown: noRules, bffToken: async () => 'service', idp: async () => ({}) as { status: number; body: unknown }, log: { warn: () => {} }, read: async () => ROWS, onSynced })
  assert.equal((await mk((w) => seen.push(w)).run()).version, 3)
  assert.deepEqual(seen, [{ inserted: 2, closed: 0, version: 3 }])
  assert.equal((await mk(() => { throw new Error('boom') }).run()).version, 3)
})

test('after a written graph the tickets are checked against the sources; a failing check never fails the sync', async () => {
  const seen: string[] = []
  const warned: Array<string | undefined> = []
  const ok = harness({ verify: async (svc) => { seen.push(svc); return 1 } })
  await ok.sync.run()
  assert.deepEqual(seen, ['service'])
  const bad = harness({ verify: async () => { throw new Error('gateway down') }, warn: (_o, m) => warned.push(m) })
  assert.equal((await bad.sync.run()).inserted, 1)
  assert.deepEqual(warned, ['phieu verify failed'])
  const refused = harness({ refuse: true, verify: async () => { seen.push('again') } })
  await assert.rejects(refused.sync.run())
  assert.deepEqual(seen, ['service'], 'a refused graph checks nothing')
})
