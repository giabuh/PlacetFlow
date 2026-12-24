// SPDX-License-Identifier: Apache-2.0
// Package format 3: a whole application, ready to install somewhere else. What belongs to one organization (its groups,
// registers, data sources and linked processes) is replaced by a named slot; the installer says what fills each one.
// Shared by the API, the Canvas and the Hub worker, so it must load where there is no Node.
import { baseOf, FORMAT } from '../canvas/model.ts'
import { checkGraphShape } from '../canvas/shape.ts'
import type { CanvasField, CanvasGraph, CanvasUnresolved, PluginNode } from '../canvas/types.ts'
import { definition, type Field } from '../registers/model.ts'
import { SEMVER } from '../plugins/manifest.ts'
import { isTemplate } from '../workflow/template-codes.ts'
import { flowOf, resolveApp } from './app.ts'
import { invalidPages } from './invalid-block.ts'
import { privateText, writtenText } from './private-text.ts'
import { instantiate, isSolution } from './solution.ts'
import { blockTypes, defaultWorkspace, isWorkspace, LIMITS, type Block } from './workspace.ts'

export const packageFormat = 'placetflow-application/3'
export const MAX_PACKAGE = 512 * 1024
export type Slot = { id: string; name: string; use: string }
export type PackageRegister = { id: string; name: string; fields: Field[] }
export type PluginRequirement = { id: string; kind?: undefined; operation?: string; version: string }
export type LinkRequirement = { id: string; kind: 'source'; name: string; columns: string[] } | { id: string; kind: 'workflow'; name: string }
export type Requirement = PluginRequirement | LinkRequirement
// A Canvas graph whose groups, registers, sources and linked processes are slot ids.
export type PortableGraph = CanvasGraph
export type Package = {
  format: typeof packageFormat
  id: string
  version: string
  name: string
  description: string
  slots: Slot[]
  registers: PackageRegister[]
  requirements: Requirement[]
  graph: PortableGraph
}
export type Problems = { problems: string[] }
export type Mapping = { slots: Record<string, string>; registers: Record<string, string>; workflows?: Record<string, string>; sources?: Record<string, string> }

const ID = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/
const GROUP = /^[a-z0-9-]{1,64}$/
const SOURCE = /^[a-z][a-z0-9_]{0,62}$/
const WORKFLOW = /^[a-zA-Z_][a-zA-Z0-9_-]{0,79}$/
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/
const VERSION = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/
const VARIABLE = /^[a-zA-Z_][a-zA-Z0-9_]*$/
// A short number is a threshold. A long one can be an account, a phone or a chat.
const shortNumber = (v: unknown) => typeof v === 'number' && Math.abs(v) < 1e6
const placeholder = (i: number) => '00000000-0000-4000-8000-' + String(i).padStart(12, '0')

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => !!v && typeof v === 'object' && !Array.isArray(v)
const exact = (v: unknown, need: string[], may: string[] = []): v is Obj => isObj(v) &&
  need.every((k) => Object.hasOwn(v, k)) && Object.keys(v).every((k) => need.includes(k) || may.includes(k))
const text = (v: unknown, max: number, min = 1): v is string => typeof v === 'string' && v.length <= max && v.trim().length >= min && !/[\x00-\x1f\x7f]/.test(v)
const own = <T>(map: Record<string, T> | undefined, k: string): T | undefined => (map && Object.hasOwn(map, k) ? map[k] : undefined)
const unique = <T>(list: T[]): T[] => [...new Set(list)]

const fieldsOf = (n: CanvasGraph['nodes'][number]): CanvasField[] => (n.props as { fields?: CanvasField[] }).fields ?? []
const blocksOf = (blocks: Block[]): Block[] => blocks.flatMap((b) => [b, ...blocksOf(b.children ?? [])])
const quoted = (cell: string): string[] => [...cell.matchAll(/"([^"]+)"/g)].map((m) => m[1])
const pluginsOf = (g: CanvasGraph) => g.nodes.filter((n): n is PluginNode => n.kind === 'plugin')

type Links = Map<string, Set<string>>
// Everything that can be reached, each once: a file decides how long the chain is.
const spread = (from: Iterable<string>, links: Links[], stop: (v: string) => boolean = () => false): Set<string> => {
  const found = new Set([...from].filter((v) => !stop(v)))
  for (const v of found) for (const l of links) for (const next of l.get(v) ?? []) if (!stop(next)) found.add(next)
  return found
}
// takes: a variable and the ones a rule table fills it from. same: variables compared with each other.
function linksOf(g: CanvasGraph): { takes: Links; same: Links } {
  const takes: Links = new Map(), same: Links = new Map()
  const add = (to: Links, a: string, b: string) => { to.set(a, (to.get(a) ?? new Set()).add(b)) }
  const pair = (a: string, b: string | undefined) => { if (b) { add(same, a, b); add(same, b, a) } }
  for (const t of g.tables) {
    t.outputs.forEach((o, i) => {
      for (const v of o.values ?? []) { if (v.from === 'choice') add(takes, o.name, v.field); if (v.from === 'data') add(takes, o.name, v.var) }
      for (const r of t.rows) if (VARIABLE.test(r.out[i]) && !/^(true|false)$/.test(r.out[i])) add(takes, o.name, r.out[i])
    })
    t.inputs.forEach((x, i) => { for (const r of t.rows) pair(x.var, /^[!=]=\s*([a-zA-Z_]\w*)$/.exec(r.cells[i])?.[1]) })
  }
  for (const n of g.nodes) if (n.kind === 'branch') for (const r of n.props.rows) for (const c of r.when) pair(c.var, c.ref)
  return { takes, same }
}

// What the engine fills with the account of a person (requests/access.ts, canvas/flow.ts).
const ACCOUNTS = ['initiator', 'lastApprover', 'approvers', 'approvalTrail', 'revisionHistory']
const accountOf = (g: CanvasGraph) => {
  const steps = new Set(g.nodes.map((n) => n.id + '_by')), named = new Set([...g.nodes.flatMap(fieldsOf).map((f) => f.id), ...g.tables.flatMap((t) => t.outputs.map((o) => o.name))])
  return (v: string) => ACCOUNTS.includes(v) || steps.has(v) || (v.endsWith('_by') && !named.has(v))
}
// Those, and every variable filled from, compared with or looked up by one of them.
function accountVariables(g: CanvasGraph): Set<string> {
  const { takes, same } = linksOf(g)
  const back: Links = new Map()
  for (const [a, all] of takes) for (const b of all) back.set(b, (back.get(b) ?? new Set()).add(a))
  for (const l of g.lookups) for (const [a, b] of [[l.from, l.name + '_' + l.column], [l.name + '_' + l.column, l.from]]) back.set(a, (back.get(a) ?? new Set()).add(b))
  const all = [...takes.keys(), ...back.keys(), ...same.keys(), ...g.tables.flatMap((t) => t.inputs.map((x) => x.var)), ...g.nodes.flatMap((n) => (n.kind === 'branch' ? n.props.rows.flatMap((r) => r.when.map((c) => c.var)) : []))]
  return spread([...ACCOUNTS, ...all.filter(accountOf(g))], [takes, back, same])
}

// Variables that hold a group code because a step takes its group from them, directly or through a rule table, and what
// the group then does. The engine fills the first two by itself.
function groupVariables(g: CanvasGraph): Map<string, Set<string>> {
  const { takes, same } = linksOf(g)
  const found = new Map<string, Set<string>>([['quanLyNhom', new Set()], ['lastApproverGroup', new Set()]])
  const starts = new Map<string, string[]>()
  for (const n of g.nodes) {
    const from = (n.props as { groupFrom?: string | null }).groupFrom
    if (from) starts.set(from, [...starts.get(from) ?? [], doing(n)])
  }
  for (const [from, uses] of starts) for (const v of spread([from], [takes, same], accountOf(g))) {
    const all = found.get(v) ?? new Set()
    for (const u of uses) all.add(u)
    found.set(v, all)
  }
  return found
}

// Names in a package are written by its author. In a sentence of ours they stay short and cannot close the quotes.
export const said = (name: string) => '“' + (name.length > 80 ? name.slice(0, 80) + '…' : name).replace(/[“”"]/g, "'") + '”'
const doing = (n: CanvasGraph['nodes'][number]) => (n.kind === 'approval' || n.kind === 'approvalTask' ? 'Duyệt' : 'Xử lý') + ' bước ' + said(n.name)

type Bind = {
  group: (code: string, name: string, use: string) => string
  // A value compared with or written to a data source: a group code when it matches a known one, otherwise ordinary data.
  known: (code: string) => string | undefined
  // A choice no step takes a group from: any code does, as long as it is the same one everywhere. Absent keeps it.
  choice?: (code: string) => string
  record?: string
  register: (id: string) => string
  source: (view: string) => string
  workflow: (key: string, name?: string) => string
  // What to call a group where its own name was shown. Absent keeps the text.
  label?: (code: string) => string
}

// The single list of places that hold something local. Sharing, checking and installing all go through it.
function rebind(graph: CanvasGraph, to: Bind): CanvasGraph {
  const g = structuredClone(graph)
  const p = g.process
  const variables = groupVariables(g)
  const listed = new Map<string, Set<string>>()
  for (const o of g.tables.flatMap((t) => t.outputs)) for (const v of o.values ?? []) if (v.from === 'group')
    listed.set(o.name, (listed.get(o.name) ?? new Set()).add(v.code))
  // Values someone defined as choices, so a code in one place is the same code in the others.
  const coded = new Set([...g.nodes.flatMap(fieldsOf).filter((f) => f.values).map((f) => f.id), ...g.tables.flatMap((t) => t.outputs.filter((o) => o.values).map((o) => o.name))])
  const names = new Map([['quanLyNhom', 'Nhóm quản lý'], ['lastApproverGroup', 'Nhóm vừa duyệt'], ...g.nodes.flatMap(fieldsOf).map((f): [string, string] => [f.id, f.name]), ...g.tables.flatMap((t) => t.outputs.map((o): [string, string] => [o.name, o.label]))])
  const holds = (v: string, code: string) => variables.has(v) || !!listed.get(v)?.has(code)
  const done = new Map<string, string>()
  const fromVariable = (v: string, code: string) => {
    if (!holds(v, code)) return code
    const key = v + ' ' + code, from = '“' + (names.get(v) || v) + '”'
    if (!done.has(key)) {
      const uses = [...variables.get(v) ?? []].map((use) => use + ' khi được chọn theo ' + said(names.get(v) || v))
      for (const use of uses.length ? uses : ['Được so sánh trong quy tắc ' + said(names.get(v) || v)]) done.set(key, to.group(code, 'Nhóm nhận việc từ ' + from, use))
    }
    return done.get(key)!
  }
  const cell = (v: string, c: string, swap: (v: string, code: string) => string) => c.replace(/"([^"]+)"/g, (_, code: string) => '"' + swap(v, code) + '"')
  const once = <T>(list: T[], key: (x: T) => unknown) => list.filter((x, i) => list.findIndex((y) => key(y) === key(x)) === i)

  for (const l of g.lookups) l.view = to.source(l.view)
  p.managers = unique(p.managers.map((c) => to.group(c, 'Quản lý ứng dụng', 'Quản lý ứng dụng')))
  if (p.starters) p.starters = unique(p.starters.map((c) => to.group(c, 'Người tạo hồ sơ', 'Tạo ' + (to.record ?? 'hồ sơ'))))
  for (const n of g.nodes) {
    if ('groups' in n.props && n.props.groups) n.props.groups = unique(n.props.groups.map((c) => to.group(c, n.name || 'Nhóm xử lý', doing(n))))
    if (n.kind === 'end' && n.props.tell) n.props.tell = unique(n.props.tell.map((c) => to.group(c, 'Được báo kết quả', 'Được báo khi ' + said(n.name))))
    for (const f of fieldsOf(n)) if (f.values && variables.has(f.id))
      f.values = once(f.values.map((v) => ({ ...v, id: fromVariable(f.id, v.id), name: to.label?.(v.id) ?? v.name })), (v) => v.id)
    if (n.kind === 'branch') for (const r of n.props.rows) for (const c of r.when) if (typeof c.value === 'string') c.value = fromVariable(c.var, c.value)
    if (n.kind === 'write' && n.props.view) n.props.view = to.source(n.props.view)
  }
  for (const t of g.tables) {
    t.outputs.forEach((o, i) => {
      if (o.values) o.values = once(o.values.map((v) => {
        if (v.from === 'data' || typeof v.code !== 'string' || !holds(o.name, v.code)) return v
        return { ...v, code: fromVariable(o.name, v.code), ...(to.label && v.label !== undefined && { label: to.label(v.code) }) } as typeof v
      }), (v) => (v.from === 'data' ? 'data:' + v.var : v.code))
      for (const r of t.rows) r.out[i] = cell(o.name, r.out[i], fromVariable)
    })
    t.inputs.forEach((x, i) => { for (const r of t.rows) r.cells[i] = cell(x.var, r.cells[i], fromVariable) })
  }
  const w = p.workspace
  if (w) {
    for (const page of w.pages) {
      page.audience = unique(page.audience.map((c) => to.group(c, 'Xem trang “' + page.title + '”', 'Xem trang ' + said(page.title))))
      for (const b of blocksOf(page.blocks)) {
        if (b.register) b.register = to.register(b.register)
        if (b.action?.kind === 'start') b.action.workflow = to.workflow(b.action.workflow, b.title)
        for (const c of b.when ?? []) if (typeof c.value === 'string') c.value = fromVariable(c.field, c.value)
      }
    }
    w.registers = unique(w.registers.map((id) => to.register(id)))
    w.workflows = unique(w.workflows.map((key) => to.workflow(key)))
    if (w.record) w.record.register = to.register(w.record.register)
  }
  // Last, once every group is known: values compared with a data source or written to one, and choices no step takes a group from.
  const fromSource = (v: string, code: string) => (variables.has(v) ? code : coded.has(v) ? to.choice?.(code) ?? code : g.lookups.some((l) => v.startsWith(l.name + '_')) ? to.known(code) ?? code : code)
  for (const f of g.nodes.flatMap(fieldsOf)) if (f.values) f.values = f.values.map((v) => ({ ...v, id: fromSource(f.id, v.id) }))
  for (const b of w?.pages.flatMap((p) => blocksOf(p.blocks)) ?? []) for (const c of b.when ?? []) if (typeof c.value === 'string') c.value = fromSource(c.field, c.value)
  for (const n of g.nodes) if (n.kind === 'branch') for (const r of n.props.rows) for (const c of r.when) if (typeof c.value === 'string') c.value = fromSource(c.var, c.value)
  for (const t of g.tables) {
    t.inputs.forEach((x, i) => { for (const r of t.rows) r.cells[i] = cell(x.var, r.cells[i], fromSource) })
    t.outputs.forEach((o, i) => {
      if (o.values) o.values = o.values.map((v) => (typeof v.code === 'string' ? { ...v, code: fromSource(o.name, v.code) } as typeof v : v))
      for (const r of t.rows) r.out[i] = cell(o.name, r.out[i], fromSource)
    })
  }
  for (const n of g.nodes) if (n.kind === 'write') for (const f of n.props.fields) if (f.value) f.value = to.known(f.value) ?? f.value
  return g
}

// Values a person typed, with where to find them. What the engine itself answers is left out.
function typedValues(g: CanvasGraph): { variable: string; value: string; where: string }[] {
  const out: { variable: string; value: string; where: string }[] = []
  const add = (variable: string, value: unknown, where: string) => { if (typeof value === 'string' && value && !/^(decision$|aiVerdict$|pl_)/.test(variable)) out.push({ variable, value, where }) }
  for (const n of g.nodes) {
    for (const f of fieldsOf(n)) for (const v of f.values ?? []) add(f.id, v.id, 'Lựa chọn ' + said(v.name) + ' của mục ' + said(f.name))
    if (n.kind === 'branch') for (const r of n.props.rows) for (const c of r.when) add(c.var, c.value, 'Bước ' + said(n.name))
    if (n.kind === 'write') for (const f of n.props.fields) add('', f.value, 'Bước ' + said(n.name) + ', cột ' + said(f.column))
  }
  for (const t of g.tables) {
    t.inputs.forEach((x, i) => { for (const r of t.rows) for (const v of quoted(r.cells[i])) add(x.var, v, 'Bảng ' + said(t.name)) })
    t.outputs.forEach((o, i) => { for (const v of [...(o.values ?? []).map((x) => x.code), ...t.rows.flatMap((r) => quoted(r.out[i]))]) add(o.name, v, 'Bảng ' + said(t.name)) })
  }
  for (const p of g.process.workspace?.pages ?? []) for (const b of blocksOf(p.blocks)) for (const c of b.when ?? []) add(c.field, c.value, 'Trang ' + said(p.title))
  return out
}

// All a person wrote, to read before it leaves: a name can sit in a condition as well as in a label.
export function packageText(p: Package): string[] {
  const made = new Set([...p.slots, ...p.registers, ...p.requirements].map((x) => x.id))
  return unique([...writtenText(p), ...typedValues(p.graph).map((x) => x.value).filter((v) => !made.has(v))])
}

// What each group really gets to do, read from the graph. The name and the use written in the file are only its author's words.
export function slotUses(graph: CanvasGraph, record?: string): Map<string, string[]> {
  const uses = new Map<string, Set<string>>()
  const same = (x: string) => x
  rebind(graph, { group: (code, _, use) => { uses.set(code, (uses.get(code) ?? new Set()).add(use)); return code }, record, known: same, register: same, source: same, workflow: same })
  return new Map([...uses].map(([code, all]) => [code, [...all]]))
}

// Tables made from the process key take the new one, so two installed copies do not share a decision.
function rekey(g: CanvasGraph, from: string, to: string): void {
  const [old, next] = [baseOf(from), baseOf(to)]
  const move = (s: string) => (old && s.startsWith(old) && /^(_|T\d)/.test(s.slice(old.length)) ? next + s.slice(old.length) : s)
  for (const t of g.tables) { t.key = move(t.key); t.fileId = move(t.fileId) }
  for (const n of g.nodes) {
    if (n.kind === 'rule') n.props.table = move(n.props.table)
    if (n.parts.dmn) n.parts.dmn.table = move(n.parts.dmn.table)
  }
}

function columnsOf(g: CanvasGraph, source: string): string[] {
  const body = JSON.stringify([g.nodes, g.tables, g.lookups, g.screening, g.document])
  const read = g.lookups.filter((l) => l.view === source).flatMap((l) =>
    [l.column, ...[...body.matchAll(new RegExp('\\b' + l.name + '_([a-z][a-z0-9_]*)', 'g'))].map((m) => m[1]).filter((c) => c !== 'found')])
  const written = g.nodes.flatMap((n) => (n.kind === 'write' && n.props.view === source ? [n.props.key.column, ...n.props.fields.map((f) => f.column)] : []))
  return unique([...read, ...written]).filter(Boolean).sort()
}

export function pack(graph: CanvasGraph, options: { id: string; version: string; registers?: PackageRegister[]; plugins?: { id: string; version: string }[]; groups?: string[] }): Package | Problems {
  const { id, version, registers = [], plugins = [], groups: local = [] } = options
  if (graph.viewOnly) return { problems: ['Quy trình này chỉ xem được trên web nên chưa chia sẻ được.'] }
  if (graph.imports?.unresolved.length) return { problems: ['Quy trình còn mục chưa chọn trong hệ thống này. Hãy chọn đủ trước khi chia sẻ.'] }
  if (!ID.test(id)) return { problems: ['Mã gói chỉ gồm chữ thường không dấu, số và gạch ngang.'] }
  const taken = JSON.stringify([graph, local])
  // Slot ids skip anything the graph or the organization already says, so a real group is never mistaken for a slot.
  const allocator = (prefix: string) => {
    const ids = new Map<string, string>()
    let n = 0
    return { ids, of(value: string) {
      if (!ids.has(value)) { do n++; while (taken.includes('"' + prefix + n)); ids.set(value, prefix + n) }
      return ids.get(value)!
    } }
  }
  const [groups, books, views, flows, choices] = ['nhom-', 'so-', 'nguon_', 'quy-trinh-', 'lua-chon-'].map(allocator)
  const slots = new Map<string, Slot & { uses: string[] }>()
  const flowNames = new Map<string, string>()
  const problems: string[] = []

  const g = rebind(graph, {
    group(code, name, use) {
      const slot = groups.of(code)
      if (!slots.has(slot)) {
        const same = [...slots.values()].filter((s) => s.name.replace(/ \d+$/, '') === name).length
        slots.set(slot, { id: slot, name: name + (same ? ' ' + (same + 1) : ''), use: '', uses: [] })
      }
      const { uses } = slots.get(slot)!
      if (!uses.includes(use)) uses.push(use)
      return slot
    },
    known: (code) => groups.ids.get(code),
    choice: (code) => (groups.ids.has(code) || local.includes(code) ? choices.of(code) : code),
    label: (code) => slots.get(groups.of(code))!.name,
    register(uuid) {
      if (!registers.some((r) => r.id === uuid)) problems.push('Chưa đọc được cấu trúc của một sổ dữ liệu mà ứng dụng dùng.')
      return books.of(uuid)
    },
    source: views.of,
    workflow(key, name) {
      if (key === graph.process.key) return id
      const slot = flows.of(key)
      if (name && !flowNames.has(slot)) flowNames.set(slot, name)
      return slot
    },
  })
  // A code typed as an ordinary value would name a group of this organization. Only its author knows what it stands for.
  const codes = new Set([...groups.ids.keys(), ...local])
  for (const { value, where } of typedValues(g)) if (codes.has(value)) problems.push(where + ' dùng mã nhóm “' + value + '” của tổ chức. Hãy đổi giá trị này trước khi chia sẻ.')
  if (problems.length) return { problems: unique(problems).slice(0, 20) }

  rekey(g, graph.process.key, id)
  const { name, description, managers, starters, licence, congKhai, luuTru, workspace } = g.process
  const requirements = new Map<string, Requirement>()
  for (const { props } of pluginsOf(g)) {
    if (!props.plugin) return { problems: ['Có bước tiện ích chưa chọn tiện ích.'] }
    const installed = plugins.find((p) => p.id === props.plugin && Number(p.version.split('.')[0]) === props.major)
    const need = { id: props.plugin, ...(props.operation !== undefined && { operation: props.operation }), version: props.version ?? installed?.version ?? props.major + '.0.0' }
    requirements.set(JSON.stringify(need), need)
    // Settings can hold an address, an account or a key. The installer enters them again.
    props.config = Object.fromEntries(Object.entries(props.config).filter(([, v]) => shortNumber(v)))
  }
  const portable: PortableGraph = {
    format: FORMAT,
    process: { key: id, keySource: 'imported', name, description, department: '', managers, starters,
      licence: licence && { ...licence, copyright: licence.copyright.map((c) => c.replace(/\s*<[^<>]*@[^<>]*>/g, '')) }, doc: '',
      ...(workspace && { workspace }), ...(congKhai && { congKhai: { ...congKhai, ma: id } }), ...(luuTru !== undefined && { luuTru }) },
    layout: g.layout, viewOnly: null, lookups: g.lookups,
    tables: g.tables.map((t) => ({ ...t, rows: t.rows.map((r) => ({ ...r, note: '' })) })),
    screening: g.screening, document: g.document,
    nodes: g.nodes.map((n) => ({ ...n, doc: '' })), edges: g.edges, notes: [],
    ...(g.groups && { groups: g.groups }), ...(g.ungrouped && { ungrouped: g.ungrouped }), imports: null, dropped: [],
  }
  const result: Package = {
    format: packageFormat, id, version, name, description,
    slots: [...slots.values()].map((s) => ({ id: s.id, name: s.name, use: s.uses.join(' · ').slice(0, 300) })),
    registers: [...books.ids].map(([uuid, slot]) => {
      const { name, fields } = registers.find((r) => r.id === uuid)!
      return { id: slot, name, fields: fields.map(({ name, type, required, hidden }) => ({ name, type, required: required && !hidden })) }
    }),
    requirements: [...requirements.values(),
      ...[...views.ids.values()].map((slot, i) => ({ id: slot, kind: 'source' as const, name: 'Nguồn dữ liệu ' + (i + 1), columns: columnsOf(portable, slot) })),
      ...[...flows.ids.values()].map((slot, i) => ({ id: slot, kind: 'workflow' as const, name: flowNames.get(slot) ?? 'Quy trình liên kết ' + (i + 1) }))],
    graph: portable,
  }
  return readPackage(JSON.stringify(result))
}

const parts = (v: Obj) => {
  const bad: string[] = []
  const list = (key: string, max: number, ok: (x: unknown) => boolean, message: string) => {
    const items = v[key]
    if (!Array.isArray(items) || items.length > max || !items.every(ok)) bad.push(message)
  }
  list('slots', 60, (s) => exact(s, ['id', 'name', 'use']) && typeof s.id === 'string' && GROUP.test(s.id) && text(s.name, 260) && text(s.use, 300), 'Danh sách nhóm cần chọn không hợp lệ.')
  list('registers', 20, (r) => {
    if (!exact(r, ['id', 'name', 'fields']) || typeof r.id !== 'string' || !ID.test(r.id) || r.id.length > 40 || !Array.isArray(r.fields) ||
        !r.fields.every((f) => exact(f, ['name', 'type', 'required']) && typeof f.required === 'boolean')) return false
    try { return JSON.stringify(definition(r).fields.map(({ name, type, required }) => [name, type, required])) === JSON.stringify(r.fields.map((f) => [f.name, f.type, f.required])) } catch { return false }
  }, 'Gói chỉ chứa cấu trúc sổ: tên sổ và tên, loại, tính bắt buộc của từng cột.')
  list('requirements', 100, (r) => isObj(r) && typeof r.id === 'string' && (
    (r.kind === 'source' && exact(r, ['id', 'kind', 'name', 'columns']) && SOURCE.test(r.id) && text(r.name, 120) && Array.isArray(r.columns) && r.columns.length <= 100 && r.columns.every((c) => typeof c === 'string' && SOURCE.test(c))) ||
    (r.kind === 'workflow' && exact(r, ['id', 'kind', 'name']) && WORKFLOW.test(r.id) && !r.id.startsWith('pfapp-') && text(r.name, 120)) ||
    (exact(r, ['id', 'version'], ['operation']) && /^[a-z0-9-]{1,40}$/.test(r.id) && typeof r.version === 'string' && SEMVER.test(r.version) &&
      (r.operation === undefined || (typeof r.operation === 'string' && /^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(r.operation))))), 'Danh sách thành phần cần có không hợp lệ.')
  return bad
}

function strangeBlocks(workspace: unknown): string[] {
  const out: string[] = []
  const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter(isObj) : [])
  for (const page of list(isObj(workspace) ? workspace.pages : []).slice(0, LIMITS.pages)) {
    const blocks = list(page.blocks).slice(0, LIMITS.blocks)
    for (const b of blocks) {
      if (!blockTypes.includes(b.type as Block['type'])) out.push('Trang “' + String(page.title).slice(0, 80) + '” có khối “' + String(b.type).slice(0, 40) + '” mà phiên bản này chưa hỗ trợ.')
      if (blocks.length <= LIMITS.blocks) blocks.push(...list(b.children).slice(0, LIMITS.blocks))
    }
  }
  return out
}

// Accepts the file's text or its parsed value. Every key must be known, and nothing local may be left.
export function readPackage(input: unknown): Package | Problems {
  const refuse = (...problems: string[]): Problems => ({ problems: unique(problems).slice(0, 20) })
  let v: unknown = input
  try {
    const raw = typeof input === 'string' ? input : JSON.stringify(input) ?? ''
    if (new TextEncoder().encode(raw).length > MAX_PACKAGE) return refuse('Tệp ứng dụng vượt quá 512 KB.')
    v = JSON.parse(raw.replace(/^\uFEFF/, ''))
  } catch { return refuse('Tệp không phải JSON hợp lệ.') }
  const format = isObj(v) && typeof v.format === 'string' ? /^placetflow-application\/(\d{1,9})$/.exec(v.format)?.[1] : undefined
  if (Number(format) > 3) return refuse('Gói dùng định dạng mới hơn phiên bản này đọc được. Hãy cập nhật PlacetFlow rồi thử lại.')
  if (format !== '3') return refuse('Chọn tệp application.json của một ứng dụng PlacetFlow.')
  if (!exact(v, ['format', 'id', 'version', 'name', 'description', 'slots', 'registers', 'requirements', 'graph'])) return refuse('Gói có thuộc tính thiếu hoặc không được hỗ trợ.')
  const problems: string[] = []
  if (typeof v.id !== 'string' || v.id.length > 40 || !ID.test(v.id) || v.id.startsWith('pfapp-')) problems.push('Mã gói chỉ gồm chữ thường không dấu, số và gạch ngang, tối đa 40 ký tự.')
  if (typeof v.version !== 'string' || !VERSION.test(v.version)) problems.push('Số phiên bản cần có dạng 1.0.0.')
  if (!text(v.name, 200)) problems.push('Đặt tên cho ứng dụng trước khi chia sẻ.')
  if (!text(v.description, 300, 0)) problems.push('Mô tả tối đa 300 ký tự, trên một dòng.')
  problems.push(...parts(v))
  if (problems.length) return refuse(...problems)
  const p = v as Package

  const seen = new Set<string>()
  const links = p.requirements.filter((r): r is LinkRequirement => r.kind !== undefined)
  const declared = new Map([...p.slots.map((s): [string, string] => ['group:' + s.id, s.name]), ...p.registers.map((r): [string, string] => ['register:' + r.id, r.name]),
    ...links.map((r): [string, string] => [r.kind + ':' + r.id, r.name])])
  if (declared.size !== p.slots.length + p.registers.length + links.length) problems.push('Gói có hai mục trùng mã.')
  const order = new Map([...declared.keys()].map((k, i) => [k, i + 1]))
  const stand = (id: string) => { const k = 'register:' + id; if (!order.has(k)) order.set(k, order.size + 1); return placeholder(order.get(k)!) }
  const use = (kind: string, id: string) => {
    seen.add(kind + ':' + id)
    if (!declared.has(kind + ':' + id)) problems.push('Quy trình dùng “' + String(id).slice(0, 80) + '” nhưng gói không khai báo mục này.')
    return id
  }
  let g: CanvasGraph
  let workspace: CanvasGraph['process']['workspace']
  try {
    // The size and the kind of every part come first: what follows goes over the graph many times.
    const { workspace: pages, ...rest } = p.graph.process
    const { findings } = checkGraphShape({ ...p.graph, process: rest })
    if (findings.length) return refuse(...findings.map((f) => f.message))
    if (Object.hasOwn(p.graph.process, 'workspace')) {
      const strange = strangeBlocks(pages)
      if (strange.length) return refuse(...strange)
      // Registers need a real identifier to pass the page check. This one is never stored.
      const real: unknown = JSON.parse(JSON.stringify(pages), function (this: object, k, x) { return (k === 'register' && typeof x === 'string' && (Object.hasOwn(this, 'type') || Object.hasOwn(this, 'code')) ? stand(x) : k === 'registers' && Array.isArray(x) ? x.map((id) => (typeof id === 'string' ? stand(id) : id)) : x) })
      if (!isWorkspace(real)) {
        const at = invalidPages(real)
        return refuse(...(at.length ? at : ['Cấu hình trang trong gói không hợp lệ.']))
      }
    }
    g = rebind(p.graph, { group: (id) => use('group', id), known: (id) => (declared.has('group:' + id) ? id : undefined), source: (id) => use('source', id),
      workflow: (id) => (id === p.id ? id : use('workflow', id)), register: (id) => stand(use('register', id)) })
    workspace = g.process.workspace
    const accounts = accountVariables(p.graph)
    for (const { variable, where } of typedValues(g)) if (accounts.has(variable)) problems.push(where + ' so sánh với tài khoản của một người. Hãy dùng nhóm hoặc một mục của biểu mẫu.')
  } catch { return refuse('Không đọc được quy trình trong gói.') }
  if (problems.length) return refuse(...problems)
  const { process } = g

  if (process.key !== p.id || process.name !== p.name || process.description !== p.description) problems.push('Mã, tên hoặc mô tả của gói không khớp với quy trình bên trong.')
  if (process.keySource !== 'imported' || process.department || process.doc || g.viewOnly || g.imports || g.notes.length || g.dropped.length ||
      g.nodes.some((n) => n.doc) || g.tables.some((t) => t.rows.some((r) => r.note)) || (process.congKhai && process.congKhai.ma !== p.id))
    problems.push('Gói còn ghi chú hoặc thông tin nội bộ của nơi tạo. Hãy xuất lại từ PlacetFlow.')
  if (g.document?.template != null && !isTemplate(g.document.template)) problems.push('Mẫu văn bản của ứng dụng không có sẵn trong PlacetFlow nên chưa chia sẻ được.')
  for (const n of pluginsOf(g)) {
    if (!Object.values(n.props.config).every(shortNumber)) problems.push('Bước “' + n.name + '” còn thiết lập riêng của tiện ích. Hãy xuất lại từ PlacetFlow.')
    const need = p.requirements.find((r) => r.kind === undefined && r.id === n.props.plugin && r.operation === n.props.operation &&
      (n.props.version ? r.version === n.props.version : Number(r.version.split('.')[0]) === n.props.major))
    if (need) seen.add('plugin:' + p.requirements.indexOf(need))
    else problems.push('Bước “' + n.name + '” cần tiện ích “' + n.props.plugin + '” nhưng gói không khai báo.')
  }
  p.requirements.forEach((r, i) => { if (r.kind === undefined && !seen.has('plugin:' + i)) problems.push('Tiện ích “' + r.id + '” không được dùng trong quy trình.') })
  for (const [key, name] of declared) if (!seen.has(key)) problems.push('“' + name + '” không được dùng trong quy trình.')
  const record = p.graph.process.workspace?.record
  if (record) {
    const columns = p.registers.find((r) => r.id === record.register)?.fields.length ?? 0
    if (Object.keys(record.columns).some((i) => Number(i) >= columns)) problems.push('Liên kết với sổ dữ liệu dùng một cột không có trong sổ.')
  }
  privateText(p, problems)
  problems.push(...resolveApp(flowOf(g), workspace ?? defaultWorkspace()).findings.filter((f) => f.level === 'block').map((f) => f.message))
  return problems.length ? refuse(...problems) : p
}

// Opens a file of format 2 or 3 as one package. Format 1 belongs to the earlier application and has its own importer.
export function openPackage(input: unknown): Package | Problems {
  let v: unknown = input
  if (typeof input === 'string') {
    if (input.length > MAX_PACKAGE) return readPackage(input)
    try { v = JSON.parse(input.replace(/^\uFEFF/, '')) } catch { return readPackage(input) }
  }
  if (isSolution(v)) return pack(instantiate(v, 'quan-ly', 'nguoi-tao', v.steps.map((_, i) => 'buoc-' + (i + 1))), { id: v.id, version: v.version })
  const format = isObj(v) ? v.format : undefined
  if (format === 'placetflow-application/1') return { problems: ['Gói này thuộc định dạng 1. Đóng cửa sổ này rồi mở gói bằng nút “Ứng dụng bản trước” ở đầu trang.'] }
  if (format === 'placetflow-application/2') return { problems: ['Gói định dạng 2 không hợp lệ. Kiểm tra mã, phiên bản, tên bước và danh sách trường.'] }
  return readPackage(input)
}

// Turns a checked package into a draft. Groups and registers must be chosen. Sources left out stay as unresolved entries the
// Canvas already asks for; a linked process left out leaves its button with a finding that blocks publication.
export function unpack(pkg: Package, { slots, registers, workflows, sources }: Mapping): CanvasGraph {
  const missing = [...pkg.slots.filter((s) => !GROUP.test(own(slots, s.id) ?? '')), ...pkg.registers.filter((r) => !UUID.test(own(registers, r.id) ?? ''))]
  if (missing.length) throw new Error('Hãy chọn: ' + missing.map((m) => m.name).join(', ') + '.')
  for (const [map, re] of [[workflows, WORKFLOW], [sources, SOURCE]] as const) for (const value of Object.values(map ?? {})) if (!re.test(value))
    throw new Error('Quy trình hoặc nguồn dữ liệu đã chọn không hợp lệ.')
  const g = rebind(pkg.graph, { group: (id) => own(slots, id) ?? id, known: (id) => own(slots, id), register: (id) => own(registers, id) ?? id,
    source: (id) => own(sources, id) ?? id, workflow: (id) => own(workflows, id) ?? id })
  const w = g.process.workspace
  if (w) w.workflows = w.workflows.filter((key) => !pkg.requirements.some((r) => r.kind === 'workflow' && r.id === key && own(workflows, r.id) === undefined))
  const unresolved = pkg.requirements.filter((r) => r.kind === 'source' && own(sources, r.id) === undefined).map((r, i): CanvasUnresolved => ({
    id: 'u' + (i + 1), kind: 'source', value: r.id, lookup: null, mappedTo: null,
    uses: [...pkg.graph.lookups.flatMap((l, k) => (l.view === r.id ? [{ node: null, path: 'lookups[' + k + '].view' }] : [])),
      ...pkg.graph.nodes.flatMap((n) => (n.kind === 'write' && n.props.view === r.id ? [{ node: n.id, path: 'props.view' }] : []))],
  }))
  if (unresolved.length) g.imports = { unresolved }
  return g
}
