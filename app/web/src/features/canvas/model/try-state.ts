// SPDX-License-Identifier: Apache-2.0
// The canvas dry-run: what the person types (spec §8.3), the request body (§10.1 plus baseVersion) and the path to draw.
import { columnsIn } from '../forms/lookup-columns.ts'
import { parseValue } from './values.ts'
import { PORT_LABEL, titleOf } from './blocks.ts'
import { manifestOf } from '../forms/plugin-options.ts'
import { UNNAMED_COLUMN, UNNAMED_FIELD } from './labels.ts'
import { isDay } from '../../../../../server/workflow/day.ts'
import type { ApprovalNode, ApprovalTaskNode, CanvasCatalog, CanvasCatalogColumn, CanvasDecision, CanvasField, CanvasGraph, CanvasNode, CanvasTryDefault, CanvasTryStep, CanvasTryWalkResult, CatalogPlugin, DeviceKind, PathView, PathViewStep, PluginNode, ScenarioExpected, StaffNode, TryFieldInput, TryInputs, TryLookedEntry, TryState } from './types.ts'

export type TryBody = {
  graph: CanvasGraph
  baseVersion: number | null
  values: Record<string, unknown>
  looked: Record<string, { found: boolean; columns?: Record<string, unknown> }>
  pluginPorts?: Record<string, string>
  useOwnRecord?: true
  readKeys?: Record<string, string>
  choices: Record<string, CanvasDecision | CanvasDecision[]>
  staffValues: Record<string, Record<string, unknown>>
  timeouts: string[]
  issueFails: boolean
}

export const emptyTry = (): TryState => ({ values: {}, looked: {}, useOwnRecord: false, readKeys: {}, choices: {}, staffValues: {}, timeouts: [], issueFails: false, pluginPorts: {} })

// The graph says string / long / date / enum; the form and parseValue say text / number / date / enum.
const KIND: Record<string, string> = { string: 'text', long: 'number', date: 'date', enum: 'enum', photo: 'text', signature: 'text', location: 'text', scan: 'text' }
// Sample text the dry-run shows for a device kind (spec B §1); the server substitutes the real-looking values.
export const DEVICE_SAMPLE: Record<DeviceKind, string> = { photo: 'Ảnh mẫu', signature: 'Chữ ký mẫu', location: '10.7769, 106.7009', scan: 'MA-THU-123' }
const fieldOf = (f: CanvasField): TryFieldInput => ({ id: f.id, label: f.name?.trim() ? f.name : UNNAMED_FIELD, kind: KIND[f.type] ?? f.type, required: f.required === true, ...(f.values && { values: f.values }), ...((DEVICE_SAMPLE as Record<string, string>)[f.type] && { sample: (DEVICE_SAMPLE as Record<string, string>)[f.type] }) })

export function tryInputs(graph: CanvasGraph, catalog: CanvasCatalog): TryInputs {
  const start = graph.nodes.find((n) => n.kind === 'start')
  const lookups = graph.lookups.flatMap((l) => {
    const source = catalog.sources!.find((s) => s.view === l.view)
    if (!l.name || !source) return []
    return [{
      name: l.name,
      label: source.nhan!,
      ownRecord: l.from === 'initiator',
      keyable: source.ca_nhan === false,
      columns: (columnsIn(source) as (CanvasCatalogColumn & { id: string })[]).map((c) => ({ id: c.id, label: c.nhan || UNNAMED_COLUMN, kind: c.kieu!, ...(c.gia_tri && { names: c.gia_tri }) })),
    }]
  })
  // A nameless step reads as its kind's title, never its id.
  const nameOf = (n: CanvasNode): string => (n.name?.trim() ? n.name : titleOf(n.kind))
  const of = (...kinds: string[]): CanvasNode[] => graph.nodes.filter((n) => kinds.includes(n.kind))
  return {
    fields: (start?.props.fields ?? []).filter((f) => f.type !== 'file').map(fieldOf),
    lookups,
    approvals: of('approval', 'approvalTask').map((n) => ({ id: n.id, name: nameOf(n), decisions: (n as ApprovalNode | ApprovalTaskNode).props.decisions })),
    staff: of('staff').map((n) => ({ id: n.id, name: nameOf(n), fields: (n as StaffNode).props.fields.filter((f) => f.required === true).map(fieldOf) })),
    timed: graph.nodes.filter((n) => n.timer).map((n) => ({ id: n.id, name: nameOf(n) })),
    hasIssue: of('issue', 'issueTask').length > 0,
    // A plugin step is never called in a dry run: its manifest says which port it takes, and the person may pick another.
    plugins: of('plugin').flatMap((n) => {
      const m = manifestOf(catalog, n as PluginNode) as CatalogPlugin | null
      return m ? [{ id: n.id, name: nameOf(n), sample: m.tryResult, ports: m.ports.map((p) => ({ value: p.id, label: p.label })) }] : []
    }),
  }
}

export const lookedOf = (state: TryState, name: string): TryLookedEntry => state.looked[name] ?? { found: true, columns: {} }
const empty = (v: unknown): boolean => !String(v ?? '').trim()

// A date box that holds something else is still to be filled in, required or not.
const noDate = (f: TryFieldInput, v: unknown): boolean => f.kind === 'date' && !empty(v) && !isDay(v)
export const missingValues = (inputs: TryInputs, state: TryState): string[] => [
  ...inputs.fields.filter((f) => !f.sample && ((f.required && empty(state.values[f.id])) || noDate(f, state.values[f.id]))).map((f) => f.label),
  ...inputs.staff.flatMap((s) => s.fields.filter((f) => !f.sample && (empty(state.staffValues[s.id]?.[f.id]) || noDate(f, state.staffValues[s.id]?.[f.id]))).map((f) => f.label)),
]

// Only a key typed beside a non-personal source is sent: a personal source is never read by a typed key, and the server enforces that too.
export function tryBody(graph: CanvasGraph, baseVersion: number | null, inputs: TryInputs, state: TryState): TryBody {
  const values: Record<string, unknown> = {}
  for (const f of inputs.fields) if (!f.sample && !empty(state.values[f.id])) values[f.id] = parseValue(f.kind, state.values[f.id])
  const looked: Record<string, { found: boolean; columns?: Record<string, unknown> }> = {}
  const readKeys: Record<string, string> = {}
  for (const l of inputs.lookups) {
    const { found, columns: raw = {} } = lookedOf(state, l.name)
    const columns: Record<string, unknown> = {}
    if (found) for (const c of l.columns) if (!empty(raw[c.id])) columns[c.id] = parseValue(c.kind, raw[c.id])
    looked[l.name] = { found, ...(found && Object.keys(columns).length && { columns }) }
    if (l.keyable && !empty(state.readKeys[l.name])) readKeys[l.name] = state.readKeys[l.name]
  }
  const staffValues: Record<string, Record<string, unknown>> = {}
  for (const s of inputs.staff) {
    const typed: Record<string, unknown> = {}
    for (const f of s.fields) if (!f.sample && !empty(state.staffValues[s.id]?.[f.id])) typed[f.id] = parseValue(f.kind, state.staffValues[s.id][f.id])
    if (Object.keys(typed).length) staffValues[s.id] = typed
  }
  const pluginPorts: Record<string, string> = Object.fromEntries((inputs.plugins ?? []).flatMap((p) => (p.ports.some((x) => x.value === state.pluginPorts?.[p.id]) ? [[p.id, state.pluginPorts[p.id]]] : [])))
  return {
    graph, baseVersion, values, looked,
    ...(Object.keys(pluginPorts).length && { pluginPorts }),
    ...(state.useOwnRecord && { useOwnRecord: true }),
    ...(Object.keys(readKeys).length && { readKeys }),
    choices: Object.fromEntries(inputs.approvals.map((a) => [a.id, state.choices[a.id] ?? 'duyet'])),
    staffValues,
    timeouts: state.timeouts.filter((id) => inputs.timed.some((t) => t.id === id)),
    issueFails: state.issueFails,
  }
}

export function defaultedLabels(answer: { defaults?: CanvasTryDefault[] }, inputs: TryInputs): string[] {
  return (answer.defaults ?? []).flatMap(({ lookup, column }) => {
    const l = inputs.lookups.find((x) => x.name === lookup)
    const c = l?.columns.find((x) => x.id === column)
    return c ? [`${l!.label} \u00b7 ${c.label}`] : []
  })
}

// Edges and nodes the dry-run walked, a chip per node (why it went that way, else the port) and the steps in order.
export function pathView(graph: CanvasGraph, answer: { path?: CanvasTryStep[] }): PathView {
  const visited = new Set<string>()
  const edges = new Set<string>()
  const chips: Record<string, string> = {}
  const steps: PathViewStep[] = []
  for (const p of answer.path ?? []) {
    const node = graph.nodes.find((n) => n.id === p.node)
    if (!node) continue
    // A branch row's why is already its sentence and the tested value: it is the label, not an aside.
    const asRow = node.kind === 'branch' && p.why && node.props.rows.some((r) => r.id === p.port)
    const portLabel = asRow ? p.why : p.port ? (PORT_LABEL(node)[p.port] ?? '') : ''
    const why = asRow ? '' : p.why ?? ''
    visited.add(node.id)
    if (p.edge) edges.add(p.edge)
    chips[node.id] = why || portLabel
    steps.push({ node: node.id, name: node.name, port: p.port, portLabel, why, edge: p.edge ?? null })
  }
  return { visited, edges, chips, steps }
}

// What the board shows once the walk has reached step k: only the blocks and edges up to there (null k: the whole run).
export function pathUpTo(view: PathView, k: number | null | undefined): { visited: Set<string>; edges: Set<string>; chips: Record<string, string>; steps?: PathViewStep[] } {
  if (k === null || k === undefined) return view
  const part = view.steps.slice(0, k + 1)
  return {
    visited: new Set(part.map((x) => x.node)),
    edges: new Set(part.flatMap((x) => (x.edge ? [x.edge] : []))),
    chips: Object.fromEntries(part.map((x) => [x.node, x.why || x.portLabel])),
  }
}

// The edges a dry-run answer walked, in order.
export const answeredEdges = (answer: { path?: CanvasTryStep[] }): string[] => (answer.path ?? []).map((p) => p.edge).filter(Boolean as unknown as (x: string | null) => x is string)

// Does the answer match what the generator predicted (scenario.expected)? `at` is the first step whose edge differs, -1 when only the end differs.
export function matchOf(expected: ScenarioExpected | null | undefined, answer: Partial<CanvasTryWalkResult>): { ok: boolean; at: number } {
  const got = answeredEdges(answer)
  const want = expected?.edges ?? []
  const stopped = answer.outcome === 'stopped'
  const end = stopped ? null : answer.path?.at(-1)?.node ?? null
  const at = want.length === got.length && want.every((e, i) => e === got[i]) ? -1 : [...want, ...got].findIndex((_, i) => want[i] !== got[i])
  const ok = at === -1 && (expected?.end ?? null) === end && (expected?.stoppedAt ?? null) === (stopped ? answer.stoppedAt?.node ?? null : null)
  return { ok, at }
}

// The last answer given on the way when the case ended the other way, else null. A time that ran out is nobody's answer.
export function answerAgainst(graph: CanvasGraph, choices: TryState['choices'], answer: Partial<CanvasTryWalkResult>): { step: string; answer: 'duyet' | 'tu-choi' } | null {
  const visits = new Map<string, number>()
  let last: { step: string; answer: CanvasDecision } | null = null
  for (const p of answer.path ?? []) {
    const n = graph.nodes.find((x) => x.id === p.node)
    if (n?.kind !== 'approval' && n?.kind !== 'approvalTask') continue
    const nth = visits.get(n.id) ?? 0
    visits.set(n.id, nth + 1)
    const given = [choices[n.id] ?? 'duyet'].flat()
    last = p.port === 'timer' ? null : { step: n.id, answer: n.kind === 'approval' ? p.port as CanvasDecision : given[Math.min(nth, given.length - 1)]! }
  }
  if (last?.answer === 'tu-choi' && answer.outcome === 'approved') return { step: last.step, answer: 'tu-choi' }
  return last?.answer === 'duyet' && answer.outcome === 'rejected' ? { step: last.step, answer: 'duyet' } : null
}

// The server's "why" shows a rule output as `X = value`; one that came out empty says nothing to a person, so it is left out (display only).
export const cleanWhy = (why: string | null | undefined): string => (why ?? '').replace(/(?:^|,\s*)[^,]*? = ""(?=,|$)/g, '').replace(/^,\s*/, '')
