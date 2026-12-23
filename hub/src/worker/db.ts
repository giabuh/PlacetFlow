// SPDX-License-Identifier: Apache-2.0
// Every SQL statement of the hub. JSON columns are parsed on the way out.
import type { D1Database, D1PreparedStatement, D1Result } from '@cloudflare/workers-types'
import type {
  ApprovedPluginRow,
  CatalogDbRow,
  CatalogGuard,
  DecideInput,
  DeleteOwnEntryInput,
  EntryDbRow,
  EntryKind,
  EntryListDbRow,
  EntryListRow,
  EntryRow,
  InsertEntryInput,
  ListEntriesFilter,
  PackGraph,
  PackNeed,
  UpsertUserInput,
  VersionRow,
} from './types.ts'

type RawParseable = { tags: string | null; needs: string | null; graphs?: string | null }
type ParsedRow<T extends RawParseable> = Omit<T, 'tags' | 'needs' | 'graphs'> & { tags: string[]; needs: PackNeed[] | null; graphs: PackGraph[] | null }

const now = (): string => new Date().toISOString()
const parse = <T extends RawParseable>(r: T | null): ParsedRow<T> | null => r && { ...r, tags: JSON.parse(r.tags ?? '[]'), needs: r.needs ? JSON.parse(r.needs) : null, graphs: r.graphs ? JSON.parse(r.graphs) : null }
const LIST_COLS = 'e.id, e.kind, e.slug, e.version, e.title, e.description, e.tags, e.needs, e.status, e.reason, e.uploader_id, e.created_at, e.decided_at'
const SELECT_LIST = `SELECT ${LIST_COLS}, e.search, u.login AS author,
  case when e.kind='plugin' then 'node'
    when not json_valid(e.content) then 'workflow'
    when json_extract(e.content,'$[0].name')='application.json' then 'application'
    when json_extract(e.content,'$[0].name')='resource.json' and json_valid(json_extract(e.content,'$[0].content'))
      then json_extract(json_extract(e.content,'$[0].content'),'$.kind')
    when json_array_length(e.graphs)>1 then 'application'
    else 'workflow' end as resource,
  case when e.kind='plugin' and json_valid(e.content) then json_extract(e.content,'$.runtime.image') end as image,
  case when e.kind='plugin' and json_valid(e.content) then json_extract(e.content,'$.repository') end as repository,
  (SELECT group_concat(json_extract(g.value,'$.name'), ' · ') FROM json_each(e.graphs) g) as processes
  FROM entries e LEFT JOIN users u ON u.id = e.uploader_id`

export const upsertUser = (db: D1Database, u: UpsertUserInput): Promise<D1Result<Record<string, unknown>>> => db.prepare(
  'INSERT INTO users (id, login, name, avatar_url, created_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET login = excluded.login, name = excluded.name, avatar_url = excluded.avatar_url',
).bind(u.id, u.login, u.name ?? null, u.avatar_url ?? null, now()).run()

export const ownerOf = async (db: D1Database, kind: EntryKind, slug: string): Promise<number | null> => (await db.prepare('SELECT owner_id FROM names WHERE kind = ? AND slug = ?').bind(kind, slug).first<{ owner_id: number }>())?.owner_id ?? null

export const versionsOf = async (db: D1Database, kind: EntryKind, slug: string): Promise<VersionRow[]> =>
  (await db.prepare('SELECT id, version, status FROM entries WHERE kind = ? AND slug = ?').bind(kind, slug).all<VersionRow>()).results

// The entry row is written only if the name is (or just became) the uploader's; res[1].meta.changes is 0 otherwise.
export const insertEntry = (db: D1Database, e: InsertEntryInput): Promise<D1Result<unknown>[]> => db.batch([
  db.prepare('INSERT OR IGNORE INTO names (kind, slug, owner_id) VALUES (?, ?, ?)').bind(e.kind, e.slug, e.uploader_id),
  db.prepare(`INSERT INTO entries (id, kind, slug, version, title, description, tags, search, content, sha256, needs, graphs, status, uploader_id, created_at)
    SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?
    WHERE EXISTS (SELECT 1 FROM names WHERE kind = ? AND slug = ? AND owner_id = ?)`).bind(e.id, e.kind, e.slug, e.version, e.title, e.description ?? '', JSON.stringify(e.tags ?? []),
    e.search, e.content, e.sha256, e.needs ? JSON.stringify(e.needs) : null, e.graphs ? JSON.stringify(e.graphs) : null, e.uploader_id, now(), e.kind, e.slug, e.uploader_id),
])

export const uploadsSince = async (db: D1Database, userId: number, iso: string): Promise<number> =>
  (await db.prepare('SELECT COUNT(*) AS n FROM entries WHERE uploader_id = ? AND created_at >= ?').bind(userId, iso).first<{ n: number }>())!.n

// Deletes an uploader's own pending/rejected entry, logs only when deleted, and releases name ownership if no versions remain.
export const deleteOwnEntry = (db: D1Database, { id, uploaderId, kind, slug, at }: DeleteOwnEntryInput): Promise<D1Result<unknown>[]> => db.batch([
  db.prepare("DELETE FROM entries WHERE id = ? AND uploader_id = ? AND status IN ('pending', 'rejected')").bind(id, uploaderId),
  db.prepare("INSERT INTO log (at, actor_id, action, entry_id, reason) SELECT ?, ?, 'withdraw', ?, NULL WHERE changes() > 0").bind(at, uploaderId, id),
  db.prepare('DELETE FROM names WHERE kind = ? AND slug = ? AND owner_id = ? AND NOT EXISTS (SELECT 1 FROM entries WHERE kind = ? AND slug = ?)').bind(kind, slug, uploaderId, kind, slug),
])

export const getEntry = async (db: D1Database, id: string): Promise<EntryRow | null> => parse(await db.prepare('SELECT * FROM entries WHERE id = ?').bind(id).first<EntryDbRow>())

export async function listEntries(db: D1Database, { status, kind = null, uploaderId = null }: ListEntriesFilter): Promise<EntryListRow[]> {
  const where = ['1 = 1'], args: unknown[] = []
  if (status) { where.push('e.status = ?'); args.push(status) }
  if (kind) { where.push('e.kind = ?'); args.push(kind) }
  if (uploaderId !== null) { where.push('e.uploader_id = ?'); args.push(uploaderId) }
  const sql = `${SELECT_LIST} WHERE ${where.join(' AND ')} ORDER BY e.created_at DESC`
  return (await db.prepare(sql).bind(...args).all<EntryListDbRow>()).results.map(parse) as EntryListRow[]
}

export const latestDecided = async (db: D1Database, n: number): Promise<EntryListRow[]> =>
  (await db.prepare(`${SELECT_LIST} WHERE e.status != 'pending' ORDER BY e.decided_at DESC LIMIT ?`).bind(n).all<EntryListDbRow>()).results.map(parse) as EntryListRow[]

export const approvedPlugins = async (db: D1Database): Promise<ApprovedPluginRow[]> => (await db.prepare(
  "SELECT slug, version, content, sha256, decided_at, status, reason FROM entries WHERE kind = 'plugin' AND status IN ('approved','revoked') ORDER BY slug, created_at",
).all<ApprovedPluginRow>()).results

// Acts only on the stated status (revoke needs approved, approve/reject need pending): [0].meta.changes is 0 when the entry moved on,
// and then the log row is skipped too (changes() is the UPDATE's count).
export const decideStatements = (db: D1Database, { id, status, reason, actorId, at, action }: DecideInput): D1PreparedStatement[] => [
  db.prepare('UPDATE entries SET status = ?, reason = ?, decided_at = ?, decided_by = ? WHERE id = ? AND status = ?')
    .bind(status, reason ?? null, at, actorId, id, status === 'revoked' ? 'approved' : 'pending'),
  db.prepare('INSERT INTO log (at, actor_id, action, entry_id, reason) SELECT ?, ?, ?, ?, ? WHERE changes() > 0').bind(at, actorId, action, id, reason ?? null),
]

export const resignStatement = (db: D1Database, actorId: number, at: string): D1PreparedStatement =>
  db.prepare("INSERT INTO log (at, actor_id, action, entry_id, reason) VALUES (?, ?, 'resign', NULL, NULL)").bind(at, actorId)

export const entryByVersion = async (db: D1Database, kind: EntryKind, slug: string, version: string): Promise<EntryRow | null> =>
  parse(await db.prepare('SELECT * FROM entries WHERE kind = ? AND slug = ? AND version = ?').bind(kind, slug, version).first<EntryDbRow>())

export const readCatalog = (db: D1Database): Promise<CatalogDbRow | null> => db.prepare('SELECT index_text, sig, generated_at FROM catalog WHERE id = 1').first<CatalogDbRow>()

// Writes only if the stored copy is still the one the new text was built from (prevGeneratedAt, null when none); meta.changes is 0 otherwise.
// guard {id, status, at}: also only if that decision has applied earlier in the same batch, so a lost decision never publishes.
export const catalogStatement = (db: D1Database, c: CatalogDbRow, prevGeneratedAt: string | null = null, guard: CatalogGuard | null = null): D1PreparedStatement => db.prepare(
  `INSERT INTO catalog (id, index_text, sig, generated_at) SELECT 1, ?, ?, ? WHERE ${guard ? 'EXISTS (SELECT 1 FROM entries WHERE id = ? AND status = ? AND decided_at = ?)' : '1'}
   ON CONFLICT(id) DO UPDATE SET index_text = excluded.index_text, sig = excluded.sig, generated_at = excluded.generated_at WHERE catalog.generated_at IS ?`,
).bind(c.index_text, c.sig, c.generated_at, ...(guard ? [guard.id, guard.status, guard.at] : []), prevGeneratedAt)
