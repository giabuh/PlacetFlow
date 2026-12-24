// SPDX-License-Identifier: Apache-2.0
// The canvas graph contract (placetflow-canvas/1): constants and pure helpers for ids, keys, hidden tables and canonical order.
// Every helper returns a new graph and leaves its input alone.
import { withGuards, labelOf, litDmn } from '../builder/build.ts'
import { COMPARE, ENTRY } from '../workflow/validate.ts'
import { camel, processKeyFromName } from '../builder/spec-normalize.ts'
import { outcomeOf } from '../workflow/progress.ts'
import type {
  ApprovalNode,
  ApprovalTaskNode,
  BranchNode,
  CanvasBranchRow,
  CanvasCondition,
  CanvasDecision,
  CanvasEdge,
  CanvasField,
  CanvasFormat,
  CanvasGraph,
  CanvasHiddenEntry,
  CanvasHiddenPlan,
  CanvasLookup,
  CanvasNode,
  CanvasOp,
  CanvasPluginDecl,
  CanvasPluginProps,
  CanvasSize,
  CanvasSources,
  CanvasTable,
  CanvasTableOutput,
  CanvasTableType,
  CanvasWriteDecl,
  CanvasWriteProps,
  EndNode,
  NodeKind,
  StaffNode,
  StartNode,
} from './types.ts'

export const FORMAT: CanvasFormat = 'placetflow-canvas/1'
export const KINDS: NodeKind[] = ['start', 'lookup', 'rule', 'branch', 'approval', 'approvalTask', 'staff', 'revise', 'screening', 'issue', 'issueTask', 'write', 'plugin', 'end']
export const HUMAN = new Set<string>(['approval', 'approvalTask', 'staff', 'revise'])
export const AUTOMATIC = new Set<string>(['lookup', 'rule', 'branch', 'screening', 'write', 'plugin'])
export const ISSUE = new Set<string>(['issue', 'issueTask'])
export const TIMER_KINDS = new Set<string>(['approval', 'approvalTask', 'staff', 'revise', 'screening'])
export const DECISION_ORDER: CanvasDecision[] = ['duyet', 'tu-choi', 'bo-sung']
export const NEW_ID = /^[a-z][a-zA-Z0-9]{0,39}$/
export const IMPORTED_ID = /^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/
export const ROW_ID = /^[a-z0-9][a-z0-9-]{0,39}$/
export const FILE_PART = /^[a-z0-9]+(-[a-z0-9]+)*$/ // max 20 chars, checked by length separately
export const LICENCE_ID = /^[A-Za-z0-9.+-]+( (AND|OR|WITH) [A-Za-z0-9.+-]+)*$/
export const PREFIX: Record<NodeKind | 'edge' | 'note' | 'row', string> = {
  start: 'start', lookup: 'lookup', rule: 'rule', branch: 'gw', approval: 'approval', approvalTask: 'approval', staff: 'staff',
  revise: 'revise', screening: 'screen', issue: 'issue', issueTask: 'issue', write: 'write', plugin: 'plugin', end: 'end', edge: 'f', note: 'note', row: 'r',
}
export const NODE_SIZE: CanvasSize = { w: 96, h: 96 }

// The steps a read rule applies to, and the form fields such a step writes itself (always visible to it).
export type ReadingNode = ApprovalNode | ApprovalTaskNode | StaffNode
export const isReading = (n: CanvasNode | undefined): n is ReadingNode => n?.kind === 'staff' || n?.kind === 'approval' || n?.kind === 'approvalTask'
export const ownWrites = (n: ReadingNode): string[] => (n.kind === 'staff' ? n.props.fields.map((f) => f.id) : ['decision', 'comment', ...(n.props.exceptionNote ? ['exceptionNote'] : [])])

// The write block's props as the BPMN declaration holds them (bpmn.ts parseWrite): a column maps from a form field or a fixed value.
export const writeDecl = (p: CanvasWriteProps): CanvasWriteDecl => ({ view: p.view, op: p.op, key: { column: p.key.column, from: p.key.from },
  fields: p.fields.map((f) => (f.from ? { column: f.column, from: f.from } : { column: f.column, value: f.value })) })
export const writeProps = (w: CanvasWriteDecl): CanvasWriteProps => ({ view: w.view, op: w.op, key: { ...w.key },
  fields: w.fields.map((f) => ({ column: f.column, from: f.from ?? null, value: f.value ?? null })) })
// The plugin block's props as the BPMN declaration holds them (bpmn.ts parsePlugin). Its ports are the gateway's, not the declaration's.
export const pluginDecl = (p: CanvasPluginProps): CanvasPluginDecl => ({ plugin: p.plugin, major: p.major, ...(p.operation === undefined ? {} : { operation: p.operation, version: p.version }), config: { ...p.config }, inputs: { ...p.inputs } })
export const pluginProps = (d: CanvasPluginDecl): CanvasPluginProps => pluginDecl(d)
export const NOTE_SIZE: CanvasSize = { w: 200, h: 90 }

const FIXED_OBJECTS = ['giaoDien', 'moTa', 'phongBan', 'quanLyNhom', 'screeningRule', 'screeningCriteria', 'screeningNormal', 'screeningFields',
  'screeningContext', 'screeningAttachment', 'documentTemplate', 'ledgerAmount', 'ledgerUnit', 'fieldMeanings', 'goiYMuc', 'taskFields', 'deviceFields', 'dateFields', 'countedFields', 'toldGroups', 'passkeySteps']
const GENERATED_KEY = /^[a-zA-Z0-9]+_(dieuKien|capDuyet|t\d+|nhanh\d+)$/
const MAX_BASE = 55
const HIDDEN_OUT = /^nhanh[1-9]\d*$/
const blank = (v: unknown): boolean => v === undefined || v === null || v === ''
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0)
const startFieldsOf = (graph: CanvasGraph): CanvasField[] => graph.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? []

export function portsOf(node: CanvasNode): string[] {
  const { kind, props } = node
  let ports: string[]
  if (kind === 'end') ports = []
  else if (kind === 'branch') ports = [...props.rows.map((r) => r.id), ...(props.otherwise ? ['otherwise'] : [])]
  else if (kind === 'approval') ports = DECISION_ORDER.filter((d) => props.decisions.includes(d))
  else if (kind === 'issue') ports = ['issued', 'failed']
  else if (kind === 'plugin') ports = [...(node.parts.ports ?? [])]
  else ports = ['out']
  return node.timer ? [...ports, 'timer'] : ports
}

export const entryOf = (node: CanvasNode): string => (node.kind === 'branch' && node.parts.dmn ? node.parts.dmn.task : node.id)

export function exitOf(node: CanvasNode, port: string): string {
  if (port === 'timer') return node.timer!.id
  return node.kind === 'approval' || node.kind === 'issue' || node.kind === 'plugin' ? node.parts.gateway! : node.id
}

export function usedIds(graph: CanvasGraph): Set<string> {
  const used = new Set<string>([graph.process.key, ...FIXED_OBJECTS])
  const add = (id: string | null | undefined): void => { if (!blank(id)) used.add(id!) }
  // the writer numbers data objects by rank in order, not by the stored order
  ;[...graph.lookups].sort((a, b) => a.order - b.order).forEach((l, i) => used.add(`lookup_${i + 1}_${l.name}`))
  for (const n of graph.nodes) {
    add(n.id)
    for (const k of ['gateway', 'doneFlow', 'toFlow'] as const) add(n.parts[k])
    add(n.parts.dmn?.task)
    add(n.parts.dmn?.flow)
    add(n.timer?.id)
  }
  for (const e of graph.edges) add(e.id)
  for (const note of graph.notes) { add(note.id); add(note.linkId) }
  return used
}

export function nextId(used: Set<string>, prefix: string): string {
  const re = new RegExp(`^${prefix}(\\d+)$`)
  let max = 0
  for (const id of used) {
    const m = re.exec(id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `${prefix}${max + 1}`
}

export function partId(base: string, suffix: string, used: Set<string>): string {
  let id = `${base}${suffix}`
  for (let n = 2; used.has(id); n++) id = `${base}${suffix}${n}`
  used.add(id)
  return id
}

export function fillIds(graph: CanvasGraph): CanvasGraph {
  const g = structuredClone(graph)
  const used = usedIds(g)
  const fresh = (prefix: string): string => { const id = nextId(used, prefix); used.add(id); return id }
  for (const n of g.nodes) {
    if (!blank(n.id)) continue
    n.id = n.kind === 'start' && !used.has('start') ? 'start' : fresh(PREFIX[n.kind])
    used.add(n.id)
  }
  for (const n of g.nodes) {
    const part = (key: 'gateway' | 'doneFlow' | 'toFlow', suffix: string): void => { if (blank(n.parts[key])) n.parts[key] = partId(n.id, suffix, used) }
    if (n.kind === 'approval') { part('gateway', 'Gw'); part('doneFlow', 'Done') }
    else if (n.kind === 'issue' || n.kind === 'plugin') { part('gateway', 'Gw'); part('toFlow', 'Done') }
    else if (n.kind === 'branch' && n.parts.dmn) {
      const d = n.parts.dmn
      if (blank(d.task)) d.task = partId(n.id, 'Dmn', used)
      if (blank(d.flow)) d.flow = partId(n.id, 'DmnDone', used)
    }
  }
  for (const n of g.nodes) if (n.timer && blank(n.timer.id)) n.timer.id = partId(n.id, 'Timer', used)
  for (const n of g.nodes) {
    if (n.kind !== 'branch') continue
    const rows = new Set(n.props.rows.map((r) => r.id).filter((id) => !blank(id)))
    for (const r of n.props.rows) if (blank(r.id)) { r.id = nextId(rows, PREFIX.row); rows.add(r.id) }
  }
  for (const e of g.edges) if (blank(e.id)) e.id = fresh(PREFIX.edge)
  for (const note of g.notes) if (blank(note.id)) note.id = fresh(PREFIX.note)
  for (const note of g.notes) {
    if (note.attachedTo === null) note.linkId = null
    else if (blank(note.linkId)) note.linkId = partId(note.id, 'Link', used)
  }
  for (const n of g.nodes) if (n.timer) n.timer.edge = g.edges.find((e) => e.source === n.id && e.port === 'timer')?.id ?? null
  return g
}

export const deriveKey = (graph: CanvasGraph): string => (graph.process.keySource === 'name' ? processKeyFromName(graph.process.name) : graph.process.key)

export function baseOf(key: string): string {
  let base: string = camel(key)
  if (base.toLowerCase() === 'nhap') base += 'X'
  return base.slice(0, MAX_BASE).replace(/[^a-zA-Z0-9]+$/, '')
}

export function followKey(graph: CanvasGraph): CanvasGraph {
  const g = structuredClone(graph)
  g.process.key = deriveKey(g)
  if (g.process.keySource !== 'name' || !g.process.key) return g
  const base = baseOf(g.process.key)
  const renamed = new Map<string, string>()
  for (const t of g.tables) {
    const m = GENERATED_KEY.exec(t.key)
    if (!m) continue
    const key = `${base}_${m[1]}`
    renamed.set(t.key, key)
    t.key = key
  }
  for (const n of g.nodes) {
    if (n.kind === 'rule' && renamed.has(n.props.table)) n.props.table = renamed.get(n.props.table)!
    if (n.parts.dmn && renamed.has(n.parts.dmn.table)) n.parts.dmn.table = renamed.get(n.parts.dmn.table)!
  }
  return g
}

export function endRenames(graph: CanvasGraph): Map<string, string> {
  const used = usedIds(graph)
  const ends = graph.nodes.filter((n): n is EndNode => n.kind === 'end').sort((a, b) => cmp(a.id, b.id))
  const renames = new Map<string, string>()
  for (const n of ends.filter((e) => outcomeOf(e.id) !== e.props.outcome)) {
    const outcome = n.props.outcome
    let id = `end-${outcome}`
    for (let i = 2; used.has(id); i++) id = `end-${outcome}-${i}`
    used.add(id)
    renames.set(n.id, id)
  }
  return renames
}

export function renameNodes(graph: CanvasGraph, renames: Map<string, string>): CanvasGraph {
  const g = structuredClone(graph)
  const to = (id: string): string => renames.get(id) ?? id
  for (const n of g.nodes) n.id = to(n.id)
  for (const e of g.edges) { e.source = to(e.source); e.target = to(e.target) }
  for (const note of g.notes) if (note.attachedTo !== null) note.attachedTo = to(note.attachedTo)
  for (const group of g.groups ?? []) group.nodes = [...new Set(group.nodes.map(to))]
  for (const u of g.imports?.unresolved ?? []) for (const use of u.uses) if (use.node !== null) use.node = to(use.node)
  return g
}

export function isSimpleRow(row: { when: CanvasCondition[]; reason: string }): boolean {
  if (row.reason !== '' || row.when.length !== 1) return false
  const c = row.when[0]
  if (!('value' in c) || 'ref' in c) return false
  const lit = typeof c.value === 'string' ? `'${c.value}'` : String(c.value)
  return COMPARE.test(`\${${c.var} ${c.op} ${lit}}`)
}

// The `<l>_found == true` cells hiddenTable adds back (builder withGuards) are dropped, so a read row is the row the user
// typed. Rows that would all turn simple keep them: without a table the guard would be lost from the flow.
export function withoutGuards(lookups: CanvasLookup[], rows: CanvasBranchRow[]): CanvasBranchRow[] {
  const lookupOf = (v: string | undefined): string | undefined => (v ? lookups.find((l) => v.startsWith(`${l.name}_`) && v !== `${l.name}_found`)?.name : undefined)
  const guard = (c: CanvasCondition, row: CanvasBranchRow): boolean => c.op === '==' && c.value === true && !('ref' in c)
    && row.when.some((x) => [x.var, x.ref].some((v) => lookupOf(v) !== undefined && `${lookupOf(v)}_found` === c.var))
  const out = rows.map((r) => ({ ...r, when: r.when.filter((c) => !guard(c, r)) }))
  return out.some((r) => !isSimpleRow(r)) ? out : rows
}

export const litValue = (lit: string): string | number | boolean => (lit[0] === "'" || lit[0] === '"' ? lit.slice(1, -1) : lit === 'true' ? true : lit === 'false' ? false : Number(lit))

function entryCond(name: string, cell: string): CanvasCondition | null {
  const m = ENTRY.exec(cell)
  if (!m) return null
  const x = m[2]
  return /^(".*"|-?\d+(\.\d+)?|true|false)$/.test(x) ? { var: name, op: m[1] as CanvasOp, value: litValue(x) } : { var: name, op: m[1] as CanvasOp, ref: x }
}

// The rows of a table that has the hidden-branch shape (spec §5.6), or null. A table whose rows all turn simple is no
// hidden branch: the writer would put those conditions on the flows, so it stays a rule.
export function hiddenRows(table: CanvasTable, lookups: CanvasLookup[]): CanvasBranchRow[] | null {
  if (table.hit !== 'FIRST') return null
  const [o, reason, ...more] = table.outputs
  if (!HIDDEN_OUT.test(o?.name ?? '') || more.length || (reason && reason.name !== 'lyDoChuyenCap')) return null
  const last = table.rows.at(-1)
  if (table.rows.length < 2 || !last!.cells.every((c) => c === '-') || last!.out[0] !== '"khac"' || (reason && last!.out[1] !== '""')) return null
  const rows: CanvasBranchRow[] = []
  for (const r of table.rows.slice(0, -1)) {
    const id = /^"(.*)"$/.exec(r.out[0] ?? '')?.[1]
    const why = reason ? /^"([^"]*)"$/.exec(r.out[1] ?? '')?.[1] : ''
    const when = r.cells.flatMap((c, i) => (c === '-' ? [] : [entryCond(table.inputs[i].var, c)]))
    if (!id || !ROW_ID.test(id) || id === 'khac' || why === undefined || !when.length || when.length > 10 || when.includes(null)) return null
    rows.push({ id, when, reason: why } as CanvasBranchRow)
  }
  if (new Set(rows.map((r) => r.id)).size !== rows.length) return null
  const kept = withoutGuards(lookups, rows)
  return kept.every(isSimpleRow) ? null : kept
}

export function isDmnReadable(graph: CanvasGraph, name: string): boolean {
  if (name === 'initiator') return true
  if (startFieldsOf(graph).some((f) => f.id === name && f.required)) return true
  // A required field of a staff step: there once the step is done (flow.ts checks the step comes first).
  if (graph.nodes.some((n) => n.kind === 'staff' && n.props.fields.some((f) => f.id === name && f.required))) return true
  return graph.lookups.some((l) => name === `${l.name}_found` || name.startsWith(`${l.name}_`))
}

export function varKind(graph: CanvasGraph, sources: CanvasSources, name: string): CanvasTableType | null {
  if (name === 'initiator' || name === 'decision') return 'string'
  for (const n of graph.nodes) {
    const f = ((n.props as { fields?: CanvasField[] }).fields ?? []).find((x) => x.id === name)
    if (f) return f.type === 'long' ? 'number' : 'string'
  }
  for (const l of graph.lookups) {
    if (name === `${l.name}_found`) return 'boolean'
    if (!name.startsWith(`${l.name}_`)) continue
    const col = sources[l.view]?.cot?.[name.slice(l.name.length + 1)]
    if (col) return col.kieu === 'number' || col.kieu === 'boolean' ? col.kieu : 'string'
  }
  for (const t of graph.tables) {
    const o = t.outputs.find((x) => x.name === name)
    if (o) return o.type
  }
  return null
}

export function hiddenPlan(graph: CanvasGraph): CanvasHiddenPlan {
  const base = baseOf(deriveKey(graph))
  const branches = graph.nodes.filter((n): n is BranchNode => n.kind === 'branch').sort((a, b) => cmp(a.id, b.id))
  const needing = branches.filter((n) => !n.props.rows.every(isSimpleRow))
  const byKey = new Map(graph.tables.map((t) => [t.key, t]))
  const kept = new Map<string, string>()
  const taken = new Set(graph.tables.filter((t) => t.role !== 'branch').flatMap((t) => [t.key, ...t.outputs.map((o) => o.name)]))
  const files = new Set(graph.tables.map((t) => t.file))
  for (const n of needing) {
    const t = byKey.get(n.parts.dmn?.table as string)
    if (t?.role !== 'branch' || [...kept.values()].includes(t.key)) continue
    kept.set(n.id, t.key)
    taken.add(t.key)
    for (const o of t.outputs) taken.add(o.name)
  }
  const plan: CanvasHiddenPlan = { branches: {}, remove: graph.tables.filter((t) => t.role === 'branch' && ![...kept.values()].includes(t.key)).map((t) => t.key) }
  for (const n of needing) {
    const name = n.name || n.id
    const reason = n.props.rows.some((r) => r.reason !== '')
    if (kept.has(n.id)) {
      const t = byKey.get(kept.get(n.id)!)!
      plan.branches[n.id] = { key: t.key, output: /_nhanh(\d+)$/.test(t.key) ? `nhanh${/_nhanh(\d+)$/.exec(t.key)![1]}` : t.outputs[0]?.name ?? 'nhanh1',
        file: t.file, fileId: t.fileId, fileName: t.fileName, name, reason }
      continue
    }
    let i = 1
    while (taken.has(`${base}_nhanh${i}`) || taken.has(`nhanh${i}`)) i++
    let m = 1
    while (files.has(`t${m}`)) m++
    files.add(`t${m}`)
    const key = `${base}_nhanh${i}`
    taken.add(key)
    taken.add(`nhanh${i}`)
    plan.branches[n.id] = { key, output: `nhanh${i}`, file: `t${m}`, fileId: `${base}T${m}`, fileName: name, name, reason }
  }
  return plan
}

// shortcut: one column per variable keeps only the first comparison on it, a row that tests a variable twice loses the rest;
// upgrade when the checks stop such rows from reaching here.
export function hiddenTable(graph: CanvasGraph, node: BranchNode, entry: CanvasHiddenEntry, sources: CanvasSources): CanvasTable {
  const spec = { fields: startFieldsOf(graph), lookups: graph.lookups }
  const rows: { row: CanvasBranchRow; when: CanvasCondition[] }[] = node.props.rows.map((r) => ({ row: r, when: withGuards(spec, r.when) as CanvasCondition[] }))
  const vars = [...new Set(rows.flatMap((r) => r.when.map((c) => c.var)))]
  const cell = (c: CanvasCondition): string => `${c.op} ${c.ref ?? litDmn(c.value)}`
  const outputs: CanvasTableOutput[] = [{ name: entry.output, type: 'string', label: '' }, ...(entry.reason ? [{ name: 'lyDoChuyenCap', type: 'string' as const, label: '' }] : [])]
  const out = (id: string, reason: string): string[] => [litDmn(id), ...(entry.reason ? [litDmn(reason)] : [])]
  const body = [
    ...rows.map((r) => ({ cells: vars.map((v) => { const c = r.when.find((x) => x.var === v); return c ? cell(c) : '-' }), out: out(r.row.id, r.row.reason) })),
    { cells: vars.map(() => '-'), out: out('khac', '') },
  ].map((r, i) => ({ id: `r${i + 1}`, ...r, note: '' }))
  return {
    key: entry.key, file: entry.file, fileId: entry.fileId, fileName: entry.fileName, name: entry.name, hit: 'FIRST', role: 'branch',
    inputs: vars.map((v) => ({ var: v, type: varKind(graph, sources, v) ?? 'string', label: labelOf(spec, v) })),
    outputs, rows: body,
  }
}

export function effectiveExceptionNote(graph: CanvasGraph, nodeId: string): boolean {
  const node = graph.nodes.find((n) => n.id === nodeId)
  if (node?.kind !== 'approval' && node?.kind !== 'approvalTask') return false
  if (node.props.exceptionNote) return true
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const approve = node.kind === 'approval' ? 'duyet' : 'out'
  const seen = new Set<string>()
  const queue = graph.edges.filter((e) => e.source === nodeId && e.port === approve).map((e) => e.target)
  while (queue.length) {
    const t = byId.get(queue.shift()!)
    if (!t || seen.has(t.id)) continue
    seen.add(t.id)
    if (ISSUE.has(t.kind)) return true
    if (AUTOMATIC.has(t.kind)) for (const e of graph.edges) if (e.source === t.id) queue.push(e.target)
  }
  return false
}

export function sortCanonical(graph: CanvasGraph): CanvasGraph {
  const g = structuredClone(graph)
  const start = g.nodes.findIndex((n) => n.kind === 'start')
  const first = start < 0 ? [] : g.nodes.splice(start, 1)
  g.nodes = [...first, ...g.nodes.sort((a, b) => cmp(a.id, b.id))]
  const at = new Map(g.nodes.map((n, i) => [n.id, i]))
  const portAt = (e: CanvasEdge): number => { const n = g.nodes[at.get(e.source)!]; return n ? portsOf(n).indexOf(e.port) : -1 }
  const rank = (e: CanvasEdge): [number, number] => [at.get(e.source) ?? Infinity, portAt(e) < 0 ? Infinity : portAt(e)]
  g.edges.sort((a, b) => { const [x, y] = [rank(a), rank(b)]; return x[0] === y[0] ? (x[1] === y[1] ? 0 : x[1] < y[1] ? -1 : 1) : x[0] < y[0] ? -1 : 1 })
  g.notes.sort((a, b) => cmp(a.id, b.id))
  g.tables = g.tables.map((t, i): [CanvasTable, number] => [t, i]).sort(([a, i], [b, j]) => cmp(a.file, b.file) || i - j).map(([t]) => t)
  // Lookups are referenced by name; their order only ranks them, and the data objects are numbered lookup_1.. by it.
  g.lookups = g.lookups.sort((a, b) => a.order - b.order).map((l, i) => ({ ...l, order: i + 1 }))
  return g
}

export function prepareGraph(graph: CanvasGraph, { sources }: { sources: CanvasSources }): CanvasGraph {
  let g = followKey(fillIds(graph))
  const renames = endRenames(g)
  if (renames.size) g = renameNodes(g, renames)
  const plan = hiddenPlan(g)
  const used = usedIds(g)
  const tables = new Map(g.tables.map((t) => [t.key, t]))
  const next = new Map<string, CanvasTable>()
  for (const n of g.nodes) {
    if (n.kind !== 'branch') continue
    const entry = plan.branches[n.id]
    if (!entry) { delete n.parts.dmn; continue }
    const old = n.parts.dmn
    n.parts.dmn = { task: old?.task ?? partId(n.id, 'Dmn', used), table: entry.key, flow: old?.flow ?? partId(n.id, 'DmnDone', used) }
    next.set(entry.key, hiddenTable(g, n, entry, sources))
  }
  g.tables = [...g.tables.filter((t) => !plan.remove.includes(t.key) || next.has(t.key)).map((t) => next.get(t.key) ?? t),
    ...[...next.values()].filter((t) => !tables.has(t.key))]
  for (const n of g.nodes) if (n.kind === 'approval' || n.kind === 'approvalTask') { n.props.exceptionNote = effectiveExceptionNote(g, n.id); n.props.confirm ??= null }
  return sortCanonical(g)
}
