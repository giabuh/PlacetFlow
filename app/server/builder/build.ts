// SPDX-License-Identifier: Apache-2.0
// ProcessSpec -> BPMN and DMN (spec §6.3). Pure and deterministic: the upload check compares bytes, so nothing here may
// read the clock, the registry's labels or the order of an object's keys. Only a column's kind comes from `sources`,
// because an edited label (§4.2) must not change the output.
import { camel, canonical } from './spec-normalize.ts'
import { DEVICE_KINDS } from '../workflow/bpmn.ts'
import { cellOf, CODE } from '../canvas/output-values.ts'
import type { DeviceKind } from '../canvas/types.ts'
import type {
  BuildResult,
  DmnDecision,
  DmnFileInput,
  DmnOutputValue,
  DmnTableInput,
  PackageFile,
  ProcessSpec,
  SourceRegistry,
  SpecEnumValue,
} from './types.ts'

type ConditionLike = {
  var: string
  op: string
  value?: string | number | boolean
  ref?: string
}

type FormFieldLike = {
  id: string
  name: string
  type: string
  required?: boolean
  values?: SpecEnumValue[]
}

type DataObjectSpec = {
  description?: string
  department?: string
  managers: string[]
  fields?: Array<{ id: string; type: string }>
  lookups: Array<{ name: string; view: string; column: string; from: string }>
  document?: { template: string | null; ledger?: { amount: string; unit: string } | null } | null
  ai?: { criteria: string[]; normal?: string[]; fields: string[]; context: string[]; attachment?: boolean } | null
}

const REF_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\t': '&#9;', '\n': '&#10;', '\r': '&#13;' }
// The one escaper for text and attributes alike. Tab and line ends are written as references because a parser turns a
// literal one in an attribute into a space.
export const esc = (value: unknown): string => String(value).replace(/[&<>"\t\n\r]/g, (c) => REF_ESCAPES[c])
const cap = (s: string): string => s[0].toUpperCase() + s.slice(1)
const stem = (id: string): string => id.replace(/Review$/, '')
export const DEFAULT_LABELS: Record<string, string> = { duyet: 'Duyệt', 'tu-choi': 'Từ chối', 'bo-sung': 'Yêu cầu bổ sung' }
export const litFlow = (v: unknown): string => (typeof v === 'string' ? `'${v}'` : String(v))
export const litDmn = (v: unknown): string => (typeof v === 'string' ? `"${v}"` : String(v))

export function kindsOf(spec: { fields: Array<{ id: string; type: string }>; lookups: Array<{ name: string; view: string }> }, sources: SourceRegistry): Map<string, string> {
  const kind = new Map([['initiator', 'string']])
  for (const f of spec.fields) kind.set(f.id, f.type === 'long' ? 'number' : 'string')
  for (const l of spec.lookups) {
    kind.set(`${l.name}_found`, 'boolean')
    for (const [c, { kieu }] of Object.entries(sources[l.view].cot)) kind.set(`${l.name}_${c}`, kieu === 'text' ? 'string' : kieu)
  }
  return kind
}

export function withGuards<T extends ConditionLike>(spec: { lookups: Array<{ name: string }> }, when: T[]): ConditionLike[] {
  const names = spec.lookups.map((l) => l.name)
  const lookupOf = (v: string | undefined) => (v ? names.find((n) => v.startsWith(`${n}_`) && v !== `${n}_found`) : undefined)
  const out: ConditionLike[] = []
  const has = (found: string) => when.some((c) => c.var === found) || out.some((c) => c.var === found)
  for (const c of when) {
    for (const v of [c.var, c.ref]) {
      const l = lookupOf(v)
      if (l && !has(`${l}_found`)) out.push({ var: `${l}_found`, op: '==', value: true })
    }
    out.push(c)
  }
  return out
}

export const formXml = (fields: FormFieldLike[]): string => fields.map((f) => {
  const t = f.type === 'file' || f.type === 'date' || DEVICE_KINDS.includes(f.type as DeviceKind) ? 'string' : f.type
  const req = f.required ? ' required="true"' : ''
  if (t !== 'enum') return `        <flowable:formProperty id="${esc(f.id)}" name="${esc(f.name)}" type="${esc(t)}"${req}/>`
  return `        <flowable:formProperty id="${esc(f.id)}" name="${esc(f.name)}" type="enum"${req}>\n${f.values!.map((v) => `          <flowable:value id="${esc(v.id)}" name="${esc(v.name)}"/>`).join('\n')}\n        </flowable:formProperty>`
}).join('\n')

export function labelOf(spec: { fields: Array<{ id: string; name: string }>; lookups: Array<{ name: string }> }, v: string): string {
  const f = spec.fields.find((x) => x.id === v)
  if (f) return f.name
  for (const l of spec.lookups) {
    if (v === `${l.name}_found`) return `Tìm thấy ${l.name}`
    if (v.startsWith(`${l.name}_`)) return v.slice(l.name.length + 1)
  }
  return v
}

const PLACETFLOW_VALUES = 'https://placetflow.local/values'
const decisionXml = (d: DmnDecision, k: number): string => {
  const p = k === 1 ? '' : `d${k}`
  const ins = d.inputs.map((c, i) => `      <input id="${p}i${i + 1}" label="${esc(c.label)}"><inputExpression id="${p}e${i + 1}" typeRef="${esc(c.typeRef)}"><text>${esc(c.text)}</text></inputExpression></input>`)
  const outs = d.outputs.map((o, i) => {
    const head = `      <output id="${p}o${i + 1}"${o.label ? ` label="${esc(o.label)}"` : ''} name="${esc(o.name)}" typeRef="${esc(o.typeRef)}"`
    if (!o.values) return `${head}/>`
    const one = (v: DmnOutputValue) => `<placetflow:value from="${v.from}"${v.from === 'data' ? '' : ` code="${esc(v.code)}"`}${'label' in v ? ` label="${esc(v.label)}"` : ''}${v.field ? ` field="${esc(v.field)}"` : ''}${v.var ? ` var="${esc(v.var)}"` : ''}/>`
    // A data value is dynamic, so a list of the others would wrongly forbid it; an empty list has nothing to list.
    const list = o.values.length && !o.values.some((v) => v.from === 'data') ? `\n        <outputValues><text>${esc(o.values.map((v) => cellOf(v)).join(','))}</text></outputValues>` : ''
    return `${head}>\n        <extensionElements><placetflow:values>${o.values.map(one).join('')}</placetflow:values></extensionElements>${list}\n      </output>`
  })
  const body = d.rows.map((r, n) => {
    const cells = r.cells.map((c, i) => `<inputEntry id="${p}r${n + 1}i${i + 1}"><text>${esc(c)}</text></inputEntry>`).join('')
    const res = r.out.map((o, i) => `<outputEntry id="${p}r${n + 1}o${i + 1}"><text>${esc(o)}</text></outputEntry>`).join('')
    return `      <rule id="${p}r${n + 1}">${r.note ? `<description>${esc(r.note)}</description>` : ''}${cells}${res}</rule>`
  })
  return `  <decision id="${esc(d.decisionId)}" name="${esc(d.name)}">
    <decisionTable id="${esc(d.decisionId)}_bang" hitPolicy="${esc(d.hit)}">
${[...ins, ...outs, ...body].join('\n')}
    </decisionTable>
  </decision>
`
}

// Callers own decision ids: they must not collide with the generated inner ids (i<n>, e<n>, o<n>, r<n>, r<n>i<m>, r<n>o<m>, each optionally prefixed d<k>).
// REUSE-IgnoreStart
export function dmnFile({ id, name, licence = ['SPDX-License-Identifier: Apache-2.0'], decisions }: DmnFileInput): string {
// REUSE-IgnoreEnd
  return `<?xml version="1.0" encoding="UTF-8"?>
${licence.map((l) => `<!-- ${l} -->\n`).join('')}<definitions xmlns="https://www.omg.org/spec/DMN/20191111/MODEL/" id="${esc(id)}" name="${esc(name)}" namespace="https://placetflow.local/dmn"${decisions.some((d) => d.outputs.some((o) => o.values)) ? ` xmlns:placetflow="${PLACETFLOW_VALUES}"` : ''}>
${decisions.map((d, i) => decisionXml(d, i + 1)).join('')}</definitions>
`
}

export const dmnTable = (a: DmnTableInput): string => dmnFile({ id: a.id, name: a.name, decisions: [{ decisionId: a.decisionId, name: a.name, hit: a.hit, inputs: a.inputs, outputs: a.outputs, rows: a.rows }] })

// A spec's rules or routing as a table: lookup guards added, one column per variable in first-use order.
// The values the approval-level table declares: its codes in order of first appearance, a group of an approval step or else
// custom, named after the step that runs for it.
export function routeValues(spec: Pick<ProcessSpec, 'routing' | 'approvals'>): DmnOutputValue[] | undefined {
  const R = spec.routing!
  const groups = new Set((spec.approvals ?? []).flatMap((a) => (Array.isArray(a?.group) ? a.group : [])))
  const codes = [...new Set([...R.cases.map((c) => c.value), R.default])]
  // A code that is neither a group nor a valid custom code leaves the output free text, as before named values existed.
  if (!codes.every((code) => groups.has(code) || CODE.test(code))) return undefined
  return codes.map((code): DmnOutputValue => groups.has(code) ? { from: 'group', code, label: '' }
    : { from: 'custom', code, label: (spec.approvals ?? []).find((a) => a?.onlyIf?.value === code)?.name ?? String(code) })
}

function table({ id, decisionId, name, hit, rows, outputs, spec, kinds }: {
  id: string
  decisionId: string
  name: string
  hit: string
  rows: Array<{ when: ConditionLike[]; [key: string]: unknown }>
  outputs: Array<{ name: string; from: string; values?: DmnOutputValue[] }>
  spec: ProcessSpec
  kinds: Map<string, string>
}): string {
  const guarded = rows.map((r) => ({ ...r, when: withGuards(spec, r.when) }))
  const cols: string[] = []
  for (const r of guarded) for (const c of r.when) if (!cols.includes(c.var)) cols.push(c.var)
  return dmnTable({ id, name, decisionId, hit,
    inputs: cols.map((v) => ({ label: labelOf(spec, v), typeRef: kinds.get(v)!, text: v })),
    outputs: outputs.map((o) => ({ name: o.name, typeRef: 'string', ...(o.values && { values: o.values }) })),
    rows: guarded.map((r) => ({
      cells: cols.map((v) => {
        const c = r.when.find((x) => x.var === v)
        return c ? `${c.op} ${c.ref ?? litDmn(c.value)}` : '-'
      }),
      out: outputs.map((o) => litDmn((r as Record<string, unknown>)[o.from] ?? '')),
    })) })
}

export function dataObjectXml(spec: DataObjectSpec, ruleKey: string | null): string[] {
  const obj = (id: string, value: string) => `    <dataObject id="${esc(id)}" name="${esc(id)}" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${value}</flowable:value></extensionElements>\n    </dataObject>`
  const lines = (arr: string[]) => `\n${arr.map(esc).join('\n')}\n      `
  const o: string[] = []
  // An empty value is left out rather than written: Flowable has never run one here and every reader treats absence as empty.
  if (spec.description) o.push(obj('moTa', esc(spec.description)))
  if (spec.department) o.push(obj('phongBan', esc(spec.department)))
  o.push(obj('quanLyNhom', esc(spec.managers.join(','))))
  spec.lookups.forEach((l, i) => o.push(obj(`lookup_${i + 1}_${l.name}`, esc(`${l.view}:${l.column}=${l.from}`))))
  // A date is a string to the engine; dateFields tells it apart (workflow/bpmn.ts).
  const dates = [...new Set((spec.fields ?? []).filter((f) => f.type === 'date').map((f) => f.id))]
  if (dates.length) o.push(obj('dateFields', esc(JSON.stringify(dates))))
  if (ruleKey) o.push(obj('screeningRule', esc(ruleKey)))
  if (spec.document) {
    o.push(obj('documentTemplate', esc(spec.document.template)))
    if (spec.document.ledger) o.push(obj('ledgerAmount', esc(spec.document.ledger.amount)), obj('ledgerUnit', esc(spec.document.ledger.unit)))
  }
  if (spec.ai) {
    o.push(obj('screeningCriteria', lines(spec.ai.criteria)))
    if (spec.ai.normal?.length) o.push(obj('screeningNormal', lines(spec.ai.normal)))
    if (spec.ai.fields.length) o.push(obj('screeningFields', esc(spec.ai.fields.join(','))))
    if (spec.ai.context.length) o.push(obj('screeningContext', esc(spec.ai.context.join(','))))
    if (spec.ai.attachment) o.push(obj('screeningAttachment', 'true'))
  }
  return o
}

const svc = (id: string, name: string, topic: string): string => `    <serviceTask id="${esc(id)}" name="${esc(name)}" flowable:type="external-worker" flowable:topic="${topic}"/>`
const dmn = (id: string, name: string, key: string): string => `    <serviceTask id="${esc(id)}" name="${esc(name)}" flowable:type="dmn">\n      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>${esc(key)}</flowable:string></flowable:field></extensionElements>\n    </serviceTask>`
const nm = (name: string | undefined): string => (name ? ` name="${esc(name)}"` : '')
const gateway = (id: string, fallback?: string, name?: string): string => `    <exclusiveGateway id="${esc(id)}"${nm(name)}${fallback ? ` default="${esc(fallback)}"` : ''}/>`
const flow = (id: string, from: string, to: string, cond?: string, name?: string): string => (cond
  ? `    <sequenceFlow id="${esc(id)}"${nm(name)} sourceRef="${esc(from)}" targetRef="${esc(to)}"><conditionExpression xsi:type="tFormalExpression">\${${esc(cond)}}</conditionExpression></sequenceFlow>`
  : `    <sequenceFlow id="${esc(id)}"${nm(name)} sourceRef="${esc(from)}" targetRef="${esc(to)}"/>`)

function flowXml(spec: ProcessSpec, ruleKey: string | null, routeKey: string | null): string[] {
  const A = spec.approvals
  const last = A.length - 1
  const entry = (i: number) => (A[i].onlyIf ? `gwEntry${cap(stem(A[i].id))}` : A[i].id)
  const p: string[] = []
  p.push(`    <startEvent id="start">\n      <extensionElements>\n${formXml(spec.fields)}\n      </extensionElements>\n    </startEvent>`)

  // The spine: every step present links to the next one; the flow is named after its target.
  const spine: Array<[string, string, string]> = []
  if (spec.lookups.length) spine.push(['lookup', 'toLookup', svc('lookup', 'Tra dữ liệu', 'lookup')])
  if (ruleKey) spine.push(['rule', 'toRule', dmn('rule', 'Kiểm tra điều kiện', ruleKey)])
  if (routeKey) spine.push(['route', 'toRoute', dmn('route', 'Xác định cấp duyệt', routeKey)])
  // Stays without AI: this step writes ruleOk and aiVerdict, which the review card and bulk approval read.
  spine.push(['screen', 'toScreen', svc('screen', 'Nhận xét trước khi duyệt', 'ai-screen')])
  let from = 'start'
  for (const [id, flowId, xml] of spine) { p.push(flow(flowId, from, id), xml); from = id }
  p.push('    <boundaryEvent id="screenTimeout" attachedToRef="screen" cancelActivity="true">\n      <timerEventDefinition><timeDuration>PT2M</timeDuration></timerEventDefinition>\n    </boundaryEvent>')
  p.push(flow('screenDone', 'screen', entry(0)), flow('screenLate', 'screenTimeout', entry(0)))
  const firstStep = spine[0][0]

  let recheckUsed = false
  // Runs the data and the rule again (never the AI), then `next`. Returns where approving goes, and the steps to write.
  const recheck = (s: string, S: string, withRoute: boolean, next: string, nextFlow: string): { target: string; xml: string[] } => {
    const parts: Array<[string, (id: string) => string]> = []
    if (spec.lookups.length) parts.push(['Lookup', (id) => svc(id, 'Tra lại dữ liệu', 'lookup')])
    if (ruleKey) parts.push(['Rule', (id) => dmn(id, 'Kiểm tra lại điều kiện', ruleKey)])
    if (withRoute) parts.push(['Route', (id) => dmn(id, 'Kiểm tra lại cấp duyệt', routeKey!)])
    if (!parts.length) return { target: next, xml: [] }
    const prefix = recheckUsed ? s : 'recheck'
    recheckUsed = true
    const ids = parts.map(([part]) => `${prefix}${part}`)
    const xml = parts.flatMap(([part, make], i) => (i ? [flow(`recheck${part}${S}`, ids[i - 1], ids[i]), make(ids[i])] : [make(ids[i])]))
    xml.push(flow(nextFlow, ids.at(-1)!, next))
    return { target: ids[0], xml }
  }

  A.forEach((a, i) => {
    const s = stem(a.id)
    const S = cap(s)
    if (a.onlyIf) {
      p.push(gateway(`gwEntry${S}`, `skip${S}`, `Cần ${a.name}?`))
      p.push(flow(`enter${S}`, `gwEntry${S}`, a.id, `${a.onlyIf.var} == ${litFlow(a.onlyIf.value)}`, 'Có'), flow(`skip${S}`, `gwEntry${S}`, entry(i + 1), undefined, 'Không'))
    }
    const decisions = a.decisions.map((d) => `          <flowable:value id="${esc(d)}" name="${esc(DEFAULT_LABELS[d])}"/>`).join('\n')
    const needsException = i === last || Boolean(a.escalateIf)
    const groups = a.groupFrom ? `\${${esc(a.groupFrom)}}` : esc(a.group!.join(','))
    p.push(`    <userTask id="${esc(a.id)}" name="${esc(a.name)}" flowable:candidateGroups="${groups}">\n      <extensionElements>\n        <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">\n${decisions}\n        </flowable:formProperty>\n        <flowable:formProperty id="comment" name="Ý kiến" type="string"/>${needsException ? '\n        <flowable:formProperty id="exceptionNote" name="Lý do duyệt ngoại lệ" type="string"/>' : ''}\n      </extensionElements>\n    </userTask>`)
    p.push(flow(`done${S}`, a.id, `gwDecision${S}`), gateway(`gwDecision${S}`))
    let approved: string, after: string[] = []
    if (i === last) {
      const r = recheck(s, S, false, 'issue', `issueAfter${S}`)
      approved = r.target
      after = r.xml
    } else if (a.escalateIf) {
      const r = recheck(s, S, a.escalateIf.var === 'capDuyet', `gwAfter${S}`, `toAfter${S}`)
      approved = r.target
      after = [...r.xml, gateway(`gwAfter${S}`, `issueAfter${S}`, 'Cần chuyển cấp?'),
        // One flow per level of a listed escalateIf, so each condition stays one comparison (validate.ts COMPARE).
        ...[a.escalateIf.value].flat().map((v, n) => flow(`escalate${S}${n ? `Or${n + 1}` : ''}`, `gwAfter${S}`, entry(i + 1), `${a.escalateIf!.var} == ${litFlow(v)}`, 'Có')),
        flow(`issueAfter${S}`, `gwAfter${S}`, 'issue', undefined, 'Không')]
    } else approved = entry(i + 1)
    p.push(flow(`approved${S}`, `gwDecision${S}`, approved, "decision == 'duyet'", 'Duyệt'))
    p.push(flow(`rejected${S}`, `gwDecision${S}`, 'end-rejected', "decision == 'tu-choi'", 'Từ chối'))
    if (a.decisions.includes('bo-sung')) p.push(flow(`more${S}`, `gwDecision${S}`, 'supplement', "decision == 'bo-sung'", 'Bổ sung'))
    p.push(...after)
  })
  if (A.some((a) => a.decisions.includes('bo-sung'))) {
    p.push(`    <userTask id="supplement" name="${esc(spec.supplementName ?? 'Bổ sung thông tin')}" flowable:assignee="\${initiator}">\n      <extensionElements>\n${formXml(spec.fields)}\n      </extensionElements>\n    </userTask>`)
    p.push(flow('resubmit', 'supplement', firstStep))
  }
  p.push(svc('issue', spec.document!.stepName ?? 'Cấp văn bản', 'issue-document'), flow('toIssued', 'issue', 'gwIssued'), gateway('gwIssued', 'notIssued'))
  p.push(flow('issuedOk', 'gwIssued', 'end-approved', 'issued == true', 'Đã cấp'), flow('notIssued', 'gwIssued', A[last].id, undefined, 'Cấp lỗi'))
  p.push('    <endEvent id="end-approved" name="Đã cấp văn bản"/>', '    <endEvent id="end-rejected" name="Từ chối"/>')
  return p
}

// `sources`: api.nguon_du_lieu rows keyed by view. Returns { bpmn, dmns }, dmns keyed by the file's middle name
// (dieu-kien, cap-duyet). Expects a spec that passed validateSpec; a spec that did not may throw.
export function build(input: ProcessSpec, sources: SourceRegistry): BuildResult {
  const spec = canonical(input)
  const base = camel(spec.key)
  const ruleKey = spec.rules.length ? `${base}_dieuKien` : null
  const routeKey = spec.routing ? `${base}_capDuyet` : null
  const kinds = kindsOf(spec, sources)
  const dmns: Record<string, string> = {}
  if (ruleKey) {
    dmns['dieu-kien'] = table({ id: `${base}Dk`, decisionId: ruleKey, name: `${spec.name}: điều kiện`, hit: 'COLLECT', spec, kinds,
      rows: spec.rules, outputs: [{ name: 'reason', from: 'reason' }] })
  }
  if (routeKey) {
    dmns['cap-duyet'] = table({ id: `${base}Cd`, decisionId: routeKey, name: `${spec.name}: cấp duyệt`, hit: 'FIRST', spec, kinds,
      rows: [...spec.routing!.cases, { when: [], value: spec.routing!.default, reason: '' }],
      outputs: [{ name: 'capDuyet', from: 'value', values: routeValues(spec) }, { name: 'lyDoChuyenCap', from: 'reason' }] })
  }
  const starters = spec.openToAll ? '' : ` flowable:candidateStarterGroups="${esc(spec.starterGroups.join(','))}"`
  const bpmn = `<?xml version="1.0" encoding="UTF-8"?>
<!-- SPDX-License-Identifier: Apache-2.0 -->
<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             xmlns:xsd="http://www.w3.org/2001/XMLSchema"
             xmlns:flowable="http://flowable.org/bpmn"
             xmlns:placetflow="https://placetflow.local/spec"
             targetNamespace="https://placetflow.local/processes">
  <process id="${esc(spec.key)}" name="${esc(spec.name)}" isExecutable="true"${starters}>
    <extensionElements><placetflow:spec>${esc(JSON.stringify(spec))}</placetflow:spec></extensionElements>

${dataObjectXml(spec, ruleKey).join('\n')}

${flowXml(spec, ruleKey, routeKey).join('\n')}
  </process>
</definitions>
`
  return { bpmn, dmns }
}

// The files of a package, named as deployBundled and the upload route expect.
export const packageFiles = (key: string, { bpmn, dmns }: BuildResult): PackageFile[] => [{ name: `${key}.bpmn20.xml`, xml: bpmn },
  ...Object.keys(dmns).sort().map((part) => ({ name: `${key}.${part}.dmn`, xml: dmns[part] }))]
