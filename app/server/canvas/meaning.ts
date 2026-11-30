// SPDX-License-Identifier: Apache-2.0
// The canonical meaning of a BPMN + DMN package: the fields that decide behaviour, none of the layout or formatting.
// Round-trip tests compare meaningOf of the original package with that of the rewritten one.
import { parseXml, byTag, all, NS, DI_NS, dataObjects } from '../workflow/bpmn.ts'

const NODE_KINDS = new Set(['startEvent', 'endEvent', 'userTask', 'serviceTask', 'exclusiveGateway', 'boundaryEvent'])
const PIN = /__[0-9a-f]{32}$/ // deploy.ts pinDecisions suffix
const unpin = (key: string | null): string => String(key).trim().replace(PIN, '')
const children = (node: Node): Element[] => (all(node.childNodes) as Node[]).filter((n): n is Element => n.nodeType === 1)
const child = (node: Node, ns: string, name: string): Element | undefined => children(node).find((c) => c.namespaceURI === ns && c.localName === name)
const attr = (node: Element, name: string, ns?: string): string | null => {
  const has = ns ? node.hasAttributeNS(ns, name) : node.hasAttribute(name)
  return has ? (ns ? node.getAttributeNS(ns, name) : node.getAttribute(name)) : null
}
const docText = (node: Element, ns: string): string => child(node, ns, 'documentation')?.textContent!.trim() ?? ''
const byKey = (a: { id: string | null }, b: { id: string | null }): number => (a.id! < b.id! ? -1 : a.id! > b.id! ? 1 : 0)

// Spaces next to ${, } and operators carry no meaning; any other whitespace run is one space. Quoted literals are
// compared as written: 'a == b' and 'a==b' are different strings.
const squeeze = (t: string): string => t.replace(/\s+/g, ' ').replace(/ ?(\$\{|\}|==|!=|<=|>=|&&|\|\||[<>]) ?/g, '$1')
const condition = (flow: Element): string | null => {
  const c = child(flow, NS.bpmn, 'conditionExpression')
  return c ? c.textContent!.trim().split(/('[^']*'|"[^"]*")/).map((t, i) => (i % 2 ? t : squeeze(t))).join('').trim() : null
}

type Schema = {
  attrs: Record<string, true | string>
  kids: Record<string, string>
  once?: string[]
  text?: boolean
}

// Strictness: meaningOf reads a fixed list of fields and adds none, so it refuses everything else instead of
// skipping it. Each schema below names the attributes (true = any value, a string = exactly that value) and the child
// elements a node may have; a child value is the schema it is checked against, 'skip' leaves its subtree alone.
// Ignored on purpose, because the meaning replaces them with structure or they carry no behaviour: xmlns
// declarations, every attribute of <definitions>, DMN inner ids (id), the id of an <association>, the
// name of a DMN <decision>, the <placetflow:spec> body and the whole bpmndi diagram, XML comments.
const TEXT: Schema = { text: true, attrs: {}, kids: {} }
const BPMN: Record<string, Schema> = {
  process: { attrs: { id: true, name: true, isExecutable: true, 'flowable:candidateStarterGroups': true },
    kids: { documentation: 'doc', extensionElements: 'procExt', dataObject: 'dataObject', sequenceFlow: 'flow', textAnnotation: 'note', association: 'assoc',
      startEvent: 'node', endEvent: 'node', userTask: 'node', serviceTask: 'node', exclusiveGateway: 'node', boundaryEvent: 'node' }, once: ['documentation'] },
  node: { attrs: { id: true, name: true, 'flowable:type': true, 'flowable:topic': true, 'flowable:candidateGroups': true, 'flowable:assignee': true,
    attachedToRef: true, cancelActivity: true, default: true },
  kids: { documentation: 'doc', extensionElements: 'taskExt', timerEventDefinition: 'timer' }, once: ['documentation', 'timerEventDefinition'] },
  doc: TEXT,
  procExt: { attrs: {}, kids: { 'placetflow:spec': 'skip' } },
  taskExt: { attrs: {}, kids: { 'flowable:formProperty': 'formProp', 'flowable:field': 'field' } },
  formProp: { attrs: { id: true, name: true, type: true, required: true }, kids: { 'flowable:value': 'enumValue' } },
  enumValue: { attrs: { id: true, name: true }, kids: {} },
  field: { attrs: { name: true }, kids: { 'flowable:string': 'str' }, once: ['flowable:string'] },
  str: TEXT,
  timer: { attrs: {}, kids: { timeDuration: 'str' }, once: ['timeDuration'] },
  dataObject: { attrs: { id: true, name: true, itemSubjectRef: 'xsd:string' }, kids: { extensionElements: 'dataExt' }, once: ['extensionElements'] },
  dataExt: { attrs: {}, kids: { 'flowable:value': 'str' }, once: ['flowable:value'] },
  flow: { attrs: { id: true, name: true, sourceRef: true, targetRef: true }, kids: { conditionExpression: 'cond' }, once: ['conditionExpression'] },
  cond: { attrs: { 'xsi:type': 'tFormalExpression' }, kids: {}, text: true },
  note: { attrs: { id: true }, kids: { text: 'str' }, once: ['text'] },
  assoc: { attrs: { id: true, sourceRef: true, targetRef: true }, kids: {} },
}
const DMN: Record<string, Schema> = {
  decision: { attrs: { id: true, name: true }, kids: { decisionTable: 'table' }, once: ['decisionTable'] },
  table: { attrs: { id: true, hitPolicy: true }, kids: { input: 'input', output: 'output', rule: 'rule' } },
  input: { attrs: { id: true, label: true }, kids: { inputExpression: 'inExpr' }, once: ['inputExpression'] },
  inExpr: { attrs: { id: true, typeRef: true }, kids: { text: 'str' }, once: ['text'] },
  output: { attrs: { id: true, name: true, typeRef: true, label: true }, kids: { extensionElements: 'ext', outputValues: 'outVals' }, once: ['extensionElements', 'outputValues'] },
  ext: { attrs: {}, kids: { 'dxv:values': 'vals' }, once: ['dxv:values'] },
  vals: { attrs: {}, kids: { 'dxv:value': 'val' } },
  val: { attrs: { from: true, code: true, label: true, field: true, var: true }, kids: {} },
  outVals: { attrs: { id: true }, kids: { text: 'str' }, once: ['text'] },
  rule: { attrs: { id: true }, kids: { description: 'str', inputEntry: 'entry', outputEntry: 'entry' }, once: ['description'] },
  entry: { attrs: { id: true }, kids: { text: 'str' }, once: ['text'] },
  str: TEXT,
}
const refuse = (where: string, what: string): never => { throw new Error(`meaningOf: ${where}: ${what}`) }
const attrKey = (a: Attr): string => (a.namespaceURI === NS.flowable ? `flowable:${a.localName}` : a.namespaceURI === NS.xsi ? `xsi:${a.localName}`
  : a.namespaceURI ? `{${a.namespaceURI}}${a.localName}` : a.name)
const kidKey = (n: Element, own: string): string => (n.namespaceURI === own ? n.localName : n.namespaceURI === NS.flowable ? `flowable:${n.localName}`
  : n.namespaceURI === NS.spec ? `placetflow:${n.localName}` : n.namespaceURI === NS.values ? `dxv:${n.localName}` : `{${n.namespaceURI}}${n.localName}`)

function validate(node: Element, schemas: Record<string, Schema>, name: string, own: string, path: string): void {
  const s = schemas[name]
  const where = `${path} <${node.localName}${node.getAttribute('id') ? ` id="${node.getAttribute('id')}"` : ''}>`
  for (const a of all(node.attributes) as Attr[]) {
    if (a.namespaceURI === NS.xmlns || a.name === 'xmlns') continue
    const k = attrKey(a)
    if (!(k in s.attrs)) refuse(where, `attribute ${k} is not read`)
    if (typeof s.attrs[k] === 'string' && a.value !== s.attrs[k]) refuse(where, `attribute ${k}="${a.value}" is not read (only "${s.attrs[k]}")`)
  }
  const seen = new Set<string>()
  for (const c of all(node.childNodes) as Node[]) {
    if (c.nodeType === 3 || c.nodeType === 4) { if ((c as CharacterData).data.trim() && !s.text) refuse(where, 'text content is not read') }
    if (c.nodeType !== 1) continue
    const k = kidKey(c as Element, own)
    const sub = s.kids[k]
    if (!sub) refuse(where, `child ${k} is not read`)
    if (s.once?.includes(k) && seen.has(k)) refuse(where, `child ${k} appears twice`)
    seen.add(k)
    if (sub !== 'skip') validate(c as Element, schemas, sub, own, where)
  }
}

const sortKeys = (v: unknown): unknown => Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys((v as Record<string, unknown>)[k])])) : v

function element(e: Element) {
  const out = { id: attr(e, 'id'), kind: e.localName, name: attr(e, 'name') ?? '', documentation: docText(e, NS.bpmn),
    type: attr(e, 'type', NS.flowable), topic: attr(e, 'topic', NS.flowable), candidateGroups: attr(e, 'candidateGroups', NS.flowable)?.trim() ?? null,
    assignee: attr(e, 'assignee', NS.flowable), attachedToRef: attr(e, 'attachedToRef'), cancelActivity: attr(e, 'cancelActivity'),
    default: attr(e, 'default'), timeDuration: (byTag(e, NS.bpmn, 'timeDuration') as Element[])[0]?.textContent!.trim() ?? null,
    form: (byTag(e, NS.flowable, 'formProperty') as Element[]).map((p) => ({ id: attr(p, 'id'), name: attr(p, 'name'), type: attr(p, 'type') || 'string',
      required: attr(p, 'required') === 'true', values: (byTag(p, NS.flowable, 'value') as Element[]).map((v) => ({ id: attr(v, 'id'), name: attr(v, 'name') })) })),
    decisionTableReferenceKey: null as string | null }
  for (const f of byTag(e, NS.flowable, 'field') as Element[]) {
    if (f.getAttribute('name') !== 'decisionTableReferenceKey' || out.decisionTableReferenceKey !== null) refuse(`bpmn <${e.localName} id="${out.id}">`, `field "${f.getAttribute('name')}" is not read`)
    out.decisionTableReferenceKey = unpin((byTag(f, NS.flowable, 'string') as Element[])[0]?.textContent ?? '')
  }
  return out
}

function decision(d: Element, where: string) {
  validate(d, DMN, 'decision', NS.dmn, where)
  const t = (byTag(d, NS.dmn, 'decisionTable') as Element[])[0]
  if (!t) refuse(`${where} <decision id="${d.getAttribute('id')}">`, 'has no decisionTable')
  const text = (n: Element): string => child(n, NS.dmn, 'text')?.textContent ?? ''
  return { key: unpin(d.getAttribute('id')), hit: t?.getAttribute('hitPolicy') ?? '',
    inputs: (byTag(t, NS.dmn, 'input') as Element[]).map((i) => { const x = child(i, NS.dmn, 'inputExpression'); return { label: attr(i, 'label') ?? '', typeRef: x?.getAttribute('typeRef') ?? '', text: x ? text(x) : '' } }),
    outputs: (byTag(t, NS.dmn, 'output') as Element[]).map((o) => ({ name: attr(o, 'name') ?? '', typeRef: attr(o, 'typeRef') ?? '', label: attr(o, 'label') ?? '',
      values: (byTag(o, NS.values, 'value') as Element[]).map((v) => Object.fromEntries((all(v.attributes) as Attr[]).map((a) => [a.name, a.value]))), outputValues: child(o, NS.dmn, 'outputValues') ? text(child(o, NS.dmn, 'outputValues')!) : null })),
    rows: (byTag(t, NS.dmn, 'rule') as Element[]).map((r) => ({ cells: children(r).filter((c) => c.localName === 'inputEntry').map(text),
      out: children(r).filter((c) => c.localName === 'outputEntry').map(text), description: child(r, NS.dmn, 'description')?.textContent!.trim() ?? '' })) }
}

type FlowInfo = { el: Element; id: string | null; source: string | null; target: string | null; name: string; condition: string | null }

export function meaningOf({ bpmn, dmns }: { bpmn: string; dmns: string[] }): string {
  const doc = parseXml(bpmn) as Document
  const top = children(doc.documentElement)
  for (const c of top) if (!(c.namespaceURI === NS.bpmn && c.localName === 'process') && !(DI_NS.has(c.namespaceURI!) && c.localName === 'BPMNDiagram')) refuse('bpmn <definitions>', `child ${kidKey(c, NS.bpmn)} is not read`)
  if (top.filter((c) => c.localName === 'process').length !== 1) refuse('bpmn <definitions>', 'must hold exactly one process')
  const proc = (byTag(doc, NS.bpmn, 'process') as Element[])[0]
  validate(proc, BPMN, 'process', NS.bpmn, 'bpmn')
  for (const d of byTag(proc, NS.bpmn, 'dataObject') as Element[]) if (d.getAttribute('name') !== d.getAttribute('id')) refuse(`bpmn <dataObject id="${d.getAttribute('id')}">`, 'name differs from id')
  const kids = children(proc).filter((c) => c.namespaceURI === NS.bpmn)
  const starters = attr(proc, 'candidateStarterGroups', NS.flowable)
  const flows: FlowInfo[] = kids.filter((c) => c.localName === 'sequenceFlow').map((f) => ({ el: f, id: attr(f, 'id'), source: attr(f, 'sourceRef'), target: attr(f, 'targetRef'), name: attr(f, 'name') ?? '', condition: condition(f) }))
  const gateways = kids.filter((c) => c.localName === 'exclusiveGateway').map((g) => attr(g, 'id'))
  const isGatewayCond = (f: FlowInfo): boolean => gateways.includes(f.source) && f.condition !== null
  const pub = ({ id, source, target, name, condition }: FlowInfo) => ({ id, source, target, name, condition })
  const gatewayFlows = Object.fromEntries(gateways.map((g) => [g, flows.filter((f) => f.source === g && isGatewayCond(f)).map(({ id, target, name, condition }) => ({ id, target, name, condition }))]))
  const objects = dataObjects(doc) as Record<string, string>
  if ('screeningRule' in objects) objects.screeningRule = unpin(objects.screeningRule)
  const assoc = kids.filter((c) => c.localName === 'association')
  return JSON.stringify(sortKeys({
    process: { id: attr(proc, 'id'), name: attr(proc, 'name') ?? '', isExecutable: attr(proc, 'isExecutable'),
      candidateStarterGroups: starters === null ? null : starters.split(',').map((s) => s.trim()).filter(Boolean), documentation: docText(proc, NS.bpmn) },
    elements: kids.filter((c) => NODE_KINDS.has(c.localName)).map(element).sort(byKey),
    gatewayFlows,
    flows: flows.filter((f) => !isGatewayCond(f)).map(pub).sort(byKey),
    dataObjects: objects,
    decisions: dmns.flatMap((x, i) => {
      const root = (parseXml(x) as Document).documentElement
      for (const c of children(root)) if (!(c.namespaceURI === NS.dmn && c.localName === 'decision')) refuse(`dmns[${i}] <definitions>`, `child ${kidKey(c, NS.dmn)} is not read`)
      return children(root).map((d) => decision(d, `dmns[${i}]`))
    }).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)),
    textAnnotations: kids.filter((c) => c.localName === 'textAnnotation').map((n) => {
      const id = attr(n, 'id')
      const a = assoc.find((x) => attr(x, 'targetRef') === id || attr(x, 'sourceRef') === id)
      return { id, text: child(n, NS.bpmn, 'text')?.textContent!.trim() ?? '', attachedTo: a ? (attr(a, 'targetRef') === id ? attr(a, 'sourceRef') : attr(a, 'targetRef')) : null }
    }).sort(byKey),
  }))
}
