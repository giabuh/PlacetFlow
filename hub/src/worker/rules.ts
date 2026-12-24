// SPDX-License-Identifier: Apache-2.0
// What the hub accepts. Plugins: the core's own manifest check. Packs: a structural check only; the core's pack preview
// does the full check when a business imports the files.
import { RESOURCE, resource } from '../../../app/server/studio/resource.ts'
import { runnable } from '../resources.ts'
import { graphToPackage } from '../../../app/server/canvas/write.ts'
import { flowOf, resolveApp, type ResolvedBlock } from '../../../app/server/studio/app.ts'
import type { Block } from '../../../app/server/studio/workspace.ts'
import { reviewPackage } from '../../../app/server/studio/effects.ts'
import { openPackage, type LinkRequirement, type Package, type Problems } from '../../../app/server/studio/package.ts'
import { isSolution } from '../../../app/server/studio/solution.ts'
import { FILE, manifestProblem, type Manifest } from '../../../app/server/studio/enrollment/manifest.ts'
import { checkManifest, MAX_MANIFEST, SEMVER } from '../../../app/server/plugins/manifest.ts'
import { parseXml, dataObjects, parsePlugins } from '../../../app/server/workflow/bpmn.ts'
import { checks, checkName } from '../../../app/server/studio/enrollment/parallel.ts'
import { REJECTED_END_ID, APPROVED_END_ID, flowGraph, graphJson } from '../../../app/server/workflow/progress.ts'
import type { ApplicationView, CheckPackInput, OutlineBlock, PackCheckResult, PackFile, PackNeed, PluginCheckResult, Tag, VersionRuleInput } from './types.ts'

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

// Every word somewhere, in any order: "thue ma so" finds "Kiểm tra mã số thuế".
export const matches = (text: string, needle: string): boolean => needle.split(' ').every((w) => text.includes(w))

export function cmpSemver(a: string, b: string): number {
  const [na, pa] = a.split('+')[0].split(/-(.*)/s), [nb, pb] = b.split('+')[0].split(/-(.*)/s)
  const x = na.split('.').map(Number), y = nb.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  if (!pa || !pb) return pa ? -1 : pb ? 1 : 0
  return pa === pb ? 0 : pa < pb ? -1 : 1 // shortcut: pre-release ids compared as text, enough to order a hub's uploads
}

export function checkTags(tags: unknown): string[] {
  if (!Array.isArray(tags) || tags.length < 1 || tags.length > 3) return ['Chọn từ 1 đến 3 chủ đề']
  const bad = tags.filter((t) => !TAG_IDS.has(t as string))
  return bad.length ? [`Chủ đề không có trong danh sách: ${bad.join(', ')}`] : []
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
  const warnings = manifest && !runnable({ image: manifest.runtime?.image, repository: manifest.repository })
    ? ['Chưa kèm bản chạy: thiếu cả ảnh container (runtime.image) lẫn mã nguồn (repository). Kho sẽ ghi “Chưa cài được” cho tiện ích này.'] : []
  return { problems, warnings, manifest }
}

// Formats 2 and 3 as one package. Undefined for format 1, which has its own check.
function applicationPackage(raw: unknown, text: string): Package | Problems | undefined {
  const format = String((raw as { format?: unknown } | null)?.format)
  return isSolution(raw) || /^placetflow-application\/(?![12]$)\d+$/.test(format) ? openPackage(text) : undefined
}
// What the detail page shows of an application: its pages as an employee's screen is laid out, never live data.
export function applicationView(files: PackFile[]): ApplicationView | null {
  const text = files.find((f) => f.name.toLowerCase() === FILE)?.content
  if (!text) return null
  const pkg = applicationPackage(JSON.parse(text), text)
  if (!pkg || 'problems' in pkg) return null
  const { slots, effects } = reviewPackage(pkg)
  let cut = false
  const first = <T>(list: T[], max: number): T[] => { cut ||= list.length > max; return list.slice(0, max) }
  // Every page can list every field, so a small file has a very large outline. What a group may do and what a person has to
  // agree to come before the rest.
  let names = OUTLINE.names
  const outline = ({ id, type, title, text, view, register, fields, children }: ResolvedBlock): OutlineBlock => {
    const shown = fields && first(fields, Math.min(names, OUTLINE.fields)).map(({ name, required }) => ({ name, required }))
    names -= shown?.length ?? 0
    return { id, type, title, text, view, register, ...(fields && { fields: shown, more: fields.length - shown!.length }), ...(children && { children: children.map(outline) }) }
  }
  const pages = first(resolveApp(flowOf(pkg.graph), pkg.graph.process.workspace).pages, OUTLINE.pages)
    .map(({ id, kind, title, audience, generated, blocks }) => ({ id, kind, title, audience, generated, blocks: blocks.map(outline) }))
  return { pages, slots: slots.map(({ id, label, uses }) => ({ id, label, uses: first(uses, OUTLINE.uses), more: Math.max(0, uses.length - OUTLINE.uses) })),
    effects: first([...effects].sort((a, b) => Number(b.ask) - Number(a.ask)), OUTLINE.effects).map(({ key: _, ...e }) => e),
    registers: pkg.registers, links: pkg.requirements.filter((r): r is LinkRequirement => r.kind !== undefined), cut }
}
const OUTLINE = { pages: 60, fields: 40, names: 3000, uses: 30, effects: 200 }

// The outline of a shared page layout. No workflow is known here, so a field shows its given label or its id.
export function layoutView(files: PackFile[]): ResolvedBlock[] | null {
  const text = files.find((f) => f.name.toLowerCase() === RESOURCE)?.content
  const item = text ? resource(JSON.parse(text)) : undefined
  if (item?.kind !== 'page') return null
  const outline = ({ fields, children, ...b }: Block): ResolvedBlock => ({ ...b,
    ...(fields && { fields: [...new Set([...fields.order ?? [], ...Object.keys(fields.labels ?? {})])].map((id) => ({ id, name: fields.labels?.[id] ?? id, type: 'string', required: false })) }),
    ...(children && { children: children.map(outline) }) })
  return item.blocks.map(outline)
}

export function checkPack({ slug, version, files }: CheckPackInput): PackCheckResult {
  const out: PackCheckResult = { problems: [], warnings: [], title: '', description: '', needs: null, graphs: [], content: '' }
  const bad = (p: string) => out.problems.push(p)
  if (!SLUG.test(String(slug ?? ''))) bad('Mã mẫu chỉ gồm chữ thường không dấu, số và gạch ngang, 3 đến 40 ký tự')
  if (!SEMVER.test(String(version ?? ''))) bad('Phiên bản phải theo SemVer, ví dụ 1.0.0')
  if (!Array.isArray(files) || !files.length || !files.every((f: { name?: unknown; content?: unknown } | null | undefined) => typeof f?.name === 'string' && typeof f?.content === 'string')) { bad('Hãy chọn các tệp của gói'); return out }
  if (files.length > MAX_FILES) { bad(`Gói tối đa ${MAX_FILES} tệp`); return out }
  if (files.reduce((n: number, f: PackFile) => n + bytes(f.content), 0) > MAX_PACK) { bad('Gói vượt quá 1 MB'); return out }
  const byName = new Map<string, string>(files.map((f: PackFile) => [f.name.toLowerCase(), f.content]))
  if (byName.size !== files.length) bad('Có hai tệp trùng tên (không phân biệt hoa thường)')
  if (byName.has(RESOURCE)) {
    if (files.length !== 1) bad('Chỉ chọn một tệp resource.json.')
    try {
      const item = resource(JSON.parse(byName.get(RESOURCE)!))
      if (item.id !== slug || item.version !== version) bad('Mã hoặc phiên bản không khớp resource.json.')
      out.title = item.title
      out.description = 'fields' in item
        ? `Sổ có ${item.fields.length} cột: ${item.fields.map(f => f.name).join(', ')}.` + (item.kind === 'automation' ? ' Kèm lịch nhắc, tắt cho tới khi bạn bật.' : '')
        : item.kind === 'theme' ? `Màu nhấn ${{ teal: 'xanh ngọc', indigo: 'chàm', blue: 'xanh dương' }[item.palette]} cho trang của ứng dụng.`
        : item.kind === 'page' ? `${item.use === 'page' ? 'Một trang' : 'Một nhóm khối để thêm vào trang'}, gồm ${item.blocks.length} khối.`
        : `Cách bày các mục trên trang thành ${item.layout.columns} cột.`
      out.content = JSON.stringify([{name:RESOURCE,content:JSON.stringify(item)}])
    } catch (e) { bad(e instanceof SyntaxError ? 'Không đọc được resource.json.' : (e as Error).message) }
    return out
  }
  if (byName.has(FILE)) {
    if (files.length !== 1) bad('Ứng dụng chỉ cần tệp application.json. Hãy bỏ các tệp khác.')
    let raw: unknown
    try { raw = JSON.parse(byName.get(FILE)!) } catch { bad('Không đọc được application.json.'); return out }
    const pkg = applicationPackage(raw, byName.get(FILE)!)
    if (pkg) {
      if ('problems' in pkg) { out.problems.push(...pkg.problems); return out }
      if (pkg.id !== slug || pkg.version !== version) bad('Mã hoặc phiên bản không khớp application.json.')
      out.title = pkg.name
      try {
        const { bpmn } = graphToPackage(pkg.graph, { sources: {} })
        const graph = graphJson(flowGraph(parseXml(bpmn)))
        out.graphs = [{ key: pkg.id, name: pkg.name, graph }]
      } catch { bad('Quy trình trong gói chưa vẽ xong.'); return out }
      out.description = pkg.description || (isSolution(raw) ? [raw.start, ...raw.steps].map(s => s.name).concat(raw.finish).join(' → ') : flowOf(pkg.graph).steps.map(s => s.name).join(' → '))
      const needs = new Map<string, string>()
      for (const r of pkg.requirements) if (r.kind === undefined && (!needs.has(r.id) || cmpSemver(needs.get(r.id)!, r.version) < 0)) needs.set(r.id, r.version)
      if (needs.size) out.needs = [...needs].map(([id, minVersion]) => ({ id, minVersion }))
      out.content = JSON.stringify([{name:FILE,content:JSON.stringify(raw)}])
      return out
    }
    const problem = manifestProblem(raw)
    if (problem) { bad(problem); return out }
    const m = raw as Manifest
    if (m.id !== slug || m.version !== version) bad('Mã hoặc phiên bản không khớp application.json.')
    out.title = m.workflow.label
    const parallel = m.payment?.parallel
    out.description = 'Sổ ghi danh · ' + (parallel ? 'Hai nhóm xét duyệt song song → ' : '') + (m.payment ? (m.payment.child ? 'Quy trình con · ' : '') + m.payment.heading + ' → ' : '') + m.workflow.labelStep + ' · ' + m.requirements.map((r) => r.id + ' ' + r.version).join(', ')
    const flags = { review: false, supplement: false, issue: false }
    out.graphs = [{ key: m.workflow.id, name: out.title, graph: {
      start: 'start', nodes: [
        { ...flags, id: 'start', kind: 'startEvent', name: 'Ghi danh' },
        ...(parallel ? [
          { ...flags, id:'split', kind:'parallelGateway', name:'Xét duyệt song song' },
          ...checks.map(id => ({ ...flags, id, kind:'userTask', name:checkName(id), staff:true })),
          { ...flags, id:'join', kind:'parallelGateway', name:'Chờ đủ hai kết quả' },
          { ...flags, id:'outcome', kind:'exclusiveGateway', name:'Cả hai đồng ý?' },
          { ...flags, id:REJECTED_END_ID, kind:'endEvent', name:'Không ghi danh' },
        ] : []),
        ...(m.payment ? [{ ...flags, id:m.payment.step, kind:'userTask' as const, name:m.payment.heading, staff:true }] : []),
        { ...flags, id: m.workflow.step, kind: 'userTask', name: m.workflow.labelStep, staff: true },
        { ...flags, id: APPROVED_END_ID, kind: 'endEvent', name: 'Đã xếp lớp' },
      ], edges: [...(parallel && m.payment ? [
          { from:'start', to:'split' },
          ...checks.flatMap(id => [{from:'split',to:id},{from:id,to:'join'}]),
          { from:'join', to:'outcome' },
          { from:'outcome', to:m.payment.step, label:'Có' },
          { from:'outcome', to:REJECTED_END_ID, label:'Không' },
        ] : [{ from:'start', to:m.payment?.step ?? m.workflow.step }]),
        ...(m.payment ? [{from:m.payment.step,to:m.workflow.step}] : []),
        { from:m.workflow.step, to:APPROVED_END_ID }],
    } }]
    // Built-ins are part of the core, never dependencies on third-party workers.
    out.content = JSON.stringify([{ name: FILE, content: JSON.stringify(m) }])
    return out
  }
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
  const pins = new Map<string,{major:number;version?:string}>()
  for (const name of [...byName.keys()].filter((n) => n.endsWith('.xml') || n.endsWith('.dmn'))) {
    let doc: ReturnType<typeof parseXml>
    try { doc = parseXml(byName.get(name)) } catch (e) { bad(`${name}: ${(e as Error).message}`); continue }
    if (name.endsWith('.bpmn20.xml')) {
      try {
        for (const decl of parsePlugins(dataObjects(doc))) {
          const need = out.needs?.find(n => n.id === decl.plugin)
          const prior = pins.get(decl.plugin)
          if ((prior && (prior.major !== decl.major || prior.version !== decl.version)) ||
              (decl.version && Number(decl.version.split('.')[0]) !== decl.major) ||
              (need && (Number(need.minVersion.split('.')[0]) > decl.major ||
                (decl.version && cmpSemver(need.minVersion,decl.version)>0))))
            bad(name+' · Phiên bản yêu cầu không khớp bước '+decl.task)
          pins.set(decl.plugin,{major:decl.major,version:decl.version})
          const required = decl.version ?? decl.major+'.0.0'
          if (!need) (out.needs ??= []).push({id:decl.plugin,minVersion:required})
          else if (cmpSemver(need.minVersion,required)<0) need.minVersion = required
        }
      } catch { bad(name+' · Không đọc được khai báo tiện ích.') }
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
