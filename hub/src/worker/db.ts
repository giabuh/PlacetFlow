// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Every SQL statement of the hub. JSON columns are parsed on the way out.
const now = () => new Date().toISOString()
const parse = (r) => r && { ...r, tags: JSON.parse(r.tags ?? '[]'), needs: r.needs ? JSON.parse(r.needs) : null, graphs: r.graphs ? JSON.parse(r.graphs) : null }
const LIST_COLS = 'e.id, e.kind, e.slug, e.version, e.title, e.description, e.tags, e.needs, e.status, e.reason, e.uploader_id, e.created_at, e.decided_at'
const SELECT_LIST = `SELECT ${LIST_COLS}, e.search, u.login AS author FROM entries e LEFT JOIN users u ON u.id = e.uploader_id`

export const upsertUser = (db, u) => db.prepare(
  'INSERT INTO users (id, login, name, avatar_url, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET login = excluded.login, name = excluded.name, avatar_url = excluded.avatar_url',
).bind(u.id, u.login, u.name ?? null, u.avatar_url ?? null, now()).run()

export const ownerOf = async (db, kind, slug) => (await db.prepare('SELECT owner_id FROM names WHERE kind = ? AND slug = ?').bind(kind, slug).first())?.owner_id ?? null

export const versionsOf = async (db, kind, slug) =>
  (await db.prepare('SELECT id, version, status FROM entries WHERE kind = ? AND slug = ?').bind(kind, slug).all()).results

// The entry row is written only if the name is (or just became) the uploader's; res[1].meta.changes is 0 otherwise.
export const insertEntry = (db, e) => db.batch([
  db.prepare('INSERT OR IGNORE INTO names (kind, slug, owner_id) VALUES (?, ?, ?)').bind(e.kind, e.slug, e.uploader_id),
  db.prepare(`INSERT INTO entries (id, kind, slug, version, title, description, tags, search, content, sha256, needs, graphs, status, uploader_id, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?
    WHERE EXISTS (SELECT 1 FROM names WHERE kind = ? AND slug = ? AND owner_id = ?)`).bind(e.id, e.kind, e.slug, e.version, e.title, e.description ?? '', JSON.stringify(e.tags ?? []),
    e.search, e.content, e.sha256, e.needs ? JSON.stringify(e.needs) : null, e.graphs ? JSON.stringify(e.graphs) : null, e.uploader_id, now(), e.kind, e.slug, e.uploader_id),
])

export const uploadsSince = async (db, userId, iso) =>
  (await db.prepare('SELECT COUNT(*) AS n FROM entries WHERE uploader_id = ? AND created_at >= ?').bind(userId, iso).first()).n

// Deletes an uploader's own pending/rejected entry, logs only when deleted, and releases name ownership if no versions remain.
export const deleteOwnEntry = (db, { id, uploaderId, kind, slug, at }) => db.batch([
  db.prepare("DELETE FROM entries WHERE id = ? AND uploader_id = ? AND status IN ('pending', 'rejected')").bind(id, uploaderId),
  db.prepare("INSERT INTO log (at, actor_id, action, entry_id, reason) SELECT ?, ?, 'withdraw', ?, NULL WHERE changes() > 0").bind(at, uploaderId, id),
  db.prepare('DELETE FROM names WHERE kind = ? AND slug = ? AND owner_id = ? AND NOT EXISTS (SELECT 1 FROM entries WHERE kind = ? AND slug = ?)').bind(kind, slug, uploaderId, kind, slug),
])

export const getEntry = async (db, id) => parse(await db.prepare('SELECT * FROM entries WHERE id = ?').bind(id).first())

export async function listEntries(db, { status, kind = null, uploaderId = null }) {
  const where = ['1 = 1'], args = []
  if (status) { where.push('e.status = ?'); args.push(status) }
  if (kind) { where.push('e.kind = ?'); args.push(kind) }
  if (uploaderId !== null) { where.push('e.uploader_id = ?'); args.push(uploaderId) }
  const sql = `${SELECT_LIST} WHERE ${where.join(' AND ')} ORDER BY e.created_at DESC`
  return (await db.prepare(sql).bind(...args).all()).results.map(parse)
}

export const latestDecided = async (db, n) =>
  (await db.prepare(`${SELECT_LIST} WHERE e.status != 'pending' ORDER BY e.decided_at DESC LIMIT ?`).bind(n).all()).results.map(parse)

export const approvedPlugins = async (db) => (await db.prepare(
  "SELECT slug, version, content, sha256, decided_at, status, reason FROM entries WHERE kind = 'plugin' AND status IN ('approved','revoked') ORDER BY slug, created_at",
).all()).results

// Acts only on the stated status (revoke needs approved, approve/reject need pending): [0].meta.changes is 0 when the entry moved on,
// and then the log row is skipped too (changes() is the UPDATE's count).
export const decideStatements = (db, { id, status, reason, actorId, at, action }) => [
  db.prepare('UPDATE entries SET status = ?, reason = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = ?')
    .bind(status, reason ?? null, at, actorId, id, status === 'revoked' ? 'approved' : 'pending'),
  db.prepare('INSERT INTO log (at, actor_id, action, entry_id, reason) SELECT ?, ?, ?, ?, ? WHERE changes() > 0').bind(at, actorId, action, id, reason ?? null),
]

export const resignStatement = (db, actorId, at) =>
  db.prepare("INSERT INTO log (at, actor_id, action, entry_id, reason) VALUES (?, ?, 'resign', NULL, NULL)").bind(at, actorId)

export const entryByVersion = async (db, kind, slug, version) =>
  parse(await db.prepare('SELECT * FROM entries WHERE kind = ? AND slug = ? AND version = ?').bind(kind, slug, version).first())

export const readCatalog = (db) => db.prepare('SELECT index_text, sig, generated_at FROM catalog WHERE id = 1').first()

// Writes only if the stored copy is still the one the new text was built from (prevGeneratedAt, null when none); meta.changes is 0 otherwise.
// guard {id, status, at}: also only if that decision has applied earlier in the same batch, so a lost decision never publishes.
export const catalogStatement = (db, c, prevGeneratedAt = null, guard = null) => db.prepare(
  `INSERT INTO catalog (id, index_text, sig, generated_at) SELECT 1, ?, ?, ? WHERE ${guard ? 'EXISTS (SELECT 1 FROM entries WHERE id = ? AND status = ? AND decided_at = ?)' : '1'}
   ON CONFLICT(id) DO UPDATE SET index_text = excluded.index_text, sig = excluded.sig, generated_at = excluded.generated_at WHERE catalog.generated_at IS ?`,
).bind(c.index_text, c.sig, c.generated_at, ...(guard ? [guard.id, guard.status, guard.at] : []), prevGeneratedAt)
