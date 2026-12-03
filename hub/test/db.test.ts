// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fakeD1 } from './fake-d1.ts'
import * as q from '../src/worker/db.ts'
import type { EntryStatus, InsertEntryInput, ReviewAction } from '../src/worker/types.ts'

const user = { id: 101, login: 'tacgia', name: 'Tác giả', avatar_url: null }
const entry = (over: Partial<InsertEntryInput> = {}): InsertEntryInput => ({ id: crypto.randomUUID(), kind: 'plugin', slug: 'mst-check', version: '1.0.0', title: 'Kiểm tra mã số thuế',
  description: '', tags: ['ke-toan'], search: 'kiem tra ma so thue', content: '{}', sha256: 'a'.repeat(64), needs: null, graphs: null, uploader_id: 101, ...over })

test('insertEntry claims a free name for the uploader and stores a pending entry', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  const e = entry(); await q.insertEntry(db, e)
  assert.equal(await q.ownerOf(db, 'plugin', 'mst-check'), 101)
  const got = await q.getEntry(db, e.id)
  assert.equal(got!.status, 'pending'); assert.deepEqual(got!.tags, ['ke-toan'])
})

test('a second uploader does not take over a claimed name', async () => {
  const db = fakeD1(); await q.upsertUser(db, user); await q.upsertUser(db, { ...user, id: 202, login: 'khac' })
  await q.insertEntry(db, entry())
  await q.insertEntry(db, entry({ version: '1.0.1', uploader_id: 202 }))
  assert.equal(await q.ownerOf(db, 'plugin', 'mst-check'), 101)
})

test('decide + catalog statements commit together or not at all', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  const e = entry(); await q.insertEntry(db, e)
  const at = '2026-11-25T00:00:00.000Z'
  await db.batch([...q.decideStatements(db, { id: e.id, status: 'approved', reason: null, actorId: 101, at, action: 'approve' }),
    q.catalogStatement(db, { index_text: '{}', sig: 'k s', generated_at: at })])
  assert.equal((await q.getEntry(db, e.id))!.status, 'approved')
  assert.equal((await q.readCatalog(db))!.sig, 'k s')
  await assert.rejects(db.batch([...q.decideStatements(db, { id: e.id, status: 'revoked', reason: 'Lý do thu hồi', actorId: 101, at, action: 'revoke' }),
    db.prepare('INSERT INTO nope VALUES (1)')]))
  assert.equal((await q.getEntry(db, e.id))!.status, 'approved')
})

test('uploadsSince counts only the user\'s uploads after the time', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  await q.insertEntry(db, entry())
  assert.equal(await q.uploadsSince(db, 101, '2000-01-01T00:00:00Z'), 1)
  assert.equal(await q.uploadsSince(db, 101, '2999-01-01T00:00:00Z'), 0)
})

test('approvedPlugins returns approved and revoked plugins with content, not pending ones', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  const a = entry(), p = entry({ version: '1.1.0' }); await q.insertEntry(db, a); await q.insertEntry(db, p)
  await db.batch(q.decideStatements(db, { id: a.id, status: 'approved', reason: null, actorId: 101, at: '2026-11-25T00:00:00Z', action: 'approve' }))
  assert.deepEqual((await q.approvedPlugins(db)).map((r) => r.version), ['1.0.0'])
})

test('insertEntry writes no entry when the name belongs to someone else', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  await q.insertEntry(db, entry())
  const [, ins] = await q.insertEntry(db, entry({ version: '2.0.0', uploader_id: 202 }))
  assert.equal(ins.meta.changes, 0)
  assert.equal((await q.versionsOf(db, 'plugin', 'mst-check')).length, 1)
})

test('decideStatements acts only on the stated status and logs only when it acted', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  const e = entry(); await q.insertEntry(db, e)
  const d = (status: EntryStatus, action: ReviewAction) => db.batch(q.decideStatements(db, { id: e.id, status, reason: 'lý do', actorId: 9, at: 't' + action, action }))
  assert.equal((await d('revoked', 'revoke'))[0].meta.changes, 0) // pending cannot be revoked
  assert.equal((await d('approved', 'approve'))[0].meta.changes, 1)
  assert.equal((await d('rejected', 'reject'))[0].meta.changes, 0) // approved cannot be rejected
  assert.deepEqual((await db.prepare('SELECT action FROM log').all<{ action: string }>()).results.map((r) => r.action), ['approve'])
})

test('resignStatement logs a resign without an entry; entryByVersion finds one version', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  await db.batch([q.resignStatement(db, 9, 't')])
  assert.deepEqual({ ...(await db.prepare('SELECT action, entry_id FROM log').first<{ action: string; entry_id: string | null }>()) }, { action: 'resign', entry_id: null })
  const e = entry(); await q.insertEntry(db, e)
  assert.equal((await q.entryByVersion(db, 'plugin', 'mst-check', '1.0.0'))!.id, e.id)
  assert.equal(await q.entryByVersion(db, 'plugin', 'mst-check', '9.9.9'), null)
})

test('catalogStatement with a guard writes only when the decision applied, first insert included', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  const e = entry(); await q.insertEntry(db, e)
  const c = { index_text: '{}', sig: 's', generated_at: 'g' }, guard = { id: e.id, status: 'approved' as EntryStatus, at: 't' }
  const lost = await db.batch([...q.decideStatements(db, { id: e.id, status: 'revoked', actorId: 9, at: 't', action: 'revoke', reason: 'lý do' }), q.catalogStatement(db, c, null, guard)])
  assert.deepEqual(lost.map((r) => r.meta.changes), [0, 0, 0])
  assert.equal(await q.readCatalog(db), null)
  const won = await db.batch([...q.decideStatements(db, { id: e.id, status: 'approved', actorId: 9, at: 't', action: 'approve' }), q.catalogStatement(db, c, null, guard)])
  assert.equal(won[2].meta.changes, 1)
  assert.equal((await q.readCatalog(db))!.sig, 's')
})

test('latestDecided orders by decision time and listEntries carries the author login', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  const a = entry(), b = entry({ version: '1.1.0' }); await q.insertEntry(db, a); await q.insertEntry(db, b)
  await db.batch(q.decideStatements(db, { id: a.id, status: 'approved', actorId: 9, at: '2026-11-25T02:00:00Z', action: 'approve' }))
  await db.batch(q.decideStatements(db, { id: b.id, status: 'approved', actorId: 9, at: '2026-11-25T01:00:00Z', action: 'approve' }))
  assert.deepEqual((await q.latestDecided(db, 5)).map((r) => r.version), ['1.0.0', '1.1.0'])
  assert.equal((await q.listEntries(db, { status: 'approved' }))[0].author, 'tacgia')
})

test('deleteOwnEntry deletes pending/rejected entries, logs withdraw, and releases name only when last version is removed', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  const v1 = entry({ version: '1.0.0' }), v2 = entry({ version: '1.1.0' })
  await q.insertEntry(db, v1)
  await q.insertEntry(db, v2)
  await db.batch(q.decideStatements(db, { id: v1.id, status: 'approved', actorId: 9, at: '2026-11-26T00:00:00Z', action: 'approve' }))

  // Cannot delete approved entry and writes no log row
  const [noDel] = await q.deleteOwnEntry(db, { id: v1.id, uploaderId: 101, kind: 'plugin', slug: 'mst-check', at: 't0' })
  assert.equal(noDel.meta.changes, 0)
  assert.ok(await q.getEntry(db, v1.id))

  // Deleting pending v2 leaves approved v1 and preserves name ownership
  const [del2] = await q.deleteOwnEntry(db, { id: v2.id, uploaderId: 101, kind: 'plugin', slug: 'mst-check', at: 't1' })
  assert.equal(del2.meta.changes, 1)
  assert.equal(await q.getEntry(db, v2.id), null)
  assert.equal(await q.ownerOf(db, 'plugin', 'mst-check'), 101)

  // Deleting the sole pending entry of another slug releases name ownership
  const sole = entry({ slug: 'chi-mot-ban', version: '1.0.0' })
  await q.insertEntry(db, sole)
  const [delSole] = await q.deleteOwnEntry(db, { id: sole.id, uploaderId: 101, kind: 'plugin', slug: 'chi-mot-ban', at: 't2' })
  assert.equal(delSole.meta.changes, 1)
  assert.equal(await q.ownerOf(db, 'plugin', 'chi-mot-ban'), null)
  const logs = (await db.prepare("SELECT action, entry_id FROM log WHERE action = 'withdraw' ORDER BY id").all<{ action: string; entry_id: string }>()).results
  assert.deepEqual(logs.map((r) => r.entry_id), [v2.id, sole.id])
})
