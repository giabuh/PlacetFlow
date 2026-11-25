// SPDX-License-Identifier: Apache-2.0
// The hub's signed catalog in the core's index.json schema 1. The text is built once, signed, stored, and served as is.
import { parseIndex, MAX_ENTRIES } from '../../../app/server/plugins/catalog-index.js'
import { approvedPlugins, readCatalog, catalogStatement } from './db.js'
import { loadKey, signLine } from './sign.js'

const YEAR = 365 * 24 * 3600 * 1000
const pathOf = (r) => `plugins/${r.slug}/${r.version}/plugin.json`

export function buildIndex({ rows, name, prevGeneratedAt, now }) {
  const at = Math.max(now, prevGeneratedAt ? Date.parse(prevGeneratedAt) + 1000 : 0)
  const live = rows.filter((r) => r.status === 'approved')
  if (live.length > MAX_ENTRIES) return { text: '', generatedAt: null, problems: [`Danh mục tối đa ${MAX_ENTRIES} plugin`] }
  const plugins = live.map((r) => {
    const m = JSON.parse(r.content)
    return { id: r.slug, version: r.version, title: m.title, ...(m.description && { description: m.description }), author: m.author ?? { name: 'Cộng đồng' },
      license: m.license, trust: 'cong-dong', manifest: pathOf(r), sha256: r.sha256, publishedAt: r.decided_at }
  })
  const revokedBy = new Map()
  for (const r of rows.filter((x) => x.status === 'revoked')) {
    const g = revokedBy.get(r.slug) ?? { id: r.slug, versions: [], reason: r.reason ?? 'Đã thu hồi', at: r.decided_at }
    g.versions.push(r.version); g.reason = r.reason ?? g.reason; g.at = r.decided_at > g.at ? r.decided_at : g.at
    revokedBy.set(r.slug, g)
  }
  const generatedAt = new Date(at).toISOString()
  const index = { schema: 1, name, generatedAt, expires: new Date(at + YEAR).toISOString(), plugins, revoked: [...revokedBy.values()] }
  const text = JSON.stringify(index, null, 2) + '\n'
  return { text, generatedAt, problems: parseIndex(new TextEncoder().encode(text)).problems }
}

// extraRows replace stored rows with the same slug@version, so an approval or revocation and its catalog commit in one batch.
export async function signedCatalog(db, env, { extraRows = [] } = {}) {
  const key = await loadKey(env.HUB_SIGNING_KEY)
  if (key.keyId !== env.HUB_KEY_ID) throw new Error('HUB_KEY_ID không khớp khoá ký')
  const keyOf = (r) => `${r.slug}@${r.version}`
  const extra = new Set(extraRows.map(keyOf))
  const rows = [...(await approvedPlugins(db)).filter((r) => !extra.has(keyOf(r))), ...extraRows]
  const prev = await readCatalog(db)
  const { text, generatedAt, problems } = buildIndex({ rows, name: env.HUB_NAME, prevGeneratedAt: prev?.generated_at ?? null, now: Date.now() })
  if (problems.length) throw new Error(problems.join('; '))
  const sig = await signLine(text, key)
  return { statement: catalogStatement(db, { index_text: text, sig, generated_at: generatedAt }), text, sig, generatedAt }
}

export async function bundleOf(db) {
  const c = await readCatalog(db)
  if (!c) return null
  const byPath = new Map((await approvedPlugins(db)).map((r) => [pathOf(r), r.content]))
  const manifests = Object.fromEntries(JSON.parse(c.index_text).plugins.map((p) => [p.manifest, byPath.get(p.manifest)]))
  return { index: c.index_text, signature: c.sig, manifests }
}
