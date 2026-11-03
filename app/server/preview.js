// SPDX-License-Identifier: Apache-2.0
// Reads an uploaded BPMN/DMN package into what a person decides on before deploying it: plain words, no ids where a
// label exists. Pure and read-only; call it only after the package validated.
import { parseXml, byTag, NS, dataObjects, processMeta, startForm, parseLookups, screeningConfig } from './definition.js'
import { templateLabel } from './templates.js'
import { shownValue } from './forms.js'
import { DEFAULT_TERMS, t, T } from './terms.js'

const OPS = { '==': 'bằng', '!=': 'khác', '<': 'nhỏ hơn', '>': 'lớn hơn', '<=': 'nhỏ hơn hoặc bằng', '>=': 'lớn hơn hoặc bằng' }
const OUTPUT_LABELS = { capDuyet: 'Cấp duyệt', lyDoChuyenCap: 'Lý do chuyển cấp' }
const EXPRESSION = /^\$\{\s*([A-Za-z_]\w*)\s*(==|!=|<=|>=|<|>)\s*(.+?)\s*\}$/s

export function durationText(iso) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(iso).trim())
  if (!m) return String(iso)
  return [[m[1], 'ngày'], [m[2], 'giờ'], [m[3], 'phút'], [m[4], 'giây']].filter(([n]) => n).map(([n, w]) => `${n} ${w}`).join(' ')
}

const sourceText = (l) => l.source.label
// "<lookup>_<column>" -> its lookup and column, or null.
function lookupRef(vocab, ident) {
  for (const [name, l] of vocab.lookups) {
    const col = ident.startsWith(`${name}_`) ? ident.slice(name.length + 1) : null
    if (col && col !== 'found') return { l, text: `${l.columns.get(col) ?? col} (${sourceText(l)})` }
  }
  return null
}
// What a variable name stands for, in words.
export const identLabel = (vocab, ident) => (ident === 'initiator' ? t(vocab.terms, 'nguoiGui') : vocab.fields.get(ident)?.name
  ?? lookupRef(vocab, ident)?.text ?? vocab.outputs.get(ident) ?? ident)

const literalOf = (raw) => {
  const q = /^'(.*)'$|^"(.*)"$/s.exec(raw)
  if (q) return q[1] ?? q[2]
  if (raw === 'true' || raw === 'false') return raw === 'true'
  return raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : raw
}

export function conditionText(expression, vocab) {
  const m = EXPRESSION.exec(String(expression).trim())
  if (!m) return String(expression).trim()
  const [, ident, op, raw] = m
  const value = literalOf(raw)
  const found = /^(\w+)_found$/.exec(ident)
  const lookup = found && vocab.lookups.get(found[1])
  if (lookup && typeof value === 'boolean' && (op === '==' || op === '!=')) {
    return `${value === (op === '==') ? 'Tìm thấy' : 'Không tìm thấy'} trong ${sourceText(lookup)}`
  }
  if (ident === 'decision' && (op === '==' || op === '!=')) {
    const name = vocab.decisions.get(String(value)) ?? value
    return `${T(vocab.terms, 'nguoiDuyet')} ${op === '==' ? 'chọn' : 'không chọn'} ${name}`
  }
  const field = vocab.fields.get(ident)
  let shown = value
  if (field) shown = shownValue(field, value)
  else if (typeof value === 'number') shown = shownValue({ type: 'long' }, value)
  else if (typeof value === 'boolean') shown = value ? 'Có' : 'Không'
  return `${identLabel(vocab, ident)} ${OPS[op]} ${shown}`
}

const formFields = (doc) => {
  const wanted = new Map(startForm(doc).map((f) => [f.id, f]))
  const seen = new Set()
  const props = byTag(doc, NS.flowable, 'formProperty').filter((p) => p.parentNode?.parentNode?.localName === 'startEvent'
    && wanted.has(p.getAttribute('id')) && !seen.has(p.getAttribute('id')) && seen.add(p.getAttribute('id')))
  return props.map((p) => {
    const f = wanted.get(p.getAttribute('id'))
    return { id: f.id, name: p.getAttribute('name') || f.id, type: f.type, required: f.required,
      enumValues: byTag(p, NS.flowable, 'value').map((v) => ({ id: v.getAttribute('id'), name: v.getAttribute('name') || v.getAttribute('id') })) }
  })
}

// Everything a label or a condition needs; Task 2 builds the rule and approval steps from the same object.
export function buildVocab(doc, dmnDocs, { sources = {}, terms = DEFAULT_TERMS } = {}) {
  const fieldList = formFields(doc)
  const vocab = { terms, fields: new Map(fieldList.map((f) => [f.id, f])), lookups: new Map(), decisions: new Map(), outputs: new Map() }
  const lookups = parseLookups(dataObjects(doc)).map((l) => {
    const s = sources[l.view]
    const entry = { source: { view: l.view, label: s?.nhan || l.view, department: s?.phong_ban || '' },
      columns: new Map(Object.entries(s?.cot ?? {}).map(([c, v]) => [c, v.nhan || c])) }
    const column = entry.columns.get(l.column) ?? l.column
    const from = identLabel(vocab, l.from)
    vocab.lookups.set(l.name, entry)
    return { name: l.name, source: entry.source, column, from }
  })
  for (const task of byTag(doc, NS.bpmn, 'userTask')) {
    for (const p of byTag(task, NS.flowable, 'formProperty').filter((x) => x.getAttribute('id') === 'decision')) {
      for (const v of byTag(p, NS.flowable, 'value')) vocab.decisions.set(v.getAttribute('id'), v.getAttribute('name') || v.getAttribute('id'))
    }
  }
  for (const d of dmnDocs) {
    for (const o of byTag(d, NS.dmn, 'output')) {
      const name = o.getAttribute('name')
      vocab.outputs.set(name, OUTPUT_LABELS[name] ?? (o.getAttribute('label') || name))
    }
  }
  return { vocab, fieldList, lookups }
}

export function previewPackage({ bpmn, dmns = [] }, { sources = {}, roles = [], templates, terms = DEFAULT_TERMS } = {}) {
  const doc = parseXml(bpmn)
  const objects = dataObjects(doc)
  const process = byTag(doc, NS.bpmn, 'process')[0]
  const key = process.getAttribute('id')
  const name = process.getAttribute('name') || key
  const { vocab, fieldList, lookups } = buildVocab(doc, dmns.map(parseXml), { sources, terms })
  const role = (code) => ({ code, label: roles.find((r) => r.ma === code)?.ten || code })
  const meta = processMeta(objects)
  const ai = screeningConfig(objects)
  const template = objects.documentTemplate || 'phieu-xac-nhan-chung'
  const fieldName = (id) => vocab.fields.get(id)?.name ?? id
  const contextLabel = (c) => vocab.lookups.get(c)?.source.label ?? sources[c]?.nhan ?? c
  return { key, name, steps: {
    info: { name, key, description: meta.description, department: meta.department,
      starters: String(process.getAttribute('flowable:candidateStarterGroups') ?? '').split(',').map((g) => g.trim()).filter(Boolean).map(role),
      managers: meta.managers.map(role) },
    fields: fieldList.map((f) => ({ id: f.id, label: f.name, kind: f.type, options: f.enumValues.map((e) => ({ id: e.id, label: e.name })), required: f.required })),
    lookups,
    rules: [], approvals: [], timers: [],
    ai: ai && { criteria: ai.criteria, normal: ai.normal, fields: ai.fields.map(fieldName), context: ai.context.map(contextLabel), attachment: ai.attachment },
    document: { template: { code: template, label: templateLabel(template) ?? template },
      ledger: objects.ledgerAmount ? { amount: fieldName(objects.ledgerAmount), unit: identLabel(vocab, objects.ledgerUnit) } : null },
  } }
}
