// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { buildIndex, signedCatalog, bundleOf } from '../src/worker/catalog.js'
import { loadKey } from '../src/worker/sign.js'
import { fakeD1 } from './fake-d1.js'
import * as q from '../src/worker/db.js'
import { parseIndex } from '../../app/server/plugins/catalog-index.js'
import { parseTrustedKeys, verifyIndex } from '../../app/server/plugins/signing.js'

const mst = readFileSync(new URL('../../catalog/plugins/mst-check/1.0.0/plugin.json', import.meta.url), 'utf8')
const sha = (t) => createHash('sha256').update(t, 'utf8').digest('hex')
const row = (over = {}) => ({ slug: 'mst-check', version: '1.0.0', content: mst, sha256: sha(mst), decided_at: '2026-11-25T01:00:00.000Z', status: 'approved', reason: null, ...over })
async function env() {
  const pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' })
  const key = await loadKey(pem)
  return { HUB_SIGNING_KEY: pem, HUB_KEY_ID: key.keyId, HUB_NAME: 'Kho cộng đồng PlacetFlow', key }
}

test('buildIndex output passes the core parseIndex with trust cong-dong and relative manifest paths', () => {
  const { text, problems } = buildIndex({ rows: [row()], name: 'Kho', prevGeneratedAt: null, now: Date.parse('2026-11-25T02:00:00Z') })
  assert.deepEqual(problems, [])
  const { index, problems: core } = parseIndex(Buffer.from(text, 'utf8'))
  assert.deepEqual(core, [])
  assert.equal(index.plugins[0].trust, 'cong-dong')
  assert.equal(index.plugins[0].manifest, 'plugins/mst-check/1.0.0/plugin.json')
  assert.equal(index.plugins[0].sha256, sha(mst))
  assert.equal(index.expires, '2027-11-25T02:00:00.000Z')
})

test('generatedAt always moves forward, even with a clock behind the stored copy', () => {
  const { generatedAt } = buildIndex({ rows: [], name: 'Kho', prevGeneratedAt: '2026-11-25T02:00:00.000Z', now: Date.parse('2026-11-25T01:00:00Z') })
  assert.equal(generatedAt, '2026-11-25T02:00:01.000Z')
})

test('revoked versions are grouped by id with the latest reason and left out of plugins', () => {
  const { text } = buildIndex({ rows: [row({ status: 'revoked', reason: 'Lộ khoá bí mật' }), row({ version: '1.0.1', status: 'revoked', reason: 'Lộ khoá bí mật' })], name: 'Kho', prevGeneratedAt: null, now: Date.parse('2026-11-25T02:00:00Z') })
  const index = JSON.parse(text)
  assert.equal(index.plugins.length, 0)
  assert.deepEqual(index.revoked.map((r) => [r.id, r.versions]), [['mst-check', ['1.0.0', '1.0.1']]])
})

test('more than 500 plugins is refused', () => {
  const rows = Array.from({ length: 501 }, (_, i) => row({ slug: `p${i}` }))
  assert.match(buildIndex({ rows, name: 'Kho', prevGeneratedAt: null, now: Date.now() }).problems[0], /500/)
})

test('signedCatalog stores a pair the core verifies, and refuses a mismatched HUB_KEY_ID', async () => {
  const e = await env(); const db = fakeD1()
  const { statement, text, sig } = await signedCatalog(db, e, { extraRows: [row()] })
  await db.batch([statement])
  const stored = await q.readCatalog(db)
  assert.equal(stored.index_text, text)
  verifyIndex(Buffer.from(stored.index_text, 'utf8'), stored.sig, parseTrustedKeys(`${e.key.keyId}:${e.key.publicKey}`))
  await assert.rejects(signedCatalog(db, { ...e, HUB_KEY_ID: '0000000000000000' }), /HUB_KEY_ID/)
})

test('bundleOf gives the core offline bundle shape with every manifest and matching sha256', async () => {
  const e = await env(); const db = fakeD1()
  await q.upsertUser(db, { id: 1, login: 'a' })
  const id = crypto.randomUUID()
  await q.insertEntry(db, { id, kind: 'plugin', slug: 'mst-check', version: '1.0.0', title: 't', tags: ['khac'], search: 't', content: mst, sha256: sha(mst), uploader_id: 1 })
  const { statement } = await signedCatalog(db, e, { extraRows: [row()] })
  await db.batch([...q.decideStatements(db, { id, status: 'approved', actorId: 1, at: '2026-11-25T01:00:00.000Z', action: 'approve' }), statement])
  const b = await bundleOf(db)
  assert.deepEqual(Object.keys(b).sort(), ['index', 'manifests', 'signature'])
  const idx = JSON.parse(b.index)
  for (const p of idx.plugins) assert.equal(sha(b.manifests[p.manifest]), p.sha256)
  assert.ok(Buffer.byteLength(JSON.stringify(b)) <= 4 * 1024 * 1024)
})
