// SPDX-License-Identifier: Apache-2.0
// Signed plugin catalogs: guarded fetch, signature, expiry and rollback checks, storage of the last good copy, revocation of
// installed plugins, and the merged list the admin page shows. The BFF only reads text here; it never runs a plugin.
import http from 'node:http'
import https from 'node:https'
import dns from 'node:dns'
import { createHash } from 'node:crypto'
import { BlockList, isIP } from 'node:net'
import { HttpError } from '../errors.ts'
import type { GwOptions } from '../infra/platform.ts'
import { blockedAddress, guardedLookup } from '../ekg/nguon-ngoai.ts'
import { MAX_INDEX, parseIndex, resolveManifestUrl } from './catalog-index.ts'
import { MAX_MANIFEST } from './manifest.ts'
import { listPlugins, logRun, setDisabled } from './registry.ts'
import { parseTrustedKeys, verifyIndex } from './signing.ts'
import type {
  CatalogBundleImportResult,
  CatalogEntryState,
  CatalogIndex,
  CatalogListedEntry,
  CatalogManifestFetch,
  CatalogRefreshResult,
  CatalogRevocation,
  CatalogRow,
  CatalogSummary,
  CreateCatalogOptions,
  GuardedGetOptions,
  GuardedGetResponse,
  GuardedLookupFn,
  GuardedRequestFn,
  PluginCatalogService,
  PluginRow,
} from './types.ts'

export const MAX_BUNDLE = 4 * 1024 * 1024
const TIMEOUT_MS = 10_000
const THROTTLE_MS = 10 * 60_000
const DAY_MS = 24 * 3600_000
const BLOCKED = 'Địa chỉ trỏ vào mạng nội bộ hoặc chính máy chủ, không được phép'
const enc = encodeURIComponent
const sha256 = (b: Buffer | Uint8Array): string => createHash('sha256').update(b).digest('hex')
const fail: (msg: string, code?: number) => never = (msg, code = 400) => { throw new HttpError(code, msg) }
const hostsOf = (v: unknown): string[] => String(v ?? '').split(',').map((h) => h.trim().toLowerCase()).filter(Boolean)

// A host the administrator lists for http may sit on the LAN: only the private ranges are let through, still checked where the socket
// connects. Loopback, link-local (metadata), 0/8, multicast and the rest of the deny-list stay blocked for every host.
const LAN = new BlockList()
for (const [net, bits] of [['10.0.0.0', 8], ['172.16.0.0', 12], ['192.168.0.0', 16]] as [string, number][]) LAN.addSubnet(net, bits, 'ipv4')
LAN.addSubnet('fc00::', 7, 'ipv6')
// AWS's IPv6 metadata address sits inside fc00::/7: denied for every host before the LAN ranges are looked at.
const META = new BlockList()
META.addAddress('fd00:ec2::254', 'ipv6')
const lanOk = (ip: string): boolean => !(isIP(ip) === 6 && META.check(ip, 'ipv6')) && (!blockedAddress(ip) || LAN.check(ip, isIP(ip) === 6 ? 'ipv6' : 'ipv4'))
const lanLookup = (lookup: GuardedLookupFn | typeof dns.lookup) => (hostname: string, options: dns.LookupOptions, cb: (err: NodeJS.ErrnoException | null, address?: string | dns.LookupAddress[], family?: number) => void): void => {
  (lookup as GuardedLookupFn)(hostname, { ...options, all: true }, (err, addresses) => {
    if (err) return cb(err)
    if (!addresses.length || addresses.some((a) => !lanOk(a.address))) return cb(Object.assign(new Error(BLOCKED), { code: 'EBLOCKED' }))
    return options?.all ? cb(null, addresses) : cb(null, addresses[0].address, addresses[0].family)
  })
}

function readError(e: unknown): HttpError {
  if (e instanceof HttpError) return e
  if ((e as { code?: unknown } | null)?.code === 'EBLOCKED') return new HttpError(400, BLOCKED)
  if ((e as { code?: unknown } | null)?.code === 'ENOTFOUND' || (e as { code?: unknown } | null)?.code === 'EAI_AGAIN') return new HttpError(400, 'Không tìm thấy máy chủ của địa chỉ')
  if ((e as { name?: unknown } | null)?.name === 'TimeoutError' || (e as { name?: unknown } | null)?.name === 'AbortError') return new HttpError(400, `Quá ${TIMEOUT_MS / 1000} giây chưa đọc xong địa chỉ`)
  return new HttpError(400, 'Không đọc được địa chỉ')
}

// GET one URL as bytes: https (http only for a host the administrator listed, which may then be on the private LAN ranges only),
// the connect-time address guard, no redirect, 10 s, `max` bytes. 304 only when an etag was sent.
export function guardedGet(url: string, { etag = null, max, httpHosts = [], request = null, lookup = dns.lookup }: GuardedGetOptions = {}): Promise<GuardedGetResponse> {
  let u: URL
  try { u = new URL(url) } catch { return Promise.reject(new HttpError(400, 'Địa chỉ không hợp lệ')) }
  const listed = httpHosts.includes(u.hostname.toLowerCase())
  if (u.protocol !== 'https:' && !(u.protocol === 'http:' && listed)) return Promise.reject(new HttpError(400, 'Chỉ nhận địa chỉ HTTPS (http chỉ cho máy chủ trong PLUGIN_CATALOG_HTTP_HOSTS)'))
  const host = u.hostname.replace(/^\[|\]$/g, '')
  if (isIP(host) && !(listed ? lanOk(host) : !blockedAddress(host))) return Promise.reject(new HttpError(400, BLOCKED))
  return new Promise((resolve, reject) => {
    let done = false
    const finish = <T>(fn: (v: T) => void, v: T) => { if (!done) { done = true; fn(v) } }
    const req = (request ?? (u.protocol === 'http:' ? http.request as unknown as GuardedRequestFn : https.request as unknown as GuardedRequestFn))(u, {
      method: 'GET',
      headers: { Accept: 'application/json, text/plain, */*', ...(etag ? { 'If-None-Match': etag } : {}) },
      lookup: listed ? lanLookup(lookup) : guardedLookup(lookup as typeof dns.lookup),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }, (res) => {
      const code = res.statusCode!
      if (code === 304 && etag) { res.resume(); return finish(resolve, { status: 304, body: null, etag }) }
      if (code !== 200) {
        res.resume()
        return finish(reject, new HttpError(400, code >= 300 && code < 400 ? 'Địa chỉ chuyển hướng sang nơi khác, không được theo' : `Máy chủ trả mã ${code}`))
      }
      const chunks: Buffer[] = []
      let size = 0
      res.on('data', (c) => {
        size += (c as Buffer).length
        if (size > max!) { finish(reject, new HttpError(400, `Tệp lớn hơn ${max! >= 1048576 ? `${max! / 1048576} MB` : `${max! / 1024} KB`}`)); req.destroy() } else chunks.push(c as Buffer)
      })
      res.on('end', () => finish(resolve, { status: 200, body: Buffer.concat(chunks), etag: res.headers?.etag ?? null }))
      res.on('error', (e) => finish(reject, readError(e)))
    })
    req.on('error', (e) => finish(reject, readError(e)))
    req.end()
  })
}

const core3 = (v: string): number[] => String(v).split(/[-+]/)[0].split('.').map(Number)
// shortcut: major.minor.patch only (a pre-release suffix is ignored), enough to tell an update from a downgrade.
export const newer = (a: string, b: string): boolean => { const [x, y] = [core3(a), core3(b)]; for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }
export const sourceLabel = (p: Pick<PluginRow, 'source'>): string => (p.source?.kind === 'catalog' ? p.source.url!.replace(/^bundle:/, 'gói ') : p.source?.kind === 'url' ? p.source.url! : 'dán bản kê khai')
export const fromCatalog = (p: Pick<PluginRow, 'source'>, url: string): boolean => p.source?.kind === 'catalog' && p.source.url === url

export function createCatalog({ db, env = process.env, log = console, now = Date.now, get = null }: CreateCatalogOptions): PluginCatalogService {
  const call = async <T = unknown>(path: string, opts?: GwOptions): Promise<T> => db.gw(await db.bffToken(), path, opts) as Promise<T>
  const urls = (): string[] => String(env.PLUGIN_CATALOGS ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const httpHosts = (): string[] => hostsOf(env.PLUGIN_CATALOG_HTTP_HOSTS)
  const fetchBytes = (url: string, o: { etag?: string | null; max: number }): Promise<GuardedGetResponse> => (get ?? guardedGet)(url, { ...o, httpHosts: httpHosts() })
  const last = new Map<string, number>() // url → last attempt, for the 10 minute throttle
  const lastError = new Map<string, string>() // errors of a catalog that has no stored copy yet

  const rows = (): Promise<CatalogRow[]> => call<CatalogRow[]>('/data/plugin_catalog?select=*&order=url')
  const rowOf = async (url: string): Promise<CatalogRow | null> => (await call<CatalogRow[]>(`/data/plugin_catalog?url=eq.${enc(url)}`))[0] ?? null
  // Stored copies are never deleted (their generatedAt keeps rollback protection when a catalog is added back); one that is not
  // configured is hidden, and one whose signing key left PLUGIN_TRUSTED_KEYS is listed with an error but never used.
  const trustedKeyIds = (): Set<string> => { try { return new Set(parseTrustedKeys(env.PLUGIN_TRUSTED_KEYS).keys()) } catch { return new Set() } }
  const shown = async (): Promise<CatalogRow[]> => { const known = new Set(urls()); return (await rows()).filter((r) => r.url.startsWith('bundle:') || known.has(r.url)) }
  const usable = async (): Promise<CatalogRow[]> => { const t = trustedKeyIds(); return (await shown()).filter((r) => t.has(r.key_id)) }
  const expired = (r: CatalogRow): boolean => Date.parse(r.index.expires) < now()

  // Revoked + installed from this very catalog + enabled + from a verified index: switch it off, say why, and log a rejected run.
  async function applyRevocations(index: CatalogIndex, url: string): Promise<string[]> {
    const disabled: string[] = []
    for (const p of await listPlugins(db)) {
      if (!p.enabled || !fromCatalog(p, url)) continue
      const hit = index.revoked.find((r) => r.id === p.id && r.versions.includes(p.version))
      if (!hit) continue
      const reason = `Bị thu hồi: ${hit.reason}`
      await setDisabled(db, p.id, reason)
      await logRun(db, { log, plugin_id: p.id, version: p.version, job_id: 'thu-hoi', inputs: {}, outcome: 'rejected', message: reason })
      disabled.push(p.id)
    }
    return disabled
  }

  const verified = (bytes: Buffer, sigLine: string): string => {
    let keys
    try { keys = parseTrustedKeys(env.PLUGIN_TRUSTED_KEYS) } catch (e) { fail((e as Error).message) }
    if (!keys.size) fail('Chưa cấu hình khoá tin cậy PLUGIN_TRUSTED_KEYS')
    try { return verifyIndex(bytes, sigLine, keys).keyId } catch (e) { fail((e as Error).message) }
  }

  // bytes + signature line → verified, fresh, not older than the stored copy → stored → revocations applied.
  async function accept({ url, bytes, sigLine, etag = null, manifests = null }: { url: string | ((index: CatalogIndex) => string); bytes: Buffer; sigLine: string; etag?: string | null; manifests?: Record<string, string> | null }) {
    const keyId = verified(bytes, sigLine)
    const { index, problems } = parseIndex(bytes)
    if (!index) fail(`Danh mục không hợp lệ: ${problems[0]}`)
    if (Date.parse(index.expires) < now()) fail('Danh mục đã hết hạn')
    if (Date.parse(index.generatedAt) > now() + DAY_MS) fail('Danh mục có thời điểm tạo ở tương lai; không nhận')
    const key = typeof url === 'function' ? url(index) : url
    const old = await rowOf(key)
    if (old && key.startsWith('bundle:') && old.key_id !== keyId && trustedKeyIds().has(old.key_id)) fail('Gói cùng tên đã nhập bằng khoá ký khác vẫn còn tin cậy; không thay thế')
    if (old && Date.parse(index.generatedAt) < Date.parse(old.generated_at)) fail('Danh mục cũ hơn bản đã lưu, có thể bị đưa về bản cũ; không nhận')
    const body = { url: key, name: index.name, index: manifests ? { ...index, bundleManifests: manifests } : index, key_id: keyId,
      generated_at: index.generatedAt, fetched_at: new Date(now()).toISOString(), etag, error: null }
    await call('/data/plugin_catalog?on_conflict=url', { method: 'POST', prefer: 'resolution=merge-duplicates,return=representation', body })
    lastError.delete(key)
    return { index, keyId, disabled: await applyRevocations(index, key) }
  }

  async function load(url: string) {
    const old = await rowOf(url)
    // A copy signed by a key that is no longer trusted is fetched whole, never confirmed by an ETag.
    const reuse = old && trustedKeyIds().has(old.key_id)
    const res = await fetchBytes(url, { etag: reuse ? old.etag : null, max: MAX_INDEX })
    if (res.status === 304 && reuse) {
      if (expired(old)) fail('Danh mục đã hết hạn')
      await call(`/data/plugin_catalog?url=eq.${enc(url)}`, { method: 'PATCH', prefer: 'return=minimal', body: { fetched_at: new Date(now()).toISOString(), error: null } })
      return { index: old.index, keyId: old.key_id, disabled: await applyRevocations(old.index, url) }
    }
    const sig = await fetchBytes(`${url}.sig`, { max: 1024 })
    return accept({ url, bytes: res.body!, sigLine: sig.body!.toString('utf8'), etag: res.etag })
  }

  // A failed refresh keeps the last good copy and leaves its reason on it.
  const inflight = new Map<string, Promise<CatalogRefreshResult>>()
  const refresh = (url: string): Promise<CatalogRefreshResult> => {
    if (!inflight.has(url)) inflight.set(url, refreshOnce(url).finally(() => inflight.delete(url)))
    return inflight.get(url)!
  }
  async function refreshOnce(url: string): Promise<CatalogRefreshResult> {
    last.set(url, now())
    try { await load(url); return { url, ok: true } } catch (e) {
      const error = e instanceof HttpError ? e.message : 'Không làm mới được danh mục'
      if (!(e instanceof HttpError)) log.error?.({ err: e, url }, 'plugin catalog refresh')
      lastError.set(url, error)
      try { if (await rowOf(url)) await call(`/data/plugin_catalog?url=eq.${enc(url)}`, { method: 'PATCH', prefer: 'return=minimal', body: { error } }) } catch { /* the error is still in memory */ }
      return { url, ok: false, error }
    }
  }

  async function refreshAll({ force = false }: { force?: boolean } = {}): Promise<CatalogRefreshResult[]> {
    const results: CatalogRefreshResult[] = []
    for (const url of urls()) if (force || now() - (last.get(url) ?? 0) >= THROTTLE_MS) results.push(await refresh(url))
    return results
  }

  // The offline bundle: { index, signature, manifests }. Every relative manifest must be present and match its sha256.
  async function importBundle(b: unknown): Promise<CatalogBundleImportResult> {
    if (!b || typeof b !== 'object' || typeof (b as { index?: unknown }).index !== 'string' || typeof (b as { signature?: unknown }).signature !== 'string' || !(b as { manifests?: unknown }).manifests || typeof (b as { manifests?: unknown }).manifests !== 'object' || Array.isArray((b as { manifests?: unknown }).manifests)) fail('Gói ngoại tuyến phải có index, signature và manifests')
    if (Buffer.byteLength(JSON.stringify(b)) > MAX_BUNDLE) fail('Gói ngoại tuyến vượt quá 4 MB')
    const bytes = Buffer.from((b as { index: string }).index, 'utf8')
    verified(bytes, (b as { signature: string }).signature) // before anything in the bundle is read
    const { index } = parseIndex(bytes)
    const kept: Record<string, string> = {}
    for (const e of index?.plugins ?? []) {
      if (/^https:\/\//i.test(e.manifest)) continue
      const text = (b as { manifests: Record<string, unknown> }).manifests[e.manifest]
      if (typeof text !== 'string') fail(`Gói thiếu bản kê khai ${e.manifest}`)
      if (Buffer.byteLength(text) > MAX_MANIFEST) fail(`Bản kê khai ${e.manifest} vượt quá 64 KB`)
      if (sha256(Buffer.from(text, 'utf8')) !== e.sha256) fail(`Mã sha256 của ${e.manifest} không khớp danh mục`)
      kept[e.manifest] = text
    }
    const r = await accept({ url: (i) => `bundle:${i.name}`, bytes, sigLine: (b as { signature: string }).signature, manifests: kept })
    return { url: `bundle:${r.index.name}`, name: r.index.name, keyId: r.keyId, plugins: r.index.plugins.length, disabled: r.disabled }
  }

  async function catalogs(): Promise<CatalogSummary[]> {
    const stored = await shown()
    const trusted = trustedKeyIds()
    const seen = new Set(stored.map((r) => r.url))
    return [
      ...stored.map((r) => ({ url: r.url, name: r.name, keyId: r.key_id, generatedAt: r.generated_at, fetchedAt: r.fetched_at,
        error: !trusted.has(r.key_id) ? 'Khoá ký của danh mục này không còn trong PLUGIN_TRUSTED_KEYS' : r.error ?? (expired(r) ? 'Danh mục đã hết hạn' : null) })),
      ...urls().filter((u) => !seen.has(u)).map((url) => ({ url, name: null, keyId: null, generatedAt: null, fetchedAt: null, error: lastError.get(url) ?? 'Chưa tải được danh mục' })),
    ]
  }


  async function entries(): Promise<CatalogListedEntry[]> {
    const installed = new Map((await listPlugins(db)).map((p) => [p.id, p]))
    const out: CatalogListedEntry[] = []
    for (const r of await usable()) {
      // An expired index still blocks enabling (revokedReason), so its revoke list still labels the installed version; it offers nothing to install.
      if (!expired(r)) for (const e of r.index.plugins) {
        const hit = r.index.revoked.find((v) => v.id === e.id && v.versions.includes(e.version))
        const cur = installed.get(e.id)
        // An installed id is updated only from the source it came from; another source needs a confirmation, an older version is never offered.
        const state: CatalogEntryState = hit ? 'bi-thu-hoi' : !cur ? 'chua-cai' : !fromCatalog(cur, r.url) ? 'nguon-khac'
          : cur.version === e.version ? 'da-cai' : newer(e.version, cur.version) ? 'co-ban-moi' : 'cu-hon'
        out.push({ ...e, catalog: { url: r.url, name: r.name, keyId: r.key_id }, state, reason: hit?.reason ?? null, installedVersion: cur?.version ?? null, installedSource: cur ? sourceLabel(cur) : null })
      }
      // The installed version, revoked by the catalog it came from, may be gone from the index (plugin-ky build refuses to list a revoked
      // version): still show it as revoked. Another catalog's revoke never reaches here.
      for (const v of r.index.revoked) {
        const c = installed.get(v.id)
        if (!c || !fromCatalog(c, r.url) || !v.versions.includes(c.version) || r.index.plugins.some((e) => e.id === c.id && e.version === c.version)) continue
        out.push({ id: c.id, version: c.version, title: c.manifest?.title ?? c.id, description: c.manifest?.description, license: c.manifest?.license, author: c.manifest?.author, trust: null,
          catalog: { url: r.url, name: r.name, keyId: r.key_id }, state: 'bi-thu-hoi', reason: v.reason, installedVersion: c.version, installedSource: sourceLabel(c) })
      }
    }
    return out
  }

  // The manifest of catalog entry id@version, fetched (or taken from the bundle) and held to the index's sha256.
  async function manifestFor(id: string, version: string, catalogUrl: string | null = null): Promise<CatalogManifestFetch> {
    let revoked: CatalogRevocation | null = null
    for (const r of await usable()) {
      if (expired(r)) continue
      const e = r.index.plugins.find((p) => p.id === id && p.version === version)
      if (!e || (catalogUrl && r.url !== catalogUrl)) continue
      const hit = r.index.revoked.find((v) => v.id === id && v.versions.includes(version))
      if (hit) { revoked = hit; continue }
      let bytes: Buffer
      if (r.url.startsWith('bundle:')) {
        const text = r.index.bundleManifests?.[e.manifest]
        if (typeof text !== 'string') fail('Gói ngoại tuyến thiếu bản kê khai này')
        bytes = Buffer.from(text, 'utf8')
      } else {
        const u = resolveManifestUrl(e.manifest, r.url)
        if (!u) fail('Đường dẫn bản kê khai trong danh mục không hợp lệ')
        bytes = (await fetchBytes(u.href, { max: MAX_MANIFEST })).body!
      }
      if (sha256(bytes) !== e.sha256) fail('Mã sha256 của bản kê khai không khớp danh mục; từ chối cài')
      let json: { id?: unknown; version?: unknown } | null
      try { json = JSON.parse(bytes.toString('utf8')) } catch { fail('Bản kê khai không phải JSON hợp lệ') }
      if (json?.id !== id || json?.version !== version) fail('Bản kê khai không khớp id và phiên bản trong danh mục')
      return { json, source: { kind: 'catalog', url: r.url, keyId: r.key_id, sha256: e.sha256 }, catalog: { name: r.name, keyId: r.key_id, sha256: e.sha256 } }
    }
    if (revoked) fail(`Phiên bản này đã bị thu hồi: ${revoked.reason}`)
    fail('Không tìm thấy plugin này trong các danh mục')
  }

  // The reason a stored, trusted index revokes id@version: any configured catalog (a manual or URL install), or one source (an installed plugin).
  async function revokedReason(id: string, version: string, sourceUrl: string | null = null): Promise<string | null> {
    for (const r of await usable()) {
      if (sourceUrl && r.url !== sourceUrl) continue
      const hit = r.index.revoked.find((v) => v.id === id && v.versions.includes(version))
      if (hit) return hit.reason
    }
    return null
  }

  // The versions of id a stored, trusted index revokes (same scoping as revokedReason); [] when nothing is readable.
  // `rows` (from indexes()) lets a caller reading many ids load the stored catalogs once.
  async function revokedVersions(id: string, sourceUrl: string | null = null, rows: CatalogRow[] | null = null): Promise<string[]> {
    const out = new Set<string>()
    for (const r of rows ?? await usable()) if (!sourceUrl || r.url === sourceUrl) for (const v of r.index.revoked) if (v.id === id) v.versions.forEach((x) => out.add(x))
    return [...out]
  }

  // A manifest by URL, no signature: the caller warns and asks for confirmation.
  async function manifestAt(url: string): Promise<CatalogManifestFetch> {
    const bytes = (await fetchBytes(url, { max: MAX_MANIFEST })).body!
    let json: unknown
    try { json = JSON.parse(bytes.toString('utf8')) } catch { fail('Bản kê khai không phải JSON hợp lệ') }
    return { json, source: { kind: 'url', url, sha256: sha256(bytes) } }
  }

  function start(): void {
    const run = () => refreshAll({ force: true }).catch((err) => log.error?.({ err }, 'plugin catalog refresh'))
    run()
    setInterval(run, DAY_MS).unref()
  }

  return { revokedReason, revokedVersions, indexes: usable, refresh, refreshAll, importBundle, catalogs, entries, manifestFor, manifestAt, start, urls }
}
