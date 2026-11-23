// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { enabledPlugins, savePlugin, logRun, setEnabled, getPlugin, recentRuns } from '../registry.js'

const fake = (answers = {}) => {
  const calls = []
  const gw = async (_t, path, opts = {}) => { calls.push({ path, ...opts }); return answers[path.split('?')[0]] ?? [] }
  return { db: { gw, bffToken: async () => 'svc' }, calls }
}
const m = (id, version) => ({ id, version, title: id })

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
  assert.equal(calls[0].body.installed_by, 'admin1')
  assert.equal(calls[0].body.version, '1.0.0')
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
  assert.equal((await getPlugin(db, 'a')).id, 'a')
  assert.equal(await setEnabled(fake().db, 'zz', false), null)
  await setEnabled(db, 'a b', false)
  assert.equal(calls[1].path, '/data/plugin?id=eq.a%20b')
  assert.equal(calls[1].method, 'PATCH')
  assert.equal(calls[1].body.enabled, false)
  await recentRuns(db, 'a', 5)
  assert.match(calls[2].path, /plugin_id=eq\.a&order=at\.desc&limit=5$/)
})
