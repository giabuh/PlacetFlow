// SPDX-License-Identifier: Apache-2.0
// The canonical meaning of a BPMN + DMN package: the fields that decide behaviour, none of the layout or formatting.
// Round-trip tests compare meaningOf of the original package with that of the rewritten one.
import { parseXml, byTag, all, NS, dataObjects } from './definition.js'

const NODE_KINDS = new Set(['startEvent', 'endEvent', 'userTask', 'serviceTask', 'exclusiveGateway', 'boundaryEvent'])
const PIN = /__[0-9a-f]{32}$/ // deploy.js pinDecisions suffix
const unpin = (key) => String(key).trim().replace(PIN, '')
const children = (node) => all(node.childNodes).filter((n) => n.nodeType === 1)
const child = (node, ns, name) => children(node).find((c) => c.namespaceURI === ns && c.localName === name)
const attr = (node, name, ns) => {
  const has = ns ? node.hasAttributeNS(ns, name) : node.hasAttribute(name)
  return has ? (ns ? node.getAttributeNS(ns, name) : node.getAttribute(name)) : null
}
const docText = (node, ns) => child(node, ns, 'documentation')?.textContent.trim() ?? ''
const byKey = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)

// Spaces next to ${, } and operators carry no meaning; any other whitespace run is one space.
const condition = (flow) => {
  const c = child(flow, NS.bpmn, 'conditionExpression')
  return c ? c.textContent.replace(/\s+/g, ' ').trim().replace(/ ?(\$\{|\}|==|!=|<=|>=|&&|\|\||[<>]) ?/g, '$1') : null
}

const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys)
  : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v

function element(e) {
  const out = { id: attr(e, 'id'), kind: e.localName, name: attr(e, 'name') ?? '', documentation: docText(e, NS.bpmn),
    type: attr(e, 'type', NS.flowable), topic: attr(e, 'topic', NS.flowable), candidateGroups: attr(e, 'candidateGroups', NS.flowable)?.trim() ?? null,
    assignee: attr(e, 'assignee', NS.flowable), attachedToRef: attr(e, 'attachedToRef'), cancelActivity: attr(e, 'cancelActivity'),
    default: attr(e, 'default'), timeDuration: byTag(e, NS.bpmn, 'timeDuration')[0]?.textContent.trim() ?? null,
    form: byTag(e, NS.flowable, 'formProperty').map((p) => ({ id: attr(p, 'id'), name: attr(p, 'name'), type: attr(p, 'type') || 'string',
      required: attr(p, 'required') === 'true', values: byTag(p, NS.flowable, 'value').map((v) => ({ id: attr(v, 'id'), name: attr(v, 'name') })) })),
    decisionTableReferenceKey: null }
  for (const f of byTag(e, NS.flowable, 'field')) {
    if (f.getAttribute('name') === 'decisionTableReferenceKey') out.decisionTableReferenceKey = unpin(byTag(f, NS.flowable, 'string')[0]?.textContent ?? '')
  }
  return out
}

function decision(d) {
  const t = byTag(d, NS.dmn, 'decisionTable')[0]
  const text = (n) => child(n, NS.dmn, 'text')?.textContent ?? ''
  return { key: unpin(d.getAttribute('id')), hit: t?.getAttribute('hitPolicy') ?? '',
    inputs: byTag(t, NS.dmn, 'input').map((i) => { const x = child(i, NS.dmn, 'inputExpression'); return { label: attr(i, 'label') ?? '', typeRef: x?.getAttribute('typeRef') ?? '', text: x ? text(x) : '' } }),
    outputs: byTag(t, NS.dmn, 'output').map((o) => ({ name: attr(o, 'name') ?? '', typeRef: attr(o, 'typeRef') ?? '', label: attr(o, 'label') ?? '' })),
    rows: byTag(t, NS.dmn, 'rule').map((r) => ({ cells: children(r).filter((c) => c.localName === 'inputEntry').map(text),
      out: children(r).filter((c) => c.localName === 'outputEntry').map(text), description: child(r, NS.dmn, 'description')?.textContent.trim() ?? '' })) }
}

export function meaningOf({ bpmn, dmns }) {
  const doc = parseXml(bpmn)
  const proc = byTag(doc, NS.bpmn, 'process')[0]
  const kids = children(proc).filter((c) => c.namespaceURI === NS.bpmn)
  const starters = attr(proc, 'candidateStarterGroups', NS.flowable)
  const flows = kids.filter((c) => c.localName === 'sequenceFlow').map((f) => ({ el: f, id: attr(f, 'id'), source: attr(f, 'sourceRef'), target: attr(f, 'targetRef'), name: attr(f, 'name') ?? '', condition: condition(f) }))
  const gateways = kids.filter((c) => c.localName === 'exclusiveGateway').map((g) => attr(g, 'id'))
  const isGatewayCond = (f) => gateways.includes(f.source) && f.condition !== null
  const pub = ({ id, source, target, name, condition }) => ({ id, source, target, name, condition })
  const gatewayFlows = Object.fromEntries(gateways.map((g) => [g, flows.filter((f) => f.source === g && isGatewayCond(f)).map(({ id, target, name, condition }) => ({ id, target, name, condition }))]))
  const objects = dataObjects(doc)
  if ('screeningRule' in objects) objects.screeningRule = unpin(objects.screeningRule)
  const assoc = kids.filter((c) => c.localName === 'association')
  return JSON.stringify(sortKeys({
    process: { id: attr(proc, 'id'), name: attr(proc, 'name') ?? '', isExecutable: attr(proc, 'isExecutable'),
      candidateStarterGroups: starters === null ? null : starters.split(',').map((s) => s.trim()).filter(Boolean), documentation: docText(proc, NS.bpmn) },
    elements: kids.filter((c) => NODE_KINDS.has(c.localName)).map(element).sort(byKey),
    gatewayFlows,
    flows: flows.filter((f) => !isGatewayCond(f)).map(pub).sort(byKey),
    dataObjects: objects,
    decisions: dmns.flatMap((x) => byTag(parseXml(x), NS.dmn, 'decision').map(decision)).sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)),
    textAnnotations: kids.filter((c) => c.localName === 'textAnnotation').map((n) => {
      const id = attr(n, 'id')
      const a = assoc.find((x) => attr(x, 'targetRef') === id || attr(x, 'sourceRef') === id)
      return { id, text: child(n, NS.bpmn, 'text')?.textContent.trim() ?? '', attachedTo: a ? (attr(a, 'targetRef') === id ? attr(a, 'sourceRef') : attr(a, 'targetRef')) : null }
    }).sort(byKey),
  }))
}
