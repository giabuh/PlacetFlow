// SPDX-License-Identifier: Apache-2.0
// Checks a plugin manifest (plugin.json, schemas 1 and 2) before it is stored: the only description of a third-party block the
// core trusts. Unknown keys are refused, not ignored: a key we do not read is a promise we do not keep.
import type { ManifestCheckResult, PluginManifest } from './types.ts'

export const MAX_MANIFEST = 64 * 1024
export const PLUGIN_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(-[0-9A-Za-z.-]+)?(\+[0-9A-Za-z.-]+)?$/
const SPDX = /^[A-Za-z0-9.+-]+( (AND|OR|WITH) [A-Za-z0-9.+-]+)*$/
const ITEM_ID = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/
const HOST = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/
const TOP = ['$schema', 'schema', 'id', 'version', 'license', 'title', 'description', 'config', 'reads', 'writes', 'ports', 'tryResult', 'egress', 'author', 'homepage', 'repository', 'runtime', 'minCore']
export const IMAGE_REF = /^[a-z0-9./_:-]+@sha256:[0-9a-f]{64}$/
const VALUE_TYPES = ['string', 'long']

export const majorOf = (version: string): number => Number(String(version).split('.')[0])
export const topicOf = (m: Pick<PluginManifest, 'id' | 'version'>): string => `plugin.${m.id}.v${majorOf(m.version)}`

const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const str = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() !== '' && v.length <= max
const httpsUrl = (v: unknown): boolean => {
  if (typeof v !== 'string' || v.length > 300) return false
  try { return new URL(v).protocol === 'https:' } catch { return false }
}
const typed = (type: string, v: unknown): boolean => (type === 'long' ? Number.isSafeInteger(v) : typeof v === 'string' && v.length <= 2000)

const INTERFACE = ['config', 'reads', 'writes', 'ports', 'tryResult']
const OP_KEYS = ['id', 'kind', 'title', 'description', ...INTERFACE]
const TOP_V2 = [...TOP.filter((key) => !INTERFACE.includes(key)), 'operations']

function checkContract(json: Record<string, unknown>, bad: (why: string) => void) {
  const list = (name: string, max: number, each: (it: Record<string, unknown>, where: string) => void): unknown[] => {
    const v = json[name]
    if (!Array.isArray(v)) return bad(`${name} phải là một danh sách`), []
    if (v.length > max) bad(`${name} có tối đa ${max} mục`)
    const seen = new Set<string>()
    v.forEach((it, i) => {
      if (!isObj(it) || typeof it.id !== 'string' || !ITEM_ID.test(it.id)) return bad(`${name}[${i}]: id không hợp lệ`)
      if (seen.has(it.id)) bad(`${name}: id ${it.id} bị trùng`)
      seen.add(it.id)
      each(it, `${name}.${it.id}`)
    })
    return v
  }
  const keys = (it: Record<string, unknown>, allowed: string[], where: string): void => { for (const k of Object.keys(it)) if (!allowed.includes(k)) bad(`${where}: khóa không được hỗ trợ ${k}`) }
  const label = (it: Record<string, unknown>, where: string, max = 60): void => { if (!str(it.label, max)) bad(`${where}: label bắt buộc, tối đa ${max} ký tự`) }

  list('config', 20, (it, w) => {
    keys(it, ['id', 'label', 'type', 'options', 'required'], w); label(it, w)
    if (!['string', 'long', 'enum'].includes(it.type as string)) bad(`${w}: type phải là string, long hoặc enum`)
    if (it.required !== undefined && typeof it.required !== 'boolean') bad(`${w}: required phải là true hoặc false`)
    if (it.type === 'enum') {
      if (!Array.isArray(it.options) || it.options.length < 1 || it.options.length > 30) bad(`${w}: enum cần từ 1 đến 30 lựa chọn`)
      else it.options.forEach((o, i) => { if (!isObj(o) || !str(o.value, 60) || !str(o.label, 60) || Object.keys(o).length !== 2) bad(`${w}.options[${i}] cần đúng value và label`) })
    } else if (it.options !== undefined) bad(`${w}: chỉ kiểu enum mới có options`)
  })
  const valueList = (name: string) => list(name, 20, (it, w) => {
    keys(it, ['id', 'label', 'type'], w); label(it, w)
    if (!VALUE_TYPES.includes(it.type as string)) bad(`${w}: type phải là string hoặc long`)
  })
  valueList('reads')
  const writes = valueList('writes')
  if (writes.some((w) => (w as { id?: unknown } | null)?.id === 'port')) bad('writes không được có id "port"')
  const ports = list('ports', 5, (it, w) => { keys(it, ['id', 'label'], w); label(it, w, 40) })
  if (Array.isArray(json.ports) && json.ports.length < 1) bad('ports cần ít nhất 1 nhánh ra')

  const t = json.tryResult
  if (!isObj(t) || Object.keys(t).some((k) => k !== 'port' && k !== 'writes')) bad('tryResult cần đúng port và writes')
  else {
    if (!ports.some((p) => (p as { id?: unknown } | null)?.id === t.port)) bad('tryResult.port phải là một trong ports')
    const tw = isObj(t.writes) ? t.writes : null
    if (!tw) bad('tryResult.writes phải là một đối tượng')
    else {
      const declared = new Map(writes.filter(isObj).map((w) => [w.id as string, w.type as string]))
      if (Object.keys(tw).length !== declared.size || [...declared].some(([id, type]) => !Object.hasOwn(tw, id) || !typed(type, tw[id])))
        bad('tryResult.writes phải có đúng các biến trong writes, đúng kiểu')
    }
  }
}

export function checkManifest(json: unknown): ManifestCheckResult {
  const problems: string[] = []
  const bad = (p: string) => problems.push(p)
  if (!isObj(json)) return { manifest: null, problems: ['Tệp mô tả phải là một đối tượng JSON'] }
  if (Buffer.byteLength(JSON.stringify(json)) > MAX_MANIFEST) bad('Tệp mô tả vượt quá 64 KB')
  for (const k of Object.keys(json)) if (!(json.schema === 2 ? TOP_V2 : TOP).includes(k)) bad(`Khóa không được hỗ trợ: ${k}`)
  if (json.schema !== 1 && json.schema !== 2) bad('schema phải là 1 hoặc 2')
  if (!(typeof json.id === 'string' && json.id.length <= 29 && PLUGIN_ID.test(json.id))) bad('id chỉ gồm chữ thường, số và dấu gạch ngang, tối đa 29 ký tự')
  if (!(typeof json.version === 'string' && SEMVER.test(json.version))) bad('version phải theo SemVer, ví dụ 1.0.0')
  if (!(typeof json.license === 'string' && SPDX.test(json.license))) bad('license phải là mã SPDX, ví dụ Apache-2.0')
  if (!str(json.title, 60)) bad('title bắt buộc, tối đa 60 ký tự')
  if (json.description !== undefined && !(typeof json.description === 'string' && json.description.length <= 300)) bad('description tối đa 300 ký tự')

  if (json.schema === 2) {
    if (typeof json.version === 'string' && (json.version.length > 80 || !Number.isSafeInteger(majorOf(json.version)) || majorOf(json.version) < 1)) bad('Phiên bản thao tác cần major dương và tối đa 80 ký tự')
    if (!Array.isArray(json.operations) || !json.operations.length || json.operations.length > 20) bad('operations cần từ 1 đến 20 thao tác')
    else {
      const seen = new Set<string>()
      json.operations.forEach((op, index) => {
        const where = 'operations[' + index + ']'
        if (!isObj(op) || typeof op.id !== 'string' || !ITEM_ID.test(op.id)) return bad(where + ': id không hợp lệ')
        if (seen.has(op.id)) bad(where + ': id bị trùng')
        seen.add(op.id)
        for (const k of Object.keys(op)) if (!OP_KEYS.includes(k)) bad(where + ': khóa không được hỗ trợ ' + k)
        if (op.kind !== 'action') bad(where + ': kind phải là action')
        if (!str(op.title, 60)) bad(where + ': title bắt buộc, tối đa 60 ký tự')
        if (op.description !== undefined && !(typeof op.description === 'string' && op.description.length <= 300)) bad(where + ': description tối đa 300 ký tự')
        checkContract(op, (why) => bad(where + '.' + why))
      })
    }
  } else checkContract(json, bad)
  if (!Array.isArray(json.egress) || json.egress.length > 20 || json.egress.some((h) => typeof h !== 'string' || !HOST.test(h)))
    bad('egress là danh sách tối đa 20 tên máy, không có http:// hay đường dẫn')
  for (const k of ['homepage', 'repository']) if (json[k] !== undefined && !httpsUrl(json[k])) bad(`${k} phải là địa chỉ https, tối đa 300 ký tự`)
  if (json.author !== undefined) {
    const a = json.author
    if (!isObj(a) || Object.keys(a).some((k) => k !== 'name' && k !== 'url')) bad('author cần đúng name và url (tùy chọn)')
    else {
      if (!str(a.name, 80)) bad('author.name bắt buộc, tối đa 80 ký tự')
      if (a.url !== undefined && !httpsUrl(a.url)) bad('author.url phải là địa chỉ https, tối đa 300 ký tự')
    }
  }
  if (json.runtime !== undefined) {
    const r = json.runtime
    if (!isObj(r) || Object.keys(r).some((k) => k !== 'image')) bad('runtime chỉ có khóa image')
    else if (!(typeof r.image === 'string' && r.image.length <= 300 && IMAGE_REF.test(r.image))) bad('Ảnh container phải ghim theo mã sha256')
  }
  if (json.minCore !== undefined && !(typeof json.minCore === 'string' && SEMVER.test(json.minCore))) bad('minCore phải theo SemVer, ví dụ 1.2.0')
  return problems.length ? { manifest: null, problems } : { manifest: json as PluginManifest, problems }
}

// shortcut: compares major.minor.patch only (a pre-release suffix is ignored), enough for a floor on the core version.
const core3 = (v: string): number[] => String(v).split(/[-+]/)[0].split('.').map(Number)
export function checkCoreVersion(manifest: { minCore?: string } | null | undefined, coreVersion: string): string | null {
  if (!manifest?.minCore) return null
  const [a, b] = [core3(manifest.minCore), core3(coreVersion)]
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i] ? `Tiện ích cần PlacetFlow từ ${manifest.minCore}` : null
  return null
}
