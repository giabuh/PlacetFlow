// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The canvas dry-run (spec §8.3): walks the graph with typed test data, evaluates branch rows in JS and runs a rule
// block's table through a single-table draft, deployed only when first reached and always deleted.
import { randomBytes } from 'node:crypto'
import { tryVariables, draftXml, bounded, timedOut, CALL_MS } from '../builder/try.ts'
import { typed } from '../sources/lookup.ts'
import { upload } from '../workflow/deploy.ts'
import { executeDecision, reasonsOf } from '../workflow/rules.ts'
import { validateDraftDmn } from '../workflow/validate.ts'
import { DEFAULT_LABELS, withGuards } from '../builder/build.ts'
import { isSimpleRow } from './model.ts'
import { portText } from './structure.ts'
import { HttpError } from '../errors.ts'
import { labelsOf, valueNamer, sourceLabel, UNNAMED_FIELD } from './labels.ts'
import { wordsFrom } from '../org/terms.ts'
import { DEVICE_KINDS } from '../workflow/bpmn.ts'

export { OUTPUT_WORDS } from './labels.ts'

const enc = encodeURIComponent
export const MAX_VISITS = 3
export const TOTAL_MS = 90 * 1000 // a whole try or batch, however many runs
const MAX_DRAFTS = 9
const startOf = (graph) => graph.nodes.find((n) => n.kind === 'start')

// A try-run has no phone: device fields take these fixed sample values (device spec 1), as the plain strings they are stored as.
const UUID0 = '00000000-0000-4000-8000-000000000000'
const SAMPLES = {
  photo: JSON.stringify([`${UUID0}/anh-mau.jpg`]), signature: `${UUID0}/chu-ky-mau.png`,
  location: JSON.stringify({ lat: 10.7769, lng: 106.7009, acc: 20, at: '2026-01-01T00:00:00Z' }), scan: 'MA-THU-123',
}
const withSamples = (fields, values) => ({
  fields: fields.map((f) => (DEVICE_KINDS.includes(f.type) ? { ...f, type: 'string' } : f)),
  values: { ...values, ...Object.fromEntries(fields.filter((f) => DEVICE_KINDS.includes(f.type)).map((f) => [f.id, SAMPLES[f.type]])) },
})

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
  const sampled = withSamples(startOf(graph)?.props.fields ?? [], values)
  const spec = { fields: sampled.fields, lookups: graph.lookups }
  const r = tryVariables(spec, sources, { values: sampled.values, looked: flat, username, rows })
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

// The words the cards use, declared again here because the production image has no web/ folder; try.test.js asserts they equal
// web's sentenceOf.
const OP_WORDS = { '==': 'bằng', '!=': 'khác', '>': 'lớn hơn', '<': 'nhỏ hơn', '>=': 'từ … trở lên', '<=': 'từ … trở xuống' }
const show = (v) => (typeof v === 'number' ? v.toLocaleString('vi-VN') : v === true ? 'đúng' : v === false ? 'sai' : v)
// The label ctx of a run: run.roles is the org's { ma, ten } list (null when unknown), run.terms its words (absent: the defaults).
const labelCtxOf = (run) => ({ sources: run.sources ?? {}, roles: run.roles ?? null, words: wordsFrom(run.terms) })
const labelsFor = (graph, run) => labelsOf(graph, labelCtxOf(run))
export function sentenceOf(c, labelOf, valueOf = (v, x) => x) {
  const label = labelOf(c.var)
  // A lookup's found flag: its label is "<source>: có dữ liệu", so the sentence names the source and says whether data exists.
  if (c.var.endsWith('_found') && typeof c.value === 'boolean' && (c.op === '==' || c.op === '!=')) {
    return `${(c.op === '==') === c.value ? 'Có' : 'Không có'} dữ liệu ${label.replace(/: có dữ liệu$/, '')}`
  }
  const v = c.ref ? labelOf(c.ref) : show(typeof c.value === 'string' ? valueOf(c.var, c.value) : c.value)
  if (!c.ref && c.op === '==' && typeof c.value === 'boolean') return `${label} là ${v}`
  const [head, tail] = OP_WORDS[c.op].split('…')
  return tail === undefined ? `${label} ${head} ${v}` : `${label} ${head.trim()} ${v}${tail}`
}

const sides = (c, vars, labelOf, valueOf) => `${sentenceOf(c, labelOf, valueOf)} (${fmt(vars.get(c.var).value)})`

// One step of the walk: the port a block leaves by and why, or a stop message. May write `set` variables.
async function step(graph, node, run, vars, set, reasons, runTable, visit) {
  if (node.timer && run.timeouts?.includes(node.id)) return { port: 'timer', why: 'Hết giờ' }
  const { kind, props } = node
  if (kind === 'lookup') {
    return { port: 'out', why: graph.lookups.map((l) => `${sourceLabel(labelCtxOf(run), l.view)}: ${vars.get(`${l.name}_found`)?.value ? 'tìm thấy' : 'không tìm thấy'}`).join('; ') }
  }
  if (kind === 'rule') {
    const table = graph.tables.find((t) => t.key === props.table)
    const rows = await runTable(table, [...vars.values()])
    if (table.role === 'reasons') {
      const found = reasonsOf(rows)
      reasons.push(...found)
      return { port: 'out', why: found.length ? `${found.length} lý do` : 'Không có lý do nào' }
    }
    if (!rows.length) return { port: 'out', why: 'Không điều kiện nào đúng' }
    const out = table.outputs.filter((o) => Object.hasOwn(rows[0], o.name)).map((o) => typed(o.name, rows[0][o.name], o.type))
    for (const v of out) set(v)
    const labelOf = labelsFor(graph, run)
    const valueOf = valueNamer(graph, labelCtxOf(run))
    // A value with a name reads bare; anything else keeps fmt.
    const shown = (v) => { const n = typeof v.value === 'string' ? valueOf(v.name, v.value) : v.value; return n !== v.value ? n : fmt(v.value) }
    return { port: 'out', why: out.map((v) => `${labelOf(v.name)} = ${shown(v)}`).join(', ') }
  }
  if (kind === 'branch') {
    // A branch with a hidden table runs its rows guarded, as the generated table does.
    const labelOf = labelsFor(graph, run)
    const valueOf = valueNamer(graph, labelCtxOf(run))
    const guarded = !props.rows.every(isSimpleRow)
    const row = props.rows.find((r) => (guarded ? withGuards({ lookups: graph.lookups }, r.when) : r.when).every((c) => holds(c, vars)))
    if (row) return { port: row.id, why: row.when.map((c) => sides(c, vars, labelOf, valueOf)).join(' và ') }
    if (props.otherwise) return { port: 'otherwise', why: 'Không điều kiện nào đúng' }
    return { stop: 'Không có nhánh nào khớp với dữ liệu thử' }
  }
  if (kind === 'approval' || kind === 'approvalTask') {
    // A list is one decision per visit, the last repeating.
    const given = run.choices?.[node.id]
    const choice = (Array.isArray(given) ? given[Math.min(visit - 1, given.length - 1)] : given) ?? 'duyet'
    set(typed('decision', choice, 'text'))
    return { port: kind === 'approval' ? choice : 'out', why: props.confirm === 'passkey' ? `${DEFAULT_LABELS[choice]}. Bước này cần passkey khi chạy thật` : DEFAULT_LABELS[choice] }
  }
  if (kind === 'staff') {
    const sampled = withSamples(props.fields, run.staffValues?.[node.id])
    const r = tryVariables({ fields: sampled.fields, lookups: [] }, run.sources, { values: sampled.values, looked: {}, username: '' })
    if (r.errors.length) {
      // With lookups: [] every error is a field's own, named values.<id>.
      const field = props.fields.find((f) => `values.${f.id}` === r.errors[0].field)
      const value = run.staffValues?.[node.id]?.[field.id]
      // tryVariables only checks required fields: a blank one is missing, anything else is an invalid value.
      if (value === undefined || value === null || value === '') return { stop: `Hãy điền "${field.name?.trim() || UNNAMED_FIELD}" cho bước này` }
      return { stop: r.errors[0].message }
    }
    for (const v of r.variables) if (v.name !== 'initiator') set(v)
    return { port: 'out', why: '' }
  }
  if (kind === 'plugin') {
    // Never calls the plugin: the manifest's own tryResult stands in, and the designer may pick another port.
    const result = run.plugins?.get(`plugin.${props.plugin}.v${props.major}`)?.tryResult
    if (!result) return { stop: 'Plugin này chưa được cài hoặc đã bị tắt nên chưa chạy thử được' }
    const types = new Map(run.plugins.get(`plugin.${props.plugin}.v${props.major}`).writes.map((w) => [w.id, w.type]))
    for (const [w, value] of Object.entries(result.writes)) set(typed(`pl_${node.id}_${w}`, value, types.get(w) === 'long' ? 'number' : 'text'))
    const port = run.pluginPorts?.[node.id] ?? result.port
    set(typed(`pl_${node.id}_port`, port, 'text'))
    return { port, why: '' }
  }
  if (kind === 'issue') {
    if (run.issueFails) return { port: 'failed', why: 'Cấp lỗi' }
    // The real issue step refuses while a reason stands unless the approver wrote an exception note (issuing.js). The dry run
    // cannot know the note, so it keeps the issued path (the web prediction walks the same) and says what it needs.
    return { port: 'issued', why: reasons.length ? `Cần lý do duyệt ngoại lệ: ${reasons.join('; ')}` : 'Đã cấp' }
  }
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
    if (seen > MAX_VISITS) return stopped(node.id, `${wordsFrom(run.terms).T('quyTrinh')} sẽ lặp lại ở bước này`)
    visits.set(node.id, seen)
    if (node.kind === 'end') {
      path.push({ node: node.id, port: null, edge: null, why: '' })
      return { path, reasons, outcome: node.props.outcome, stoppedAt: null }
    }
    const s = await step(graph, node, run, vars, set, reasons, runTable, seen)
    if (s.stop) return stopped(node.id, s.stop)
    const edge = s.port === 'timer'
      ? graph.edges.find((e) => e.id === node.timer.edge)
      : graph.edges.find((e) => e.source === node.id && e.port === s.port)
    path.push({ node: node.id, port: s.port, edge: edge?.id ?? null, why: s.why })
    if (!edge) return stopped(node.id, portText(graph, labelCtxOf(run), node, s.port, 'chưa nối tới bước nào'))
    node = byId.get(edge.target)
  }
}

// Each table is deployed alone the first time a walk reaches it (spec §7 #8), under one random suffix per call, and the
// draft is shared by every run of a batch. `runs` is [{ variables, run }]; the answers come back in the same order.
export async function tryGraphs({ gw, svc, log, timeoutMs = CALL_MS, now = Date.now }, { graph, pkg, context, runs, deadline = now() + TOTAL_MS }) {
  const suffix = randomBytes(16).toString('hex')
  const keys = new Map()
  const deployed = []
  const runTable = async (table, vars) => {
    // Checked before each deploy and execute; the drafts already made are still deleted below.
    const late = () => { if (now() > deadline) throw timedOut(TOTAL_MS) }
    late()
    let key = keys.get(table.key)
    if (!key) {
      // The shape check caps a graph at 9 tables (shape.ts), so this never reaches a person: a plain Error is enough.
      if (keys.size >= MAX_DRAFTS) throw new Error(`a try reaches more than ${MAX_DRAFTS} tables`)
      key = `nhap_${suffix}_t${keys.size + 1}`
      keys.set(table.key, key)
      const draft = draftXml(pkg.dmns[table.file], key, table.key)
      validateDraftDmn(draft, context)
      const dep = await bounded(gw(svc, '/workflow-dmn/dmn-repository/deployments', { method: 'POST', form: upload(`${key}.dmn`, draft) }), timeoutMs)
      deployed.push(dep.id)
      late()
    }
    return bounded(executeDecision(gw, svc, key, vars), timeoutMs)
  }
  try {
    const results = []
    for (const { variables, run } of runs) results.push(await walkGraph(graph, { ...run, variables }, runTable))
    return results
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

export async function tryGraph(ctx, { graph, pkg, context, variables, run }) {
  return (await tryGraphs(ctx, { graph, pkg, context, runs: [{ variables, run }] }))[0]
}
