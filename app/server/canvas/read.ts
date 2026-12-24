// SPDX-License-Identifier: Apache-2.0
import { workspaceOf } from '../studio/workspace.ts'
import { resolveOperation } from '../plugins/operations.ts'
// packageToGraph (spec §5.6): reads a BPMN and its DMN files as a canvas graph. Only exact builder patterns fold into
// blocks; whatever the graph cannot represent makes it view-only, because a loose match would change what a deployed process does.
import { HttpError } from '../errors.ts'
import { parseMeanings } from '../workflow/meanings.ts'
import { HANG_CHO, UU_TIEN_EXPR, congKhaiOf, hangChoOf, personalOf, luuTruOf } from '../workflow/cong-khai.ts'
import { taskFieldsOf } from '../workflow/task-fields.ts'
import { NS, DEVICE_KINDS, parseXml, serializeXml, all, byTag, walk, dataObjects, fieldKindsOf, passkeyStepsOf, processMeta, parseLookups, parseWrites, parsePlugins, fieldHints, countedFieldsOf, toldGroupsOf } from '../workflow/bpmn.ts'
import { checkLanguage, checkReferences, COMPARE } from '../workflow/validate.ts'
import { flowGraph, graphJson, outcomeOf } from '../workflow/progress.ts'
import { DEFAULT_LABELS } from '../builder/build.ts'
import { CODE } from './output-values.ts'
import { FORMAT, DECISION_ORDER, NODE_SIZE, NOTE_SIZE, FILE_PART, TIMER_KINDS, sortCanonical, hiddenRows, litValue, hiddenPlan, hiddenTable, writeProps, pluginProps, isReading, ownWrites } from './model.ts'
import type { PluginManifest } from '../plugins/types.ts'
import type { UnresolvedRef } from '../workflow/types.ts'
import type {
  BranchNode,
  CanvasBranchRow,
  CanvasCondition,
  CanvasDecision,
  CanvasDiagram,
  CanvasDmnFile,
  CanvasEdge,
  CanvasField,
  CanvasFieldType,
  StartNode,
  CanvasGraph,
  CanvasImports,
  CanvasLicence,
  CanvasLookup,
  CanvasNode,
  CanvasNodeParts,
  CanvasNote,
  CanvasOp,
  CanvasOutputValue,
  CanvasPluginDecl,
  CanvasPoint,
  CanvasReadPackage,
  CanvasSize,
  CanvasSources,
  CanvasTable,
  CanvasTableType,
  CanvasUnresolved,
  CanvasUnresolvedKind,
  CanvasUnresolvedUse,
  CanvasWriteDecl,
  DeviceKind,
  NodeKind,
} from './types.ts'

const PIN = /__[0-9a-f]{32}$/
const BPMNDI = 'http://www.omg.org/spec/BPMN/20100524/DI'
const DC = 'http://www.omg.org/spec/DD/20100524/DC'
const SPDX = /^SPDX-(License-Identifier|FileCopyrightText):\s*(.*)$/
// COMPARE (validate.ts) checks the shape; this reads its parts.
const PARTS = /^\$\{\s*([a-zA-Z_][a-zA-Z0-9_]*)\s*(==|!=|<=|>=|<|>)\s*('[^']*'|-?\d+|true|false)\s*\}$/
const GROUP_VAR = /^\$\{([a-zA-Z_][a-zA-Z0-9_]*)\}$/
const PORT_ID = /^[a-zA-Z][a-zA-Z0-9]{0,39}$/
const FORM_LABELS = { decision: 'Quyết định', comment: 'Ý kiến', exceptionNote: 'Lý do duyệt ngoại lệ' }

const kids = (el: Node | null | undefined, ns?: string, name?: string): Element[] => (all(el?.childNodes) as Node[]).filter((c): c is Element => c.nodeType === 1 && (!ns || ((c as Element).namespaceURI === ns && (c as Element).localName === name)))
const attr = (el: Element | null | undefined, name: string): string => el?.getAttribute(name) || ''
const fattr = (el: Element | null | undefined, name: string): string => el?.getAttributeNS(NS.flowable, name) || ''
const docOf = (el: Element): string => kids(el, NS.bpmn, 'documentation')[0]?.textContent!.trim() ?? ''
// Reasons name an element by its own name when it has one, else by its kind: never by a BPMN id.
const quoted = (kind: string, name: string): string => (name ? `${kind} "${name}"` : `một ${kind}`)
const cap = (t: string): string => t[0].toUpperCase() + t.slice(1)
const flowRef = (f: { name: string }): string => quoted('đường nối', f.name)
const stepRef = (el: Element): string => quoted('bước', attr(el, 'name'))
const gatewayRef = (el: Element): string => quoted('bước chia trường hợp', attr(el, 'name'))
const dtext = (el: Element | undefined): string => kids(el, NS.dmn, 'text')[0]?.textContent!.trim() ?? ''

function parse(name: string, xml: string): Document {
  try { return parseXml(xml) as Document } catch { throw new HttpError(400, `Tệp ${name} không đọc được`) }
}

function condOf(text: string | null): CanvasCondition | null {
  if (text === null || !COMPARE.test(text)) return null
  const [, v, op, lit] = PARTS.exec(text)!
  return { var: v, op, value: litValue(lit) } as CanvasCondition
}

const fieldsOf = (el: Element): CanvasField[] => (byTag(el, NS.flowable, 'formProperty') as Element[]).map((p) => {
  const type = attr(p, 'type') as CanvasFieldType || 'string'
  return { id: attr(p, 'id'), name: attr(p, 'name'), type, required: attr(p, 'required') === 'true',
    ...(type === 'enum' && { values: (byTag(p, NS.flowable, 'value') as Element[]).map((v) => ({ id: attr(v, 'id'), name: attr(v, 'name') })) }) }
})
// A string form property reads back as the system attachment, or as the kind deviceFields or dateFields gives its id.
const canvasFields = (fields: CanvasField[], kinds: Record<string, string>): CanvasField[] => fields.map((f) => (f.type !== 'string' ? f : f.id === 'attachment' ? { ...f, type: 'file' } : kinds[f.id] ? { ...f, type: kinds[f.id] as CanvasFieldType } : f))

// Why deviceFields / dateFields / passkeySteps cannot be drawn (the spec's read problems); passkey ids are checked once the blocks are known.
function deviceReasons(objects: Record<string, string>, doc: Document, nodes: CanvasNode[]): string[] {
  const out: string[] = []
  const parse = (name: string): unknown => { try { return JSON.parse(objects[name]) } catch { return undefined } }
  if (objects.deviceFields !== undefined) {
    const o = parse('deviceFields')
    if (o === null || typeof o !== 'object' || Array.isArray(o)) out.push('Khai báo mục thiết bị (deviceFields) không đọc được')
    else {
      const strings = new Set((byTag(doc, NS.flowable, 'formProperty') as Element[]).filter((p) => (attr(p, 'type') || 'string') === 'string').map((p) => attr(p, 'id')))
      for (const [id, k] of Object.entries(o as Record<string, unknown>)) {
        if (!DEVICE_KINDS.includes(k as DeviceKind)) out.push(`Mục thiết bị "${id}" có kiểu "${String(k)}" chưa được hỗ trợ`)
        else if (!strings.has(id)) out.push(`Khai báo mục thiết bị "${id}" không có mục chữ nào trong biểu mẫu`)
      }
    }
  }
  if (objects.dateFields !== undefined) {
    const a = parse('dateFields')
    const strings = new Set((byTag(doc, NS.flowable, 'formProperty') as Element[]).filter((p) => (attr(p, 'type') || 'string') === 'string').map((p) => attr(p, 'id')))
    if (!Array.isArray(a)) out.push('Khai báo mục ngày (dateFields) không đọc được')
    else for (const id of a) if (!strings.has(id)) out.push(`Khai báo mục ngày "${String(id)}" không có mục chữ nào trong biểu mẫu`)
  }
  if (objects.passkeySteps !== undefined) {
    const a = parse('passkeySteps')
    if (!Array.isArray(a)) out.push('Khai báo bước cần vân tay hoặc khuôn mặt (passkeySteps) không đọc được')
    else for (const id of a) if (!nodes.some((n) => n.id === id && (n.kind === 'approval' || n.kind === 'approvalTask'))) out.push(`Bước cần vân tay hoặc khuôn mặt "${String(id)}" không phải một bước duyệt`)
  }
  return out
}

// taskFields as each step's reads. False when a rule says what a graph cannot: another kind of step, or a form field locked.
function applyReads(doc: Document, nodes: CanvasNode[]): boolean {
  let rules
  try { rules = taskFieldsOf(doc)?.rules ?? {} } catch { return false }
  return Object.entries(rules).every(([step, { read, write }]) => {
    const n = nodes.find((x) => x.id === step)
    if (!isReading(n) || new Set(read).size !== read.length || JSON.stringify([...write].sort()) !== JSON.stringify(ownWrites(n).sort())) return false
    n.props.reads = [...read]
    return true
  })
}

// The approval form exactly as builder writes it, labels aside: null when it is anything else.
function approvalForm(fields: CanvasField[]): { decisions: CanvasDecision[]; exceptionNote: boolean; relabelled: boolean } | null {
  const [d, c, x] = ['decision', 'comment', 'exceptionNote'].map((id) => fields.find((f) => f.id === id))
  const values = d?.values?.map((v) => v.id) ?? []
  const ok = d && c && fields.length === (x ? 3 : 2) && d.type === 'enum' && d.required && values.includes('duyet')
    && new Set(values).size === values.length && values.every((v) => (DECISION_ORDER as string[]).includes(v))
    && c.type === 'string' && !c.required && (!x || (x.type === 'string' && !x.required))
  if (!ok) return null
  const relabelled = d.name !== FORM_LABELS.decision || c.name !== FORM_LABELS.comment || (x && x.name !== FORM_LABELS.exceptionNote)
    || d.values!.some((v) => v.name !== (DEFAULT_LABELS as Record<string, string>)[v.id])
  return { decisions: DECISION_ORDER.filter((v) => values.includes(v)), exceptionNote: Boolean(x), relabelled }
}

const groupsOf = (el: Element): { groups: string[] | null; groupFrom: string | null } => {
  const raw = fattr(el, 'candidateGroups')
  const v = GROUP_VAR.exec(raw)
  const list = raw.split(',').map((g) => g.trim()).filter(Boolean)
  return v ? { groups: null, groupFrom: v[1] } : { groups: list.length ? list : null, groupFrom: null }
}

// Allowed values of one output: placetflow:values when present, else a foreign file's outputValues list (strings, numbers or booleans).
function outputValues(o: Element, type: string): CanvasOutputValue[] | undefined {
  const ext = kids(o, NS.dmn, 'extensionElements')[0]
  const list = ext && kids(ext, NS.values, 'values')[0]
  if (list) {
    return kids(list, NS.values, 'value').map((v) => {
      const code = attr(v, 'code')
      return { from: attr(v, 'from'), ...(attr(v, 'from') !== 'data' && { code: type === 'number' ? Number(code) : type === 'boolean' ? code === 'true' : code }),
        ...(v.hasAttribute('label') && { label: attr(v, 'label') }), ...(v.hasAttribute('field') && { field: attr(v, 'field') }), ...(v.hasAttribute('var') && { var: attr(v, 'var') }) } as CanvasOutputValue
    })
  }
  const text = kids(o, NS.dmn, 'outputValues')[0]
  if (!text) return undefined
  let items: unknown[]
  try { items = JSON.parse(`[${dtext(text)}]`) as unknown[] } catch { return undefined }
  if (items.length > 50 || new Set(items).size !== items.length || !items.every((x) => typeof x === type)) return undefined
  if (type === 'boolean') return items.length === 2 && items[0] !== items[1] ? items.map((code) => ({ from: 'custom', code, label: String(code) } as CanvasOutputValue)) : undefined
  // Codes are never rewritten away from the cells: a list that is not already codes stays plain text.
  return items.every((x) => type === 'number' ? Number.isFinite(x) && String(x) === String(Number(x)) : CODE.test(x as string) && (x as string).length <= 64) ? items.map((x) => ({ from: 'custom', code: x as string | number, label: String(x) })) : undefined
}

function readTables(dmnDocs: Document[], dmns: CanvasDmnFile[], key: string): CanvasTable[] {
  const parts = dmns.map(({ name }) => {
    const p = name.startsWith(`${key}.`) && name.endsWith('.dmn') ? name.slice(key.length + 1, -4) : ''
    return FILE_PART.test(p) && p.length <= 20 ? p : null
  })
  const used = new Set(parts.filter(Boolean) as string[])
  const files = parts.map((p) => {
    if (p) return p
    let m = 1
    while (used.has(`t${m}`)) m++
    used.add(`t${m}`)
    return `t${m}`
  })
  return dmnDocs.flatMap((doc, i) => (byTag(doc, NS.dmn, 'decision') as Element[]).map((dec): CanvasTable => {
    const table = kids(dec, NS.dmn, 'decisionTable')[0]
    return {
      key: attr(dec, 'id'), file: files[i], fileId: attr(doc.documentElement, 'id'), fileName: attr(doc.documentElement, 'name'),
      name: attr(dec, 'name'), hit: attr(table, 'hitPolicy') as CanvasTable['hit'] || 'UNIQUE', role: 'value',
      inputs: kids(table, NS.dmn, 'input').map((inp) => {
        const e = kids(inp, NS.dmn, 'inputExpression')[0]
        return { var: dtext(e), type: attr(e, 'typeRef') as CanvasTableType || 'string', label: attr(inp, 'label') }
      }),
      outputs: kids(table, NS.dmn, 'output').map((o) => {
        const type = attr(o, 'typeRef') as CanvasTableType || 'string'
        const values = outputValues(o, type)
        return { name: attr(o, 'name'), type, label: attr(o, 'label'), ...(values && { values }) }
      }),
      rows: kids(table, NS.dmn, 'rule').map((r, n) => ({ id: `r${n + 1}`, cells: kids(r, NS.dmn, 'inputEntry').map(dtext),
        out: kids(r, NS.dmn, 'outputEntry').map(dtext), note: kids(r, NS.dmn, 'description')[0]?.textContent!.trim() ?? '' })),
    }
  }))
}

// Leading comments that are only SPDX lines are the licence header, not a note someone wrote.
function comments(doc: Document, dropped: Set<string>): CanvasLicence | null {
  const licence: RegExpExecArray[] = []
  const lead = new Set<Node>()
  for (const c of all(doc.childNodes) as Node[]) {
    if (c === doc.documentElement) break
    const lines = c.nodeType === 8 ? (c as CharacterData).data.split(/\r?\n/).map((l) => l.trim()).filter(Boolean) : []
    if (lines.length && lines.every((l) => SPDX.test(l))) { lead.add(c); licence.push(...lines.map((l) => SPDX.exec(l)!)) }
  }
  for (const n of walk(doc) as Iterable<Node>) {
    if (n.nodeType === 8 && !lead.has(n)) {
      const chars = [...(n as CharacterData).data.replace(/\s+/g, ' ').trim()]
      dropped.add(`Chú thích: ${chars.slice(0, 80).join('')}${chars.length > 80 ? '…' : ''}`)
    } else if (n.nodeType === 1 && (n as Element).namespaceURI === NS.spec && (n as Element).localName === 'spec') dropped.add('Bản đặc tả nhúng')
  }
  if (!licence.length) return null
  return { id: licence.find((m) => m[1] === 'License-Identifier')?.[2].trim() ?? '', copyright: licence.filter((m) => m[1] === 'FileCopyrightText').map((m) => m[2].trim()) }
}

function useOf(r: UnresolvedRef, lookups: CanvasLookup[], owner: Map<string, string>): CanvasUnresolvedUse[] {
  const at = lookups.findIndex((l) => l.name === r.lookup)
  if (r.at === 'lookup') return [{ node: null, path: `lookups[${at}].view` }]
  if (r.at === 'key') return [{ node: null, path: `lookups[${at}].column` }]
  // The ref names the lookup the variable belongs to, not the lookup keyed by it.
  if (r.at === 'from') {
    return lookups.flatMap((l, i) => (r.kind === 'source' ? l.from.startsWith(`${r.lookup}_`) : l.from === `${r.lookup}_${r.value}`)
      ? [{ node: null, path: `lookups[${i}].from` }] : [])
  }
  if (r.at === 'group') return [{ node: owner.get(r.element!) ?? null, path: 'props.groupFrom' }]
  if (r.at === 'template') return [{ node: null, path: 'document.template' }]
  if (r.at === 'ghi') return [{ node: owner.get(r.element!) ?? r.element!, path: 'props.view' }]
  if (r.at === 'ledger') return [{ node: null, path: `document.ledger.${r.element === 'ledgerAmount' ? 'amount' : 'unit'}` }]
  return [{ node: null, path: `tables[${r.decision}].${r.at === 'input' ? 'inputs' : 'rows'}` }]
}

function unresolvedOf(refs: UnresolvedRef[], lookups: CanvasLookup[], owner: Map<string, string>): CanvasImports | null {
  const list: CanvasUnresolved[] = []
  for (const r of refs) {
    const lookup = r.lookup ?? null
    let u = list.find((x) => x.kind === r.kind && x.value === r.value && x.lookup === lookup)
    if (!u) list.push(u = { id: `u${list.length + 1}`, kind: r.kind as CanvasUnresolvedKind, value: r.value, lookup, uses: [], mappedTo: null })
    for (const use of useOf(r, lookups, owner)) if (!u.uses.some((x) => x.node === use.node && x.path === use.path)) u.uses.push(use)
  }
  return list.length ? { unresolved: list } : null
}

type FlowRec = { id: string; from: string; to: string; name: string; cond: string | null }
type ReadFlowResult = { reasons: string[]; nodes: CanvasNode[]; edges: CanvasEdge[]; notes: CanvasNote[]; owner: Map<string, string> }

// The flow part of the graph: nodes, edges and notes, or the reasons the graph cannot hold them.
function readFlow(
  proc: Element,
  tables: CanvasTable[],
  lookups: CanvasLookup[],
  screeningRule: string | undefined,
  dropped: Set<string>,
  kinds: Record<string, string>,
  passkeys: Set<string>,
): ReadFlowResult {
  const els = kids(proc).filter((e) => e.namespaceURI === NS.bpmn)
  const FLOW_NODE = new Set(['startEvent', 'endEvent', 'userTask', 'serviceTask', 'exclusiveGateway', 'boundaryEvent'])
  const byId = new Map(els.filter((e) => FLOW_NODE.has(e.localName)).map((e) => [attr(e, 'id'), e]))
  const flows: FlowRec[] = els.filter((e) => e.localName === 'sequenceFlow').map((f) => {
    const c = kids(f, NS.bpmn, 'conditionExpression')[0]
    return { id: attr(f, 'id'), from: attr(f, 'sourceRef'), to: attr(f, 'targetRef'), name: attr(f, 'name'), cond: c ? c.textContent!.trim() : null }
  })
  const out = (id: string): FlowRec[] => flows.filter((f) => f.from === id)
  const inc = (id: string): FlowRec[] => flows.filter((f) => f.to === id)
  const is = (el: Element | null | undefined, name: string): boolean => el?.localName === name
  const reasons = new Set<string>()

  for (const f of flows) {
    const src = byId.get(f.from)
    if (!src || !byId.has(f.to) || is(byId.get(f.to), 'boundaryEvent')) reasons.add(`${cap(flowRef(f))} tới phần tử không có`)
    else if (f.cond !== null && !is(src, 'exclusiveGateway')) reasons.add(`${cap(flowRef(f))} có điều kiện nhưng không đi ra từ một bước chia trường hợp`)
    else if (f.cond !== null && !condOf(f.cond)) reasons.add(`${cap(flowRef(f))} có điều kiện chưa đọc được ở đây`)
  }
  for (const [id, el] of byId) {
    const plain = out(id).filter((f) => f.cond === null)
    if (is(el, 'exclusiveGateway')) {
      const def = attr(el, 'default')
      const owned = out(id).some((f) => f.id === def)
      if (def && !owned) reasons.add(`${cap(gatewayRef(el))} có đường mặc định không thuộc về nó`)
      // Flowable takes an unconditioned flow as soon as it reaches it, so next to a default it is not an Otherwise.
      if (plain.filter((f) => f.id !== def).length + (owned ? 1 : 0) > 1) reasons.add(`${cap(gatewayRef(el))} có nhiều đường ra không điều kiện`)
      // Written back it becomes the default, which Flowable takes last: the flows after it would come alive.
      else if (plain.some((f) => f.id !== def && f !== out(id).at(-1))) reasons.add(`${cap(gatewayRef(el))} có đường không điều kiện đứng trước đường có điều kiện`)
    } else if (!is(el, 'boundaryEvent') && plain.length > 1) reasons.add(`${cap(stepRef(el))} có nhiều đường ra không điều kiện`)
    // The writer never writes readable/writable: a field the form hides or locks would come back open.
    if ((byTag(el, NS.flowable, 'formProperty') as Element[]).some((p) => ['readable', 'writable'].some((a) => p.hasAttribute(a) && attr(p, a) !== 'true'))) {
      reasons.add(`${cap(stepRef(el))} có biểu mẫu chưa hiện được ở đây`)
    }
  }

  // Heads: one per block. Parts (folded gateways, hidden dmn tasks, timers) map to their block through owner.
  const nodes = new Map<string, CanvasNode>()
  const owner = new Map<string, string>()
  const ports = new Map<string, string>() // flow id -> port, for flows leaving a folded part or a branch
  const internal = new Set<string>()
  const add = (el: Element, kind: NodeKind, props: Record<string, unknown>, parts: CanvasNodeParts = {}): void => {
    const id = attr(el, 'id')
    nodes.set(id, { id, kind, name: attr(el, 'name'), position: { x: 0, y: 0 }, size: { ...NODE_SIZE }, doc: docOf(el), props, parts, timer: null } as CanvasNode)
    owner.set(id, id)
  }
  const claim = (part: string, id: string): Map<string, string> => owner.set(part, id)
  const first = [...byId.values()].find((e) => is(e, 'startEvent'))
  const start = first ? fieldsOf(first) : []
  const refKey = (t: Element): string => (byTag(t, NS.flowable, 'string') as Element[])[0]?.textContent!.trim() ?? ''
  const refCount = (key: string): number => [...byId.values()].filter((t) => fattr(t, 'type') === 'dmn' && refKey(t) === key).length + (screeningRule === key ? 1 : 0)
  const relabelled: Element[] = []
  const branchTables: CanvasTable[] = []

  // Pass 1: the tasks and their folded gateways.
  for (const [id, el] of byId) {
    if (is(el, 'startEvent')) add(el, 'start', { fields: canvasFields(fieldsOf(el), kinds) })
    else if (is(el, 'endEvent')) add(el, 'end', { outcome: outcomeOf(id) === 'approved' ? 'approved' : 'rejected' })
    else if (is(el, 'userTask')) {
      const fields = fieldsOf(el)
      // Dispatch (spec 2026-12-05 dich-vu-cong-khai, section 3.2): both attributes, on a staff step only; anything else is half-marked.
      const priority = fattr(el, 'priority'), category = fattr(el, 'category')
      const dispatched = priority === UU_TIEN_EXPR && category === HANG_CHO
        && !fattr(el, 'assignee') && Boolean(fattr(el, 'candidateGroups')) && !fields.some((f) => f.id === 'decision')
      if ((priority || category) && !dispatched) reasons.add(`${cap(stepRef(el))} có dấu gọi số không đầy đủ`)
      // The writer gives a requester's step no candidate groups.
      if (fattr(el, 'assignee') && fattr(el, 'candidateGroups')) reasons.add(`${cap(stepRef(el))} chưa có loại khối tương ứng`)
      else if (fattr(el, 'assignee')) {
        if (fields.every((f) => start.some((s) => s.id === f.id && s.type === f.type))) add(el, 'revise', { fields: canvasFields(fields, kinds) })
        else reasons.add(`${cap(stepRef(el))} có biểu mẫu chưa hiện được ở đây`)
      } else if (!fattr(el, 'candidateGroups')) reasons.add(`${cap(stepRef(el))} chưa có loại khối tương ứng`)
      else if (fields.some((f) => f.id === 'decision')) {
        const form = approvalForm(fields)
        if (!form) { reasons.add(`${cap(stepRef(el))} có biểu mẫu chưa hiện được ở đây`); continue }
        if (form.relabelled) relabelled.push(el)
        const props = { ...groupsOf(el), decisions: form.decisions, exceptionNote: form.exceptionNote, confirm: passkeys.has(id) ? 'passkey' : null }
        const [done] = out(id)
        const gw = out(id).length === 1 && done.cond === null ? byId.get(done.to) : null
        const gOut = gw ? out(attr(gw, 'id')) : []
        const want = new Map(gOut.map((f) => [f.id, condOf(f.cond)]))
        const folds = is(gw, 'exclusiveGateway') && inc(attr(gw, 'id')).length === 1 && !attr(gw, 'default') && gOut.length === form.decisions.length
          && [...want.values()].every((c) => c && c.var === 'decision' && c.op === '==' && form.decisions.includes(c.value as CanvasDecision))
          && new Set([...want.values()].map((c) => c!.value)).size === gOut.length
        if (!folds) { add(el, 'approvalTask', props); continue }
        add(el, 'approval', props, { gateway: attr(gw, 'id'), doneFlow: done.id })
        claim(attr(gw, 'id'), id)
        internal.add(done.id)
        for (const [fid, c] of want) ports.set(fid, c!.value as string)
      } else {
        const staff = canvasFields(fields, kinds)
        if (staff.some((f) => f.type === 'file')) reasons.add(`${cap(stepRef(el))} có biểu mẫu chưa hiện được ở đây`)
        else add(el, 'staff', { ...groupsOf(el), fields: staff, ...(dispatched && { dispatch: true as const }) })
      }
    } else if (is(el, 'serviceTask')) {
      const topic = fattr(el, 'topic')
      if (fattr(el, 'type') === 'dmn') add(el, 'rule', { table: refKey(el) })
      else if (topic === 'lookup') add(el, 'lookup', {})
      else if (topic === 'ai-screen') add(el, 'screening', {})
      else if (topic === 'ghi-du-lieu') add(el, 'write', {})
      else if (topic.startsWith('plugin.')) {
        const [to] = out(id)
        const gw = out(id).length === 1 && to.cond === null ? byId.get(to.to) : null
        const gid = attr(gw, 'id')
        const gOut = gw ? out(gid) : []
        const conds = gOut.map((f) => condOf(f.cond))
        const folds = is(gw, 'exclusiveGateway') && inc(gid).length === 1 && !attr(gw, 'default')
          && conds.every((c) => c?.var === `pl_${id}_port` && c.op === '==' && typeof c.value === 'string' && PORT_ID.test(c.value))
          && new Set(conds.map((c) => c?.value)).size === gOut.length
        if (!folds) { reasons.add(`${cap(stepRef(el))} có bước tiện ích chưa đọc được`); continue }
        add(el, 'plugin', {}, { gateway: gid, toFlow: to.id, ports: conds.map((c) => c!.value as string) })
        claim(gid, id)
        internal.add(to.id)
        gOut.forEach((f, i) => ports.set(f.id, conds[i]!.value as string))
      } else if (topic === 'issue-document') {
        const [to] = out(id)
        const gw = out(id).length === 1 && to.cond === null ? byId.get(to.to) : null
        const gid = attr(gw, 'id')
        const def = attr(gw, 'default')
        const gOut = gw ? out(gid) : []
        const issued = gOut.find((f) => f.id !== def)
        const c = condOf(issued?.cond ?? null)
        const folds = is(gw, 'exclusiveGateway') && inc(gid).length === 1 && gOut.length === 2 && gOut.some((f) => f.id === def && f.cond === null)
          && c?.var === 'issued' && c.op === '==' && c.value === true
        if (!folds) { add(el, 'issueTask', {}); continue }
        add(el, 'issue', {}, { gateway: gid, toFlow: to.id })
        claim(gid, id)
        internal.add(to.id)
        ports.set(issued!.id, 'issued')
        ports.set(def, 'failed')
      }
    }
  }

  // Pass 2: the gateways left are branches; one fed only by its own FIRST table folds that table in.
  for (const [id, el] of byId) {
    if (!is(el, 'exclusiveGateway') || owner.has(id)) continue
    const def = attr(el, 'default')
    const gOut = out(id)
    const hidden = hiddenBranch(el, gOut, def)
    if (hidden) {
      const { task, flow, table, rows } = hidden
      nodes.delete(attr(task, 'id'))
      add(el, 'branch', { rows, otherwise: true }, { dmn: { task: attr(task, 'id'), table: table.key, flow: flow.id } })
      if (!nodes.get(id)!.name) nodes.get(id)!.name = attr(task, 'name')
      claim(attr(task, 'id'), id)
      internal.add(flow.id)
      branchTables.push(table)
      for (const f of gOut) ports.set(f.id, f.id === def ? 'otherwise' : condOf(f.cond)!.value as string)
      continue
    }
    const rows: CanvasBranchRow[] = []
    let otherwise = false
    for (const f of gOut) {
      if (f.id === def || f.cond === null) { otherwise = true; ports.set(f.id, 'otherwise'); continue }
      const c = condOf(f.cond)
      if (!c) continue
      const rid = `r${rows.length + 1}`
      rows.push({ id: rid, when: [c], reason: '' })
      ports.set(f.id, rid)
    }
    add(el, 'branch', { rows, otherwise })
  }

  function hiddenBranch(gw: Element, gOut: FlowRec[], def: string): { task: Element; flow: FlowRec; table: CanvasTable; rows: CanvasBranchRow[] } | null {
    const ins = inc(attr(gw, 'id'))
    const task = ins.length === 1 ? byId.get(ins[0].from) : null
    if (!is(task, 'serviceTask') || fattr(task, 'type') !== 'dmn' || ins[0].cond !== null || out(attr(task, 'id')).length !== 1) return null
    const key = refKey(task!)
    const table = tables.find((t) => t.key === key)
    const rows = table && refCount(key) === 1 ? hiddenRows(table, lookups) : null
    if (!rows) return null
    const o = table!.outputs[0]
    const ids = rows.map((r) => r.id)
    const conds = gOut.filter((f) => f.id !== def).map((f) => condOf(f.cond))
    const exact = def && gOut.some((f) => f.id === def && f.cond === null) && conds.length === ids.length
      && conds.every((c) => c?.var === o.name && c.op === '==' && ids.includes(c.value as string)) && new Set(conds.map((c) => c!.value)).size === ids.length
    return exact ? { task, flow: ins[0], table, rows } as { task: Element; flow: FlowRec; table: CanvasTable; rows: CanvasBranchRow[] } : null
  }

  // Timers: only an interrupting timer with one duration and one way out, on a block that may carry one.
  for (const [id, el] of byId) {
    if (!is(el, 'boundaryEvent')) continue
    const defs = kids(el).filter((c) => c.localName !== 'documentation')
    const timer = defs.length === 1 && is(defs[0], 'timerEventDefinition') ? kids(defs[0]) : []
    const on = nodes.get(attr(el, 'attachedToRef'))
    const leave = out(id)
    if (attr(el, 'cancelActivity') !== 'true' || timer.length !== 1 || !is(timer[0], 'timeDuration') || leave.length !== 1 || !TIMER_KINDS.has(on?.kind as string)) {
      reasons.add(`${cap(quoted('sự kiện kèm theo bước', attr(el, 'name')))} không phải hẹn giờ ngắt được hỗ trợ`)
    } else if (on!.timer) reasons.add(`${cap(quoted('bước', on!.name))} có hai hẹn giờ`)
    else {
      on!.timer = { id, duration: timer[0].textContent!.trim(), edge: leave[0].id }
      claim(id, on!.id)
      ports.set(leave[0].id, 'timer')
    }
  }

  const edges: CanvasEdge[] = flows.filter((f) => !internal.has(f.id) && owner.has(f.from) && owner.has(f.to))
    .map((f) => ({ id: f.id, source: owner.get(f.from)!, port: ports.get(f.id) ?? 'out', target: owner.get(f.to)!, label: f.name }))
  const noteIds = new Set(els.filter((e) => e.localName === 'textAnnotation').map((e) => attr(e, 'id')))
  const notes: CanvasNote[] = els.filter((e) => e.localName === 'textAnnotation').map((e) => {
    const id = attr(e, 'id')
    const link = els.find((a) => a.localName === 'association' && ((attr(a, 'sourceRef') === id && owner.has(attr(a, 'targetRef')))
      || (attr(a, 'targetRef') === id && owner.has(attr(a, 'sourceRef')))))
    const other = link && (attr(link, 'sourceRef') === id ? attr(link, 'targetRef') : attr(link, 'sourceRef'))
    return { id, text: kids(e, NS.bpmn, 'text')[0]?.textContent!.trim() ?? '', position: { x: 0, y: 0 }, size: { ...NOTE_SIZE },
      attachedTo: link && !noteIds.has(other!) ? owner.get(other!)! : null, linkId: link && !noteIds.has(other!) ? attr(link, 'id') : null }
  })
  if (reasons.size) return { reasons: [...reasons], nodes: [], edges: [], notes: [], owner: new Map() }
  for (const t of branchTables) t.role = 'branch'
  for (const el of relabelled) dropped.add(`Nhãn biểu mẫu của ${stepRef(el)} được thay bằng nhãn chuẩn`)
  return { reasons: [], nodes: [...nodes.values()], edges, notes, owner }
}

export function packageToGraph(
  { bpmn, dmns }: CanvasReadPackage,
  { sources, templates, plugins: installed }: { sources: CanvasSources; templates: string[]; plugins?: Map<string, PluginManifest> },
): { graph: CanvasGraph; diagram: CanvasDiagram } {
  const doc = parse('BPMN', bpmn)
  const dmnDocs = dmns.map(({ name, xml }) => parse(name, xml))
  const unpin = (node: Node): void => { const t = node.textContent!.trim(); if (PIN.test(t)) node.textContent = t.replace(PIN, '') }
  for (const d of dmnDocs) for (const dec of byTag(d, NS.dmn, 'decision') as Element[]) dec.setAttribute('id', attr(dec, 'id').replace(PIN, ''))
  for (const s of byTag(doc, NS.flowable, 'string') as Element[]) if (attr(s.parentNode as Element | null, 'name') === 'decisionTableReferenceKey') unpin(s)
  for (const d of byTag(doc, NS.bpmn, 'dataObject') as Element[]) if (attr(d, 'id') === 'screeningRule') (byTag(d, NS.flowable, 'value') as Element[]).forEach(unpin)
  const pkg = { bpmn: serializeXml(doc), dmns: dmnDocs.map(serializeXml) }
  const language: string[] = checkLanguage(pkg, sources, templates)

  const dropped = new Set<string>()
  const licence = comments(doc, dropped)
  for (const d of dmnDocs) comments(d, dropped)
  const objects = dataObjects(doc) as Record<string, string>
  const proc = (byTag(doc, NS.bpmn, 'process') as Element[])[0]
  const key = attr(proc, 'id')
  const starters = fattr(proc, 'candidateStarterGroups')
  let lookups: CanvasLookup[] = []
  try { lookups = parseLookups(objects) } catch { /* a language failure already says why */ }
  let writes: (CanvasWriteDecl & { task: string })[] = []
  try { writes = parseWrites(objects) } catch { /* a language failure already says why */ }
  let plugins: (CanvasPluginDecl & { task: string })[] = []
  let pluginBad: string | null = null
  try { plugins = parsePlugins(objects) } catch (e) { pluginBad = (e as Error).message }
  const has = (name: string): boolean => objects[name] !== undefined
  const lines = (name: string): string[] => String(objects[name] ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const list = (name: string): string[] => String(objects[name] ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const tables = readTables(dmnDocs, dmns, key)
  for (const t of tables) if (has('screeningRule') && t.key === objects.screeningRule) t.role = 'reasons'

  let flow = language.length ? { reasons: language, nodes: [], edges: [], notes: [], owner: new Map<string, string>() }
    : readFlow(proc, tables, lookups, objects.screeningRule, dropped, fieldKindsOf(doc), new Set(passkeyStepsOf(doc)))
  const deviceBad = flow.reasons.length ? [] : deviceReasons(objects, doc, flow.nodes)
  if (deviceBad.length) flow = { reasons: deviceBad, nodes: [], edges: [], notes: [], owner: new Map() }
  // Never silently strip a restriction the graph cannot hold on republish.
  if (!flow.reasons.length && !applyReads(doc, flow.nodes)) {
    flow = { reasons: ['Quy trình có quy định riêng về mục mà từng bước được xem và sửa, nên ở đây chỉ xem được.'], nodes: [], edges: [], notes: [], owner: new Map() }
  }
  // A plugin block with no readable declaration cannot be drawn: written back it would run another plugin or none.
  const lost = flow.nodes.filter((n) => n.kind === 'plugin' && !plugins.some((x) => x.task === n.id)).map((n) => n.id)
  if (!flow.reasons.length && (pluginBad || lost.length)) {
    flow = { reasons: [pluginBad ?? 'Có bước tiện ích thiếu khai báo plugin_<mã bước>'], nodes: [], edges: [], notes: [], owner: new Map() }
  }
  for (const n of flow.nodes) if (n.kind === 'plugin') {
    const p = plugins.find((x) => x.task === n.id)!
    n.props = pluginProps(p)
    // An installed plugin of that topic names its ports, and the gateway's stay too: a same-major manifest that dropped a
    // port must not make a deployed process unreadable.
    const m = resolveOperation(installed?.get(`plugin.${p.plugin}.v${p.major}`), p)
    if (m) n.parts.ports = [...new Set([...m.ports.map((x) => x.id), ...n.parts.ports!])]
  }
  for (const n of flow.nodes) if (n.kind === 'write') {
    const w = writes.find((x) => x.task === n.id)
    n.props = w ? writeProps(w) : { view: '', op: 'them', key: { column: '', from: '' }, fields: [] }
  }
  // Named values belong to a value table only (the shape check refuses them elsewhere); the role is known once the flow is read.
  for (const t of tables) if (t.role !== 'value') for (const o of t.outputs) delete o.values
  const hints = fieldHints(objects) as Map<string, string>
  for (const n of flow.nodes) for (const f of (n.props as { fields?: CanvasField[] }).fields ?? []) if (hints.has(f.id)) f.hint = hints.get(f.id)
  const counts = countedFieldsOf(objects), told = toldGroupsOf(objects)
  for (const n of flow.nodes) {
    if (n.kind === 'start' || n.kind === 'revise') for (const f of n.props.fields) if (Object.hasOwn(counts, f.id)) f.count = { ...counts[f.id]! }
    if (n.kind === 'end' && Object.hasOwn(told, n.id)) n.props.tell = [...told[n.id]!]
  }
  // The public-service declarations: one that is present but unreadable, or that points at nothing, keeps the process view-only.
  const note = (r: string): void => { if (!flow.reasons.includes(r)) flow.reasons.push(r) }
  const workspace = workspaceOf(objects)
  if ('giaoDien' in objects && !workspace) note('Cấu hình trang làm việc không hợp lệ')
  // One that names a field or an end that is not there would be lost when written back.
  for (const [id, read, here] of [['countedFields', counts, (x: string) => flow.nodes.some((n) => n.kind === 'start' && n.props.fields.some((f) => f.id === x))],
    ['toldGroups', told, (x: string) => flow.nodes.some((n) => n.kind === 'end' && n.id === x)]] as const)
    if (id in objects && (!Object.keys(read).length || !Object.keys(read).every(here) || JSON.stringify(read) !== JSON.stringify(JSON.parse(objects[id]!)))) note(`Khai báo ${id} không đọc được`)
  const startNode = flow.nodes.find((n): n is StartNode => n.kind === 'start')
  for (const [id, read] of [['congKhai', congKhaiOf], ['hangCho', hangChoOf], ['caNhan', personalOf], ['luuTru', luuTruOf]] as const) {
    const v = read(objects)
    if (id in objects && (v === null || (typeof v === 'object' && !Object.keys(v).length))) note(`Khai báo ${id} không đọc được`)
  }
  for (const [id, p] of Object.entries(personalOf(objects))) {
    const f = startNode?.props.fields.find((x) => x.id === id)
    if (f) f.personal = p
    else note('Khai báo caNhan trỏ tới mục không có')
  }
  const dispatchIds = flow.nodes.filter((n) => n.kind === 'staff' && (n.props as { dispatch?: true }).dispatch).map((n) => n.id).sort()
  if ('hangCho' in objects && JSON.stringify(Object.keys(hangChoOf(objects)).sort()) !== JSON.stringify(dispatchIds)) note('Khai báo hangCho không khớp với các bước gọi số')
  const imports = language.length ? null : unresolvedOf(checkReferences(pkg, sources, templates), lookups, flow.owner)

  const usable = (b: Element | undefined) => b && ['x', 'y', 'width', 'height'].every((a) => attr(b, a).trim() !== '' && Number.isFinite(Number(attr(b, a))))
  const shapes = new Map((byTag(doc, BPMNDI, 'BPMNShape') as Element[]).map((s): [string, Element | undefined] => [attr(s, 'bpmnElement'), (byTag(s, DC, 'Bounds') as Element[])[0]]).filter(([, b]) => usable(b)) as [string, Element][])
  const layout = flow.nodes.length && flow.nodes.every((n) => shapes.has(n.id)) ? 'di' : 'auto'
  const g = sortCanonical({
    format: FORMAT,
    process: { key, keySource: 'imported', name: attr(proc, 'name'), ...processMeta(objects), ...(workspace && { workspace }),
      ...(congKhaiOf(objects) && { congKhai: congKhaiOf(objects)! }), ...(luuTruOf(objects) !== null && { luuTru: luuTruOf(objects)! }),
      starters: starters ? starters.split(',').map((s) => s.trim()).filter(Boolean) : null, licence, doc: docOf(proc) },
    layout,
    viewOnly: flow.reasons.length ? { reasons: flow.reasons } : null,
    lookups,
    tables,
    screening: has('screeningCriteria') ? { criteria: lines('screeningCriteria'), normal: lines('screeningNormal'), fields: list('screeningFields'),
      context: list('screeningContext'), attachment: objects.screeningAttachment === 'true' } : null,
    document: has('documentTemplate') ? { template: objects.documentTemplate,
      ledger: has('ledgerAmount') && has('ledgerUnit') ? { amount: objects.ledgerAmount, unit: objects.ledgerUnit } : null } : null,
    nodes: flow.nodes,
    edges: flow.edges,
    notes: flow.notes,
    imports,
    dropped: [...dropped],
  })
  // Each start field gets back what it means to the knowledge graph; a meaning naming no field is dropped.
  const meanings = parseMeanings(objects.fieldMeanings) as Record<string, string>
  for (const f of g.nodes.find((n) => n.kind === 'start')?.props.fields ?? []) if (meanings[f.id]) f.meaning = meanings[f.id]
  // A folded hidden table is derived from its branch, never trusted as stored (contract, Keys and tables).
  const plan = hiddenPlan(g)
  g.tables = g.tables.map((t) => {
    const n = g.nodes.find((x): x is BranchNode => x.parts.dmn?.table === t.key)
    return n ? hiddenTable(g, n, plan.branches[n.id], sources) : t
  })
  const num = (b: Element, name: string): number => Math.round(Number(attr(b, name)))
  const place = (item: { id: string; position: CanvasPoint; size: CanvasSize }, i: number, y: number, at: CanvasSize): void => {
    const b = layout === 'di' && shapes.get(item.id)
    item.position = b ? { x: num(b, 'x'), y: num(b, 'y') } : { x: 280 * i, y }
    if (b) item.size = { w: num(b, 'width'), h: num(b, 'height') }
    else item.size = { ...at }
  }
  g.nodes.forEach((n, i) => place(n, i, 0, NODE_SIZE))
  g.notes.forEach((n, j) => place(n, j, 160, NOTE_SIZE))
  return { graph: g, diagram: graphJson(flowGraph(doc)) }
}
