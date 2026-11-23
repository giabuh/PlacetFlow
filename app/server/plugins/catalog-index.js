// SPDX-License-Identifier: Apache-2.0
// Validates a catalog index.json (schema 1, spec §2). Never throws: problems are returned in Vietnamese.
import { PLUGIN_ID, SEMVER } from './manifest.js'

export const MAX_INDEX = 1024 * 1024
export const MAX_ENTRIES = 500
export const TRUST = ['chinh-thuc', 'da-kiem', 'cong-dong']
const SHA256 = /^[0-9a-f]{64}$/
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v, max) => typeof v === 'string' && v.trim() !== '' && v.length <= max
const when = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\dT/.test(v) && !Number.isNaN(Date.parse(v))

// A relative path (no "..", no scheme, no absolute) or a full https URL.
export function manifestRefOk(p) {
  if (typeof p !== 'string' || p === '' || p.length > 300) return false
  if (/^https:\/\//i.test(p)) { try { return new URL(p).protocol === 'https:' } catch { return false } }
  if (/^[a-z][a-z0-9+.-]*:/i.test(p) || p.startsWith('/') || p.includes('\\') || p.includes('\0')) return false
  return !p.split('/').some((s) => s === '..' || s === '.' || s === '')
}

export function parseIndex(bytes) {
  const problems = []
  const bad = (p) => problems.push(p)
  if (bytes.length > MAX_INDEX) return { index: null, problems: ['Danh mục vượt quá 1 MB'] }
  let j
  try { j = JSON.parse(Buffer.from(bytes).toString('utf8')) } catch { return { index: null, problems: ['Danh mục không phải JSON hợp lệ'] } }
  if (!isObj(j)) return { index: null, problems: ['Danh mục phải là một đối tượng JSON'] }
  if (j.schema !== 1) bad('schema phải là 1')
  if (!str(j.name, 100)) bad('name bắt buộc, tối đa 100 ký tự')
  if (!when(j.generatedAt)) bad('generatedAt phải là thời điểm ISO 8601')
  if (!when(j.expires)) bad('expires phải là thời điểm ISO 8601')
  if (!Array.isArray(j.plugins)) bad('plugins phải là một danh sách')
  else {
    if (j.plugins.length > MAX_ENTRIES) bad(`plugins có tối đa ${MAX_ENTRIES} mục`)
    const seen = new Set()
    j.plugins.slice(0, MAX_ENTRIES).forEach((e, i) => {
      const w = `plugins[${i}]`
      if (!isObj(e)) return bad(`${w}: phải là một đối tượng`)
      if (!(typeof e.id === 'string' && e.id.length <= 29 && PLUGIN_ID.test(e.id))) bad(`${w}: id không hợp lệ`)
      if (!(typeof e.version === 'string' && e.version.length <= 64 && SEMVER.test(e.version))) bad(`${w}: version phải theo SemVer`)
      if (seen.has(`${e.id}@${e.version}`)) bad(`${w}: ${e.id}@${e.version} bị trùng`)
      seen.add(`${e.id}@${e.version}`)
      if (!str(e.title, 60)) bad(`${w}: title bắt buộc, tối đa 60 ký tự`)
      if (e.description !== undefined && !(typeof e.description === 'string' && e.description.length <= 300)) bad(`${w}: description tối đa 300 ký tự`)
      if (!(isObj(e.author) && str(e.author.name, 100))) bad(`${w}: author.name bắt buộc`)
      if (!str(e.license, 100)) bad(`${w}: license bắt buộc`)
      if (!TRUST.includes(e.trust)) bad(`${w}: trust phải là ${TRUST.join(', ')}`)
      if (!manifestRefOk(e.manifest)) bad(`${w}: manifest phải là đường dẫn tương đối không có ".." hoặc địa chỉ https`)
      if (!(typeof e.sha256 === 'string' && SHA256.test(e.sha256))) bad(`${w}: sha256 phải gồm 64 ký tự hex thường`)
      if (!when(e.publishedAt)) bad(`${w}: publishedAt phải là thời điểm ISO 8601`)
    })
  }
  if (!Array.isArray(j.revoked)) bad('revoked phải là một danh sách')
  else {
    if (j.revoked.length > MAX_ENTRIES) bad(`revoked có tối đa ${MAX_ENTRIES} mục`)
    j.revoked.slice(0, MAX_ENTRIES).forEach((r, i) => {
      const w = `revoked[${i}]`
      if (!isObj(r)) return bad(`${w}: phải là một đối tượng`)
      if (!(typeof r.id === 'string' && r.id.length <= 29 && PLUGIN_ID.test(r.id))) bad(`${w}: id không hợp lệ`)
      if (!(Array.isArray(r.versions) && r.versions.length >= 1 && r.versions.length <= 100 && r.versions.every((v) => typeof v === 'string' && SEMVER.test(v)))) bad(`${w}: versions phải là danh sách SemVer`)
      if (!str(r.reason, 300)) bad(`${w}: reason bắt buộc, tối đa 300 ký tự`)
      if (!when(r.at)) bad(`${w}: at phải là thời điểm ISO 8601`)
    })
  }
  return { index: problems.length ? null : j, problems }
}
