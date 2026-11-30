// SPDX-License-Identifier: Apache-2.0
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { buildIndex, signedCatalog, publishWith, bundleOf } from '../src/worker/catalog.ts'
import { loadKey } from '../src/worker/sign.ts'
import { fakeD1 } from './fake-d1.ts'
import * as q from '../src/worker/db.ts'
import type { ApprovedPluginRow, CatalogEnv, EntryStatus, ReviewAction, SigningKey } from '../src/worker/types.ts'
import { parseIndex } from '../../app/server/plugins/catalog-index.ts'
import { parseTrustedKeys, verifyIndex } from '../../app/server/plugins/signing.ts'
import type { CatalogIndex } from '../../app/server/plugins/types.ts'

const mst = readFileSync(new URL('../../catalog/plugins/mst-check/1.0.0/plugin.json', import.meta.url), 'utf8')
const sha = (t: string) => createHash('sha256').update(t, 'utf8').digest('hex')
const row = (over: Partial<ApprovedPluginRow> = {}): ApprovedPluginRow => ({ slug: 'mst-check', version: '1.0.0', content: mst, sha256: sha(mst), decided_at: '2026-11-25T01:00:00.000Z', status: 'approved', reason: null, ...over })
async function env(): Promise<CatalogEnv & { key: SigningKey }> {
  const pem = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }) as string
  const key = await loadKey(pem)
  return { HUB_SIGNING_KEY: pem, HUB_KEY_ID: key.keyId, HUB_NAME: 'Kho cộng đồng PlacetFlow', key }
}

test('buildIndex output passes the core parseIndex with trust cong-dong and relative manifest paths', () => {
  const { text, problems } = buildIndex({ rows: [row()], name: 'Kho', prevGeneratedAt: null, now: Date.parse('2026-11-25T02:00:00Z') })
  assert.deepEqual(problems, [])
  const { index, problems: core } = parseIndex(Buffer.from(text, 'utf8'))
  assert.deepEqual(core, [])
  assert.equal(index!.plugins[0].trust, 'cong-dong')
  assert.equal(index!.plugins[0].manifest, 'plugins/mst-check/1.0.0/plugin.json')
  assert.equal(index!.plugins[0].sha256, sha(mst))
  assert.equal(index!.expires, '2027-11-25T02:00:00.000Z')
})

test('generatedAt always moves forward, even with a clock behind the stored copy', () => {
  const { generatedAt } = buildIndex({ rows: [], name: 'Kho', prevGeneratedAt: '2026-11-25T02:00:00.000Z', now: Date.parse('2026-11-25T01:00:00Z') })
  assert.equal(generatedAt, '2026-11-25T02:00:01.000Z')
})

test('revoked versions are grouped by id with the latest reason and left out of plugins', () => {
  const { text } = buildIndex({ rows: [row({ status: 'revoked', reason: 'Lộ khoá bí mật' }), row({ version: '1.0.1', status: 'revoked', reason: 'Lộ khoá bí mật' })], name: 'Kho', prevGeneratedAt: null, now: Date.parse('2026-11-25T02:00:00Z') })
  const index = JSON.parse(text) as CatalogIndex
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
  assert.equal(stored!.index_text, text)
  verifyIndex(Buffer.from(stored!.index_text, 'utf8'), stored!.sig, parseTrustedKeys(`${e.key.keyId}:${e.key.publicKey}`))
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
  assert.deepEqual(Object.keys(b!).sort(), ['index', 'manifests', 'signature'])
  const idx = JSON.parse(b!.index) as CatalogIndex
  for (const p of idx.plugins) assert.equal(sha(b!.manifests[p.manifest]!), p.sha256)
  assert.ok(Buffer.byteLength(JSON.stringify(b)) <= 4 * 1024 * 1024)
})

test('a 400-char revoke reason is cut to 300 and the core still accepts the index', () => {
  const { text, problems } = buildIndex({ rows: [row({ status: 'revoked', reason: 'x'.repeat(400) })], name: 'Kho', prevGeneratedAt: null, now: Date.parse('2026-11-25T02:00:00Z') })
  assert.deepEqual(problems, [])
  assert.deepEqual(parseIndex(Buffer.from(text, 'utf8')).problems, [])
  assert.equal((JSON.parse(text) as CatalogIndex).revoked[0].reason.length, 300)
})

test('a revoked slug takes its reason from the latest decision', () => {
  const rows = [row({ status: 'revoked', reason: 'cũ', decided_at: '2026-11-25T01:00:00.000Z' }), row({ version: '1.0.1', status: 'revoked', reason: 'mới', decided_at: '2026-11-25T01:30:00.000Z' }), row({ version: '1.0.2', status: 'revoked', reason: 'cũ hơn', decided_at: '2026-11-25T00:30:00.000Z' })]
  const r = (JSON.parse(buildIndex({ rows, name: 'Kho', prevGeneratedAt: null, now: Date.parse('2026-11-25T02:00:00Z') }).text) as CatalogIndex).revoked[0]
  assert.equal(r.reason, 'mới')
  assert.equal(r.at, '2026-11-25T01:30:00.000Z')
})

test('an extra revoked row replaces the stored approved row of the same slug@version', async () => {
  const e = await env(); const db = fakeD1()
  await q.upsertUser(db, { id: 1, login: 'a' })
  const id = crypto.randomUUID()
  await q.insertEntry(db, { id, kind: 'plugin', slug: 'mst-check', version: '1.0.0', title: 't', tags: ['khac'], search: 't', content: mst, sha256: sha(mst), uploader_id: 1 })
  await db.batch(q.decideStatements(db, { id, status: 'approved', actorId: 1, at: '2026-11-25T01:00:00.000Z', action: 'approve' }))
  const { text } = await signedCatalog(db, e, { extraRows: [row({ status: 'revoked', reason: 'Lỗi' })] })
  const idx = JSON.parse(text) as CatalogIndex
  assert.equal(idx.plugins.length, 0)
  assert.deepEqual(idx.revoked.map((r) => [r.id, r.versions]), [['mst-check', ['1.0.0']]])
})

test('a clock ahead of the stored copy wins', () => {
  const { generatedAt } = buildIndex({ rows: [], name: 'Kho', prevGeneratedAt: '2026-11-25T01:00:00.000Z', now: Date.parse('2026-11-25T05:00:00Z') })
  assert.equal(generatedAt, '2026-11-25T05:00:00.000Z')
})

test('bundleOf is null when no catalog is stored', async () => {
  assert.equal(await bundleOf(fakeD1()), null)
})

test('a decision that loses the catalog race is re-signed, so neither decision is lost', async () => {
  const e = await env(); const db = fakeD1()
  await q.upsertUser(db, { id: 1, login: 'a' })
  const mk = async (slug: string) => {
    const id = crypto.randomUUID()
    await q.insertEntry(db, { id, kind: 'plugin', slug, version: '1.0.0', title: 't', tags: ['khac'], search: 't', content: mst, sha256: sha(mst), uploader_id: 1 })
    return id
  }
  const [x, y] = [await mk('plugin-x'), await mk('plugin-y')]
  const at = '2026-11-25T01:00:00.000Z'
  const dec = (id: string, status: EntryStatus, action: ReviewAction) => q.decideStatements(db, { id, status, reason: status === 'revoked' ? 'Lỗi' : null, actorId: 1, at, action })
  await publishWith(db, e, dec(x, 'approved', 'approve'), [row({ slug: 'plugin-x' })])
  // A signs "revoke X" now; B approves Y before A commits.
  let raced = false
  const racing = { prepare: db.prepare, async batch(list: D1PreparedStatement[]) {
    if (!raced) { raced = true; await publishWith(db, e, dec(y, 'approved', 'approve'), [row({ slug: 'plugin-y' })]) }
    return db.batch(list)
  } } as unknown as D1Database
  await publishWith(racing, e, dec(x, 'revoked', 'revoke'), [row({ slug: 'plugin-x', status: 'revoked', reason: 'Lỗi' })])
  const stored = await q.readCatalog(db)
  const idx = JSON.parse(stored!.index_text) as CatalogIndex
  assert.deepEqual(idx.plugins.map((p) => p.id), ['plugin-y'])
  assert.deepEqual(idx.revoked.map((r) => r.id), ['plugin-x'])
  assert.deepEqual(parseIndex(Buffer.from(stored!.index_text, 'utf8')).problems, [])
  verifyIndex(Buffer.from(stored!.index_text, 'utf8'), stored!.sig, parseTrustedKeys(`${e.key.keyId}:${e.key.publicKey}`))
})

test('a publish landing right after the rows read is not lost', async () => {
  const e = await env(); const db = fakeD1()
  await q.upsertUser(db, { id: 1, login: 'a' })
  const mk = async (slug: string) => {
    const id = crypto.randomUUID()
    await q.insertEntry(db, { id, kind: 'plugin', slug, version: '1.0.0', title: 't', tags: ['khac'], search: 't', content: mst, sha256: sha(mst), uploader_id: 1 })
    return id
  }
  const [x, y] = [await mk('plugin-x'), await mk('plugin-y')]
  const dec = (id: string, status: EntryStatus, action: ReviewAction) => q.decideStatements(db, { id, status, reason: status === 'revoked' ? 'Lỗi' : null, actorId: 1, at: '2026-11-25T01:00:00.000Z', action })
  await publishWith(db, e, dec(x, 'approved', 'approve'), [row({ slug: 'plugin-x' })])
  let raced = false
  const racing = { batch: (l: D1PreparedStatement[]) => db.batch(l), prepare: (sql: string) => {
    const s = db.prepare(sql)
    if (!sql.includes("status IN ('approved','revoked')")) return s
    return { bind: (...a: unknown[]) => s.bind(...a), all: async () => {
      const r = await s.all()
      if (!raced) { raced = true; await publishWith(db, e, dec(y, 'approved', 'approve'), [row({ slug: 'plugin-y' })]) }
      return r
    } } as unknown as D1PreparedStatement
  } } as unknown as D1Database
  await publishWith(racing, e, dec(x, 'revoked', 'revoke'), [row({ slug: 'plugin-x', status: 'revoked', reason: 'Lỗi' })])
  const stored = await q.readCatalog(db)
  const idx = JSON.parse(stored!.index_text) as CatalogIndex
  assert.deepEqual(idx.plugins.map((p) => p.id), ['plugin-y'])
  assert.deepEqual(idx.revoked.map((r) => r.id), ['plugin-x'])
  verifyIndex(Buffer.from(stored!.index_text, 'utf8'), stored!.sig, parseTrustedKeys(`${e.key.keyId}:${e.key.publicKey}`))
})
