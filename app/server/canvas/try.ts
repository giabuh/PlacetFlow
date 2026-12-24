// SPDX-License-Identifier: Apache-2.0
import { inspectStep } from './inspect.ts'
import { resolveOperation } from '../plugins/operations.ts'
// The canvas dry-run (spec §8.3): walks the graph with typed test data, evaluates branch rows in JS and runs a rule
// block's table through a single-table draft, deployed only when first reached and always deleted.
import { randomBytes } from 'node:crypto'
import { tryVariables, draftXml, bounded, timedOut, CALL_MS } from '../builder/try.ts'
import { typed } from '../sources/lookup.ts'
import { daysCounted } from '../workflow/day.ts'
import { upload } from '../workflow/deploy.ts'
import { executeDecision, reasonsOf } from '../workflow/rules.ts'
import { validateDraftDmn } from '../workflow/validate.ts'
import { DEFAULT_LABELS, withGuards } from '../builder/build.ts'
import { isSimpleRow } from './model.ts'
import { portText } from './structure.ts'
import { HttpError } from '../errors.ts'
import { intake } from '../workflow/intake.ts'
import { UU_TIEN_THUONG } from '../workflow/cong-khai.ts'
import type { Personal } from '../workflow/cong-khai.ts'
import { labelsOf, valueNamer, sourceLabel, UNNAMED_FIELD } from './labels.ts'
import { wordsFrom } from '../org/terms.ts'
import { DEVICE_KINDS } from '../workflow/bpmn.ts'
import type { SourceRegistry as BuilderSourceRegistry } from '../builder/types.ts'
import type { GwOptions } from '../infra/platform.ts'
import type {
  CanvasCondition,
  CanvasDecision,
  CanvasField,
  CanvasGraph,
  CanvasLabelCtx,
  CanvasNode,
  CanvasOp,
  CanvasPackage,
  CanvasSources,
  CanvasTable,
  CanvasTryDefault,
  CanvasTryRunInput,
  CanvasTryStep,
  CanvasTryWalkResult,
  CanvasTypedVar,
  DeviceKind,
  StartNode,
} from './types.ts'

export { OUTPUT_WORDS } from './labels.ts'

type StepResult = { port: string; why: string; stop?: undefined } | { stop: string; port?: undefined; why?: undefined }
type RunTableFn = (table: CanvasTable, vars: CanvasTypedVar[]) => Promise<Record<string, unknown>[]>
type TryDeps = {
  gw: (token: string, path: string, opts?: GwOptions) => Promise<unknown>
  svc: string
  log: { warn: (obj: Record<string, unknown>, msg: string) => void }
  timeoutMs?: number
  now?: () => number
}

const enc = encodeURIComponent
export const MAX_VISITS = 3
export const TOTAL_MS = 90 * 1000 // a whole try or batch, however many runs
const MAX_DRAFTS = 9
const startOf = (graph: CanvasGraph): StartNode | undefined => graph.nodes.find((n): n is StartNode => n.kind === 'start')

// A try-run has no phone: device fields take these fixed sample values (device spec 1), as the plain strings they are stored as.
const UUID0 = '00000000-0000-4000-8000-000000000000'
const SAMPLES: Record<string, string> = {
  photo: JSON.stringify([`${UUID0}/anh-mau.jpg`]), signature: `${UUID0}/chu-ky-mau.png`,
  location: JSON.stringify({ lat: 10.7769, lng: 106.7009, acc: 20, at: '2026-01-01T00:00:00Z' }), scan: 'MA-THU-123',
}
const withSamples = (fields: CanvasField[], values: Record<string, unknown> | undefined) => ({
  fields: fields.map((f) => (DEVICE_KINDS.includes(f.type as DeviceKind) ? { ...f, type: 'string' as const } : f)),
  values: { ...values, ...Object.fromEntries(fields.filter((f) => DEVICE_KINDS.includes(f.type as DeviceKind)).map((f) => [f.id, SAMPLES[f.type]])) },
})

// `looked` arrives nested by lookup; tryVariables reads it flat (<l>_found, <l>_<col>).
export function canvasVariables(
  graph: CanvasGraph,
  sources: CanvasSources,
  { values, looked, username, rows }: { values?: unknown; looked?: unknown; username?: string; rows?: Record<string, unknown> },
): { variables: CanvasTypedVar[]; defaults: CanvasTryDefault[]; errors: { field: string; message: string }[] } {
  const flat: Record<string, unknown> = {}
  for (const l of graph.lookups) {
    const entry = looked && Object.hasOwn(looked, l.name) ? (looked as Record<string, unknown>)[l.name] : null
    if (!entry || typeof entry !== 'object') continue
    if (Object.hasOwn(entry, 'found')) flat[`${l.name}_found`] = (entry as Record<string, unknown>).found
    const cols = Object.hasOwn(entry, 'columns') ? (entry as Record<string, unknown>).columns : null
    if (!cols || typeof cols !== 'object') continue
    for (const col of Object.keys(sources[l.view].cot!)) if (Object.hasOwn(cols, col)) flat[`${l.name}_${col}`] = (cols as Record<string, unknown>)[col]
  }
  const startFields = startOf(graph)?.props.fields ?? []
  const sampled = withSamples(startFields, values as Record<string, unknown> | undefined)
  // Production runs the intake before the flow reads anything (workflow/intake.ts); the try-run does the same so a rule
  // table sees the variables it will see. The key is fixed: a try-run stores nothing and its hash is compared with nothing.
  const personal = Object.fromEntries(startFields.filter((f) => f.personal).map((f) => [f.id, f.personal!]))
  const given = (values ?? {}) as Record<string, unknown>
  // '1' fits both digit and alphanumeric formats and a numeric extract.
  const sampleOf = (p: Personal): string => (p.kind === 'cccd' ? '079075001234' : p.format ? '1'.repeat(p.format.min) : 'Nguyễn Văn An')
  const filled = { ...sampled.values, ...Object.fromEntries(Object.entries(personal).filter(([id]) => given[id] == null || given[id] === '').map(([id, p]) => [id, sampleOf(p)])) }
  const taken = intake(personal, filled, { processKey: graph.process?.key ?? '', secret: 'thu-quy-trinh' })
  // Counted as at sending, whatever number came with the dates.
  const spec = { fields: sampled.fields, lookups: graph.lookups }
  for (const { id, count } of startFields) if (count) taken.values[id] = daysCounted(taken.values[count.from], taken.values[count.to]) ?? ''
  const r: { variables: CanvasTypedVar[]; defaults: string[]; errors: { field: string; message: string }[] } = tryVariables(spec, sources as BuilderSourceRegistry, { values: taken.values, looked: flat, username, rows } as Parameters<typeof tryVariables>[2])
  // Lookup names are [a-z]+, so "<name>_" prefixes one lookup only.
  const defaults = r.defaults.map((d) => {
    const l = graph.lookups.find((x) => d.startsWith(`${x.name}_`))!
    return { lookup: l.name, column: d.slice(l.name.length + 1) }
  })
  // A refused field is reported once, by the intake: tryVariables would also call it missing.
  const refused = new Set(taken.errors.map((e) => `values.${e.field}`))
  const variables: CanvasTypedVar[] = [...r.variables, ...taken.extra]
  if (graph.nodes.some((n) => n.kind === 'staff' && n.props.dispatch === true)) variables.push({ name: 'uuTien', type: 'long', value: UU_TIEN_THUONG })
  return { variables, defaults, errors: [...r.errors.filter((e) => !refused.has(e.field)), ...taken.errors.map((e) => ({ field: `values.${e.field}`, message: e.message }))] }
}

const fmt = (v: unknown): string => (typeof v === 'number' ? v.toLocaleString('vi-VN') : typeof v === 'string' ? `"${v}"` : v ? 'đúng' : 'sai')
const COMPARE: Record<CanvasOp, (a: unknown, b: unknown) => boolean> = { '<': (a, b) => (a as number) < (b as number), '>': (a, b) => (a as number) > (b as number), '<=': (a, b) => (a as number) <= (b as number), '>=': (a, b) => (a as number) >= (b as number), '==': (a, b) => a === b, '!=': (a, b) => a !== b }

function holds(c: CanvasCondition, vars: Map<string, CanvasTypedVar>): boolean {
  const left = vars.get(c.var)?.value
  const right = 'ref' in c ? vars.get(c.ref!)?.value : c.value
  if (left === undefined || right === undefined) return false
  if (typeof left === 'number' && typeof right === 'number') return COMPARE[c.op](left, right)
  return (c.op === '==' || c.op === '!=') && COMPARE[c.op](left, right)
}

// The words the cards use, declared again here because the production image has no web/ folder; try.test.ts asserts they equal
// web's sentenceOf.
const OP_WORDS: Record<CanvasOp, string> = { '==': 'bằng', '!=': 'khác', '>': 'lớn hơn', '<': 'nhỏ hơn', '>=': 'từ … trở lên', '<=': 'từ … trở xuống' }
const show = (v: unknown): string => (typeof v === 'number' ? v.toLocaleString('vi-VN') : v === true ? 'đúng' : v === false ? 'sai' : v as string)
// The label ctx of a run: run.roles is the org's { ma, ten } list (null when unknown), run.terms its words (absent: the defaults).
const labelCtxOf = (run: CanvasTryRunInput): CanvasLabelCtx => ({ sources: run.sources ?? {}, roles: run.roles ?? null, words: wordsFrom(run.terms) })
const labelsFor = (graph: CanvasGraph, run: CanvasTryRunInput): ((name: string) => string) => labelsOf(graph, labelCtxOf(run))
export function sentenceOf(c: CanvasCondition, labelOf: (name: string) => string, valueOf: (v: string, x: string) => string = (v, x) => x): string {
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

const sides = (c: CanvasCondition, vars: Map<string, CanvasTypedVar>, labelOf: (name: string) => string, valueOf: (v: string, x: string) => string): string => `${sentenceOf(c, labelOf, valueOf)} (${fmt(vars.get(c.var)!.value)})`

// One step of the walk: the port a block leaves by and why, or a stop message. May write `set` variables.
async function step(
  graph: CanvasGraph,
  node: CanvasNode,
  run: CanvasTryRunInput,
  vars: Map<string, CanvasTypedVar>,
  set: (v: CanvasTypedVar) => void,
  reasons: string[],
  runTable: RunTableFn,
  visit: number,
): Promise<StepResult> {
  if (node.timer && run.timeouts?.includes(node.id)) return { port: 'timer', why: 'Hết giờ' }
  const { kind, props } = node
  if (kind === 'lookup') {
    return { port: 'out', why: graph.lookups.map((l) => `${sourceLabel(labelCtxOf(run), l.view)}: ${vars.get(`${l.name}_found`)?.value ? 'tìm thấy' : 'không tìm thấy'}`).join('; ') }
  }
  if (kind === 'rule') {
    const table = graph.tables.find((t) => t.key === props.table)!
    const rows = await runTable(table, [...vars.values()])
    if (table.role === 'reasons') {
      const found: string[] = reasonsOf(rows)
      reasons.push(...found)
      return { port: 'out', why: found.length ? `${found.length} lý do` : 'Không có lý do nào' }
    }
    if (!rows.length) return { port: 'out', why: 'Không điều kiện nào đúng' }
    const out: CanvasTypedVar[] = table.outputs.filter((o) => Object.hasOwn(rows[0], o.name)).map((o) => typed(o.name, rows[0][o.name], o.type))
    for (const v of out) set(v)
    const labelOf = labelsFor(graph, run)
    const valueOf = valueNamer(graph, labelCtxOf(run))
    // A value with a name reads bare; anything else keeps fmt.
    const shown = (v: CanvasTypedVar): string => { const n = typeof v.value === 'string' ? valueOf(v.name, v.value) : v.value; return n !== v.value ? n as string : fmt(v.value) }
    return { port: 'out', why: out.map((v) => `${labelOf(v.name)} = ${shown(v)}`).join(', ') }
  }
  if (kind === 'branch') {
    // A branch with a hidden table runs its rows guarded, as the generated table does.
    const labelOf = labelsFor(graph, run)
    const valueOf = valueNamer(graph, labelCtxOf(run))
    const guarded = !props.rows.every(isSimpleRow)
    const row = props.rows.find((r) => (guarded ? withGuards({ lookups: graph.lookups }, r.when) as CanvasCondition[] : r.when).every((c) => holds(c, vars)))
    if (row) return { port: row.id, why: row.when.map((c) => sides(c, vars, labelOf, valueOf)).join(' và ') }
    if (props.otherwise) return { port: 'otherwise', why: 'Không điều kiện nào đúng' }
    return { stop: 'Không có trường hợp nào khớp với dữ liệu thử' }
  }
  if (kind === 'approval' || kind === 'approvalTask') {
    // A list is one decision per visit, the last repeating.
    const given = run.choices?.[node.id]
    const choice: CanvasDecision = (Array.isArray(given) ? given[Math.min(visit - 1, given.length - 1)] : given) ?? 'duyet'
    set(typed('decision', choice, 'text'))
    const from = props.groupFrom && vars.get(props.groupFrom)?.value
    const groups = props.groups ?? (typeof from === 'string' ? from.split(',').map((g) => g.trim()).filter(Boolean) : [])
    const alone = groups.length ? await run.whenAlone?.(groups) : ''
    return { port: kind === 'approval' ? choice : 'out', why: [(DEFAULT_LABELS as Record<string, string>)[choice], props.confirm === 'passkey' && 'Khi chạy thật, bước này cần xác nhận bằng vân tay hoặc khuôn mặt', alone].filter(Boolean).join('. ') }
  }
  if (kind === 'staff') {
    const sampled = withSamples(props.fields, run.staffValues?.[node.id])
    const r: { variables: CanvasTypedVar[]; errors: { field: string; message: string }[] } = tryVariables({ fields: sampled.fields, lookups: [] }, run.sources as BuilderSourceRegistry, { values: sampled.values, looked: {}, username: '' })
    if (r.errors.length) {
      // With lookups: [] every error is a field's own, named values.<id>.
      const field = props.fields.find((f) => `values.${f.id}` === r.errors[0].field)!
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
    const op = resolveOperation(run.plugins?.get(`plugin.${props.plugin}.v${props.major}`), props)
    const result = op?.tryResult
    if (!result) return { stop: 'Tiện ích này chưa được cài hoặc đã bị tắt nên chưa chạy thử được' }
    const types = new Map(op.writes.map((w) => [w.id, w.type]))
    for (const [w, value] of Object.entries(result.writes)) set(typed(`pl_${node.id}_${w}`, value, types.get(w) === 'long' ? 'number' : 'text'))
    const port = run.pluginPorts?.[node.id] ?? result.port
    set(typed(`pl_${node.id}_port`, port, 'text'))
    return { port, why: '' }
  }
  if (kind === 'issue') {
    if (run.issueFails) return { port: 'failed', why: 'Cấp lỗi' }
    // The real issue step refuses while a reason stands unless the approver wrote an exception note (issuing.ts). The dry run
    // cannot know the note, so it keeps the issued path (the web prediction walks the same) and says what it needs.
    return { port: 'issued', why: reasons.length ? `Cần lý do duyệt ngoại lệ: ${reasons.join('; ')}` : 'Đã cấp' }
  }
  return { port: 'out', why: '' }
}

// `run.variables` is the canvasVariables list; `runTable(table, variables)` answers a rule block's table rows.
export async function walkGraph(graph: CanvasGraph, run: CanvasTryRunInput, runTable: RunTableFn): Promise<CanvasTryWalkResult> {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const vars = new Map((run.variables ?? []).map((v) => [v.name, v]))
  const recording = run.recording
  const path: CanvasTryStep[] = [...(recording?.prefix ?? [])]
  const label = recording && labelsFor(graph, run)
  const reasons: string[] = []
  const visits = new Map<string, number>()
  const stopped = (node: string, message: string): CanvasTryWalkResult => ({ path, reasons, outcome: 'stopped', stoppedAt: { node, message } })
  let node: CanvasNode = startOf(graph)!
  // A checkpoint is a server-owned prefix of successful visits. Rebuild the variable
  // map from its writes, retaining each loop counter without re-executing earlier rules.
  for (const entry of recording?.frames ?? []) {
    for (const v of entry.writes) vars.set(v.name, v)
    reasons.push(...entry.reasons)
    visits.set(entry.frame.node, entry.frame.visit)
  }
  if (path.length) node = byId.get(graph.edges.find(e => e.id === path.at(-1)!.edge)!.target)!
  const start = path.length
  for (;;) {
    const seen = (visits.get(node.id) ?? 0) + 1
    if (seen > MAX_VISITS) return stopped(node.id, `${wordsFrom(run.terms).T('quyTrinh')} sẽ lặp lại ở bước này`)
    visits.set(node.id, seen)
    const capture = recording && inspectStep(graph, node, run, seen, vars, label!)
    const before = reasons.length
    if (node.kind === 'end') {
      if (capture) recording!.frames.push({ frame: capture.frame, writes: [], reasons: [] })
      path.push({ node: node.id, port: null, edge: null, why: '' })
      return { path, reasons, outcome: node.props.outcome, stoppedAt: null }
    }
    const set = (v: CanvasTypedVar) => { capture?.record(v); vars.set(v.name, v) }
    const option = path.length === start && recording?.port
    const selected = !option ? run : node.kind === 'plugin'
      ? { ...run, pluginPorts: { ...run.pluginPorts, [node.id]: option } }
      : { ...run, choices: { ...run.choices, [node.id]: option as CanvasDecision } }
    const s = await step(graph, node, selected, vars, set, reasons, runTable, seen)
    if (capture) {
      const { frame, writes } = capture
      const added = reasons.slice(before)
      frame.port = s.port ?? null
      frame.why = s.stop ?? s.why ?? ''
      for (const value of added) frame.output.push({ label: 'Lý do', value })
      if (s.port === 'timer') delete frame.options
      recording!.frames.push({ frame, writes, reasons: added })
    }
    if (s.stop) return stopped(node.id, s.stop)
    const edge = s.port === 'timer'
      ? graph.edges.find((e) => e.id === node.timer!.edge)
      : graph.edges.find((e) => e.source === node.id && e.port === s.port)
    path.push({ node: node.id, port: s.port!, edge: edge?.id ?? null, why: s.why! })
    if (!edge) return stopped(node.id, portText(graph, labelCtxOf(run), node, s.port!, 'chưa nối tới bước nào'))
    node = byId.get(edge.target)!
    if (recording?.one) return stopped(node.id, 'Tạm dừng sau bước đã chọn')
  }
}

// Each table is deployed alone the first time a walk reaches it (spec §7 #8), under one random suffix per call, and the
// draft is shared by every run of a batch. `runs` is [{ variables, run }]; the answers come back in the same order.
export async function tryGraphs(
  { gw, svc, log, timeoutMs = CALL_MS, now = Date.now }: TryDeps,
  { graph, pkg, context, runs, deadline = now() + TOTAL_MS }: { graph: CanvasGraph; pkg: CanvasPackage; context: Parameters<typeof validateDraftDmn>[1]; runs: { variables: CanvasTypedVar[]; run: CanvasTryRunInput }[]; deadline?: number },
): Promise<CanvasTryWalkResult[]> {
  const suffix = randomBytes(16).toString('hex')
  const keys = new Map<string, string>()
  const deployed: string[] = []
  const runTable: RunTableFn = async (table, vars) => {
    // Checked before each deploy and execute; the drafts already made are still deleted below.
    const late = (): void => { if (now() > deadline) throw timedOut(TOTAL_MS) }
    late()
    let key = keys.get(table.key)
    if (!key) {
      // The shape check caps a graph at 9 tables (shape.ts), so this never reaches a person: a plain Error is enough.
      if (keys.size >= MAX_DRAFTS) throw new Error(`a try reaches more than ${MAX_DRAFTS} tables`)
      key = `nhap_${suffix}_t${keys.size + 1}`
      keys.set(table.key, key)
      const draft = draftXml(pkg.dmns[table.file], key, table.key)
      validateDraftDmn(draft, context)
      const dep = await bounded(gw(svc, '/workflow-dmn/dmn-repository/deployments', { method: 'POST', form: upload(`${key}.dmn`, draft) }), timeoutMs) as { id: string }
      deployed.push(dep.id)
      late()
    }
    return bounded(executeDecision(gw, svc, key, vars), timeoutMs) as Promise<Record<string, unknown>[]>
  }
  try {
    const results: CanvasTryWalkResult[] = []
    for (const { variables, run } of runs) results.push(await walkGraph(graph, { ...run, variables }, runTable))
    return results
  } catch (e) {
    // A deleted draft answers 400 from Flowable, which gw reports as a platform failure.
    if (/No decision found/.test(String((e as { detail?: unknown }).detail ?? ''))) throw new HttpError(409, 'Bản chạy thử vừa bị dọn, hãy chạy thử lại')
    throw e
  } finally {
    // Together, so a stuck delete does not hold the other.
    await Promise.all(deployed.map((id) => bounded(gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(id)}`, { method: 'DELETE' }), timeoutMs)
      .catch((err: unknown) => log.warn({ err, detail: (err as { detail?: unknown }).detail, id }, 'draft table left behind, startup cleanup removes it'))))
  }
}

export async function tryGraph(
  ctx: TryDeps,
  { graph, pkg, context, variables, run }: { graph: CanvasGraph; pkg: CanvasPackage; context: Parameters<typeof validateDraftDmn>[1]; variables: CanvasTypedVar[]; run: CanvasTryRunInput },
): Promise<CanvasTryWalkResult> {
  return (await tryGraphs(ctx, { graph, pkg, context, runs: [{ variables, run }] }))[0]
}
