// SPDX-License-Identifier: Apache-2.0
// The canvas dry-run (spec §8.3): walks the graph with typed test data, evaluates branch rows in JS and runs a rule
// block's table through a single-table draft, deployed only when first reached and always deleted.
import { randomBytes } from 'node:crypto'
import { tryVariables, draftXml, bounded, CALL_MS } from '../builder/try.js'
import { typed } from '../sources/lookup.js'
import { upload } from '../workflow/deploy.js'
import { executeDecision, reasonsOf } from '../workflow/rules.js'
import { validateDraftDmn } from '../workflow/validate.js'
import { DEFAULT_LABELS, withGuards } from '../builder/build.js'
import { isSimpleRow } from './model.js'
import { HttpError } from '../errors.js'

const enc = encodeURIComponent
const MAX_VISITS = 3
const MAX_DRAFTS = 9
const startOf = (graph) => graph.nodes.find((n) => n.kind === 'start')

// `looked` arrives nested by lookup; tryVariables reads it flat (<l>_found, <l>_<col>).
export function canvasVariables(graph, sources, { values, looked, username, rows }) {
  const flat = {}
  for (const l of graph.lookups) {
    const entry = looked && Object.hasOwn(looked, l.name) ? looked[l.name] : null
    if (!entry || typeof entry !== 'object') continue
    if (Object.hasOwn(entry, 'found')) flat[`${l.name}_found`] = entry.found
    const cols = Object.hasOwn(entry, 'columns') ? entry.columns : null
    if (!cols || typeof cols !== 'object') continue
    for (const col of Object.keys(sources[l.view].cot)) if (Object.hasOwn(cols, col)) flat[`${l.name}_${col}`] = cols[col]
  }
  const spec = { fields: startOf(graph)?.props.fields ?? [], lookups: graph.lookups }
  const r = tryVariables(spec, sources, { values, looked: flat, username, rows })
  // Lookup names are [a-z]+, so "<name>_" prefixes one lookup only.
  const defaults = r.defaults.map((d) => {
    const l = graph.lookups.find((x) => d.startsWith(`${x.name}_`))
    return { lookup: l.name, column: d.slice(l.name.length + 1) }
  })
  return { variables: r.variables, defaults, errors: r.errors }
}

const fmt = (v) => (typeof v === 'number' ? v.toLocaleString('vi-VN') : typeof v === 'string' ? `"${v}"` : v ? 'đúng' : 'sai')
const COMPARE = { '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '==': (a, b) => a === b, '!=': (a, b) => a !== b }

function holds(c, vars) {
  const left = vars.get(c.var)?.value
  const right = 'ref' in c ? vars.get(c.ref)?.value : c.value
  if (left === undefined || right === undefined) return false
  if (typeof left === 'number' && typeof right === 'number') return COMPARE[c.op](left, right)
  return (c.op === '==' || c.op === '!=') && COMPARE[c.op](left, right)
}

const sides = (c, vars) => `${fmt(vars.get(c.var).value)} ${c.op} ${fmt('ref' in c ? vars.get(c.ref).value : c.value)}`

// One step of the walk: the port a block leaves by and why, or a stop message. May write `set` variables.
async function step(graph, node, run, vars, set, reasons, runTable) {
  if (node.timer && run.timeouts?.includes(node.id)) return { port: 'timer', why: 'Hết giờ' }
  const { kind, props } = node
  if (kind === 'lookup') {
    return { port: 'out', why: graph.lookups.map((l) => `${l.name}: ${vars.get(`${l.name}_found`)?.value ? 'Tìm thấy' : 'Không tìm thấy'}`).join('; ') }
  }
  if (kind === 'rule') {
    const table = graph.tables.find((t) => t.key === props.table)
    const rows = await runTable(table, [...vars.values()])
    if (table.role === 'reasons') {
      const found = reasonsOf(rows)
      reasons.push(...found)
      return { port: 'out', why: found.length ? `${found.length} lý do` : 'Không có lý do nào' }
    }
    if (!rows.length) return { port: 'out', why: 'Không dòng nào khớp' }
    const out = table.outputs.filter((o) => Object.hasOwn(rows[0], o.name)).map((o) => typed(o.name, rows[0][o.name], o.type))
    for (const v of out) set(v)
    return { port: 'out', why: out.map((v) => `${v.name} = ${fmt(v.value)}`).join(', ') }
  }
  if (kind === 'branch') {
    // A branch with a hidden table runs its rows guarded, as the generated table does.
    const guarded = !props.rows.every(isSimpleRow)
    const row = props.rows.find((r) => (guarded ? withGuards({ lookups: graph.lookups }, r.when) : r.when).every((c) => holds(c, vars)))
    if (row) return { port: row.id, why: row.when.map((c) => sides(c, vars)).join(' và ') }
    if (props.otherwise) return { port: 'otherwise', why: 'Không dòng nào khớp' }
    return { stop: 'Không có nhánh nào khớp với dữ liệu thử' }
  }
  if (kind === 'approval' || kind === 'approvalTask') {
    const choice = run.choices?.[node.id] ?? 'duyet'
    set(typed('decision', choice, 'text'))
    return { port: kind === 'approval' ? choice : 'out', why: DEFAULT_LABELS[choice] }
  }
  if (kind === 'staff') {
    const r = tryVariables({ fields: props.fields, lookups: [] }, run.sources, { values: run.staffValues?.[node.id], looked: {}, username: '' })
    if (r.errors.length) {
      // With lookups: [] every error is a field's own, named values.<id>.
      const field = props.fields.find((f) => `values.${f.id}` === r.errors[0].field)
      const value = run.staffValues?.[node.id]?.[field.id]
      // tryVariables only checks required fields: a blank one is missing, anything else is an invalid value.
      if (value === undefined || value === null || value === '') return { stop: `Hãy điền "${field.name}" cho bước này` }
      return { stop: r.errors[0].message }
    }
    for (const v of r.variables) if (v.name !== 'initiator') set(v)
    return { port: 'out', why: '' }
  }
  if (kind === 'issue') return run.issueFails ? { port: 'failed', why: 'Cấp lỗi' } : { port: 'issued', why: 'Đã cấp' }
  return { port: 'out', why: '' }
}

// `run.variables` is the canvasVariables list; `runTable(table, variables)` answers a rule block's table rows.
export async function walkGraph(graph, run, runTable) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const vars = new Map((run.variables ?? []).map((v) => [v.name, v]))
  const set = (v) => vars.set(v.name, v)
  const path = []
  const reasons = []
  const visits = new Map()
  const stopped = (node, message) => ({ path, reasons, outcome: 'stopped', stoppedAt: { node, message } })
  let node = startOf(graph)
  for (;;) {
    const seen = (visits.get(node.id) ?? 0) + 1
    if (seen > MAX_VISITS) return stopped(node.id, 'Quy trình sẽ lặp lại ở bước này')
    visits.set(node.id, seen)
    if (node.kind === 'end') {
      path.push({ node: node.id, port: null, edge: null, why: '' })
      return { path, reasons, outcome: node.props.outcome, stoppedAt: null }
    }
    const s = await step(graph, node, run, vars, set, reasons, runTable)
    if (s.stop) return stopped(node.id, s.stop)
    const edge = s.port === 'timer'
      ? graph.edges.find((e) => e.id === node.timer.edge)
      : graph.edges.find((e) => e.source === node.id && e.port === s.port)
    path.push({ node: node.id, port: s.port, edge: edge?.id ?? null, why: s.why })
    if (!edge) return stopped(node.id, `Cổng "${s.port}" chưa nối tới bước nào`)
    node = byId.get(edge.target)
  }
}

// Each table is deployed alone the first time the walk reaches it (spec §7 #8), under one random suffix per try.
export async function tryGraph({ gw, svc, log, timeoutMs = CALL_MS }, { graph, pkg, context, variables, run }) {
  const suffix = randomBytes(16).toString('hex')
  const keys = new Map()
  const deployed = []
  const runTable = async (table, vars) => {
    let key = keys.get(table.key)
    if (!key) {
      // The shape check caps a graph at 9 tables (shape.js), so this never reaches a person: a plain Error is enough.
      if (keys.size >= MAX_DRAFTS) throw new Error(`a try reaches more than ${MAX_DRAFTS} tables`)
      key = `nhap_${suffix}_t${keys.size + 1}`
      keys.set(table.key, key)
      const draft = draftXml(pkg.dmns[table.file], key, table.key)
      validateDraftDmn(draft, context)
      const dep = await bounded(gw(svc, '/workflow-dmn/dmn-repository/deployments', { method: 'POST', form: upload(`${key}.dmn`, draft) }), timeoutMs)
      deployed.push(dep.id)
    }
    return bounded(executeDecision(gw, svc, key, vars), timeoutMs)
  }
  try {
    return await walkGraph(graph, { ...run, variables }, runTable)
  } catch (e) {
    // A deleted draft answers 400 from Flowable, which gw reports as a platform failure.
    if (/No decision found/.test(String(e.detail ?? ''))) throw new HttpError(409, 'Bản chạy thử vừa bị dọn, hãy chạy thử lại')
    throw e
  } finally {
    // Together, so a stuck delete does not hold the other.
    await Promise.all(deployed.map((id) => bounded(gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(id)}`, { method: 'DELETE' }), timeoutMs)
      .catch((err) => log.warn({ err, detail: err.detail, id }, 'draft table left behind, startup cleanup removes it'))))
  }
}
