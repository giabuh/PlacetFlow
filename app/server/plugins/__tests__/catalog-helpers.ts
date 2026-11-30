// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Shared by the catalog tests: a signing key, a signed index, and an in-memory gateway for api.plugin, api.plugin_run, api.plugin_catalog.
import { createHash, generateKeyPairSync } from 'node:crypto'
import { keyIdOf, rawPublic, signIndex } from '../signing.ts'

export const sha = (t) => createHash('sha256').update(t).digest('hex')
export function makeKey() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const raw = rawPublic(publicKey)
  const keyId = keyIdOf(raw)
  return { keyId, env: `${keyId}:${raw.toString('base64')}`, sign: (bytes) => signIndex(bytes, privateKey.export({ type: 'pkcs8', format: 'pem' }), keyId) }
}
export const NOW = Date.parse('2026-11-23T00:00:00Z')

// manifests: { "plugins/x/1.0.0/plugin.json": text }; entries are derived from them.
export function makeIndex(manifests, { generatedAt = '2026-11-22T00:00:00Z', expires = '2027-11-22T00:00:00Z', revoked = [], name = 'Danh mục thử' } = {}) {
  const plugins = Object.entries(manifests).map(([path, text]) => {
    const m = JSON.parse(text)
    return { id: m.id, version: m.version, title: m.title, author: { name: 'A' }, license: 'Apache-2.0', trust: 'cong-dong', manifest: path, sha256: sha(text), publishedAt: generatedAt }
  })
  return JSON.stringify({ schema: 1, name, generatedAt, expires, plugins, revoked })
}

export function fakeDb({ plugins = [] } = {}) {
  const state = { plugin: new Map(plugins.map((p) => [p.id, p])), catalog: new Map(), runs: [], calls: [] }
  const gw = async (_t, path, opts = {}) => {
    const method = opts.method ?? 'GET'
    state.calls.push(`${method} ${path}`)
    const eq = (p) => decodeURIComponent(path.split(`${p}=eq.`)[1] ?? '')
    if (path.startsWith('/data/plugin_run')) {
      if (method === 'POST') { state.runs.push(opts.body); return [] }
      if (state.failRevokedRuns && path.includes('version=in.')) throw new Error('log down')
      // GET: the revoked-runs query (plugin_id, version=in.(...), job_id=neq.thu-hoi)
      const vs = [...decodeURIComponent(path.split('version=in.')[1]?.split('&')[0] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1])
      return state.runs.filter((r) => r.plugin_id === eq('plugin_id').split('&')[0] && vs.includes(r.version) && r.job_id !== 'thu-hoi' && r.outcome === 'done').slice(0, Number(/limit=(\d+)/.exec(path)?.[1] ?? Infinity))
    }
    if (path.startsWith('/data/plugin_catalog')) {
      if (method === 'POST') { state.catalog.set(opts.body.url, { ...state.catalog.get(opts.body.url), ...opts.body }); return [opts.body] }
      if (path.includes('url=eq.')) {
        const u = eq('url')
        if (method === 'PATCH') { const r = state.catalog.get(u); if (r) Object.assign(r, opts.body); return r ? [r] : [] }
        if (method === 'DELETE') { state.catalog.delete(u); return [] }
        return state.catalog.has(u) ? [state.catalog.get(u)] : []
      }
      return [...state.catalog.values()]
    }
    if (path.startsWith('/data/plugin?on_conflict')) { const r = { ...state.plugin.get(opts.body.id), ...opts.body }; state.plugin.set(r.id, r); return [r] }
    if (path.startsWith('/data/plugin?id=eq.')) {
      const id = eq('id')
      if (method === 'PATCH') { const r = state.plugin.get(id); if (!r) return []; Object.assign(r, opts.body); return [r] }
      return state.plugin.has(id) ? [state.plugin.get(id)] : []
    }
    if (path.startsWith('/data/plugin?')) return [...state.plugin.values()].filter((p) => !path.includes('removed_at=is.null') || !p.removed_at)
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  return { state, db: { gw, bffToken: async () => 'svc' } }
}

// A fake network: url → { status, body, etag } or a function; records what was asked.
export function fakeGet(map) {
  const seen = []
  const get = async (url, o = {}) => {
    seen.push({ url, etag: o.etag })
    const r = typeof map === 'function' ? map(url, o) : map[url]
    if (!r) throw Object.assign(new Error('x'), { status: 404 })
    if (r instanceof Error) throw r
    return { status: r.status ?? 200, body: r.body === undefined ? null : Buffer.from(r.body), etag: r.etag ?? null }
  }
  return { get, seen }
}
