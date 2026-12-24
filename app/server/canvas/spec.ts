// SPDX-License-Identifier: Apache-2.0
// specToGraph (spec §5.7): the assistant's ProcessSpec as a canvas graph with builder's ids and flows, so the hand-off
// opens what build() would write. Lenient: a part that is missing or cannot be drawn is left out with a note.
import { withGuards, labelOf, kindsOf, litDmn, routeValues } from '../builder/build.ts'
import { camel, canonical } from '../builder/spec-normalize.ts'
import { FORMAT, DECISION_ORDER, NODE_SIZE, NOTE_SIZE, sortCanonical, fillIds } from './model.ts'
import type { ProcessSpec, SourceRegistry as BuilderSourceRegistry, SpecApproval, SpecField, SpecFlowCondition } from '../builder/types.ts'
import type {
  CanvasBranchRow,
  CanvasCondition,
  CanvasDecision,
  CanvasEdge,
  CanvasField,
  CanvasGraph,
  CanvasNode,
  CanvasNodeParts,
  CanvasNodeTimer,
  CanvasNote,
  CanvasOutputValue,
  CanvasSources,
  CanvasTable,
  CanvasTableType,
  CanvasUnresolved,
  NodeKind,
} from './types.ts'

const cap = (s: string): string => s[0].toUpperCase() + s.slice(1)
const stem = (id: string): string => id.replace(/Review$/, '')
const LABELS: Record<string, string> = { rules: 'Kiểm tra điều kiện', routing: 'Xác định cấp duyệt', approvals: 'Các bước duyệt', supplement: 'Bổ sung',
  screening: 'Nhận xét trước khi duyệt', document: 'Văn bản' }

const node = (id: string, kind: NodeKind, name: string, props: Record<string, unknown> = {}, parts: CanvasNodeParts = {}, timer: CanvasNodeTimer | null = null): CanvasNode => ({ id, kind, name, position: { x: 0, y: 0 }, size: { ...NODE_SIZE },
  doc: '', props, parts, timer } as CanvasNode)
// builder's end ids, built from the outcome (progress.ts outcomeOf reads them back)
const endOf = (outcome: string): string => `end-${outcome}`
const edge = (id: string, source: string, port: string, target: string, label = ''): CanvasEdge => ({ id, source, port, target, label })
// A listed escalateIf (several levels) gives one row per level, all to the same step.
const branchProps = (c: SpecFlowCondition): { rows: CanvasBranchRow[]; otherwise: boolean } => ({ rows: [c.value].flat().map((value, n) => ({ id: `r${n + 1}`, when: [{ var: c.var, op: '==', value }], reason: '' })), otherwise: true })
const levelsOf = (c: SpecFlowCondition | undefined): (string | number | boolean)[] | null => (c?.var === 'capDuyet' ? [c.value].flat() : null)
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)
const objects = <T = Record<string, unknown>>(list: unknown): T[] => (Array.isArray(list) ? list.filter(isObject) as T[] : [])
const fieldsOf = (fields: SpecField[]): CanvasField[] => fields.map((f) => ({ id: f.id, name: f.name, type: f.type, required: f.required === true,
  ...(f.type === 'enum' && { values: objects<{ id: string; name: string }>(f.values).map((v) => ({ id: v.id, name: v.name })) }) }))
const decisionsOf = (a: SpecApproval): CanvasDecision[] => DECISION_ORDER.filter((d) => d === 'duyet' || (Array.isArray(a.decisions) && a.decisions.includes(d)))

type TableRowInput = { when: CanvasCondition[]; [key: string]: unknown }
type TableOutputSpec = { name: string; from: string; values?: CanvasOutputValue[] }

// builder/build.ts table(): lookup guards added, one column per variable in first-use order.
function table(
  spec: ProcessSpec,
  kinds: Map<string, CanvasTableType>,
  { key, file, fileId, name, hit, role, rows, outputs }: {
    key: string; file: string; fileId: string; name: string; hit: CanvasTable['hit']; role: CanvasTable['role']; rows: TableRowInput[]; outputs: TableOutputSpec[]
  },
): CanvasTable {
  const guarded: (TableRowInput & { when: CanvasCondition[] })[] = rows.map((r) => ({ ...r, when: withGuards(spec, r.when) as CanvasCondition[] }))
  const cols = [...new Set(guarded.flatMap((r) => r.when.map((c) => c.var)))]
  return {
    key, file, fileId, fileName: name, name, hit, role,
    inputs: cols.map((v) => ({ var: v, type: kinds.get(v) ?? 'string', label: labelOf(spec, v) })),
    outputs: outputs.map((o) => ({ name: o.name, type: 'string', label: '', ...(o.values && { values: o.values }) })),
    rows: guarded.map((r, n) => ({
      id: `r${n + 1}`,
      cells: cols.map((v) => { const c = r.when.find((x) => x.var === v); return c ? `${c.op} ${c.ref ?? litDmn(c.value)}` : '-' }),
      out: outputs.map((o) => litDmn(r[o.from] ?? '')),
      note: '',
    })),
  }
}

// The AI spec has no passkey flag, so a step it names "… passkey / vân tay / Face ID" gets the box, never a name that promises it alone.
const PASSKEY_NAME = /passkey|vân tay|face ?id/i

export function specToGraph(input: Partial<ProcessSpec> | Record<string, unknown> | null | undefined, { sources, skip = [] }: { sources: CanvasSources; skip?: string[] }): CanvasGraph {
  const spec = { ...canonical(input ?? {}) } as ProcessSpec
  // The spec may not have passed validateSpec: items that are not objects are dropped so that nothing here throws.
  for (const k of ['fields', 'lookups', 'rules', 'approvals'] as const) (spec as Record<string, unknown>)[k] = objects(spec[k])
  for (const k of ['managers', 'starterGroups'] as const) (spec as Record<string, unknown>)[k] = Array.isArray(spec[k]) ? spec[k] : []
  const base: string = camel(spec.key ?? '')
  // A view that is not registered has no columns: its variables fall back to string.
  const kinds = kindsOf(spec, { ...Object.fromEntries(spec.lookups.map((l) => [l.view, { cot: {} }])), ...sources } as BuilderSourceRegistry) as Map<string, CanvasTableType>
  const notes: CanvasNote[] = []
  // Runs one part when the spec has it; a skipped or failing part gives null and a note asking to finish it on the canvas.
  const part = <T>(name: string, present: unknown, make: () => T): T | null => {
    if (!present) return null
    if (!skip.includes(name)) try { return make() } catch { /* drawn without it */ }
    notes.push({ id: '', text: `Chưa vẽ được phần "${LABELS[name]}" của bản đặc tả: hãy tự thêm phần này.`, position: { x: 280 * notes.length, y: -160 },
      size: { ...NOTE_SIZE }, attachedTo: null, linkId: null })
    return null
  }

  const rules = part('rules', spec.rules.length, () => table(spec, kinds, { key: `${base}_dieuKien`, file: 'dieu-kien', fileId: `${base}Dk`,
    name: `${spec.name}: điều kiện`, hit: 'COLLECT', role: 'reasons', rows: spec.rules, outputs: [{ name: 'reason', from: 'reason' }] }))
  const routing = part('routing', spec.routing, () => table(spec, kinds, { key: `${base}_capDuyet`, file: 'cap-duyet', fileId: `${base}Cd`,
    name: `${spec.name}: cấp duyệt`, hit: 'FIRST', role: 'value', rows: [...spec.routing!.cases, { when: [], value: spec.routing!.default, reason: '' }],
    outputs: [{ name: 'capDuyet', from: 'value', values: routeValues(spec) }, { name: 'lyDoChuyenCap', from: 'reason' }] }))
  const ruleKey = rules?.key ?? null
  const routeKey = routing?.key ?? null

  const nodes: CanvasNode[] = [node('start', 'start', 'Người gửi nộp hồ sơ', { fields: fieldsOf(spec.fields) })]
  const edges: CanvasEdge[] = []
  // The spine: every step present links to the next one; the flow is named after its target.
  const spine: [string, string, CanvasNode][] = []
  if (spec.lookups.length) spine.push(['lookup', 'toLookup', node('lookup', 'lookup', 'Tra dữ liệu')])
  if (ruleKey) spine.push(['rule', 'toRule', node('rule', 'rule', 'Kiểm tra điều kiện', { table: ruleKey })])
  if (routeKey) spine.push(['route', 'toRoute', node('route', 'rule', 'Xác định cấp duyệt', { table: routeKey })])
  spine.push(['screen', 'toScreen', node('screen', 'screening', 'Nhận xét trước khi duyệt', {}, {}, { id: 'screenTimeout', duration: 'PT2M', edge: 'screenLate' })])
  let from = 'start'
  for (const [id, flowId, n] of spine) { nodes.push(n); edges.push(edge(flowId, from, 'out', id)); from = id }
  const firstStep = spine[0][0]

  const A = spec.approvals
  const flow = part('approvals', A.length, () => {
    const own: { nodes: CanvasNode[]; edges: CanvasEdge[] } = { nodes: [], edges: [] }
    if (new Set(A.map((a) => a.id)).size !== A.length) throw new Error('duplicate approval id')
    const last = A.length - 1
    const entry = (i: number): string => (i > last ? 'issue' : A[i].onlyIf ? `gwEntry${cap(stem(A[i].id))}` : A[i].id)
    // Not escalating skips only the step escalated to (i + 1). When that step itself goes on only at levels this one did not go
    // on at, the request cannot be at any of them, so the step it escalates to is skipped too (a 3-level chain at the lowest level).
    const notEscalated = (i: number): string => {
      const mine = levelsOf(A[i].escalateIf)
      const theirs = i + 1 < last ? levelsOf(A[i + 1].escalateIf) : null
      return mine && theirs && theirs.every((v) => mine.includes(v)) ? notEscalated(i + 1) : entry(i + 2)
    }
    let recheckUsed = false
    // Runs the data and the rule again (never the AI), then `next`. Returns where approving goes.
    const recheck = (s: string, S: string, withRoute: boolean, next: string, nextFlow: string): string => {
      type RecheckStep = [string, 'lookup' | 'rule', string, Record<string, unknown>]
      const steps = [
        spec.lookups.length && ['Lookup', 'lookup', 'Tra lại dữ liệu', {}],
        ruleKey && ['Rule', 'rule', 'Kiểm tra lại điều kiện', { table: ruleKey }],
        withRoute && routeKey && ['Route', 'rule', 'Kiểm tra lại cấp duyệt', { table: routeKey }],
      ].filter(Boolean) as RecheckStep[]
      if (!steps.length) return next
      const prefix = recheckUsed ? s : 'recheck'
      recheckUsed = true
      const ids = steps.map(([p]) => `${prefix}${p}`)
      steps.forEach(([p, kind, name, props], i) => {
        own.nodes.push(node(ids[i], kind, name, props))
        if (i) own.edges.push(edge(`recheck${p}${S}`, ids[i - 1], 'out', ids[i]))
      })
      own.edges.push(edge(nextFlow, ids.at(-1)!, 'out', next))
      return ids[0]
    }
    A.forEach((a, i) => {
      const s = stem(a.id)
      const S = cap(s)
      const decisions = decisionsOf(a)
      if (a.onlyIf) {
        own.nodes.push(node(`gwEntry${S}`, 'branch', `Cần ${a.name}?`, branchProps(a.onlyIf)))
        own.edges.push(edge(`enter${S}`, `gwEntry${S}`, 'r1', a.id, 'Có'), edge(`skip${S}`, `gwEntry${S}`, 'otherwise', entry(i + 1), 'Không'))
      }
      own.nodes.push(node(a.id, 'approval', a.name, {
        groups: a.groupFrom || !a.group?.length ? null : [...a.group], groupFrom: a.groupFrom || null, decisions,
        exceptionNote: i === last || Boolean(a.escalateIf), confirm: PASSKEY_NAME.test(a.name) ? 'passkey' : null,
      }, { gateway: `gwDecision${S}`, doneFlow: `done${S}` }))
      let approved: string
      if (i === last) approved = recheck(s, S, false, 'issue', `issueAfter${S}`)
      else if (a.escalateIf) {
        approved = recheck(s, S, a.escalateIf.var === 'capDuyet', `gwAfter${S}`, `toAfter${S}`)
        own.nodes.push(node(`gwAfter${S}`, 'branch', 'Cần chuyển cấp?', branchProps(a.escalateIf)))
        branchProps(a.escalateIf).rows.forEach((r, n) => own.edges.push(edge(`escalate${S}${n ? `Or${n + 1}` : ''}`, `gwAfter${S}`, r.id, entry(i + 1), 'Có')))
        own.edges.push(edge(`issueAfter${S}`, `gwAfter${S}`, 'otherwise', notEscalated(i), 'Không'))
      } else approved = entry(i + 1)
      own.edges.push(edge(`approved${S}`, a.id, 'duyet', approved, 'Duyệt'))
      if (decisions.includes('tu-choi')) own.edges.push(edge(`rejected${S}`, a.id, 'tu-choi', endOf('rejected'), 'Từ chối'))
      if (decisions.includes('bo-sung')) own.edges.push(edge(`more${S}`, a.id, 'bo-sung', 'supplement', 'Bổ sung'))
    })
    return { ...own, first: entry(0), last: A[last].id, more: A.some((a) => decisionsOf(a).includes('bo-sung')) }
  })
  if (flow) {
    nodes.push(...flow.nodes)
    edges.push(...flow.edges, edge('screenDone', 'screen', 'out', flow.first), edge('screenLate', 'screen', 'timer', flow.first))
  }
  const supplement = part('supplement', flow?.more, () => ({
    node: node('supplement', 'revise', spec.supplementName ?? 'Bổ sung thông tin', { fields: fieldsOf(spec.fields) }),
    edge: edge('resubmit', 'supplement', 'out', firstStep),
  }))
  if (supplement) { nodes.push(supplement.node); edges.push(supplement.edge) }

  nodes.push(node('issue', 'issue', spec.document?.stepName ?? 'Cấp văn bản', {}, { gateway: 'gwIssued', toFlow: 'toIssued' }),
    node(endOf('approved'), 'end', 'Đã cấp văn bản', { outcome: 'approved' }), node(endOf('rejected'), 'end', 'Từ chối', { outcome: 'rejected' }))
  edges.push(edge('issuedOk', 'issue', 'issued', endOf('approved'), 'Đã cấp'))
  if (flow) edges.push(edge('notIssued', 'issue', 'failed', flow.last, 'Cấp lỗi'))

  const screening = part('screening', spec.ai, () => ({ criteria: [...spec.ai!.criteria], normal: [...(spec.ai!.normal ?? [])],
    fields: [...(spec.ai!.fields ?? [])], context: [...(spec.ai!.context ?? [])], attachment: spec.ai!.attachment === true }))
  const document = part('document', spec.document, () => ({ template: spec.document!.template ?? null,
    ledger: spec.document!.ledger ? { amount: spec.document!.ledger.amount, unit: spec.document!.ledger.unit } : null }))

  const unresolved: CanvasUnresolved[] = spec.lookups.flatMap((l, i) => (Object.hasOwn(sources, l.view) ? [] : [{ kind: 'source' as const, value: l.view, lookup: l.name,
    uses: [{ node: null, path: `lookups[${i}].view` }], mappedTo: null }])).map((u, i) => ({ id: `u${i + 1}`, ...u }))
  // A left-out part takes its blocks with it: flows into them are dropped and the checks report the open ports.
  const ids = new Set(nodes.map((n) => n.id))
  const g = sortCanonical(fillIds({
    format: FORMAT,
    process: { key: spec.key ?? '', keySource: 'imported', name: spec.name ?? '', description: spec.description ?? '',
      department: spec.department ?? '', managers: [...spec.managers], starters: spec.openToAll ? null : [...spec.starterGroups],
      licence: null, doc: '' },
    layout: 'auto',
    viewOnly: null,
    lookups: spec.lookups.map((l, i) => ({ order: i + 1, name: l.name, view: l.view, column: l.column, from: l.from })),
    tables: [rules, routing].filter(Boolean) as CanvasTable[],
    screening,
    document: document ?? { template: null, ledger: null },
    nodes,
    edges: edges.filter((e) => ids.has(e.source) && ids.has(e.target)),
    notes,
    imports: unresolved.length ? { unresolved } : null,
    dropped: [],
  }))
  g.nodes.forEach((n, i) => { n.position = { x: 280 * i, y: 0 } })
  return g
}
