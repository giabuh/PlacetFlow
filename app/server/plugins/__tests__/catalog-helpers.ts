// SPDX-License-Identifier: Apache-2.0
// Shared by the catalog tests: a signing key, a signed index, and an in-memory gateway for api.plugin, api.plugin_run, api.plugin_catalog.
import { createHash, generateKeyPairSync } from 'node:crypto'
import type { GwOptions } from '../../infra/platform.ts'
import { keyIdOf, rawPublic, signIndex } from '../signing.ts'
import type { CatalogGetFn, CatalogRevocation, CatalogRow, PluginRow, PluginRunRow } from '../types.ts'

export const sha = (t: string | Buffer): string => createHash('sha256').update(t).digest('hex')
export function makeKey() {
  const { privateKey, publicKey } = generateKeyPairSync('ed25519')
  const raw = rawPublic(publicKey)
  const keyId = keyIdOf(raw)
  return { keyId, env: `${keyId}:${raw.toString('base64')}`, sign: (bytes: Buffer | Uint8Array) => signIndex(bytes, privateKey.export({ type: 'pkcs8', format: 'pem' }), keyId) }
}
export const NOW = Date.parse('2026-11-23T00:00:00Z')

// manifests: { "plugins/x/1.0.0/plugin.json": text }; entries are derived from them.
export function makeIndex(manifests: Record<string, string>, { generatedAt = '2026-11-22T00:00:00Z', expires = '2027-11-22T00:00:00Z', revoked = [], name = 'Danh mục thử' }: { generatedAt?: string; expires?: string; revoked?: CatalogRevocation[]; name?: string } = {}): string {
  const plugins = Object.entries(manifests).map(([path, text]) => {
    const m = JSON.parse(text) as { id: string; version: string; title: string }
    return { id: m.id, version: m.version, title: m.title, author: { name: 'A' }, license: 'Apache-2.0', trust: 'cong-dong', manifest: path, sha256: sha(text), publishedAt: generatedAt }
  })
  return JSON.stringify({ schema: 1, name, generatedAt, expires, plugins, revoked })
}

export function fakeDb({ plugins = [] }: { plugins?: Partial<PluginRow>[] } = {}) {
  const state: { plugin: Map<string, PluginRow>; catalog: Map<string, CatalogRow>; runs: PluginRunRow[]; calls: string[]; failRevokedRuns?: boolean } = {
    plugin: new Map(plugins.map((p) => [p.id!, p as PluginRow])), catalog: new Map(), runs: [], calls: []
  }
  const gw = async <T = unknown>(_t: string, path: string, opts: GwOptions = {}): Promise<T> => {
    const method = opts.method ?? 'GET'
    state.calls.push(`${method} ${path}`)
    const eq = (p: string) => decodeURIComponent(path.split(`${p}=eq.`)[1] ?? '')
    if (path.startsWith('/data/plugin_run')) {
      if (method === 'POST') { state.runs.push(opts.body as PluginRunRow); return [] as T }
      if (state.failRevokedRuns && path.includes('version=in.')) throw new Error('log down')
      // GET: the revoked-runs query (plugin_id, version=in.(...), job_id=neq.thu-hoi)
      const vs = [...decodeURIComponent(path.split('version=in.')[1]?.split('&')[0] ?? '').matchAll(/"([^"]+)"/g)].map((m) => m[1])
      return state.runs.filter((r) => r.plugin_id === eq('plugin_id').split('&')[0] && vs.includes(r.version) && r.job_id !== 'thu-hoi' && r.outcome === 'done').slice(0, Number(/limit=(\d+)/.exec(path)?.[1] ?? Infinity)) as T
    }
    if (path.startsWith('/data/plugin_catalog')) {
      if (method === 'POST') { state.catalog.set((opts.body as CatalogRow).url, { ...state.catalog.get((opts.body as CatalogRow).url), ...opts.body as CatalogRow }); return [opts.body] as T }
      if (path.includes('url=eq.')) {
        const u = eq('url')
        if (method === 'PATCH') { const r = state.catalog.get(u); if (r) Object.assign(r, opts.body); return r ? [r] as T : [] as T }
        if (method === 'DELETE') { state.catalog.delete(u); return [] as T }
        return state.catalog.has(u) ? [state.catalog.get(u)] as T : [] as T
      }
      return [...state.catalog.values()] as T
    }
    if (path.startsWith('/data/plugin?on_conflict')) { const r = { ...state.plugin.get((opts.body as PluginRow).id), ...opts.body as PluginRow }; state.plugin.set(r.id, r); return [r] as T }
    if (path.startsWith('/data/plugin?id=eq.')) {
      const id = eq('id')
      if (method === 'PATCH') { const r = state.plugin.get(id); if (!r) return [] as T; Object.assign(r, opts.body); return [r] as T }
      return state.plugin.has(id) ? [state.plugin.get(id)] as T : [] as T
    }
    if (path.startsWith('/data/plugin?')) return [...state.plugin.values()].filter((p) => !path.includes('removed_at=is.null') || !p.removed_at) as T
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  return { state, db: { gw, bffToken: async () => 'svc' } }
}

export type FakeNetEntry = { status?: number; body?: string | Buffer; etag?: string | null } | Error
export type FakeNetMap = Record<string, FakeNetEntry> | ((url: string, o: { etag?: string | null; max?: number; httpHosts?: string[] }) => FakeNetEntry | null)

// A fake network: url → { status, body, etag } or a function; records what was asked.
export function fakeGet(map?: FakeNetMap) {
  const seen: Array<{ url: string; etag: string | null | undefined }> = []
  const get: CatalogGetFn = async (url, o: { etag?: string | null; max?: number; httpHosts?: string[] } = {}) => {
    seen.push({ url, etag: o.etag })
    const r = typeof map === 'function' ? map(url, o) : map![url]
    if (!r) throw Object.assign(new Error('x'), { status: 404 })
    if (r instanceof Error) throw r
    return { status: r.status ?? 200, body: r.body === undefined ? null : Buffer.from(r.body), etag: r.etag ?? null }
  }
  return { get, seen }
}
