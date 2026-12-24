// SPDX-License-Identifier: Apache-2.0
// The hub's signed catalog in the core's index.json schema 1. The text is built once, signed, stored, and served as is.
import type { D1Database, D1PreparedStatement } from '@cloudflare/workers-types'
import type { CatalogIndex, CatalogRevocation, PluginManifest } from '../../../app/server/plugins/types.ts'
import { parseIndex, MAX_ENTRIES } from '../../../app/server/plugins/catalog-index.ts'
import { approvedPlugins, readCatalog, catalogStatement } from './db.ts'
import { loadKey, signLine } from './sign.ts'
import type { ApprovedPluginRow, BuildIndexInput, BuildIndexResult, CatalogEnv, CatalogGuard, OfflineBundle, PublishResult, SignedCatalogOptions, SignedCatalogResult } from './types.ts'

const YEAR = 365 * 24 * 3600 * 1000
const pathOf = (r: Pick<ApprovedPluginRow, 'slug' | 'version'>): string => `plugins/${r.slug}/${r.version}/plugin.json`

export function buildIndex({ rows, name, prevGeneratedAt, now }: BuildIndexInput): BuildIndexResult {
  const at = Math.max(now, prevGeneratedAt ? Date.parse(prevGeneratedAt) + 1000 : 0)
  const live = rows.filter((r) => r.status === 'approved')
  if (live.length > MAX_ENTRIES) return { text: '', generatedAt: null, problems: [`Danh mục tối đa ${MAX_ENTRIES} tiện ích`] }
  const plugins = live.map((r) => {
    const m = JSON.parse(r.content) as PluginManifest
    return { id: r.slug, version: r.version, title: m.title, ...(m.description && { description: m.description }), author: m.author ?? { name: 'Cộng đồng' },
      license: m.license, trust: 'cong-dong', manifest: pathOf(r), sha256: r.sha256, publishedAt: r.decided_at }
  })
  const revokedBy = new Map<string, CatalogRevocation>()
  for (const r of rows.filter((x) => x.status === 'revoked')) {
    const reason = (r.reason ?? 'Đã thu hồi').slice(0, 300) // the core caps a revoked reason at 300
    const g = revokedBy.get(r.slug) ?? { id: r.slug, versions: [], reason, at: r.decided_at }
    g.versions.push(r.version)
    if (r.decided_at > g.at) { g.at = r.decided_at; g.reason = reason } // the latest decision supplies both
    revokedBy.set(r.slug, g)
  }
  const generatedAt = new Date(at).toISOString()
  const index = { schema: 1, name, generatedAt, expires: new Date(at + YEAR).toISOString(), plugins, revoked: [...revokedBy.values()] }
  const text = JSON.stringify(index, null, 2) + '\n'
  return { text, generatedAt, problems: parseIndex(new TextEncoder().encode(text)).problems }
}

// extraRows replace stored rows with the same slug@version, so an approval or revocation and its catalog commit in one batch.
export async function signedCatalog(db: D1Database, env: CatalogEnv, { extraRows = [], guard = null }: SignedCatalogOptions = {}): Promise<SignedCatalogResult> {
  const key = await loadKey(env.HUB_SIGNING_KEY)
  if (key.keyId !== env.HUB_KEY_ID) throw new Error('HUB_KEY_ID không khớp khóa ký')
  const keyOf = (r: Pick<ApprovedPluginRow, 'slug' | 'version'>): string => `${r.slug}@${r.version}`
  const extra = new Set(extraRows.map(keyOf))
  // Catalog first, rows second: a publish landing between the reads then changes generated_at, so our conditional write fails and retries.
  const prev = await readCatalog(db)
  const rows = [...(await approvedPlugins(db)).filter((r) => !extra.has(keyOf(r))), ...extraRows]
  const { text, generatedAt, problems } = buildIndex({ rows, name: env.HUB_NAME, prevGeneratedAt: prev?.generated_at ?? null, now: Date.now() })
  if (problems.length) throw new Error(problems.join('; '))
  const sig = await signLine(text, key)
  const prevGeneratedAt = prev?.generated_at ?? null
  return { statement: catalogStatement(db, { index_text: text, sig, generated_at: generatedAt! }, prevGeneratedAt, guard), text, sig, generatedAt, prevGeneratedAt } as SignedCatalogResult
}

// Runs stmts (a decision) and the catalog write in one batch. If another publish landed in between, the write changes nothing:
// re-sign from committed state (stmts are already in) and retry.
// guard {id, status, at} names the decision: if it did not apply (lost race) nothing is published and { changed: 0 } comes back.
export async function publishWith(db: D1Database, env: CatalogEnv, stmts: D1PreparedStatement[], extraRows: ApprovedPluginRow[] = [], guard: CatalogGuard | null = null): Promise<PublishResult> {
  let s = await signedCatalog(db, env, { extraRows, guard })
  let res = await db.batch([...stmts, s.statement])
  const changed = stmts.length ? res[0].meta.changes : 1 // a decision's first statement is its guarded UPDATE
  if (guard && !changed) return { generatedAt: null, changed: 0 }
  for (let i = 1; i < 3 && res.at(-1)!.meta.changes === 0; i++) {
    s = await signedCatalog(db, env)
    res = await db.batch([s.statement])
  }
  if (res.at(-1)!.meta.changes === 0) throw Object.assign(new Error('Đã lưu quyết định nhưng chưa ký lại được danh mục, hãy bấm Ký lại danh mục'), { committed: true })
  return { generatedAt: s.generatedAt, changed }
}

export async function bundleOf(db: D1Database): Promise<OfflineBundle | null> {
  const c = await readCatalog(db)
  if (!c) return null
  const byPath = new Map((await approvedPlugins(db)).map((r) => [pathOf(r), r.content]))
  const manifests = Object.fromEntries((JSON.parse(c.index_text) as CatalogIndex).plugins.map((p) => [p.manifest, byPath.get(p.manifest)]))
  return { index: c.index_text, signature: c.sig, manifests }
}
