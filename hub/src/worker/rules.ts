// SPDX-License-Identifier: Apache-2.0
// What the hub accepts. Plugins: the core's own manifest check. Packs: a structural check only; the core's pack preview
// does the full check when a business imports the files.
import { checkManifest, MAX_MANIFEST, SEMVER } from '../../../app/server/plugins/manifest.ts'
import { parseXml } from '../../../app/server/workflow/bpmn.ts'
import { flowGraph, graphJson } from '../../../app/server/workflow/progress.ts'
import type { CheckPackInput, PackCheckResult, PackFile, PackNeed, PluginCheckResult, Tag, VersionRuleInput } from './types.ts'

export const TAGS: Tag[] = [
  { id: 'ke-toan', label: 'Kế toán' }, { id: 'mua-sam', label: 'Mua sắm' }, { id: 'nhan-su', label: 'Nhân sự' },
  { id: 'hanh-chinh', label: 'Hành chính' }, { id: 'cong-van', label: 'Công văn' }, { id: 'kiem-tra-du-lieu', label: 'Kiểm tra dữ liệu' },
  { id: 'thong-bao', label: 'Thông báo' }, { id: 'giao-duc', label: 'Giáo dục' }, { id: 'khac', label: 'Khác' },
]
const TAG_IDS = new Set(TAGS.map((t) => t.id))
const SLUG = /^[a-z0-9-]{3,40}$/
const MAX_FILES = 40
const MAX_PACK = 1024 * 1024
const KNOWN = new Set(['goi.json', 'mo-ta.txt', 'don-vi.csv', 'dinh-muc.csv'])
const bytes = (s: string): number => new TextEncoder().encode(s).length

// Reads a CSV the way the core's goi/parse.ts readCsv does: separator from the header row, quoted fields, columns by name.
// shortcut: splitLine is copied from goi/parse.ts because importing that module pulls node:http into the Worker.
function splitLine(line: string, sep: string): string[] {
  const out: string[] = []
  let cur = '', quoted = false
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (quoted) {
      if (c === '"' && line[i + 1] === '"') { cur += '"'; i++ } else if (c === '"') quoted = false
      else cur += c
    } else if (c === '"' && !cur) quoted = true
    else if (c === sep) { out.push(cur); cur = '' } else cur += c
  }
  out.push(cur)
  return out.map((v) => v.trim())
}
export function csvRows(text: string | undefined): Record<string, string>[] {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r\n|\r|\n/)
  const first = lines.findIndex((l) => l.trim())
  if (first < 0) return []
  const sep = lines[first].split(';').length > lines[first].split(',').length ? ';' : ','
  const header = splitLine(lines[first], sep).map((h) => h.toLowerCase())
  return lines.slice(first + 1).filter((l) => l.replace(/[;,]/g, '').trim())
    .map((l) => { const cells = splitLine(l, sep); return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ''])) })
}

export const fold = (s: unknown): string => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

export function cmpSemver(a: string, b: string): number {
  const [na, pa] = a.split('+')[0].split(/-(.*)/s), [nb, pb] = b.split('+')[0].split(/-(.*)/s)
  const x = na.split('.').map(Number), y = nb.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  if (!pa || !pb) return pa ? -1 : pb ? 1 : 0
  return pa === pb ? 0 : pa < pb ? -1 : 1 // shortcut: pre-release ids compared as text, enough to order a hub's uploads
}

export function checkTags(tags: unknown): string[] {
  if (!Array.isArray(tags) || tags.length < 1 || tags.length > 3) return ['Chọn từ 1 đến 3 nhãn']
  const bad = tags.filter((t) => !TAG_IDS.has(t as string))
  return bad.length ? [`Nhãn không có trong danh sách: ${bad.join(', ')}`] : []
}

export function checkVersionRules({ uploaderId, owner, versions, version }: VersionRuleInput): string[] {
  if (owner !== null && owner !== uploaderId) return ['Tên này thuộc về người khác; hãy chọn tên khác']
  if (versions.some((v) => v.version === version)) return [`Phiên bản ${version} đã có`]
  const top = versions.filter((v) => v.status === 'approved').map((v) => v.version).sort(cmpSemver).at(-1)
  return top && cmpSemver(version, top) <= 0 ? [`Phiên bản phải cao hơn ${top}`] : []
}

export function checkPlugin(text: unknown): PluginCheckResult {
  if (bytes(String(text)) > MAX_MANIFEST) return { problems: ['Tệp plugin.json vượt quá 64 KB'], warnings: [], manifest: null }
  let json: unknown
  try { json = JSON.parse(String(text).replace(/^\uFEFF/, '')) } catch { return { problems: ['plugin.json không phải JSON hợp lệ'], warnings: [], manifest: null } }
  const { manifest, problems } = checkManifest(json)
  const warnings = manifest && !manifest.repository && !manifest.runtime?.image
    ? ['Chưa có mã nguồn hoặc ảnh container: doanh nghiệp sẽ không chạy được plugin này'] : []
  return { problems, warnings, manifest }
}

export function checkPack({ slug, version, files }: CheckPackInput): PackCheckResult {
  const out: PackCheckResult = { problems: [], warnings: [], title: '', description: '', needs: null, graphs: [], content: '' }
  const bad = (p: string) => out.problems.push(p)
  if (!SLUG.test(String(slug ?? ''))) bad('Mã gói chỉ gồm chữ thường không dấu, số và gạch ngang, 3 đến 40 ký tự')
  if (!SEMVER.test(String(version ?? ''))) bad('Phiên bản phải theo SemVer, ví dụ 1.0.0')
  if (!Array.isArray(files) || !files.length || !files.every((f: { name?: unknown; content?: unknown } | null | undefined) => typeof f?.name === 'string' && typeof f?.content === 'string')) { bad('Hãy chọn các tệp của gói'); return out }
  if (files.length > MAX_FILES) { bad(`Gói tối đa ${MAX_FILES} tệp`); return out }
  if (files.reduce((n: number, f: PackFile) => n + bytes(f.content), 0) > MAX_PACK) { bad('Gói vượt quá 1 MB'); return out }
  const byName = new Map<string, string>(files.map((f: PackFile) => [f.name.toLowerCase(), f.content]))
  if (byName.size !== files.length) bad('Có hai tệp trùng tên (không phân biệt hoa thường)')
  let goi: { ten?: unknown; nguon?: unknown; plugins?: unknown } | null = null
  try { goi = JSON.parse((byName.get('goi.json') ?? '').replace(/^\uFEFF/, '')) } catch { /* reported below */ }
  if (!goi || typeof goi !== 'object' || Array.isArray(goi) || !String(goi.ten ?? '').trim()) bad('Thiếu goi.json hợp lệ có trường "ten"')
  const declared = new Set((Array.isArray(goi?.nguon) ? goi.nguon : []).map((d: { tep?: unknown } | null | undefined) => String(d?.tep ?? '').toLowerCase()))
  for (const name of byName.keys()) {
    if (name.includes('/') || name.includes('\\')) bad(`"${name}": tên tệp không có thư mục; hãy chọn từng tệp`)
    else if (name === 'nhan-vien.csv') { if (csvRows(byName.get(name)).length) bad('Kho công khai không nhận danh sách nhân viên (dữ liệu cá nhân); chỉ để dòng tiêu đề') }
    else if (!KNOWN.has(name) && !declared.has(name) && !name.endsWith('.bpmn20.xml') && !name.endsWith('.dmn')) bad(`Không dùng được tệp "${name}"`)
  }
  const units = byName.get('don-vi.csv')
  if (!units) bad('Thiếu tệp don-vi.csv')
  else {
    if (csvRows(units).some((r) => r.truong)) bad('Kho công khai: để trống cột truong trong don-vi.csv; doanh nghiệp điền trưởng đơn vị sau khi cài')
  }
  if (goi && goi.plugins !== undefined) {
    const ok = Array.isArray(goi.plugins) && goi.plugins.every((p: { id?: unknown; minVersion?: unknown } | null | undefined) => p && typeof p.id === 'string' && typeof p.minVersion === 'string' && SEMVER.test(p.minVersion))
    if (ok) out.needs = (goi.plugins as PackNeed[]).map(({ id, minVersion }) => ({ id, minVersion }))
    else bad('goi.json: plugins phải là danh sách { id, minVersion }')
  }
  const processes = [...byName.keys()].filter((n) => n.endsWith('.bpmn20.xml'))
  if (!processes.length) bad('Gói cần ít nhất một quy trình (.bpmn20.xml)')
  for (const name of [...byName.keys()].filter((n) => n.endsWith('.xml') || n.endsWith('.dmn'))) {
    let doc: ReturnType<typeof parseXml>
    try { doc = parseXml(byName.get(name)) } catch (e) { bad(`${name}: ${(e as Error).message}`); continue }
    if (name.endsWith('.bpmn20.xml')) {
      const graph = graphJson(flowGraph(doc))
      if (!graph.start) bad(`${name}: quy trình không có sự kiện bắt đầu`)
      const proc = doc.getElementsByTagNameNS('http://www.omg.org/spec/BPMN/20100524/MODEL', 'process')[0]
      out.graphs.push({ key: name.replace(/\.bpmn20\.xml$/, ''), name: proc?.getAttribute('name') || name, graph })
    }
  }
  out.title = String(goi?.ten ?? '').trim()
  out.description = (byName.get('mo-ta.txt') ?? '').trim().slice(0, 4000)
  // The core requires nhan-vien.csv; a header-only one keeps people out of the public hub and still imports.
  const kept = files.map(({ name, content }: PackFile) => ({ name, content }))
  if (!byName.has('nhan-vien.csv')) kept.push({ name: 'nhan-vien.csv', content: 'ma,ho_ten,don_vi,chuc_vu\n' })
  out.content = JSON.stringify(kept)
  return out
}
