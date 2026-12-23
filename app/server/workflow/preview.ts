// SPDX-License-Identifier: Apache-2.0
// Reads an uploaded BPMN/DMN package into what a person decides on before deploying it: plain words, no ids where a
// label exists. Pure and read-only; call it only after the package validated.
import { flowGraph } from './progress.ts'
import { parseXml, byTag, NS, dataObjects, fieldKindsOf, processMeta, startForm, parseLookups, screeningConfig } from './bpmn.ts'
import { templateLabel } from './templates.ts'
import { shownValue } from './forms.ts'
import { DEFAULT_TERMS, t, T } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import type { FlowNode, FormEnumValue, PreviewApproval, PreviewApprovalWho, PreviewLookup, PreviewPackageResult, PreviewRole, PreviewRule, RoleRow, SourceRegistry } from './types.ts'

const OPS: Record<string, string> = { '==': 'bằng', '!=': 'khác', '<': 'nhỏ hơn', '>': 'lớn hơn', '<=': 'nhỏ hơn hoặc bằng', '>=': 'lớn hơn hoặc bằng' }
const OUTPUT_LABELS: Record<string, string> = { capDuyet: 'Cấp duyệt', lyDoChuyenCap: 'Lý do chuyển cấp' }
const EXPRESSION = /^\$\{\s*([A-Za-z_]\w*)\s*(==|!=|<=|>=|<|>)\s*(.+?)\s*\}$/s

type PreviewField = { id: string; name: string; type: string; required: boolean; enumValues: Array<{ id: string; name: string }> }
type VocabField = { name: string; type: string; enumValues?: Array<{ id: string; name?: string }> }
type VocabLookup = { source: { view: string; label: string; department: string }; columns: Map<string, string> }
export type PreviewVocab = {
  terms: Partial<Terms>
  fields: Map<string, VocabField>
  lookups: Map<string, VocabLookup>
  decisions: Map<string, string>
  outputs: Map<string, string>
}

export function durationText(iso: unknown): string {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(iso).trim())
  if (!m) return String(iso)
  return [[m[1], 'ngày'], [m[2], 'giờ'], [m[3], 'phút'], [m[4], 'giây']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' ')
}

// "<lookup>_<column>" -> its lookup and column, or null.
function lookupRef(vocab: PreviewVocab, ident: string): { l: VocabLookup; column: string; text: string } | null {
  for (const [name, l] of vocab.lookups) {
    const col = ident.startsWith(`${name}_`) ? ident.slice(name.length + 1) : null
    if (col && col !== 'found') return { l, column: l.columns.get(col) ?? col, text: `${l.columns.get(col) ?? col} (${l.source.label})` }
  }
  return null
}
// What a variable name stands for, in words.
const identLabel = (vocab: PreviewVocab, ident: string): string => (ident === 'initiator' ? t(vocab.terms, 'nguoiGui') : vocab.fields.get(ident)?.name
  ?? lookupRef(vocab, ident)?.text ?? vocab.outputs.get(ident) ?? ident)

const literalOf = (raw: string): string | number | boolean => {
  const q = /^'(.*)'$|^"(.*)"$/s.exec(raw)
  if (q) return q[1] ?? q[2]
  if (raw === 'true' || raw === 'false') return raw === 'true'
  return raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw
}

export function conditionText(expression: unknown, vocab: PreviewVocab): string {
  const m = EXPRESSION.exec(String(expression).trim())
  if (!m) return String(expression).trim()
  const [, ident, op, raw] = m
  const value = literalOf(raw)
  const found = /^(\w+)_found$/.exec(ident)
  const lookup = found && vocab.lookups.get(found[1])
  if (lookup && typeof value === 'boolean' && (op === '==' || op === '!=')) {
    return `${value === (op === '==') ? 'Tìm thấy' : 'Không tìm thấy'} trong ${lookup.source.label}`
  }
  if (ident === 'decision' && (op === '==' || op === '!=')) {
    const name = vocab.decisions.get(String(value)) ?? value
    return `${T(vocab.terms, 'nguoiDuyet')} ${op === '==' ? 'chọn' : 'không chọn'} ${name}`
  }
  const field = vocab.fields.get(ident)
  let shown: unknown = value
  if (field) shown = shownValue(field, value)
  else if (typeof value === 'number') shown = shownValue({ type: 'long' }, value)
  else if (typeof value === 'boolean') shown = value ? 'Có' : 'Không'
  return `${identLabel(vocab, ident)} ${OPS[op]} ${shown}`
}

const PICKS: Record<string, string> = { FIRST: 'dòng đầu tiên khớp', COLLECT: 'mọi dòng khớp' }
const text = (el: Element, tag: string): string[] => byTag(el, NS.dmn, tag).map((e) => e.textContent!.trim())

function ruleSteps(dmnDocs: readonly Document[], vocab: PreviewVocab, conditionKey: string | undefined): PreviewRule[] {
  const inputLabel = (ident: string): string => {
    const lookup = /^(\w+)_found$/.exec(ident)?.[1]
    return vocab.lookups.has(lookup!) ? vocab.lookups.get(lookup!)!.source.label : identLabel(vocab, ident)
  }
  const cell = (raw: string, ident: string): string => {
    if (raw === '-') return 'bất kỳ'
    const [, op = '==', rest] = /^(==|!=|<=|>=|<|>)?\s*(.*)$/s.exec(raw)!
    const value = literalOf(rest)
    if (/_found$/.test(ident) && typeof value === 'boolean') return value === (op === '==') ? 'tìm thấy' : 'không tìm thấy'
    const quoted = /^['"]/.test(rest)
    const named = !quoted && typeof value === 'string' && /^[A-Za-z_]\w*$/.test(value)
    const field = vocab.fields.get(ident)
    const shown = named ? identLabel(vocab, value) : field ? shownValue(field, value)
      : typeof value === 'number' ? shownValue({ type: 'long' }, value) : typeof value === 'boolean' ? (value ? 'Có' : 'Không') : value
    return `${OPS[op]} ${shown}`
  }
  return dmnDocs.flatMap((d) => byTag(d, NS.dmn, 'decision').map((decision) => {
    const key = decision.getAttribute('id') as string
    const table = byTag(decision, NS.dmn, 'decisionTable')[0]
    const idents = byTag(table, NS.dmn, 'inputExpression').map((e) => text(e, 'text')[0])
    const outputEls = byTag(table, NS.dmn, 'output')
    const outputs = outputEls.map((o) => o.getAttribute('name') as string)
    // An output with named values (placetflow:value code -> label) shows its cells by name, never the code.
    const names = outputEls.map((o) => new Map(byTag(o, NS.values, 'value').filter((v) => v.getAttribute('from') !== 'group' && v.getAttribute('code') && v.getAttribute('label')).map((v) => [v.getAttribute('code') as string, v.getAttribute('label') as string])))
    return { key, name: decision.getAttribute('name') || key,
      purpose: key === conditionKey ? 'condition' : outputs.includes('capDuyet') ? 'approval-level' : 'other',
      picks: PICKS[table.getAttribute('hitPolicy') as string] ?? 'đúng một dòng khớp',
      inputs: idents.map(inputLabel), outputs: outputs.map((o) => vocab.outputs.get(o) ?? o),
      rows: byTag(table, NS.dmn, 'rule').map((r) => ({
        when: text(r, 'inputEntry').map((c, i) => cell(c, idents[i])),
        then: text(r, 'outputEntry').map((c, i) => { const v = literalOf(c)
          if (names[i]?.has(String(v))) return names[i].get(String(v))!
          return typeof v === 'number' ? shownValue({ type: 'long' }, v) as string : typeof v === 'boolean' ? (v ? 'Có' : 'Không') : String(v) }) })) }
  }))
}

const elementsById = (doc: Document): Map<string | null, Element> => new Map(byTag(doc, NS.bpmn, '*').map((e) => [e.getAttribute('id'), e]))

function approvalSteps(doc: Document, vocab: PreviewVocab, role: (code: string) => PreviewRole): PreviewApproval[] {
  const { start, nodes, next } = flowGraph(doc)
  const order: string[] = []
  for (let queue = [start], seen = new Set(queue); queue.length;) {
    const id = queue.shift()!
    order.push(id)
    for (const n of next.get(id) ?? []) if (!seen.has(n)) { seen.add(n); queue.push(n) }
  }
  const el = new Map(byTag(doc, NS.bpmn, 'userTask').map((e) => [e.getAttribute('id') as string, e]))
  const byId = elementsById(doc)
  const flows = byTag(doc, NS.bpmn, 'sequenceFlow')
  const when = (id: string): string[] => [...new Set(flows.filter((f) => f.getAttribute('targetRef') === id).flatMap((f) => {
    const node = (id: string | null | undefined) => byId.get(id as string | null)
    const source = node(f.getAttribute('sourceRef'))
    if (source?.localName.endsWith('Gateway') && source.getAttribute('default') === f.getAttribute('id')) {
      const feeder = node(flows.find((x) => x.getAttribute('targetRef') === source.getAttribute('id'))?.getAttribute('sourceRef'))
      const after = feeder?.getAttribute('name') || feeder?.getAttribute('id')
      return [after ? `các trường hợp còn lại sau bước ${after}` : 'các trường hợp còn lại']
    }
    const c = byTag(f, NS.bpmn, 'conditionExpression')[0]
    return c ? [conditionText(c.textContent, vocab)] : []
  }))]
  const who = (task: Element, node: FlowNode): PreviewApprovalWho => {
    const g = task.getAttributeNS(NS.flowable, 'candidateGroups') ?? ''
    const ref = /^\$\{\s*(\w+)\s*\}$/.exec(g)
    const lookup = ref && lookupRef(vocab, ref[1])
    if (lookup) return { column: lookup.column, source: lookup.l.source.label }
    return node.supplement || !g ? null : { groups: g.split(',').map((x) => role(x.trim()).label) }
  }
  const ids = [...order, ...el.keys()].filter((id, i, a) => el.has(id) && a.indexOf(id) === i)
  return ids.map((id) => {
    const task = el.get(id)!; const node = nodes.get(id)!
    return { id, name: node.name || id, kind: node.supplement ? 'supplement' : 'review', who: who(task, node),
      decisions: byTag(task, NS.flowable, 'formProperty').filter((p) => p.getAttribute('id') === 'decision')
        .flatMap((p) => byTag(p, NS.flowable, 'value').map((v) => v.getAttribute('name') || v.getAttribute('id') as string)),
      when: when(id) }
  })
}

const timerSteps = (doc: Document): string[] => {
  const byId = elementsById(doc)
  return byTag(doc, NS.bpmn, 'boundaryEvent').flatMap((b) => {
  const d = byTag(b, NS.bpmn, 'timeDuration')[0]
  const target = byId.get(b.getAttribute('attachedToRef'))
  return d ? [`Bước ${target?.getAttribute('name') || b.getAttribute('attachedToRef')} chưa xong sau ${durationText(d.textContent!.trim())} thì đi tiếp`] : []
  })
}

const formFields = (doc: Document): PreviewField[] => {
  const kinds = fieldKindsOf(doc)
  const wanted = new Map(startForm(doc).map((f) => [f.id, f]))
  const seen = new Set<string>()
  const props = byTag(doc, NS.flowable, 'formProperty').filter((p) => (p.parentNode?.parentNode as Element | null | undefined)?.localName === 'startEvent'
    && wanted.has(p.getAttribute('id')!) && !seen.has(p.getAttribute('id')!) && seen.add(p.getAttribute('id')!))
  return props.map((p) => {
    const f = wanted.get(p.getAttribute('id')!)!
    return { id: f.id, name: p.getAttribute('name') || f.id, type: kinds[f.id] === 'date' ? 'date' : f.type, required: f.required,
      enumValues: byTag(p, NS.flowable, 'value').map((v) => ({ id: v.getAttribute('id') as string, name: v.getAttribute('name') || v.getAttribute('id') as string })) }
  })
}

// Everything a label or a condition needs; the rule and approval steps are built from the same object.
function buildVocab(doc: Document, dmnDocs: readonly Document[], { sources = {}, terms = DEFAULT_TERMS }: { sources?: SourceRegistry; terms?: Partial<Terms> } = {}): { vocab: PreviewVocab; fieldList: PreviewField[]; lookups: PreviewLookup[] } {
  const fieldList = formFields(doc)
  const vocab: PreviewVocab = { terms, fields: new Map(fieldList.map((f) => [f.id, f])), lookups: new Map(), decisions: new Map(), outputs: new Map() }
  const lookups = parseLookups(dataObjects(doc)).map((l) => {
    const s = sources[l.view]
    const entry: VocabLookup = { source: { view: l.view, label: s?.nhan || l.view, department: s?.phong_ban || '' },
      columns: new Map(Object.entries(s?.cot ?? {}).map(([c, v]) => [c, v.nhan || c])) }
    const column = entry.columns.get(l.column) ?? l.column
    const from = identLabel(vocab, l.from)
    vocab.lookups.set(l.name, entry)
    return { name: l.name, source: entry.source, column, from }
  })
  for (const task of byTag(doc, NS.bpmn, 'userTask')) {
    for (const p of byTag(task, NS.flowable, 'formProperty').filter((x) => x.getAttribute('id') === 'decision')) {
      for (const v of byTag(p, NS.flowable, 'value')) vocab.decisions.set(v.getAttribute('id') as string, v.getAttribute('name') || v.getAttribute('id') as string)
    }
  }
  for (const d of dmnDocs) {
    for (const o of byTag(d, NS.dmn, 'output')) {
      const name = o.getAttribute('name') as string
      vocab.outputs.set(name, OUTPUT_LABELS[name] ?? (o.getAttribute('label') || name))
    }
  }
  return { vocab, fieldList, lookups }
}

export function previewPackage({ bpmn, dmns = [] }: { bpmn: string; dmns?: string[] }, { sources = {}, roles = [], terms = DEFAULT_TERMS }: { sources?: SourceRegistry; roles?: readonly RoleRow[]; terms?: Partial<Terms>; templates?: readonly string[] } = {}): PreviewPackageResult {
  const doc = parseXml(bpmn)
  const objects = dataObjects(doc)
  const process = byTag(doc, NS.bpmn, 'process')[0]
  const key = process.getAttribute('id') as string
  const name = process.getAttribute('name') || key
  const dmnDocs = dmns.map(parseXml)
  const { vocab, fieldList, lookups } = buildVocab(doc, dmnDocs, { sources, terms })
  const role = (code: string): PreviewRole => ({ code, label: roles.find((r) => r.ma === code)?.ten || code })
  const meta = processMeta(objects)
  const ai = screeningConfig(objects)
  const template = objects.documentTemplate || 'phieu-xac-nhan-chung'
  const fieldName = (id: string): string => vocab.fields.get(id)?.name ?? id
  const contextLabel = (c: string): string => vocab.lookups.get(c)?.source.label ?? sources[c]?.nhan ?? c
  return { key, name, steps: {
    info: { name, key, description: meta.description, department: meta.department,
      starters: String(process.getAttributeNS(NS.flowable, 'candidateStarterGroups') ?? '').split(',').map((g) => g.trim()).filter(Boolean).map(role),
      managers: meta.managers.map(role) },
    fields: fieldList.map((f) => ({ id: f.id, label: f.name, kind: f.type, options: f.enumValues.map((e) => ({ id: e.id, label: e.name })), required: f.required })),
    lookups,
    rules: ruleSteps(dmnDocs, vocab, objects.screeningRule), approvals: approvalSteps(doc, vocab, role), timers: timerSteps(doc),
    ai: ai && { criteria: ai.criteria, normal: ai.normal, fields: ai.fields.map(fieldName), context: ai.context.map(contextLabel), attachment: ai.attachment },
    document: { template: { code: template, label: templateLabel(template) ?? template },
      ledger: objects.ledgerAmount ? { amount: identLabel(vocab, objects.ledgerAmount), unit: identLabel(vocab, objects.ledgerUnit) } : null },
  } }
}
