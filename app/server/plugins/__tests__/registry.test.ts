// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import type { GwOptions } from '../../infra/platform.ts'
import { listPlugins, markRemoved, setDisabled, setSource, enabledPlugins, savePlugin, logRun, setEnabled, getPlugin, recentRuns } from '../registry.ts'

const fake = (answers: Record<string, unknown> = {}) => {
  const calls: Array<{ path: string; method?: string; body?: Record<string, unknown> }> = []
  const gw = async (_t: string, path: string, opts: GwOptions = {}) => { calls.push({ path, ...opts as { method?: string; body?: Record<string, unknown> } }); return answers[path.split('?')[0]] ?? [] }
  return { db: { gw, bffToken: async () => 'svc' }, calls }
}
const m = (id: string, version: string) => ({ id, version, title: id })

test('enabledPlugins maps topic to manifest, enabled rows only', async () => {
  const { db, calls } = fake({ '/data/plugin': [{ id: 'a', manifest: m('a', '2.1.0'), enabled: true }] })
  const map = await enabledPlugins(db)
  assert.deepEqual([...map.keys()], ['plugin.a.v2'])
  assert.match(calls[0].path, /enabled=eq\.true/)
})

test('savePlugin upserts by id and stamps the user', async () => {
  const { db, calls } = fake({ '/data/plugin': [{ id: 'a' }] })
  await savePlugin(db, { manifest: m('a', '1.0.0'), enabled: true, user: 'admin1' })
  assert.match(calls[0].path, /on_conflict=id/)
  assert.equal(calls[0].body!.installed_by, 'admin1')
  assert.equal(calls[0].body!.version, '1.0.0')
})

test('logRun never throws', async () => {
  const db = { gw: async () => { throw new Error('down') }, bffToken: async () => 'svc' }
  let logged = 0
  await logRun(db, { plugin_id: 'a', version: '1.0.0', job_id: 'j', outcome: 'done', log: { error: () => logged++ } })
  assert.equal(logged, 1)
  await logRun(db, { plugin_id: 'a', version: '1.0.0', job_id: 'j', outcome: 'done' })
})

test('getPlugin, setEnabled and recentRuns encode the id', async () => {
  const { db, calls } = fake({ '/data/plugin': [{ id: 'a' }] })
  assert.equal((await getPlugin(db, 'a'))!.id, 'a')
  assert.equal(await setEnabled(fake().db, 'zz', false), null)
  await setEnabled(db, 'a b', false)
  assert.equal(calls[1].path, '/data/plugin?id=eq.a%20b')
  assert.equal(calls[1].method, 'PATCH')
  assert.equal(calls[1].body!.enabled, false)
  await recentRuns(db, 'a', 5)
  assert.match(calls[2].path, /plugin_id=eq\.a&order=at\.desc&limit=5$/)
})

test('listPlugins hides removed rows unless asked', async () => {
  const { db, calls } = fake()
  await listPlugins(db); await listPlugins(db, { includeRemoved: true })
  assert.match(calls[0].path, /removed_at=is\.null/)
  assert.doesNotMatch(calls[1].path, /removed_at/)
})

test('markRemoved, setDisabled and setSource patch one row', async () => {
  const { db, calls } = fake({ '/data/plugin': [{ id: 'a' }] })
  await markRemoved(db, 'a'); await setDisabled(db, 'a', 'Bị thu hồi: x'); await setSource(db, 'a', { kind: 'catalog' })
  assert.ok(calls.every((c) => c.method === 'PATCH' && c.path.endsWith('id=eq.a')))
  assert.ok(calls[0].body!.removed_at && calls[0].body!.enabled === false)
  assert.deepEqual([calls[1].body!.enabled, calls[1].body!.disabled_reason], [false, 'Bị thu hồi: x'])
  assert.deepEqual(calls[2].body!.source, { kind: 'catalog' })
})
