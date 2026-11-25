// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { fakeD1 } from './fake-d1.js'
import * as q from '../src/worker/db.js'

const user = { id: 101, login: 'tacgia', name: 'Tác giả', avatar_url: null }
const entry = (over = {}) => ({ id: crypto.randomUUID(), kind: 'plugin', slug: 'mst-check', version: '1.0.0', title: 'Kiểm tra mã số thuế',
  description: '', tags: ['ke-toan'], search: 'kiem tra ma so thue', content: '{}', sha256: 'a'.repeat(64), needs: null, graphs: null, uploader_id: 101, ...over })

test('insertEntry claims a free name for the uploader and stores a pending entry', async () => {
  const db = fakeD1(); await q.upsertUser(db, user)
  const e = entry(); await q.insertEntry(db, e)
  assert.equal(await q.ownerOf(db, 'plugin', 'mst-check'), 101)
  const got = await q.getEntry(db, e.id)
  assert.equal(got.status, 'pending'); assert.deepEqual(got.tags, ['ke-toan'])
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
  assert.equal((await q.getEntry(db, e.id)).status, 'approved')
  assert.equal((await q.readCatalog(db)).sig, 'k s')
  await assert.rejects(db.batch([...q.decideStatements(db, { id: e.id, status: 'revoked', reason: 'Lý do thu hồi', actorId: 101, at, action: 'revoke' }),
    db.prepare('INSERT INTO nope VALUES (1)')]))
  assert.equal((await q.getEntry(db, e.id)).status, 'approved')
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
