// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The canvas dry-run: what the person types (spec §8.3), the request body (§10.1 plus baseVersion) and the path to draw.
import { columnsIn } from '../forms/lookup-columns.ts'
import { parseValue } from './values.ts'
import { PORT_LABEL, titleOf } from './blocks.ts'
import { manifestOf } from '../forms/plugin-options.ts'
import { UNNAMED_COLUMN, UNNAMED_FIELD } from './labels.ts'

export const emptyTry = () => ({ values: {}, looked: {}, useOwnRecord: false, readKeys: {}, choices: {}, staffValues: {}, timeouts: [], issueFails: false, pluginPorts: {} })

// The graph says string / long / enum; the form and parseValue say text / number / enum.
const KIND = { string: 'text', long: 'number', enum: 'enum', photo: 'text', signature: 'text', location: 'text', scan: 'text' }
// Sample text the dry-run shows for a device kind (spec B §1); the server substitutes the real-looking values.
export const DEVICE_SAMPLE = { photo: 'Ảnh mẫu', signature: 'Chữ ký mẫu', location: '10.7769, 106.7009', scan: 'MA-THU-123' }
const fieldOf = (f) => ({ id: f.id, label: f.name?.trim() ? f.name : UNNAMED_FIELD, kind: KIND[f.type] ?? f.type, required: f.required === true, ...(f.values && { values: f.values }), ...(DEVICE_SAMPLE[f.type] && { sample: DEVICE_SAMPLE[f.type] }) })

export function tryInputs(graph, catalog) {
  const start = graph.nodes.find((n) => n.kind === 'start')
  const lookups = graph.lookups.flatMap((l) => {
    const source = catalog.sources.find((s) => s.view === l.view)
    if (!l.name || !source) return []
    return [{
      name: l.name,
      label: source.nhan,
      ownRecord: l.from === 'initiator',
      keyable: source.ca_nhan === false,
      columns: columnsIn(source).map((c) => ({ id: c.id, label: c.nhan || UNNAMED_COLUMN, kind: c.kieu, ...(c.gia_tri && { names: c.gia_tri }) })),
    }]
  })
  // A nameless step reads as its kind's title, never its id.
  const nameOf = (n) => (n.name?.trim() ? n.name : titleOf(n.kind))
  const of = (...kinds) => graph.nodes.filter((n) => kinds.includes(n.kind))
  return {
    fields: (start?.props.fields ?? []).filter((f) => f.type !== 'file').map(fieldOf),
    lookups,
    approvals: of('approval', 'approvalTask').map((n) => ({ id: n.id, name: nameOf(n), decisions: n.props.decisions })),
    staff: of('staff').map((n) => ({ id: n.id, name: nameOf(n), fields: n.props.fields.filter((f) => f.required === true).map(fieldOf) })),
    timed: graph.nodes.filter((n) => n.timer).map((n) => ({ id: n.id, name: nameOf(n) })),
    hasIssue: of('issue', 'issueTask').length > 0,
    // A plugin step is never called in a dry run: its manifest says which port it takes, and the person may pick another.
    plugins: of('plugin').flatMap((n) => {
      const m = manifestOf(catalog, n)
      return m ? [{ id: n.id, name: nameOf(n), ports: m.ports.map((p) => ({ value: p.id, label: p.label })) }] : []
    }),
  }
}

export const lookedOf = (state, name) => state.looked[name] ?? { found: true, columns: {} }
const empty = (v) => !String(v ?? '').trim()

export const missingValues = (inputs, state) => [
  ...inputs.fields.filter((f) => f.required && !f.sample && empty(state.values[f.id])).map((f) => f.label),
  ...inputs.staff.flatMap((s) => s.fields.filter((f) => !f.sample && empty(state.staffValues[s.id]?.[f.id])).map((f) => f.label)),
]

// Only a key typed beside a non-personal source is sent: a personal source is never read by a typed key, and the server enforces that too.
export function tryBody(graph, baseVersion, inputs, state) {
  const values = {}
  for (const f of inputs.fields) if (!f.sample && !empty(state.values[f.id])) values[f.id] = parseValue(f.kind, state.values[f.id])
  const looked = {}
  const readKeys = {}
  for (const l of inputs.lookups) {
    const { found, columns: raw = {} } = lookedOf(state, l.name)
    const columns = {}
    if (found) for (const c of l.columns) if (!empty(raw[c.id])) columns[c.id] = parseValue(c.kind, raw[c.id])
    looked[l.name] = { found, ...(found && Object.keys(columns).length && { columns }) }
    if (l.keyable && !empty(state.readKeys[l.name])) readKeys[l.name] = state.readKeys[l.name]
  }
  const staffValues = {}
  for (const s of inputs.staff) {
    const typed = {}
    for (const f of s.fields) if (!f.sample && !empty(state.staffValues[s.id]?.[f.id])) typed[f.id] = parseValue(f.kind, state.staffValues[s.id][f.id])
    if (Object.keys(typed).length) staffValues[s.id] = typed
  }
  const pluginPorts = Object.fromEntries((inputs.plugins ?? []).flatMap((p) => (p.ports.some((x) => x.value === state.pluginPorts?.[p.id]) ? [[p.id, state.pluginPorts[p.id]]] : [])))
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

export function defaultedLabels(answer, inputs) {
  return (answer.defaults ?? []).flatMap(({ lookup, column }) => {
    const l = inputs.lookups.find((x) => x.name === lookup)
    const c = l?.columns.find((x) => x.id === column)
    return c ? [`${l.label} \u00b7 ${c.label}`] : []
  })
}

// Edges and nodes the dry-run walked, a chip per node (why it went that way, else the port) and the steps in order.
export function pathView(graph, answer) {
  const visited = new Set()
  const edges = new Set()
  const chips = {}
  const steps = []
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
export function pathUpTo(view, k) {
  if (k === null || k === undefined) return view
  const part = view.steps.slice(0, k + 1)
  return {
    visited: new Set(part.map((x) => x.node)),
    edges: new Set(part.flatMap((x) => (x.edge ? [x.edge] : []))),
    chips: Object.fromEntries(part.map((x) => [x.node, x.why || x.portLabel])),
  }
}

// The edges a dry-run answer walked, in order.
export const answeredEdges = (answer) => (answer.path ?? []).map((p) => p.edge).filter(Boolean)

// Does the answer match what the generator predicted (scenario.expected)? `at` is the first step whose edge differs, -1 when only the end differs.
export function matchOf(expected, answer) {
  const got = answeredEdges(answer)
  const want = expected?.edges ?? []
  const stopped = answer.outcome === 'stopped'
  const end = stopped ? null : answer.path?.at(-1)?.node ?? null
  const at = want.length === got.length && want.every((e, i) => e === got[i]) ? -1 : [...want, ...got].findIndex((_, i) => want[i] !== got[i])
  const ok = at === -1 && (expected?.end ?? null) === end && (expected?.stoppedAt ?? null) === (stopped ? answer.stoppedAt?.node ?? null : null)
  return { ok, at }
}

// The server's "why" shows a rule output as `X = value`; one that came out empty says nothing to a person, so it is left out (display only).
export const cleanWhy = (why) => (why ?? '').replace(/(?:^|,\s*)[^,]*? = ""(?=,|$)/g, '').replace(/^,\s*/, '')
