// SPDX-License-Identifier: Apache-2.0
// Validates a catalog index.json (schema 1, spec §2). Never throws: problems are returned in Vietnamese.
import { PLUGIN_ID, SEMVER } from './manifest.ts'
import type { CatalogEntry, CatalogIndex, CatalogRevocation, CatalogTrust } from './types.ts'

export const MAX_INDEX = 1024 * 1024
export const MAX_ENTRIES = 500
export const TRUST: CatalogTrust[] = ['chinh-thuc', 'da-kiem', 'cong-dong']
const SHA256 = /^[0-9a-f]{64}$/
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,3})?Z$/
const SEGMENT = /^[A-Za-z0-9._~-]+$/
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max
const when = (v: unknown): v is string => typeof v === 'string' && ISO.test(v) && !Number.isNaN(Date.parse(v))
const pick = (o: Record<string, unknown>, keys: string[]): Record<string, unknown> => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]))
const ENTRY_KEYS = ['id', 'version', 'title', 'description', 'author', 'license', 'trust', 'manifest', 'sha256', 'publishedAt']
const REVOKED_KEYS = ['id', 'versions', 'reason', 'at']
const TOP_KEYS = ['schema', 'name', 'generatedAt', 'expires', 'plugins', 'revoked']

// A relative path of plain segments (no ".", "..", "%", whitespace, backslash) or a full https URL without userinfo.
// The character allowlist matters: URL resolution strips tabs/newlines and decodes %2e, so a literal ".." check is not enough.
export function manifestRefOk(p: unknown): p is string {
  if (typeof p !== 'string' || p === '' || p.length > 300 || /[\s\x00-\x1f\x7f]/.test(p)) return false
  if (/^https:\/\//i.test(p)) {
    try { const u = new URL(p); return u.protocol === 'https:' && !u.username && !u.password } catch { return false }
  }
  return p.split('/').every((s) => SEGMENT.test(s) && s !== '.' && s !== '..')
}

// Resolves a manifest ref against the index URL; null unless it stays on the index origin (and, for a relative ref, under the index directory).
export function resolveManifestUrl(ref: unknown, indexUrl: string): URL | null {
  if (!manifestRefOk(ref)) return null
  try {
    const base = new URL(indexUrl)
    const u = new URL(ref, base)
    if (u.origin !== base.origin || u.username || u.password) return null
    if (!/^https:/i.test(ref) && !u.pathname.startsWith(base.pathname.slice(0, base.pathname.lastIndexOf('/') + 1))) return null
    return u
  } catch { return null }
}

export function parseIndex(bytes: Buffer | Uint8Array): { index: CatalogIndex | null; problems: string[] } {
  const problems: string[] = []
  const bad = (p: string) => problems.push(p)
  if (bytes.length > MAX_INDEX) return { index: null, problems: ['Danh mục vượt quá 1 MB'] }
  let j: unknown
  try { j = JSON.parse(Buffer.from(bytes).toString('utf8')) } catch { return { index: null, problems: ['Danh mục không phải JSON hợp lệ'] } }
  if (!isObj(j)) return { index: null, problems: ['Danh mục phải là một đối tượng JSON'] }
  const unknown = (o: Record<string, unknown>, keys: string[], w: string): void => { for (const k of Object.keys(o)) if (!keys.includes(k)) bad(`${w}: khóa không được hỗ trợ ${k}`) }
  unknown(j, TOP_KEYS, 'Danh mục')
  if (j.schema !== 1) bad('schema phải là 1')
  if (!str(j.name, 100)) bad('name bắt buộc, tối đa 100 ký tự')
  if (!when(j.generatedAt)) bad('generatedAt phải là thời điểm ISO 8601 UTC, ví dụ 2026-11-24T00:00:00Z')
  if (!when(j.expires)) bad('expires phải là thời điểm ISO 8601 UTC, ví dụ 2026-11-24T00:00:00Z')
  else if (when(j.generatedAt) && Date.parse(j.expires) <= Date.parse(j.generatedAt)) bad('expires phải sau generatedAt')
  const plugins: CatalogEntry[] = []
  const revoked: CatalogRevocation[] = []
  const listed = new Set<string>()
  if (!Array.isArray(j.plugins)) bad('plugins phải là một danh sách')
  else {
    if (j.plugins.length > MAX_ENTRIES) bad(`plugins có tối đa ${MAX_ENTRIES} mục`)
    j.plugins.slice(0, MAX_ENTRIES).forEach((e: unknown, i: number) => {
      const w = `plugins[${i}]`
      if (!isObj(e)) return bad(`${w}: phải là một đối tượng`)
      unknown(e, ENTRY_KEYS, w)
      if (!(typeof e.id === 'string' && e.id.length <= 29 && PLUGIN_ID.test(e.id))) bad(`${w}: id không hợp lệ`)
      if (!(typeof e.version === 'string' && e.version.length <= 64 && SEMVER.test(e.version))) bad(`${w}: version phải theo SemVer`)
      if (listed.has(`${e.id}@${e.version}`)) bad(`${w}: ${e.id}@${e.version} bị trùng`)
      listed.add(`${e.id}@${e.version}`)
      if (!str(e.title, 60)) bad(`${w}: title bắt buộc, tối đa 60 ký tự`)
      if (e.description !== undefined && !(typeof e.description === 'string' && e.description.length <= 300)) bad(`${w}: description tối đa 300 ký tự`)
      if (!(isObj(e.author) && str(e.author.name, 100))) bad(`${w}: author.name bắt buộc`)
      if (!str(e.license, 100)) bad(`${w}: license bắt buộc`)
      if (!TRUST.includes(e.trust as CatalogTrust)) bad(`${w}: trust phải là ${TRUST.join(', ')}`)
      if (!manifestRefOk(e.manifest)) bad(`${w}: manifest phải là đường dẫn tương đối gồm chữ, số, ".", "_", "-", "~" (không có ".." hoặc "%") hoặc địa chỉ https`)
      if (!(typeof e.sha256 === 'string' && SHA256.test(e.sha256))) bad(`${w}: sha256 phải gồm 64 ký tự hex thường`)
      if (!when(e.publishedAt)) bad(`${w}: publishedAt phải là thời điểm ISO 8601 UTC`)
      if (isObj(e.author)) e = { ...e, author: pick(e.author, ['name']) }
      plugins.push(pick(e as Record<string, unknown>, ENTRY_KEYS) as CatalogEntry)
    })
  }
  if (!Array.isArray(j.revoked)) bad('revoked phải là một danh sách')
  else {
    if (j.revoked.length > MAX_ENTRIES) bad(`revoked có tối đa ${MAX_ENTRIES} mục`)
    const ids = new Set<string>()
    j.revoked.slice(0, MAX_ENTRIES).forEach((r: unknown, i: number) => {
      const w = `revoked[${i}]`
      if (!isObj(r)) return bad(`${w}: phải là một đối tượng`)
      unknown(r, REVOKED_KEYS, w)
      if (!(typeof r.id === 'string' && r.id.length <= 29 && PLUGIN_ID.test(r.id))) bad(`${w}: id không hợp lệ`)
      if (ids.has(r.id as string)) bad(`${w}: id ${r.id} bị trùng, hãy gộp các phiên bản vào một mục`)
      ids.add(r.id as string)
      if (!(Array.isArray(r.versions) && r.versions.length >= 1 && r.versions.length <= 50 && r.versions.every((v) => typeof v === 'string' && v.length <= 64 && SEMVER.test(v)))) bad(`${w}: versions phải là danh sách từ 1 đến 50 phiên bản SemVer`)
      else for (const v of r.versions) if (listed.has(`${r.id}@${v}`)) bad(`${w}: ${r.id}@${v} vừa được liệt kê vừa bị thu hồi`)
      if (!str(r.reason, 300)) bad(`${w}: reason bắt buộc, tối đa 300 ký tự`)
      if (!when(r.at)) bad(`${w}: at phải là thời điểm ISO 8601 UTC`)
      revoked.push(pick(r, REVOKED_KEYS) as CatalogRevocation)
    })
  }
  return { index: problems.length ? null : { ...pick(j, TOP_KEYS), plugins, revoked } as CatalogIndex, problems }
}
