// SPDX-License-Identifier: Apache-2.0
// Chạy thử tự động (spec §1): try-run scenarios generated from the graph's own conditions so that every edge is tried,
// and a client walk that predicts the path the server's walkGraph (server/canvas/try.ts) will answer.
import { rulesOf } from './sentences.ts'
import { parseValue } from './values.ts'
import { PORT_LABEL, titleOf } from './blocks.ts'
import { OUTPUT_WORDS } from './labels.ts'
import { valueLabel } from './output-values.ts'
import { emptyTry } from './try-state.ts'
import type { BranchNode, CanvasBranchRow, CanvasCatalogRole, CanvasCondition, CanvasDecision, CanvasEnumValue, CanvasGraph, CanvasLookup, CanvasNode, CanvasOp, CanvasTable, CanvasTableOutput, PlainRule, RuleCondition, RuleNode, RuleThenValue, Scenario, ScenarioChip, ScenarioExpected, StaffNode, StartNode, TryInputs, TryState, UncoveredEdge, UncoveredReason } from './types.ts'

type EvalValue = string | number | boolean | typeof UNKNOWN | undefined

type Observer = (node: CanvasNode, seen: number, vars: ReadonlyMap<string, EvalValue>) => () => void

type WalkStep = {
  node: string
  port: string | null
  edge: string | null
  hits?: string[] | null
  choice?: CanvasDecision
}

type WalkResult = {
  edges: string[]
  steps: WalkStep[]
  rows: Set<string>
  tested: Set<string>
  hitVars: Set<string>
  end: string | null
  stoppedAt: string | null
  unknown: string | null
}

type StepOutcome = {
  port?: string
  hits?: string[]
  choice?: CanvasDecision
  unknown?: boolean
  stop?: boolean
}

type FreeVarInfo = {
  var: string
  type: string
  label: string
  values?: CanvasEnumValue[]
  start?: boolean
  money?: boolean
  lookup?: string
  found?: boolean
  names?: Record<string, string | unknown>
  counted?: true // the days between two dates: at least one
}

type ValueDim = FreeVarInfo & {
  key: string
  kind: 'value'
  lits: unknown[]
  refs: string[]
  conds: RuleCondition[]
}

type ChoiceDim = {
  key: string
  kind: 'choice'
  node: string
  cands: (CanvasDecision | CanvasDecision[])[]
}

type TimeoutDim = {
  key: string
  kind: 'timeout'
  node: string
  cands: boolean[]
}

type IssueDim = {
  key: string
  kind: 'issue'
  cands: boolean[]
}

type ScenarioDim = ValueDim | ChoiceDim | TimeoutDim | IssueDim
type Assignment = Record<string, unknown>
type PoolEntry = { a: Assignment; state: TryState; p: WalkResult; index: number }

export type PredictedPath = {
  edges: string[]
  end: string | null
  stoppedAt: string | null
  unknown: string | null
  steps: WalkStep[]
}

export type GenerateScenariosResult = {
  scenarios: Scenario[]
  uncovered: UncoveredEdge[]
  edgeCount: number
  combos: number
}

const MAX_VISITS = 3 // server/canvas/try.ts
const UNKNOWN = Symbol('unknown')
const DEFAULTS: Record<string, string | number | boolean> = { text: '', number: 0, boolean: false } // server/sources/lookup.ts
const KIND: Record<string, string> = { string: 'text', long: 'number', date: 'date', enum: 'enum' }
const COMPARE: Record<CanvasOp, (a: string | number | boolean, b: string | number | boolean) => boolean> = { '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '==': (a, b) => a === b, '!=': (a, b) => a !== b }
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/
const ORDER_OPS: string[] = ['<', '>', '<=', '>=']
// shortcut: a number nothing compares with a literal starts at 50 triệu when its label reads as money, else at 10; upgrade
// when a field carries a sample value.
const SEED = 50_000_000
const SMALL = 10
const MONEY = /(?<!\p{L})(tiền|đồng|giá|ngân sách|định mức)(?!\p{L})/iu
const seedOf = (label: string | null | undefined): number => (MONEY.test(label ?? '') ? SEED : SMALL)
const FILLER = 'Chạy thử'
const OTHER_TEXT = 'Giá trị khác'
// A date must be a real day, or the server refuses the run.
const DAY = '2026-01-15'
const OTHER_DAY = '2026-01-16'
const fillerOf = (kind: string): string => (kind === 'date' ? DAY : FILLER)
const DECISION_WORDS: Record<string, string> = { duyet: 'duyệt', 'tu-choi': 'từ chối', 'bo-sung': 'yêu cầu bổ sung' }

const rulesCache = new WeakMap<CanvasTable, PlainRule[]>()
const rulesFor = (table: CanvasTable): PlainRule[] => { if (!rulesCache.has(table)) rulesCache.set(table, rulesOf(table)); return rulesCache.get(table)! }
const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
const lower = (s: string): string => (s ? s[0].toLowerCase() + s.slice(1) : s)
const nameOf = (n: CanvasNode | undefined): string => (n?.name?.trim() ? n.name : titleOf(n?.kind!))
const startOf = (graph: CanvasGraph): StartNode | undefined => graph.nodes.find((n): n is StartNode => n.kind === 'start')

// The step of a number: a million when the value is a multiple of one, else a thousand, else 1.
export const unitOf = (v: number): number => (v && v % 1_000_000 === 0 ? 1_000_000 : v && v % 1000 === 0 ? 1000 : 1)
const fmtNumber = (n: number): string => n.toLocaleString('vi-VN')
// Money reads in millions ("50 triệu"); any other number reads as itself.
const fmtName = (n: unknown, money?: boolean): string => (typeof n !== 'number' ? String(n) : money && n && n % 1_000_000 === 0 ? `${fmtNumber(n / 1_000_000)} triệu` : fmtNumber(n))

// ---- prediction ----

const toNumber = (raw: unknown): number | typeof UNKNOWN => { const n = typeof raw === 'number' ? raw : parseValue('number', String(raw)); return typeof n === 'number' ? n : UNKNOWN }
function columnValue(kind: string, raw: unknown): string | number | boolean {
  if (raw === undefined || raw === null || raw === '') return DEFAULTS[kind] ?? ''
  if (kind === 'number') { const n = toNumber(raw); return n === UNKNOWN ? 0 : n }
  if (kind === 'boolean') return raw === true || raw === 'true'
  return String(raw)
}

// The variables canvasVariables gives for tryBody(state): required start fields, every lookup's found flag and columns.
function variablesOf(graph: CanvasGraph, state: Partial<TryState>, inputs: TryInputs | null): Map<string, EvalValue> {
  const vars = new Map<string, EvalValue>([['initiator', UNKNOWN]])
  for (const f of startOf(graph)?.props.fields ?? []) {
    if (!f.required || f.type === 'file') continue
    const raw = state.values?.[f.id]
    if (raw === undefined || raw === null || String(raw).trim() === '') continue
    vars.set(f.id, f.type === 'long' ? toNumber(raw) : String(raw))
  }
  for (const l of graph.lookups) {
    const entry = state.looked?.[l.name] ?? { found: true, columns: {} }
    const found = entry.found !== false
    vars.set(`${l.name}_found`, found)
    const cols = inputs?.lookups.find((x) => x.name === l.name)?.columns
    if (cols) for (const c of cols) vars.set(`${l.name}_${c.id}`, columnValue(c.kind, found ? entry.columns?.[c.id] : undefined))
    else if (found) for (const [k, v] of Object.entries(entry.columns ?? {})) vars.set(`${l.name}_${k}`, v as EvalValue)
  }
  return vars
}

// A table cell is FEEL (an unknown shape stays unknown); a branch row is the server's own JS `holds`.
function holds(c: RuleCondition | CanvasCondition, vars: Map<string, EvalValue>, dmn: boolean): boolean | typeof UNKNOWN {
  if (!c.op || !COMPARE[c.op]) return dmn ? UNKNOWN : false
  if ('ref' in c && !IDENT.test(c.ref!)) return dmn ? UNKNOWN : false
  const left = vars.get(c.var)
  const right = 'ref' in c ? vars.get(c.ref!) : c.value
  if (left === UNKNOWN || right === UNKNOWN) return UNKNOWN
  if (left === undefined || right === undefined) return false
  if (typeof left === 'number' && typeof right === 'number') return COMPARE[c.op](left, right)
  return (c.op === '==' || c.op === '!=') && COMPARE[c.op](left, right)
}
function rowHolds(when: (RuleCondition | CanvasCondition)[], vars: Map<string, EvalValue>, dmn: boolean, tested: Set<string>): boolean | typeof UNKNOWN {
  let result: boolean | typeof UNKNOWN = true
  for (const c of when) {
    tested.add(c.var)
    if (c.ref) tested.add(c.ref)
    const h = holds(c, vars, dmn)
    if (h === false) return false
    if (h === UNKNOWN) result = UNKNOWN
  }
  return result
}

function outValue(o: CanvasTableOutput, cell: RuleThenValue | undefined, vars: Map<string, EvalValue>): EvalValue {
  if (cell === undefined || cell === '') return undefined
  if (typeof cell === 'object') {
    const ref = String(cell.raw).trim()
    if (!IDENT.test(ref) || !vars.has(ref)) return UNKNOWN
    const v = vars.get(ref)
    return v === UNKNOWN ? v : String(v)
  }
  if (cell === '""') return ''
  if (o.type === 'string') return cell
  if (o.type === 'boolean') return cell === 'true' ? true : cell === 'false' ? false : UNKNOWN
  const n = Number(cell)
  return String(cell).trim() !== '' && Number.isFinite(n) ? n : UNKNOWN
}

// server/canvas/model.ts isSimpleRow and builder withGuards: a branch with a hidden table checks each lookup's found flag first.
const SIMPLE_LIT = (v: unknown): boolean => (typeof v === 'string' ? !/['$#{}\\]/.test(v) : typeof v === 'number' ? /^-?\d+$/.test(String(v)) : typeof v === 'boolean')
const isSimpleRow = (r: CanvasBranchRow): boolean => r.reason === '' && r.when.length === 1 && 'value' in r.when[0] && !('ref' in r.when[0]) && Boolean(COMPARE[r.when[0].op]) && SIMPLE_LIT(r.when[0].value)
function withGuards(lookups: CanvasLookup[], when: CanvasCondition[]): CanvasCondition[] {
  const names = lookups.map((l) => l.name)
  const lookupOf = (v: string | undefined): string | undefined => (v ? names.find((n) => v.startsWith(`${n}_`) && v !== `${n}_found`) : undefined)
  const out: CanvasCondition[] = []
  const has = (found: string): boolean => when.some((c) => c.var === found) || out.some((c) => c.var === found)
  for (const c of when) {
    for (const v of [c.var, c.ref]) {
      const l = lookupOf(v)
      if (l && !has(`${l}_found`)) out.push({ var: `${l}_found`, op: '==', value: true })
    }
    out.push(c)
  }
  return out
}

// One walk. `reread` (generator only): values a lookup block reads on every lookup visit after the first.
function walk(graph: CanvasGraph, state: Partial<TryState>, inputs: TryInputs | null, reread: Record<string, EvalValue> | null = null, observe?: Observer): WalkResult {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const vars = variablesOf(graph, state, inputs)
  const edges: string[] = []
  const steps: WalkStep[] = []
  const rows = new Set<string>()
  const tested = new Set<string>()
  const hitVars = new Set<string>()
  const visits = new Map<string, number>()
  let reads = 0
  const done = (o: Partial<WalkResult>): WalkResult => ({ edges, steps, rows, tested, hitVars, end: null, stoppedAt: null, unknown: null, ...o })
  function stepOf(node: CanvasNode, seen: number): StepOutcome {
    if (node.timer && state.timeouts?.includes(node.id)) return { port: 'timer' }
    const { kind, props } = node
    if (kind === 'lookup') {
      if (reads++ > 0 && reread) for (const [k, v] of Object.entries(reread)) vars.set(k, v)
      return { port: 'out' }
    }
    if (kind === 'rule') {
      const table = graph.tables.find((t) => t.key === (props as RuleNode['props']).table)
      if (!table) return { unknown: true }
      const rules = rulesFor(table)
      // A reasons table never changes the path: what it cannot read stays out of the prediction.
      if (table.role === 'reasons') {
        const hits = rules.filter((r) => rowHolds(r.when, vars, true, tested) === true).map((r) => r.id)
        for (const id of hits) rows.add(`${table.key}:${id}`)
        return { port: 'out', hits }
      }
      for (const r of rules) {
        const h = rowHolds(r.when, vars, true, tested)
        if (h === UNKNOWN) return { unknown: true }
        if (!h) continue
        rows.add(`${table.key}:${r.id}`)
        for (const c of r.when) { hitVars.add(c.var); if (c.ref) hitVars.add(c.ref) }
        for (const o of table.outputs) {
          const v = outValue(o, r.then[o.name], vars)
          if (v !== undefined) vars.set(o.name, v)
        }
        return { port: 'out', hits: [r.id] }
      }
      return { port: 'out', hits: [] }
    }
    if (kind === 'branch') {
      const guarded = !(props as BranchNode['props']).rows.every(isSimpleRow)
      for (const r of (props as BranchNode['props']).rows) {
        const h = rowHolds(guarded ? withGuards(graph.lookups, r.when) : r.when, vars, false, tested)
        if (h === UNKNOWN) return { unknown: true }
        if (!h) continue
        rows.add(`${node.id}:${r.id}`)
        for (const c of r.when) { hitVars.add(c.var); if (c.ref) hitVars.add(c.ref) }
        return { port: r.id, hits: [r.id] }
      }
      return (props as BranchNode['props']).otherwise ? { port: 'otherwise', hits: [] } : { stop: true }
    }
    if (kind === 'approval' || kind === 'approvalTask') {
      const given = state.choices?.[node.id]
      const choice: CanvasDecision = (Array.isArray(given) ? given[Math.min(seen - 1, given.length - 1)] : given) ?? 'duyet'
      vars.set('decision', String(choice))
      return { port: kind === 'approval' ? choice : 'out', choice }
    }
    if (kind === 'staff') {
      for (const f of (props as StaffNode['props']).fields ?? []) {
        if (!f.required || f.type === 'file') continue
        const raw = state.staffValues?.[node.id]?.[f.id]
        if (raw === undefined || raw === null || String(raw).trim() === '') return { stop: true }
        const v = f.type === 'long' ? toNumber(raw) : String(raw)
        if (v === UNKNOWN || (f.type === 'enum' && !(f.values ?? []).some((x) => x.id === v))) return { stop: true }
        vars.set(f.id, v)
      }
      return { port: 'out' }
    }
    if (kind === 'plugin') {
      const sample = inputs?.plugins?.find(p => p.id === node.id)?.sample
      if (!sample) return { unknown: true }
      for (const [id, value] of Object.entries(sample.writes)) vars.set(`pl_${node.id}_${id}`, value)
      const port = state.pluginPorts?.[node.id] ?? sample.port
      vars.set(`pl_${node.id}_port`, port)
      return { port }
    }
    if (kind === 'issue') return { port: state.issueFails ? 'failed' : 'issued' }
    return { port: 'out' }
  }

  let node: CanvasNode | undefined = startOf(graph)
  if (!node) return done({})
  for (;;) {
    const seen = (visits.get(node.id) ?? 0) + 1
    if (seen > MAX_VISITS) return done({ stoppedAt: node.id })
    visits.set(node.id, seen)
    const finish = observe?.(node, seen, vars)
    if (node.kind === 'end') {
      steps.push({ node: node.id, port: null, edge: null })
      return done({ end: node.id })
    }
    const s = stepOf(node, seen)
    finish?.()
    if (s.unknown) return done({ unknown: node.id })
    if (s.stop) return done({ stoppedAt: node.id })
    const edge = s.port === 'timer'
      ? graph.edges.find((e) => e.id === node!.timer!.edge)
      : graph.edges.find((e) => e.source === node!.id && e.port === s.port)
    steps.push({ node: node.id, port: s.port!, edge: edge?.id ?? null, hits: s.hits ?? null, choice: s.choice })
    if (!edge) return done({ stoppedAt: node.id })
    edges.push(edge.id)
    node = byId.get(edge.target)
    if (!node) return done({ unknown: edge.source })
  }
}

// The path the server would answer for this try state: `edges` in walk order, the end reached or the block it stopped at.
// `unknown` is the block the client cannot evaluate (the path is cut there). `inputs` (tryInputs) types the lookup columns.
export function predictPath(graph: CanvasGraph, state: Partial<TryState>, inputs: TryInputs | null = null, observe?: Observer): PredictedPath {
  const p = walk(graph, state, inputs, null, observe)
  return { edges: p.edges, end: p.end, stoppedAt: p.stoppedAt, unknown: p.unknown, steps: p.steps }
}

// ---- candidates ----

// Values worth trying for one free variable against literal conditions (spec §1.1). `field`: { type, values? }.
export function literalCandidates(conds: RuleCondition[], field: { type: string; values?: CanvasEnumValue[] }): unknown[] {
  const out: unknown[] = []
  const add = (v: unknown): void => { if (!out.some((x) => same(x, v))) out.push(v) }
  if (field.type === 'boolean') return [true, false]
  if (field.type === 'number') {
    const nums = conds.filter((c): c is RuleCondition & { value: number } => typeof c.value === 'number')
    for (const c of nums) {
      const u = unitOf(c.value)
      if (c.op === '>') add(c.value + u)
      else if (c.op === '<') add(c.value - u)
      else add(c.value)
      if (c.op === '!=') add(c.value + u)
      if (c.op === '>' || c.op === '<') add(c.value) // the boundary
    }
    if (nums.length) { const min = Math.min(...nums.map((c) => c.value)); add(min - unitOf(min)) }
    return out
  }
  const vals = conds.filter((c): c is RuleCondition & { value: string } => typeof c.value === 'string').map((c) => c.value)
  if (field.type === 'enum') {
    const listed = (field.values ?? []).map((v) => v.id)
    for (const v of vals) if (listed.includes(v)) add(v)
    const free = listed.find((v) => !vals.includes(v))
    if (free !== undefined && vals.length) add(free)
    return out
  }
  for (const v of vals) add(v)
  if (vals.length && field.type === 'date') add(vals.includes(DAY) ? OTHER_DAY : DAY)
  else if (vals.length) add(vals.includes(OTHER_TEXT) ? `${OTHER_TEXT} 2` : OTHER_TEXT)
  return out
}

function allConditions(graph: CanvasGraph): RuleCondition[] {
  const used = new Set(graph.nodes.filter((n) => n.kind === 'rule').map((n) => n.props.table))
  return [
    ...graph.tables.filter((t) => used.has(t.key)).flatMap((t) => rulesFor(t).flatMap((r) => r.when)),
    ...graph.nodes.filter((n) => n.kind === 'branch').flatMap((n) => n.props.rows.flatMap((r) => r.when)),
  ].filter((c) => c.op)
}

const reach = (graph: CanvasGraph, from: string): Set<string> => {
  const seen = new Set<string>()
  const stack = [from]
  while (stack.length) {
    const at = stack.pop()!
    if (seen.has(at)) continue
    seen.add(at)
    for (const e of graph.edges) if (e.source === at) stack.push(e.target)
  }
  return seen
}

// The free inputs (spec §1.1): one dimension each, with its default and its candidates.
function dimensionsOf(graph: CanvasGraph, inputs: TryInputs): { dims: ScenarioDim[]; def: Assignment; free: Map<string, FreeVarInfo> } {
  const start = startOf(graph)
  const free = new Map<string, FreeVarInfo>()
  for (const f of start?.props.fields ?? []) {
    if (!f.required || f.type === 'file') continue
    const label = inputs.fields.find((x) => x.id === f.id)?.label ?? f.name
    free.set(f.id, { var: f.id, type: KIND[f.type] ?? 'text', label, values: f.values, start: true, money: MONEY.test(label ?? ''), ...(f.count && { counted: true }) })
  }
  for (const l of inputs.lookups) {
    free.set(`${l.name}_found`, { var: `${l.name}_found`, type: 'boolean', label: l.label, lookup: l.name, found: true })
    for (const c of l.columns) free.set(`${l.name}_${c.id}`, { var: `${l.name}_${c.id}`, type: c.kind === 'number' ? 'number' : c.kind === 'boolean' ? 'boolean' : 'text', label: c.label, lookup: l.name, money: MONEY.test(`${c.label} ${l.label}`), names: c.names })
  }
  const conds = allConditions(graph)
  const dims: ScenarioDim[] = []
  for (const v of free.values()) {
    const lits = conds.filter((c) => c.var === v.var && !('ref' in c))
    const refs = [...new Set(conds.flatMap((c) => (!('ref' in c) ? [] : c.var === v.var ? [c.ref!] : c.ref === v.var ? [c.var] : [])))].filter((r) => free.has(r))
    if (!conds.some((c) => c.var === v.var || c.ref === v.var)) continue
    dims.push({ key: v.var, kind: 'value', ...v, lits: literalCandidates(lits, v).filter((x) => !v.counted || Number(x) >= 1), refs, conds: lits })
  }
  // A text or enum value that holds no literal condition on it (a `!=` row holds for "a different one").
  const quiet = (d: ValueDim): unknown => d.lits.find((x) => !d.conds.some((c) => holds(c, new Map([[d.var, x as EvalValue]]), false) === true)) ?? d.lits.at(-1)
  // Defaults: hit no row of its own condition, the lookup found, a start number under its counterparts.
  const def: Assignment = {}
  for (const d of dims as ValueDim[]) {
    if (d.found) def[d.key] = true
    else if (d.type === 'boolean') def[d.key] = false
    else if (d.type === 'number') def[d.key] = d.lits.length ? d.lits.at(-1) : undefined
    else if (d.type === 'enum') def[d.key] = d.lits.length ? quiet(d) : d.values?.[0]?.id
    else def[d.key] = d.lits.length ? quiet(d) : fillerOf(d.type)
  }
  const nums = dims.filter((d): d is ValueDim => (d as ValueDim).type === 'number')
  for (const d of nums) if (def[d.key] === undefined && d.start) def[d.key] = d.money ? SEED : SMALL
  for (let changed = true; changed;) {
    changed = false
    for (const d of nums) {
      if (def[d.key] !== undefined) continue
      const other = d.refs.find((r) => typeof def[r] === 'number')
      if (other === undefined) continue
      def[d.key] = (def[other] as number) > 0 ? (def[other] as number) * 2 : (def[other] as number) + (d.money ? SEED : SMALL)
      changed = true
    }
  }
  for (const d of nums) if (def[d.key] === undefined) def[d.key] = d.money ? SEED : SMALL
  for (const a of inputs.approvals) {
    const node = graph.nodes.find((n) => n.id === a.id)
    if (!node || !a.decisions?.length) continue
    const first = a.decisions.includes('duyet') ? 'duyet' : a.decisions[0]
    // A decision whose way out comes back to this step is a per-visit list, so the walk leaves the loop next time.
    const loops = (d: CanvasDecision): boolean => {
      const e = graph.edges.find((x) => x.source === a.id && x.port === (node.kind === 'approval' ? d : 'out'))
      return Boolean(e) && reach(graph, e!.target).has(a.id)
    }
    dims.push({ key: `choice:${a.id}`, kind: 'choice', node: a.id, cands: a.decisions.map((d) => (d === first || !loops(d) ? d : [d, first])) })
    def[`choice:${a.id}`] = first
  }
  for (const t of inputs.timed) { dims.push({ key: `timer:${t.id}`, kind: 'timeout', node: t.id, cands: [false, true] }); def[`timer:${t.id}`] = false }
  if (inputs.hasIssue) { dims.push({ key: 'issue', kind: 'issue', cands: [false, true] }); def.issue = false }
  return { dims, def, free }
}

// ---- generation ----

export function generateScenarios(graph: CanvasGraph, inputs: TryInputs, { maxCombos = 2000, maxScenarios = 12, roles = null }: { maxCombos?: number; maxScenarios?: number; roles?: CanvasCatalogRole[] | null } = {}): GenerateScenariosResult {
  maxCombos = Math.max(1, maxCombos) // the happy path is always predicted
  const edgeCount = graph.edges.length
  if (!startOf(graph)) return { scenarios: [], uncovered: graph.edges.map((e) => ({ edge: e.id, reason: 'unreachable' })), edgeCount, combos: 0 }
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const { dims, def, free } = dimensionsOf(graph, inputs)
  const dimOf = new Map(dims.map((d) => [d.key, d]))
  const valueOf = (a: Assignment, key: string): unknown => (Object.hasOwn(a, key) ? a[key] : def[key])
  // The two sides of a comparison, the start field (the amount the sender types) first.
  const sides = (c: RuleCondition): [string, string] => (free.get(c.ref!)?.start && !free.get(c.var)?.start ? [c.ref!, c.var] : [c.var, c.ref!])
  const foundOk = (a: Assignment, d: ScenarioDim): boolean => !(d as ValueDim).lookup || (d as ValueDim).found! || valueOf(a, `${(d as ValueDim).lookup}_found`) !== false

  const candidates = (d: ScenarioDim, a: Assignment): unknown[] => {
    if (d.kind !== 'value') return d.cands
    const out = [...d.lits]
    const add = (v: unknown): void => { if (!out.some((x) => same(x, v))) out.push(v) }
    for (const r of d.refs) {
      const cur = valueOf(a, r)
      if (d.type === 'number' && typeof cur === 'number') { add(cur); add(cur + unitOf(cur)); add(cur - unitOf(cur)) } else if (d.type === 'text' && typeof cur === 'string') { add(cur); add(cur === OTHER_TEXT ? `${OTHER_TEXT} 2` : OTHER_TEXT) }
    }
    return out
  }

  const stateOf = (a: Assignment): TryState => {
    const s = emptyTry()
    const asText = (v: unknown): string => (typeof v === 'string' ? v : String(v))
    for (const f of inputs.fields) {
      if (!f.required) continue
      const v = dimOf.has(f.id) ? valueOf(a, f.id) : f.kind === 'number' ? seedOf(f.label) : f.kind === 'enum' ? f.values?.[0]?.id : fillerOf(f.kind)
      if (v !== undefined) s.values[f.id] = asText(v)
    }
    // Two dates that give the number of days this case is about.
    for (const { id, count } of startOf(graph)!.props.fields) {
      const n = Number(s.values[id]), first = Date.parse(asText(s.values[count?.from ?? '']))
      if (count && n >= 1 && Number.isFinite(first) && !dimOf.has(count.to)) s.values[count.to] = new Date(first + (n - 1) * 86_400_000).toISOString().slice(0, 10)
    }
    for (const l of inputs.lookups) {
      const found: boolean = dimOf.has(`${l.name}_found`) ? valueOf(a, `${l.name}_found`) as boolean : true
      const columns: Record<string, string> = {}
      if (found) for (const c of l.columns) if (dimOf.has(`${l.name}_${c.id}`)) columns[c.id] = asText(valueOf(a, `${l.name}_${c.id}`))
      s.looked[l.name] = { found, columns }
    }
    for (const d of dims) {
      if (d.kind === 'choice') s.choices[d.node] = valueOf(a, d.key) as CanvasDecision | CanvasDecision[]
      if (d.kind === 'timeout' && valueOf(a, d.key)) s.timeouts.push(d.node)
    }
    s.issueFails = Boolean(valueOf(a, 'issue'))
    for (const st of inputs.staff) {
      const typed: Record<string, string> = {}
      for (const f of st.fields) typed[f.id] = f.kind === 'number' ? '1' : f.kind === 'enum' ? f.values?.[0]?.id ?? FILLER : fillerOf(f.kind)
      if (Object.keys(typed).length) s.staffValues[st.id] = typed
    }
    return s
  }

  // Enumerate: the defaults, one dimension at a time, then pairs along each single's path (spec §1.3).
  const all: PoolEntry[] = []
  const pool: PoolEntry[] = []
  const tried = new Map<string, PoolEntry>()
  const paths = new Set<string>()
  let combos = 0
  const pathKey = (p: WalkResult): string => `${[...new Set(p.edges)].sort().join(',')}|${[...p.rows].sort().join(',')}|${p.end}|${p.stoppedAt}`
  const consider = (a: Assignment): PoolEntry | null => {
    const key = JSON.stringify(Object.keys(a).sort().map((k) => [k, a[k]]))
    if (tried.has(key)) return tried.get(key)!
    if (combos >= maxCombos) return null
    combos++
    const state = stateOf(a)
    const entry: PoolEntry = { a, state, p: walk(graph, state, inputs), index: all.length }
    tried.set(key, entry)
    all.push(entry)
    if (!entry.p.unknown && !paths.has(pathKey(entry.p))) { paths.add(pathKey(entry.p)); pool.push(entry) }
    return entry
  }
  const base = consider({})!
  const with1 = (a: Assignment, d: ScenarioDim, c: unknown): Assignment => { const n = { ...a }; if (same(c, def[d.key])) delete n[d.key]; else n[d.key] = c; return n }
  const singles: PoolEntry[] = []
  for (const d of dims) {
    if (!foundOk({}, d)) continue
    for (const c of candidates(d, {})) if (!same(c, def[d.key])) { const e = consider(with1({}, d, c)); if (e) singles.push(e) }
  }
  const relevant = (p: WalkResult, d: ScenarioDim): boolean => {
    if (d.kind === 'value') return p.tested.has(d.var)
    if (d.kind === 'issue') return p.steps.some((s) => byId.get(s.node)?.kind === 'issue')
    return p.steps.some((s) => s.node === d.node) || p.stoppedAt === d.node
  }
  for (const s of singles) {
    for (const d of dims) {
      if (Object.hasOwn(s.a, d.key) || !foundOk(s.a, d) || !relevant(s.p, d)) continue
      for (const c of candidates(d, s.a)) if (!same(c, valueOf(s.a, d.key))) consider(with1(s.a, d, c))
    }
  }

  // The rows a value table on the happy path tested before its hit: each threshold there gets one value exactly on it.
  const tested = (p: WalkResult): RuleCondition[] => {
    const out: RuleCondition[] = []
    const seen = new Set<string>()
    for (const s of p.steps) {
      const n = byId.get(s.node)!
      if (n.kind !== 'rule' || seen.has(n.props.table)) continue
      seen.add(n.props.table)
      const table = graph.tables.find((t) => t.key === n.props.table)!
      if (table.role === 'reasons') continue
      const rules = rulesFor(table)
      const upTo = s.hits!.length ? rules.findIndex((x) => x.id === s.hits![0]) + 1 : rules.length
      out.push(...rules.slice(0, upTo).flatMap((r) => r.when))
    }
    return out
  }
  const boundaries: PoolEntry[] = []
  for (const c of tested(base.p)) {
    if (!ORDER_OPS.includes(c.op!)) continue
    let a: Assignment | null = null
    if (!('ref' in c)) { if ((dimOf.get(c.var) as ValueDim | undefined)?.type === 'number') a = with1({}, dimOf.get(c.var)!, c.value) } else {
      const [x, y] = sides(c)
      const [subj, obj] = (dimOf.get(x) as ValueDim | undefined)?.type === 'number' ? [x, y] : [y, x]
      if ((dimOf.get(subj) as ValueDim | undefined)?.type === 'number' && typeof valueOf({}, obj) === 'number') a = with1({}, dimOf.get(subj)!, valueOf({}, obj))
    }
    if (!a || !Object.keys(a).length) continue
    const e = consider(a)
    if (e && !e.p.unknown && e !== base && !boundaries.includes(e)) boundaries.push(e)
  }

  // Greedy cover of edges and rule rows, after the happy path and its boundaries: most new items, then more distinct rows,
  // then fewer non-default values, then the order found.
  const itemsOf = (e: PoolEntry): string[] => [...new Set(e.p.edges), ...e.p.rows]
  const covered = new Set<string>()
  const picked: PoolEntry[] = []
  const pickedKeys = new Set<string>()
  const take = (e: PoolEntry): void => { picked.push(e); pickedKeys.add(pathKey(e.p)); for (const x of itemsOf(e)) covered.add(x) }
  if (!base.p.unknown) take(base)
  for (const e of boundaries) {
    if (picked.length >= maxScenarios) break
    // A boundary on the happy path's own path is the point of it; another boundary with the same path is not.
    if (pathKey(e.p) !== pathKey(base.p) && pickedKeys.has(pathKey(e.p))) continue
    if (pathKey(e.p) === pathKey(base.p) && picked.some((x) => x !== base && pathKey(x.p) === pathKey(base.p))) continue
    take(e)
  }
  while (picked.length < maxScenarios) {
    let best: PoolEntry | null = null
    let bestScore: number[] | null = null
    for (const e of pool) {
      if (pickedKeys.has(pathKey(e.p))) continue
      const gain = new Set(itemsOf(e).filter((x) => !covered.has(x))).size
      if (!gain) continue
      const score = [gain, e.p.rows.size, -Object.keys(e.a).length]
      const i = bestScore ? score.findIndex((v, k) => v !== bestScore![k]) : 0
      if (!bestScore || (i >= 0 && score[i] > bestScore[i])) { best = e; bestScore = score }
    }
    if (!best) break
    take(best)
  }

  // What no assignment reaches: needs-hand when an unknown step leads there; data-change when only data that changes
  // between two reads of a lookup reaches it (the try form cannot say that, so no hand scenario).
  const missing = graph.edges.filter((e) => !covered.has(e.id))
  const hand = new Set<string>()
  const changes = new Set<string>()
  for (const e of all) if (e.p.unknown) { const r = reach(graph, e.p.unknown); for (const m of missing) if (r.has(m.source) || e.p.edges.includes(m.id)) hand.add(m.id) }
  let rereads = 0
  const lookupDims = dims.filter((d) => d.kind === 'value' && d.lookup) as ValueDim[]
  for (const e of pool) {
    if (rereads >= maxCombos) break
    if (e.p.steps.filter((s) => byId.get(s.node)?.kind === 'lookup').length < 2) continue
    for (const d of lookupDims) {
      if (!foundOk(e.a, d)) continue
      for (const c of candidates(d, e.a)) {
        if (same(c, valueOf(e.a, d.key)) || rereads >= maxCombos) continue
        rereads++
        const over: Record<string, EvalValue> = { [d.var]: c as EvalValue }
        if (d.found && c === false) for (const col of inputs.lookups.find((l) => l.name === d.lookup)!.columns) over[`${d.lookup}_${col.id}`] = DEFAULTS[col.kind] ?? ''
        const p = walk(graph, e.state, inputs, over)
        if (p.unknown) continue
        for (const m of missing) if (p.edges.includes(m.id)) changes.add(m.id)
      }
    }
  }
  // `capped`: some assignment reaches it but maxScenarios left it out. A cut enumeration proves nothing unreachable.
  const reached = new Set(pool.flatMap((e) => e.p.edges))
  const reasonOf = (m: { id: string }): UncoveredReason => (reached.has(m.id) ? 'capped' : hand.has(m.id) ? 'needs-hand' : changes.has(m.id) ? 'data-change' : combos >= maxCombos ? 'needs-hand' : 'unreachable')
  const uncovered: UncoveredEdge[] = missing.map((m) => ({ edge: m.id, reason: reasonOf(m) }))

  // ---- names and chips ----
  const outputOf = (name: string): CanvasTableOutput | undefined => graph.tables.flatMap((t) => t.outputs).find((o) => o.name === name)
  const labelOf = (name: string): string => free.get(name)?.label ?? (outputOf(name) ? outputOf(name)!.label || OUTPUT_WORDS[name] || name : name === 'decision' ? 'Quyết định' : name)
  // A name reads without the unit in brackets: "Số tiền (đồng)" is "Số tiền".
  const short = (name: string): string => labelOf(name).replace(/\s*\([^)]*\)/g, '').trim()
  const show = (name: string, v: unknown): string => {
    if (typeof v === 'number') return fmtNumber(v)
    if (typeof v === 'boolean') return v ? 'Có' : 'Không'
    const f = free.get(name)
    if (f?.values) return f.values.find((x) => x.id === v)?.name ?? v as string
    if (f?.names) return f.names[v as string] as string ?? v as string
    const o = outputOf(name)
    const named = o?.values?.find((x) => (x as { code?: unknown }).code === v)
    return named ? valueLabel(named, roles) : String(v)
  }
  // The values that decided the path: those that differ from the happy path first, then the deciding rows' own.
  const chipsOf = (e: PoolEntry): ScenarioChip[] => {
    const tier = (k: string): number => (Object.hasOwn(e.a, k) ? 0 : free.get(k)?.found ? 3 : e.p.hitVars.has(k) ? 1 : 2)
    const keys = [...e.p.tested].filter((k) => dimOf.has(k) && foundOk(e.a, dimOf.get(k)!))
    return keys.map((k, i): [number, number, string] => [tier(k), i, k]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).slice(0, 3)
      .map(([, , k]) => ({ label: free.get(k)!.label, value: show(k, valueOf(e.a, k)) }))
  }
  const val = (a: Assignment): ((name: string) => unknown) => (name) => (dimOf.has(name) ? valueOf(a, name) : undefined)
  const condPhrase = (c: RuleCondition, v: (name: string) => unknown): string => {
    const f = free.get(c.var)
    if (f?.found && typeof c.value === 'boolean') { const has = v(c.var) ?? (c.op === '==' ? c.value : !c.value); return `${has ? 'Có' : 'Không có'} ${lower(short(c.var))}` }
    if (typeof c.value === 'boolean') return `${short(c.var)}: ${(v(c.var) ?? c.value) ? 'Có' : 'Không'}`
    const [subj, obj] = 'ref' in c ? sides(c) : [c.var, null]
    const sv = v(subj)
    const ov = obj ? v(obj) : c.value
    if (typeof sv === 'number' && typeof ov === 'number') {
      const rel = sv > ov ? 'trên' : sv < ov ? 'dưới' : 'đúng bằng'
      return `${short(subj)} ${rel} ${obj ? `${lower(short(obj))} ` : ''}${fmtName(ov, free.get(obj ?? subj)?.money)}`
    }
    if (obj) return `${short(c.var)} ${c.op === '!=' ? 'khác' : 'bằng'} ${lower(short(c.ref!))}`
    return `${short(c.var)}${c.op === '!=' ? ' khác ' : ': '}${show(c.var, c.value)}`
  }
  const rowPhrase = (when: RuleCondition[], then: Record<string, RuleThenValue> | undefined, table: CanvasTable | null | undefined, v: (name: string) => unknown): string | null => {
    const real = when.filter((c) => !(free.get(c.var)?.found && c.value === true && c.op === '=='))
    const conds = real.length ? real : when
    if (conds.length) return conds.map((c) => condPhrase(c, v)).join(' và ')
    const o = table?.outputs.find((x) => x.values?.length && typeof then?.[x.name] === 'string')
    if (!o) return null
    const named = o.values!.find((x) => (x as { code?: unknown }).code === then![o.name])
    return `${short(o.name)}: ${named ? valueLabel(named, roles) : then![o.name]}`
  }
  const firstHits = (p: WalkResult): Map<string, string[] | null | undefined> => {
    const m = new Map<string, string[] | null | undefined>()
    for (const s of p.steps) {
      const n = byId.get(s.node)!
      const k = n.kind === 'rule' ? n.props.table : n.kind === 'branch' ? n.id : null
      if (k && !m.has(k)) m.set(k, s.hits)
    }
    return m
  }
  const baseHits = firstHits(base.p)
  const cap = (s: string): string => (s ? s[0].toUpperCase() + s.slice(1) : s)
  const who = (n: CanvasNode): string => nameOf(n).replace(/\s+duyệt$/i, '')
  // The deciding rule outcome first, then the approvals that did not approve, then the simulated events; about 3 parts.
  const nameFor = (e: PoolEntry): string => {
    const { a, p } = e
    const endName = p.end ? nameOf(byId.get(p.end)) : null
    if (!Object.keys(a).length) return p.end ? `Duyệt hết · ${endName}` : `Duyệt hết · dừng ở ${lower(nameOf(byId.get(p.stoppedAt ?? p.unknown!)))}`
    const v = val(a)
    let rule: string | null = null
    let reasonRule: string | null = null
    const approvals: string[] = []
    const events: string[] = []
    const doneKeys = new Set<string>()
    const visit = new Map<string, number>()
    const issueLoop = p.stoppedAt && p.steps.some((s) => byId.get(s.node)!.kind === 'issue' && s.port === 'failed')
    for (const s of p.steps) {
      const n = byId.get(s.node)!
      const nth = (visit.get(n.id) ?? 0) + 1
      visit.set(n.id, nth)
      if (s.port === 'timer' && !events.includes(`quá hạn ở ${lower(nameOf(n))}`)) events.push(`quá hạn ở ${lower(nameOf(n))}`)
      if (n.kind === 'issue' && s.port === 'failed') {
        const ev = issueLoop ? `${nameOf(n)} lỗi → quay lại duyệt` : `${lower(nameOf(n))} lỗi`
        if (!events.includes(ev)) events.push(ev)
      }
      if ((n.kind === 'rule' || n.kind === 'branch') && !rule) {
        const k = n.kind === 'rule' ? n.props.table : n.id
        if (doneKeys.has(k)) continue
        doneKeys.add(k)
        const table = n.kind === 'rule' ? graph.tables.find((t) => t.key === k) : null
        const rules: (PlainRule | CanvasBranchRow)[] = table ? rulesFor(table) : (n as BranchNode).props.rows
        if (!same(s.hits, baseHits.get(k))) {
          for (const id of s.hits!) {
            const r = rules.find((x) => x.id === id)!
            if (n.kind === 'branch' && !r.when.some((c) => free.has(c.var))) continue
            if (table?.role === 'reasons') reasonRule ??= rowPhrase(r.when, (r as PlainRule).then, table, v)
            else rule ??= rowPhrase(r.when, (r as PlainRule).then, table, v)
          }
        } else if (table && table.role !== 'reasons') {
          // Same row as the happy path, but a changed value sits exactly on a threshold a row before it tested: the boundary.
          const upTo = s.hits!.length ? rules.findIndex((x) => x.id === s.hits![0]) : rules.length
          for (const c of rules.slice(0, upTo).flatMap((r): RuleCondition[] => r.when)) {
            if (!ORDER_OPS.includes(c.op!) || rule) continue
            const l = v(c.var)
            const rv = 'ref' in c ? v(c.ref!) : c.value
            if (typeof l === 'number' && l === rv && (Object.hasOwn(a, c.var) || ('ref' in c && Object.hasOwn(a, c.ref!)))) rule = condPhrase(c, v)
          }
        }
      }
      if ((n.kind === 'approval' || n.kind === 'approvalTask') && !doneKeys.has(n.id)) {
        const first = def[`choice:${n.id}`] ?? 'duyet'
        const list = p.steps.filter((x) => x.node === n.id).map((x) => x.choice!)
        const from = list.findIndex((c) => c !== first)
        if (from + 1 !== nth) continue
        doneKeys.add(n.id)
        const back = list.slice(from + 1).indexOf(first as CanvasDecision)
        const seq = list.slice(from, back < 0 ? undefined : from + 1 + back + 1)
        approvals.push(`${who(n)} ${seq.map((c, i) => (i ? (seq[i - 1] === 'duyet' ? ' → ' : ' → gửi lại → ') : '') + (DECISION_WORDS[c] ?? c)).join('')}`)
      }
    }
    if (p.stoppedAt && !issueLoop) events.push(`dừng ở ${lower(nameOf(byId.get(p.stoppedAt)))}`)
    const parts = [rule ?? reasonRule, ...approvals, ...events].filter(Boolean as unknown as (x: string | null | undefined) => x is string).slice(0, 3)
    if (!parts.length) parts.push(`Giá trị khác${endName ? ` · ${endName}` : ''}`)
    return cap(parts.join(' · '))
  }

  const scenarios: Scenario[] = []
  const names = new Set<string>()
  const unique = (n: string): string => { let out = n; for (let i = 2; names.has(out); i++) out = `${n} (${i})`; names.add(out); return out }
  const expectedOf = (p: WalkResult): ScenarioExpected => ({ edges: p.edges, end: p.end, stoppedAt: p.stoppedAt })
  for (const e of picked) scenarios.push({ id: `s${scenarios.length + 1}`, name: unique(nameFor(e)), chips: chipsOf(e), state: e.state, expected: expectedOf(e.p), hand: false })
  // Only an edge the try form can reach gets a hand scenario.
  for (const u of uncovered) {
    if (u.reason !== 'needs-hand') continue
    const edge = graph.edges.find((x) => x.id === u.edge)!
    const from = byId.get(edge.source)
    const port = edge.label || (from ? PORT_LABEL(from)[edge.port] : '') || ''
    scenarios.push({
      id: `s${scenarios.length + 1}`,
      name: unique(`Cần điền tay: ${nameOf(from)}${port ? ` (${lower(port)})` : ''} → ${nameOf(byId.get(edge.target))}`),
      chips: chipsOf(base), state: stateOf({}), expected: expectedOf(base.p), hand: true,
    })
  }
  return { scenarios, uncovered, edgeCount, combos }
}
