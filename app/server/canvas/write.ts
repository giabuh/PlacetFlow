// SPDX-License-Identifier: Apache-2.0
// graphToPackage: a canvas graph written as BPMN (with DI) and DMN files. Pure and byte-stable: the same graph always
// writes the same bytes, and each element is written with the strings builder/build.ts writes for it.
import { prepareGraph, portsOf, entryOf, exitOf, writeDecl, pluginDecl, isReading, ownWrites, DECISION_ORDER } from './model.ts'
import { esc, litFlow, formXml, dataObjectXml, dmnFile, DEFAULT_LABELS } from '../builder/build.ts'
import { DEVICE_KINDS } from '../workflow/bpmn.ts'
import { HANG_CHO, UU_TIEN_EXPR, canonCongKhai, canonPersonal } from '../workflow/cong-khai.ts'
import { groupsNamedBy } from './output-values.ts'
import { formatMeanings, meaningIndex, meaningObjectXml } from '../workflow/meanings.ts'
import type {
  ApprovalNode,
  ApprovalTaskNode,
  CanvasEdge,
  CanvasField,
  CanvasGraph,
  CanvasNode,
  CanvasPackage,
  CanvasSources,
  CanvasTable,
  DeviceKind,
  PluginNode,
  StaffNode,
  StartNode,
  WriteNode,
} from './types.ts'

type FlowTuple = [string, string, string, (string | undefined)?, string?]
type Box = { x: number; y: number; w: number; h: number }

const codec = (reason: string): never => { throw new Error(`codec: ${reason}`) }
const TOPIC: Record<string, string> = { lookup: 'lookup', screening: 'ai-screen', issue: 'issue-document', issueTask: 'issue-document', write: 'ghi-du-lieu' }

// builder/build.ts keeps these private; they are copied here byte for byte.
const nm = (name?: string): string => (name ? ` name="${esc(name)}"` : '')
const gatewayAttrs = (id: string, fallback?: string, name?: string): string => ` id="${esc(id)}"${nm(name)}${fallback ? ` default="${esc(fallback)}"` : ''}`
const gateway = (id: string, fallback?: string, name?: string): string => `    <exclusiveGateway${gatewayAttrs(id, fallback, name)}/>`
const flow = (id: string, from: string, to: string, cond?: string, name?: string): string => (cond
  ? `    <sequenceFlow id="${esc(id)}"${nm(name)} sourceRef="${esc(from)}" targetRef="${esc(to)}"><conditionExpression xsi:type="tFormalExpression">\${${esc(cond)}}</conditionExpression></sequenceFlow>`
  : `    <sequenceFlow id="${esc(id)}"${nm(name)} sourceRef="${esc(from)}" targetRef="${esc(to)}"/>`)
const extensions = (body: string): string[] => ['      <extensionElements>', body, '      </extensionElements>']
const dmnRef = (key: string): string => `      <extensionElements><flowable:field name="decisionTableReferenceKey"><flowable:string>${esc(key)}</flowable:string></flowable:field></extensionElements>`

// A process child; a non-empty doc is its first child, and an element with no children closes itself.
const element = (tag: string, attrs: string, doc: string, body: string[] = []): string => {
  const kids = [...(doc ? [`      <documentation>${esc(doc)}</documentation>`] : []), ...body]
  return kids.length ? `    <${tag}${attrs}>\n${kids.join('\n')}\n    </${tag}>` : `    <${tag}${attrs}/>`
}
const head = (n: CanvasNode): string => ` id="${esc(n.id)}"${nm(n.name)}`
const groupsOf = (n: ApprovalNode | ApprovalTaskNode | StaffNode): string => (n.props.groupFrom ? `\${${esc(n.props.groupFrom)}}`
  : n.props.groups?.length ? esc(n.props.groups.join(',')) : codec(`${n.id} has no groups`))

function approvalXml(n: ApprovalNode | ApprovalTaskNode): string {
  const values = DECISION_ORDER.filter((d) => n.props.decisions.includes(d))
    .map((d) => `          <flowable:value id="${esc(d)}" name="${esc((DEFAULT_LABELS as Record<string, string>)[d])}"/>`).join('\n')
  const note = n.props.exceptionNote ? '\n        <flowable:formProperty id="exceptionNote" name="Lý do duyệt ngoại lệ" type="string"/>' : ''
  return element('userTask', `${head(n)} flowable:candidateGroups="${groupsOf(n)}"`, n.doc, extensions(
    `        <flowable:formProperty id="decision" name="Quyết định" type="enum" required="true">\n${values}\n        </flowable:formProperty>\n        <flowable:formProperty id="comment" name="Ý kiến" type="string"/>${note}`))
}

// The node's elements: its head, then its parts (a hidden dmn task goes before the gateway), then its timer.
function nodeXml(n: CanvasNode, tables: Map<string, CanvasTable>, edgeOn: (n: CanvasNode, port: string) => CanvasEdge | undefined): string[] {
  const fields = (f: CanvasField[]): string[] => (f.length ? extensions(formXml(f)) : [])
  const out: string[] = []
  switch (n.kind) {
    case 'start': out.push(element('startEvent', head(n), n.doc, fields(n.props.fields))); break
    case 'lookup': case 'screening': case 'issueTask': case 'write':
      out.push(element('serviceTask', `${head(n)} flowable:type="external-worker" flowable:topic="${TOPIC[n.kind]}"`, n.doc)); break
    case 'issue':
      out.push(element('serviceTask', `${head(n)} flowable:type="external-worker" flowable:topic="${TOPIC.issue}"`, n.doc),
        gateway(n.parts.gateway!, edgeOn(n, 'failed')?.id)); break
    case 'plugin':
      if (!n.props.plugin) codec(`plugin ${n.id} is not set up`)
      out.push(element('serviceTask', `${head(n)} flowable:type="external-worker" flowable:topic="plugin.${esc(n.props.plugin)}.v${Number(n.props.major)}"`, n.doc),
        gateway(n.parts.gateway!))
      break
    case 'rule':
      if (!tables.has(n.props.table)) codec(`rule ${n.id} names missing table ${n.props.table}`)
      out.push(element('serviceTask', `${head(n)} flowable:type="dmn"`, n.doc, [dmnRef(n.props.table)])); break
    case 'branch': {
      if (n.parts.dmn) {
        if (!tables.has(n.parts.dmn.table)) codec(`branch ${n.id} names missing table ${n.parts.dmn.table}`)
        out.push(element('serviceTask', ` id="${esc(n.parts.dmn.task)}"${nm(n.name)} flowable:type="dmn"`, '', [dmnRef(n.parts.dmn.table)]))
      }
      out.push(element('exclusiveGateway', gatewayAttrs(n.id, edgeOn(n, 'otherwise')?.id, n.name), n.doc))
      break
    }
    case 'approval': out.push(approvalXml(n), gateway(n.parts.gateway!)); break
    case 'approvalTask': out.push(approvalXml(n)); break
    case 'staff': out.push(element('userTask', `${head(n)} flowable:candidateGroups="${groupsOf(n)}"${n.props.dispatch ? ` flowable:priority="${UU_TIEN_EXPR}" flowable:category="${HANG_CHO}"` : ''}`, n.doc, fields(n.props.fields))); break
    case 'revise': out.push(element('userTask', `${head(n)} flowable:assignee="\${initiator}"`, n.doc, fields(n.props.fields))); break
    case 'end': out.push(element('endEvent', head(n), n.doc)); break
    default: codec(`unknown kind ${(n as CanvasNode).kind}`)
  }
  if (n.timer) {
    out.push(`    <boundaryEvent id="${esc(n.timer.id)}" attachedToRef="${esc(n.id)}" cancelActivity="true">\n      <timerEventDefinition><timeDuration>${esc(n.timer.duration)}</timeDuration></timerEventDefinition>\n    </boundaryEvent>`)
  }
  return out
}

// [id, from, to, cond, name] per flow, in order: per node its internal flow, then its port edges, then the timer edge.
function flowsOf(g: CanvasGraph, byId: Map<string, CanvasNode>, tables: Map<string, CanvasTable>, edgeOn: (n: CanvasNode, port: string) => CanvasEdge | undefined): FlowTuple[] {
  const flows: FlowTuple[] = []
  for (const n of g.nodes) {
    if (n.kind === 'approval') flows.push([n.parts.doneFlow!, n.id, n.parts.gateway!])
    if (n.kind === 'issue' || n.kind === 'plugin') flows.push([n.parts.toFlow!, n.id, n.parts.gateway!])
    if (n.kind === 'branch' && n.parts.dmn) flows.push([n.parts.dmn.flow, n.parts.dmn.task, n.id])
    const hidden = n.kind === 'branch' && n.parts.dmn ? tables.get(n.parts.dmn.table)!.outputs[0].name : null
    for (const port of portsOf(n)) {
      const e = edgeOn(n, port)
      if (!e) continue
      let cond: string | undefined
      if (port === 'timer') cond = undefined
      else if (n.kind === 'approval') cond = `decision == '${port}'`
      else if (n.kind === 'issue') cond = port === 'issued' ? 'issued == true' : undefined
      else if (n.kind === 'plugin') cond = `pl_${n.id}_port == '${port}'`
      else if (n.kind === 'branch' && port !== 'otherwise') {
        const row = n.props.rows.find((r) => r.id === port)!
        cond = hidden ? `${hidden} == '${row.id}'` : `${row.when[0].var} ${row.when[0].op} ${litFlow(row.when[0].value)}`
      }
      flows.push([e.id, exitOf(n, port), entryOf(byId.get(e.target)!), cond, e.label])
    }
  }
  return flows
}

function diXml(g: CanvasGraph, flows: FlowTuple[], key: string): string {
  const block = new Map<string, Box>()
  const shapes: string[] = []
  const r = (b: Box): Box => ({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) })
  const shape = (id: string, b: Box): number => shapes.push(`      <bpmndi:BPMNShape id="${esc(id)}_di" bpmnElement="${esc(id)}"><dc:Bounds x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}"/></bpmndi:BPMNShape>`)
  for (const n of g.nodes) {
    const b = r({ ...n.position, ...n.size })
    const own = (id: string): string => { block.set(id, b); return id }
    shape(own(n.id), b)
    const part = { x: b.x + b.w - 40, y: b.y + Math.round(b.h / 2) - 20, w: 40, h: 40 }
    if (n.kind === 'approval' || n.kind === 'issue' || n.kind === 'plugin') shape(own(n.parts.gateway!), part)
    if (n.kind === 'branch' && n.parts.dmn) shape(own(n.parts.dmn.task), part)
    if (n.timer) shape(own(n.timer.id), { x: b.x + b.w - 56, y: b.y + b.h - 18, w: 36, h: 36 })
  }
  for (const note of g.notes) shape(note.id, r({ ...note.position, ...note.size }))
  const mid = (b: Box): number => b.y + Math.round(b.h / 2)
  const edges = flows.map(([id, from, to]) => {
    const [s, t] = [block.get(from)!, block.get(to)!]
    return `      <bpmndi:BPMNEdge id="${esc(id)}_di" bpmnElement="${esc(id)}"><di:waypoint x="${s.x + s.w}" y="${mid(s)}"/><di:waypoint x="${t.x}" y="${mid(t)}"/></bpmndi:BPMNEdge>`
  })
  return `  <bpmndi:BPMNDiagram id="${esc(key)}_di">
    <bpmndi:BPMNPlane id="${esc(key)}_plane" bpmnElement="${esc(key)}">
${[...shapes, ...edges].join('\n')}
    </bpmndi:BPMNPlane>
  </bpmndi:BPMNDiagram>`
}

// taskFields: a caller's own policy (the application Studio); it wins over the graph's reads for the steps it names.
export function graphToPackage(graph: CanvasGraph, { sources }: { sources: CanvasSources }, taskFields?: Record<string, { read: string[]; write: string[] }>): CanvasPackage {
  const g = prepareGraph(graph, { sources })
  const { key, name, licence } = g.process
  const byId = new Map(g.nodes.map((n) => [n.id, n]))
  const tables = new Map(g.tables.map((t) => [t.key, t]))
  const onPort = new Map<string, CanvasEdge>()
  for (const e of g.edges) {
    const n = byId.get(e.source)
    if (!n) codec(`edge ${e.id} leaves missing node ${e.source}`)
    if (!byId.has(e.target)) codec(`edge ${e.id} enters missing node ${e.target}`)
    if (!portsOf(n!).includes(e.port)) codec(`edge ${e.id} uses port ${e.port} that ${n!.id} does not have`)
    const at = `${n!.id}\n${e.port}`
    if (onPort.has(at)) codec(`two edges on port ${e.port} of ${n!.id}`)
    onPort.set(at, e)
  }
  const edgeOn = (n: CanvasNode, port: string): CanvasEdge | undefined => onPort.get(`${n.id}\n${port}`)

  // REUSE-IgnoreStart
  const lines = licence === null ? ['SPDX-License-Identifier: Apache-2.0']
  // REUSE-IgnoreEnd
    : [`SPDX-License-Identifier: ${licence.id}`, ...licence.copyright.map((c) => `SPDX-FileCopyrightText: ${c}`)]
  // A comment cannot hold "--" or end in "-", and there is no escape for either.
  if (lines.some((l) => /--|-$/.test(l))) codec('a licence line cannot hold "--" or end in "-"')
  if (g.document && g.document.template === null) codec('the document has no template')

  const ruleKey = g.tables.find((t) => t.role === 'reasons')?.key ?? null
  const objects: string[] = dataObjectXml({ description: g.process.description, department: g.process.department, managers: g.process.managers,
    fields: g.nodes.flatMap((n) => (n.props as { fields?: CanvasField[] }).fields ?? []), lookups: [], document: g.document && { template: g.document.template, ledger: g.document.ledger }, ai: g.screening }, ruleKey)
  const reads = Object.fromEntries(g.nodes.flatMap((n) => (isReading(n) && n.props.reads ? [[n.id, { read: n.props.reads, write: ownWrites(n) }]] : [])))
  const rules = { ...reads, ...taskFields }
  if (taskFields || Object.keys(rules).length) objects.push(`    <dataObject id="taskFields" name="taskFields" itemSubjectRef="xsd:string"><extensionElements><flowable:value>${esc(JSON.stringify(rules))}</flowable:value></extensionElements></dataObject>`)
  // dataObjectXml numbers lookups by position; the ids reserved for them use order, so they are written here, where it puts them.
  objects.splice(objects.findIndex((o) => o.includes('id="quanLyNhom"')) + 1, 0, ...g.lookups.map((l) => {
    const id = esc(`lookup_${l.order}_${l.name}`)
    return `    <dataObject id="${id}" name="${id}" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${esc(`${l.view}:${l.column}=${l.from}`)}</flowable:value></extensionElements>\n    </dataObject>`
  }))
  // A write block's declaration rides as ghi_<node id>; the worker reads it from the instance (Liên thông, luồng ghi).
  for (const n of g.nodes.filter((x): x is WriteNode => x.kind === 'write')) {
    const p = n.props
    if (!p.view || !p.key.column || !p.key.from || !p.fields.length) codec(`write ${n.id} is not set up`)
    objects.push(`    <dataObject id="ghi_${esc(n.id)}" name="ghi_${esc(n.id)}" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${esc(JSON.stringify(writeDecl(p)))}</flowable:value></extensionElements>\n    </dataObject>`)
  }
  // A plugin block's declaration rides as plugin_<node id>; the broker reads it from the instance (plugin framework, spec 3).
  for (const n of g.nodes.filter((x): x is PluginNode => x.kind === 'plugin')) {
    objects.push(`    <dataObject id="plugin_${esc(n.id)}" name="plugin_${esc(n.id)}" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${esc(JSON.stringify(pluginDecl(n.props)))}</flowable:value></extensionElements>\n    </dataObject>`)
  }
  // Device fields and passkey approvals (device spec 1, 4.1): each field is a plain string form property, told apart here.
  const kinds: Record<string, string> = {}
  for (const n of g.nodes) for (const f of (n.props as { fields?: CanvasField[] }).fields ?? []) if (DEVICE_KINDS.includes(f.type as DeviceKind)) kinds[f.id] = f.type
  const passkeys = g.nodes.filter((n) => (n.kind === 'approval' || n.kind === 'approvalTask') && n.props.confirm === 'passkey').map((n) => n.id)
  for (const [id, value] of [['deviceFields', Object.keys(kinds).length && kinds], ['passkeySteps', passkeys.length && passkeys]] as [string, unknown][]) {
    if (value) objects.push(`    <dataObject id="${id}" name="${id}" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${esc(JSON.stringify(value))}</flowable:value></extensionElements>\n    </dataObject>`)
  }
  // Numbers counted from two dates, and the groups that learn of each result (bpmn.ts countedFieldsOf, toldGroupsOf).
  const counts = Object.fromEntries((g.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? []).filter((f) => f.count).map((f) => [f.id, { from: f.count!.from, to: f.count!.to }]))
  const told = Object.fromEntries(g.nodes.filter((n) => n.kind === 'end').filter((n) => n.props.tell?.length).map((n) => [n.id, n.props.tell]))
  for (const [id, value] of Object.entries({ countedFields: counts, toldGroups: told })) {
    if (Object.keys(value).length) objects.push(`    <dataObject id="${id}" name="${id}" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${esc(JSON.stringify(value))}</flowable:value></extensionElements>\n    </dataObject>`)
  }
  // The four public-service switches (spec 2026-12-05 dich-vu-cong-khai, section 3): each object only when it has content.
  const startFields = g.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? []
  const caNhan = Object.fromEntries(startFields.filter((f) => f.personal).map((f) => [f.id, canonPersonal(f.personal!)]))
  const hangCho = Object.fromEntries(g.nodes.filter((n): n is StaffNode => n.kind === 'staff' && n.props.dispatch === true)
    .map((n) => {
      // A step that takes its group from a variable also names the lines that variable can lead to, when a rule table lists them.
      const among = n.props.groupFrom ? groupsNamedBy(g.tables, n.props.groupFrom) : []
      return [n.id, n.props.groupFrom ? { from: n.props.groupFrom, ...(among.length && { among }) } : { groups: n.props.groups ?? [] }]
    }))
  for (const [id, text] of [
    ['congKhai', g.process.congKhai && JSON.stringify(canonCongKhai(g.process.congKhai))],
    ['hangCho', Object.keys(hangCho).length && JSON.stringify(hangCho)],
    ['caNhan', Object.keys(caNhan).length && JSON.stringify(caNhan)],
    ['giaoDien', g.process.workspace && JSON.stringify(g.process.workspace)],
    ['luuTru', g.process.luuTru !== undefined && String(g.process.luuTru)],
  ] as [string, string | false | 0 | undefined][]) {
    if (text) objects.push(`    <dataObject id="${id}" name="${id}" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${esc(text)}</flowable:value></extensionElements>\n    </dataObject>`)
  }
  // Set by hand on the canvas (spec B9); after the lookups, where scripts/build-bundled.mts puts it too.
  const meanings = formatMeanings(g.nodes.find((n): n is StartNode => n.kind === 'start')?.props.fields ?? [])
  if (meanings) objects.splice(meaningIndex(objects), 0, meaningObjectXml(meanings))
  // A revise block holds copies of start fields, so its hints are not its own. shortcut: two staff fields that share an
  // id keep the first hint; add a structure check if a process ever needs both.
  const hints = new Map<string, string>()
  for (const n of g.nodes) if (n.kind === 'start' || n.kind === 'staff') for (const f of n.props.fields) if (f.hint && !hints.has(f.id)) hints.set(f.id, f.hint)
  if (hints.size) {
    const text = [...hints].map(([id, hint]) => esc(`${id} = ${hint}`)).join('\n')
    objects.push(`    <dataObject id="goiYMuc" name="goiYMuc" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>\n${text}\n      </flowable:value></extensionElements>\n    </dataObject>`)
  }
  const elements = g.nodes.flatMap((n) => nodeXml(n, tables, edgeOn))
  const flows = flowsOf(g, byId, tables, edgeOn)
  const notes = [
    ...g.notes.map((n) => `    <textAnnotation id="${esc(n.id)}"><text>${esc(n.text)}</text></textAnnotation>`),
    ...g.notes.filter((n) => n.attachedTo !== null).map((n) => {
      if (!byId.has(n.attachedTo!)) codec(`note ${n.id} is attached to missing node ${n.attachedTo}`)
      return `    <association id="${esc(n.linkId!)}" sourceRef="${esc(entryOf(byId.get(n.attachedTo!)!))}" targetRef="${esc(n.id)}"/>`
    }),
  ]
  const starters = g.process.starters === null ? '' : ` flowable:candidateStarterGroups="${esc(g.process.starters.join(','))}"`
  const doc = g.process.doc ? [`    <documentation>${esc(g.process.doc)}</documentation>`] : []

  const bpmn = `<?xml version="1.0" encoding="UTF-8"?>
${lines.map((l) => `<!-- ${l} -->\n`).join('')}<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL"
             xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
             xmlns:xsd="http://www.w3.org/2001/XMLSchema"
             xmlns:flowable="http://flowable.org/bpmn"
             xmlns:bpmndi="http://www.omg.org/spec/BPMN/20100524/DI"
             xmlns:dc="http://www.omg.org/spec/DD/20100524/DC"
             xmlns:di="http://www.omg.org/spec/DD/20100524/DI"
             targetNamespace="https://placetflow.local/processes">
  <process id="${esc(key)}" name="${esc(name)}" isExecutable="true"${starters}>
${[...doc, ...objects].join('\n')}

${[...elements, ...flows.map((f) => flow(...f)), ...notes].join('\n')}
  </process>
${diXml(g, flows, key)}
</definitions>
`

  const dmns: Record<string, string> = {}
  const files = [...new Set(g.tables.map((t) => t.file))].sort()
  for (const file of files) {
    const own = g.tables.filter((t) => t.file === file)
    dmns[file] = dmnFile({ id: own[0].fileId, name: own[0].fileName, licence: lines, decisions: own.map((t) => ({
      decisionId: t.key, name: t.name, hit: t.hit,
      inputs: t.inputs.map((i) => ({ label: i.label, typeRef: i.type, text: i.var })),
      outputs: t.outputs.map((o) => ({ name: o.name, typeRef: o.type, label: o.label, values: o.values })),
      rows: t.rows.map((row) => ({ cells: row.cells, out: row.out, note: row.note })),
    })) })
  }
  return { key, bpmn, dmns }
}
