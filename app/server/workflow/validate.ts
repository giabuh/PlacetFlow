// SPDX-License-Identifier: Apache-2.0
import { workspaceOf } from '../studio/workspace.ts'
import { resolveOperation } from '../plugins/operations.ts'
// Allow-list check for uploaded BPMN/DMN. Flowable executes scripts, Java classes and JUEL method calls, so an
// arbitrary process could run code on the engine; only the elements and expressions PlacetFlow uses get through.
import { taskFieldsOf } from './task-fields.ts'
import { HttpError } from '../errors.ts'
import { availableTemplates } from './templates.ts'
import { DEVICE_KINDS, NS, DI_NS, parseXml, all, byTag, walk, dataObjects, isReview, formRights, startForm, fieldKindsOf, passkeyStepsOf, fieldHints, parseLookups, parseWrite, screeningConfig, parsePlugin, hintLines, HINT_MAX } from './bpmn.ts'
import { flowGraph, outcomeOf } from './progress.ts'
import { defaultProblems, pathProblems, splitsAt } from './single-path.ts'
import { isSystemProcess } from './system.ts'
import { EDITED, againstText, answersAgainst, openWays, rewrites, rewriteText, unapprovedText, unapprovedWays, writeUses, type Out } from './approved-way.ts'
import { HANG_CHO, UU_TIEN_EXPR, switchProblems, bienSinhRa, personalOf, hangChoOf } from './cong-khai.ts'
import { ENUM_ID, GROUP, CONTROL, ID } from '../builder/spec.ts'
import { CODE } from '../canvas/output-values.ts'
import type { PluginManifest } from '../plugins/types.ts'
import type { BpmnValidationContext, DeviceKind, LookupDecl, ProcessPackageInput, SourceRegistry, UnresolvedRef, ValidatePackageResult, WriteDecl } from './types.ts'

type RefInput = Omit<UnresolvedRef, 'message'>
type IndexedRef = UnresolvedRef & { index: number }
type UnresolvedFn = (entry: RefInput, message: string) => void
type DmnContext = Pick<BpmnValidationContext, 'inputs' | 'lookupNames' | 'taken'> & { refOf?: BpmnValidationContext['refOf'] }

export const TOPICS = new Set(['lookup', 'ai-screen', 'issue-document', 'ghi-du-lieu'])
// A plugin block's worker topic (plugins/manifest.ts topicOf).
export const PLUGIN_TOPIC = /^plugin\.(?![^.]{30})[a-z0-9]+(-[a-z0-9]+)*\.v[1-9]\d*$/
export const MAX_FILE = 256 * 1024

const BPMN_TAGS = new Set(['definitions', 'process', 'documentation', 'extensionElements', 'startEvent', 'endEvent', 'userTask',
  'exclusiveGateway', 'sequenceFlow', 'conditionExpression', 'dataObject', 'boundaryEvent', 'timerEventDefinition',
  'timeDuration', 'serviceTask', 'textAnnotation', 'text', 'association'])
const FLOWABLE_TAGS = new Set(['formProperty', 'value', 'field', 'string'])
// Layout only. Flowable reads extension elements by local name whatever their namespace (<di:taskListener> in
// extensionElements is a listener), so diagram elements are allowed only inside a bpmndi:BPMNDiagram that is a
// child of <definitions>, where Flowable's schema check is strict.
const BPMNDI = 'http://www.omg.org/spec/BPMN/20100524/DI'
const DI_TAGS = new Set(['BPMNDiagram', 'BPMNPlane', 'BPMNShape', 'BPMNEdge', 'BPMNLabel', 'BPMNLabelStyle', 'Bounds', 'waypoint', 'Font'])
const DMN_TAGS = new Set(['definitions', 'decision', 'decisionTable', 'input', 'inputExpression', 'output', 'rule',
  'inputEntry', 'outputEntry', 'text', 'description', 'extensionElements', 'outputValues'])
// Our own list of an output's allowed values (spec 2026-11-09-output-values); Flowable keeps it and ignores it at run time.
const DX_FROM = new Set(['group', 'choice', 'custom', 'data'])
const DX_ATTRS = new Set(['from', 'code', 'label', 'field', 'var'])
const PLAIN_ATTRS = new Set(['id', 'name', 'sourceRef', 'targetRef', 'attachedToRef', 'cancelActivity', 'isExecutable',
  'default', 'itemSubjectRef', 'targetNamespace', 'type', 'required', 'readable', 'writable', 'exporter', 'exporterVersion'])
const FLOWABLE_ATTRS = new Set(['type', 'topic', 'candidateGroups', 'candidateStarterGroups', 'assignee', 'priority', 'category'])
// The note elements take only these plain attributes, whatever PLAIN_ATTRS lets other elements carry.
const NOTE_ATTRS: Record<string, Set<string>> = { association: new Set(['id', 'sourceRef', 'targetRef']), textAnnotation: new Set(['id']), text: new Set() }
const DMN_ATTRS = new Set(['id', 'name', 'label', 'hitPolicy', 'typeRef', 'namespace'])
export const DATA_OBJECT = /^(lookup_\d+_[a-z]+|ghi_[A-Za-z_][A-Za-z0-9_-]{0,63}|plugin_[A-Za-z_][A-Za-z0-9_]{0,40}|screeningRule|screeningCriteria|screeningNormal|screeningFields|screeningContext|screeningAttachment|documentTemplate|ledgerAmount|ledgerUnit|fieldMeanings|moTa|phongBan|quanLyNhom|goiYMuc|taskFields|deviceFields|dateFields|countedFields|toldGroups|passkeySteps|congKhai|hangCho|caNhan|luuTru|giaoDien)$/
// Variables the platform writes itself: a form field with one of these names could overwrite them.
// screening*: a form field of that name would let a submitter rewrite what the AI is asked to look for.
// fieldMeanings: a form field of that name would let a submitter say which field is the amount.
// le, ne, not and the rest: a DMN input is evaluated as #{<input> <entry>}, where a JUEL word is an operator, not a variable.
import { RESERVED } from './reserved.ts'
export { RESERVED }
// The platform's own approval fields: a start form or the requester's supplement step must not write them (decision
// would turn the step into a review, exceptionNote would unlock issuing). A task with candidate groups may declare them.
const APPROVAL_FIELDS = new Set(['decision', 'comment', 'exceptionNote'])
// The reserved names a DMN table is meant to write (the approval level of a spending request).
const DMN_OUTPUTS = new Set(['capDuyet', 'lyDoChuyenCap'])
// Real BPMN, DMN and diagram files nest about 6 deep; deeper only makes per-level work (textContent) quadratic.
const MAX_DEPTH = 32
export const MAX_DECISION_KEY = 64
// Flowable falls back to a bare UUID definition id past 64 characters of key:version:uuid; 22 holds up to version 9999.
export const MAX_PROCESS_KEY = 22

const IDENT = '[a-zA-Z_][a-zA-Z0-9_]*'
export const NAME = new RegExp(`^${IDENT}$`)
export const COMPARE = new RegExp(`^\\$\\{\\s*${IDENT}\\s*(==|!=|<=|>=|<|>)\\s*('[^'$#{}\\\\]*'|-?\\d+|true|false)\\s*\\}$`)
export const VARIABLE = new RegExp(`^\\$\\{${IDENT}\\}$`)
export const GROUPS = /^[a-z0-9-]+(,[a-z0-9-]+)*$/
export const DECISION_KEY = /^[a-zA-Z][a-zA-Z0-9]*(_[a-zA-Z0-9]+)*$/
const DRAFT_KEY = /^nhap_[0-9a-f]{32}_(dieuKien|capDuyet|t[1-9])$/
export const PROCESS_KEY = /^[a-z][a-z0-9-]*$/
export const DURATION = /^P(?=\d|T\d)(\d+D)?(T(?=\d)(\d+H)?(\d+M)?(\d+S)?)?$/
export const LITERAL = '"[^"$#{}\\\\]*"|-?\\d+(\\.\\d+)?|true|false'
export const ENTRY = new RegExp(`^(==|!=|<=|>=|<|>)\\s*(${LITERAL}|${IDENT})$`)
export const OUTPUT = new RegExp(`^(${LITERAL})$`)

// Characters as a person counts them: "ệ" typed as e + two combining marks is one, an emoji is one.
const chars = (text: unknown): number => [...String(text).normalize('NFC')].length
const fail = (problems: readonly string[]): never => { throw new HttpError(400, [...new Set(problems)].slice(0, 10).join('; ')) }
const where = (el: Node | null | undefined): string => `<${(el as Element).localName}${(el as Element).getAttribute?.('id') ? ` id="${(el as Element).getAttribute('id')}"` : ''}>`
export const isNamespaceDecl = (a: Attr): boolean => a.namespaceURI === NS.xmlns || a.name === 'xmlns' || a.name.startsWith('xmlns:')
const isEl = (node: Node | null | undefined, ns: string, name: string): node is Element => node?.nodeType === 1 && (node as Element).namespaceURI === ns && (node as Element).localName === name
const isText = (node: Node): node is CharacterData => node.nodeType === 3 || node.nodeType === 4
const ownText = (el: Node): string => all(el.childNodes).filter(isText).map((t) => t.data).join('')

// Flowable reads its extension elements only where it expects them (a nested <flowable:value> is ignored), while
// bpmn.ts searches whole subtrees: each one must sit where both read the same thing.
const inExtensionsOf = (el: Element, owners: readonly string[]): boolean => isEl(el.parentNode, NS.bpmn, 'extensionElements')
  && owners.some((o) => isEl(el.parentNode!.parentNode, NS.bpmn, o))
const FLOWABLE_PLACE: Record<string, (el: Element) => boolean> = {
  formProperty: (el) => inExtensionsOf(el, ['startEvent', 'userTask']),
  value: (el) => inExtensionsOf(el, ['dataObject']) || isEl(el.parentNode, NS.flowable, 'formProperty'),
  field: (el) => inExtensionsOf(el, ['serviceTask']),
  string: (el) => isEl(el.parentNode, NS.flowable, 'field'),
}

// Flowable's DMN parser picks elements up by name wherever they are and keeps the last of a repeated one, so without
// its schema check a <rule> outside its table or a second <text> would run unchecked. Each element sits where
// validateDmn reads it, and a repeated child is refused.
const DMN_PARENT: Record<string, string[]> = {
  definitions: [], decision: ['definitions'], decisionTable: ['decision'], input: ['decisionTable'], output: ['decisionTable'],
  rule: ['decisionTable'], inputExpression: ['input'], inputEntry: ['rule'], outputEntry: ['rule'],
  text: ['inputExpression', 'inputEntry', 'outputEntry', 'outputValues'],
  extensionElements: ['output'], outputValues: ['output'],
  description: ['definitions', 'decision', 'decisionTable', 'input', 'output', 'rule', 'inputExpression', 'inputEntry', 'outputEntry'],
}
const DMN_ONE: Record<string, string> = { decision: 'decisionTable', input: 'inputExpression', inputExpression: 'text', inputEntry: 'text', outputEntry: 'text', outputValues: 'text' }

function readDoc(xml: unknown, problems: string[]): Document {
  if (Buffer.byteLength(String(xml)) > MAX_FILE) fail(['Tệp vượt quá 256 KB'])
  const doc = parseXml(xml)
  // walk is pre-order, so a parent's depth is known before its children are reached.
  const depth = new Map<Node | null, number>([[doc, 0]])
  for (const node of walk(doc)) {
    if (node.nodeType === 7 || node.nodeType === 10) problems.push('Không nhận DOCTYPE hoặc processing instruction')
    if (node.nodeType !== 1) continue
    const d = depth.get(node.parentNode)! + 1
    if (d > MAX_DEPTH) fail([`Tệp lồng quá sâu (tối đa ${MAX_DEPTH} cấp)`])
    depth.set(node, d)
    // Flowable joins text around a comment ("$<!-- -->{…}" is one expression to it) or keeps only the last piece
    // (data object values); xmldom keeps the pieces apart. Text must be one piece for both to read the same.
    if (all(node.childNodes).filter((c) => isText(c) && c.data.trim()).length > 1) {
      problems.push(`Nội dung của ${where(node)} bị chia cắt bởi chú thích, CDATA hoặc phần tử con`)
    }
    // xmldom accepts xmlns:p="", Flowable's StAX parser does not: it would fail only at deploy time.
    for (const a of all((node as Element).attributes)) {
      if (a.name.startsWith('xmlns:') && !a.value) problems.push(`Khai báo namespace rỗng: ${a.name} trên ${where(node)}`)
    }
    // Two prefixes of one namespace make one attribute written twice. xmldom keeps both, so the value checked here need
    // not be the value the engine reads, and this check must not rely on the engine's parser to refuse the file.
    const seen = new Set<string>()
    for (const a of all((node as Element).attributes)) {
      const name = `${a.namespaceURI ?? ''} ${a.localName ?? a.name}`
      if (seen.has(name)) problems.push(`Thuộc tính ${a.localName ?? a.name} bị viết hai lần trên ${where(node)}`)
      seen.add(name)
    }
  }
  if (doc.doctype) problems.push('Không nhận DOCTYPE hoặc processing instruction')
  return doc
}

function checkBpmnElement(el: Element, inDiagram: boolean, problems: string[]): void {
  if (el.namespaceURI === NS.spec) {
    const place = el.localName === 'spec' && isEl(el.parentNode, NS.bpmn, 'extensionElements') && isEl(el.parentNode!.parentNode, NS.bpmn, 'process')
    if (!place) problems.push(`Phần tử không được phép: ${where(el)}`)
    if (all(el.attributes).some((a) => !isNamespaceDecl(a))) problems.push('placetflow:spec không nhận thuộc tính')
    if (all(el.childNodes).some((c) => c.nodeType === 1)) problems.push('placetflow:spec không nhận phần tử con')
    return
  }
  if (inDiagram || DI_NS.has(el.namespaceURI!)) {
    // Attributes inside the diagram are left to Flowable's schema check.
    if (!inDiagram || !DI_NS.has(el.namespaceURI!) || !DI_TAGS.has(el.localName)) problems.push(`Phần tử không được phép: ${where(el)}`)
    return
  }
  const known = el.namespaceURI === NS.bpmn ? BPMN_TAGS : el.namespaceURI === NS.flowable ? FLOWABLE_TAGS : null
  if (!known?.has(el.localName)) problems.push(`Phần tử không được phép: ${where(el)}`)
  else if (el.namespaceURI === NS.flowable && !FLOWABLE_PLACE[el.localName](el)) problems.push(`Phần tử không được phép ở vị trí này: ${where(el)}`)
  // A timer start event would not be the none start event the start form is read from.
  else if (el.localName === 'timerEventDefinition' && !isEl(el.parentNode, NS.bpmn, 'boundaryEvent')) {
    problems.push(`timerEventDefinition chỉ dùng trong boundaryEvent, không trong ${where(el.parentNode)}`)
  }
  // Notes: Flowable ignores them, every reader skips them; they sit only where the canvas writes them.
  else if (el.namespaceURI === NS.bpmn && el.localName === 'text' && !isEl(el.parentNode, NS.bpmn, 'textAnnotation')) {
    problems.push(`<text> chỉ dùng trong textAnnotation, không trong ${where(el.parentNode)}`)
  } else if (el.namespaceURI === NS.bpmn && ['textAnnotation', 'association'].includes(el.localName) && !isEl(el.parentNode, NS.bpmn, 'process')) {
    problems.push(`${where(el)} chỉ đặt trực tiếp trong process`)
  }
  for (const a of all(el.attributes)) {
    if (isNamespaceDecl(a)) continue
    const only = el.namespaceURI === NS.bpmn && Object.hasOwn(NOTE_ATTRS, el.localName) ? NOTE_ATTRS[el.localName] : undefined
    const ok = only ? !a.namespaceURI && only.has(a.localName)
      : !a.namespaceURI ? PLAIN_ATTRS.has(a.localName)
      : a.namespaceURI === NS.flowable ? FLOWABLE_ATTRS.has(a.localName)
      : a.namespaceURI === NS.xsi && a.localName === 'type'
    if (!ok) problems.push(`Thuộc tính không được phép: ${a.name} trên ${where(el)}`)
  }
}

// Every ${…} or #{…} anywhere in the file must be one of the shapes PlacetFlow uses; everything else could call Java.
function checkExpressions(doc: Document, problems: string[]): void {
  for (const el of walk(doc)) {
    if (el.nodeType !== 1) continue
    const values: Array<[Attr | null, string]> = all((el as Element).attributes).map((a) => [a, a.value])
    // A spec is data in a form: nothing in it reaches Flowable as an expression, and uploads are rebuilt from it.
    if (!isEl(el, NS.spec, 'spec')) values.push([null, ownText(el)])
    for (const [a, value] of values) {
      if (!/[$#]\{/.test(value)) continue
      const ok = !value.includes('#{') && (
        !a ? isEl(el, NS.bpmn, 'conditionExpression') && COMPARE.test(value.trim())
        : a.namespaceURI !== NS.flowable || !isEl(el, NS.bpmn, 'userTask') ? false
        // Which variable a ${…} group may name is checked in validateBpmn, once the lookups are known.
        : a.localName === 'candidateGroups' ? VARIABLE.test(value)
        : a.localName === 'assignee' ? value === '${initiator}'
        : a.localName === 'priority' ? value === UU_TIEN_EXPR
        : false)
      if (!ok) problems.push(`Biểu thức không được phép: "${value.trim().slice(0, 80)}" trong ${where(el)}`)
    }
  }
}

const MAX_CRITERIA = 2000
const MAX_NORMAL = 1000
const SCREENING_EXTRAS = ['screeningNormal', 'screeningFields', 'screeningContext', 'screeningAttachment']

// A declaration nothing would read, or one naming what does not exist, is a mistake the author should see on upload.
function screeningProblems(objects: Record<string, string>, formIds: readonly string[], lookupNames: readonly string[], hasScreenStep: boolean): string[] {
  if (objects.screeningCriteria === undefined) {
    const stray = SCREENING_EXTRAS.filter((n) => objects[n] !== undefined)
    return stray.length ? [`${stray.join(', ')} cần có screeningCriteria`] : []
  }
  const config = screeningConfig(objects)
  if (!config) return ['screeningCriteria không được để trống']
  const problems: string[] = []
  if (chars(objects.screeningCriteria) > MAX_CRITERIA) problems.push(`screeningCriteria tối đa ${MAX_CRITERIA} ký tự`)
  if (objects.screeningNormal !== undefined && chars(objects.screeningNormal) > MAX_NORMAL) problems.push(`screeningNormal tối đa ${MAX_NORMAL} ký tự`)
  if (!hasScreenStep) problems.push('screeningCriteria cần một serviceTask có topic ai-screen')
  if (objects.screeningFields !== undefined && String(objects.screeningFields).trim()) {
    for (const f of config.fields) {
      if (f === 'attachment') problems.push('screeningFields không nhận trường attachment; dùng screeningAttachment')
      else if (!formIds.includes(f)) problems.push(`screeningFields trỏ tới trường "${f}" không có trong biểu mẫu`)
    }
  } else if (!formIds.includes('title') && !formIds.includes('note')) {
    problems.push('Biểu mẫu không có title hoặc note: khai báo screeningFields')
  }
  for (const name of config.context) {
    if (!lookupNames.includes(name)) problems.push(`screeningContext trỏ tới tra cứu "${name}" chưa khai báo`)
  }
  if (objects.screeningAttachment !== undefined) {
    if (objects.screeningAttachment !== 'true') problems.push('screeningAttachment chỉ nhận "true"')
    else if (!formIds.includes('attachment')) problems.push('screeningAttachment cần biểu mẫu có trường attachment')
  }
  return problems
}

// Reads a BPMN into its problems; refs are the problems that are only a use of something this install lacks (index: their
// place in problems). Only the size, depth and one-process rules throw.
// plugins: the enabled ones (topic -> manifest); null when only the declaration's shape is read (an import or a draft may hold a disabled plugin).
function readBpmn(xml: unknown, sources: SourceRegistry, templates: readonly string[], approvers: Map<string, string[]> = new Map(), plugins: Map<string, PluginManifest> | null = new Map()): { problems: string[]; places: string[]; refs: IndexedRef[]; context: BpmnValidationContext } {
  const problems: string[] = []
  const refs: IndexedRef[] = []
  const unresolved: UnresolvedFn = (entry, message) => { refs.push({ ...entry, message, index: problems.length }); problems.push(message) }
  const doc = readDoc(xml, problems)
  const root = doc.documentElement
  if (!isEl(root, NS.bpmn, 'definitions')) problems.push('Phần tử gốc phải là <definitions> của BPMN')
  const diagram = new Set<Node | null>()
  for (const node of walk(doc)) {
    if (node.nodeType !== 1) continue
    const inDiagram = diagram.has(node.parentNode) || (node.parentNode === root && isEl(node, BPMNDI, 'BPMNDiagram'))
    if (inDiagram) diagram.add(node)
    checkBpmnElement(node as Element, inDiagram, problems)
  }
  checkExpressions(doc, problems)

  if (byTag(doc, NS.spec, 'spec').length > 1) problems.push('Chỉ được có một placetflow:spec')
  const processes = byTag(doc, NS.bpmn, 'process')
  if (processes.length !== 1) fail(['Tệp BPMN phải có đúng một <process>'])
  // Only the BPMN elements under the process: form properties and their values repeat by design (the supplement copies
  // the start form), and the process itself may share its key with an element, a key being free to the schema.
  const elementIds = new Set<string | null>()
  for (const e of byTag(processes[0], NS.bpmn, '*')) {
    const id = e.getAttribute('id')
    if (id && elementIds.has(id)) problems.push(`Mã phần tử "${id}" bị dùng nhiều lần trong quy trình`)
    elementIds.add(id)
  }
  const key = processes[0].getAttribute('id') as string
  if (!PROCESS_KEY.test(key)) problems.push(`Mã quy trình "${key}" chỉ gồm chữ thường, số và gạch ngang`)
  // The deployment is named <key>@<32 hex> and Flowable's name column is varchar(255).
  else if (key.length > MAX_PROCESS_KEY) problems.push(`Mã quy trình "${key.slice(0, 20)}…" dài quá ${MAX_PROCESS_KEY} ký tự`)
  else if (isSystemProcess(key)) problems.push(`Mã quy trình "${key}" dành cho quy trình hệ thống`)
  const starters = processes[0].getAttributeNS(NS.flowable, 'candidateStarterGroups')
  if (starters && !GROUPS.test(starters)) problems.push('candidateStarterGroups phải là danh sách nhóm cố định')
  for (const d of byTag(doc, NS.bpmn, 'timeDuration')) {
    const text = ownText(d).trim()
    if (!DURATION.test(text)) problems.push(`timeDuration phải là khoảng ISO-8601 (vd. PT2M): "${text}"`)
  }

  const decisions: string[] = []
  const pluginTasks = new Map<string, string>() // task id -> its plugin topic
  for (const t of byTag(doc, NS.bpmn, 'serviceTask')) {
    const type = t.getAttributeNS(NS.flowable, 'type')
    const fields = byTag(t, NS.flowable, 'field')
    if (type === 'external-worker') {
      const topic = t.getAttributeNS(NS.flowable, 'topic') as string
      if (PLUGIN_TOPIC.test(topic)) {
        pluginTasks.set(t.getAttribute('id') as string, topic)
        if (plugins && !plugins.has(topic)) problems.push(`Tiện ích của ${where(t)} chưa được cài hoặc đang tắt`)
      } else if (!TOPICS.has(topic)) problems.push(`topic của ${where(t)} phải là ${[...TOPICS, ...(plugins ? plugins.keys() : ['plugin.<mã>.v<số>'])].join(', ')}`)
      if (fields.length) problems.push(`${where(t)}: external-worker không nhận field`)
    } else if (type === 'dmn') {
      // Flowable keeps the last <flowable:string> of a field; the first is the one checked here and pinned on deploy.
      const strings = fields.length === 1 && fields[0].getAttribute('name') === 'decisionTableReferenceKey'
        ? byTag(fields[0], NS.flowable, 'string') : []
      const ref = strings.length === 1 ? strings[0].textContent!.trim() : null
      if (!ref || !DECISION_KEY.test(ref)) problems.push(`${where(t)}: cần đúng một field decisionTableReferenceKey là mã DMN hợp lệ (không chứa "__")`)
      else decisions.push(ref)
    } else problems.push(`serviceTask chỉ được là external-worker hoặc dmn: ${where(t)}`)
  }

  const objects = dataObjects(doc)
  for (const d of byTag(doc, NS.bpmn, 'dataObject')) {
    const id = d.getAttribute('id') as string
    if (!DATA_OBJECT.test(id) || d.getAttribute('name') !== id) problems.push(`dataObject "${id}" không được hỗ trợ (id và name phải trùng)`)
  }
  if (objects.giaoDien !== undefined && !workspaceOf(objects)) problems.push('giaoDien: cấu hình trang làm việc không hợp lệ')
  if (objects.taskFields !== undefined) {
    try { taskFieldsOf(doc) } catch { problems.push('taskFields: kiểm tra mã bước, danh sách trường đọc và các trường bắt buộc được ghi') }
  }
  const fieldIds = byTag(doc, NS.flowable, 'formProperty').map((p) => p.getAttribute('id') as string)
  for (const p of byTag(doc, NS.flowable, 'formProperty')) {
    // A field id becomes a variable name, and a DMN input naming it is evaluated as JUEL (see validateDmn).
    if (!NAME.test(p.getAttribute('id') as string)) problems.push(`Mã trường "${p.getAttribute('id')}" chỉ gồm chữ, số và "_", không bắt đầu bằng số`)
    if (RESERVED.test(p.getAttribute('id') as string)) problems.push(`Trường "${p.getAttribute('id')}" trùng tên biến dành riêng của nền tảng`)
    // Every data object becomes a process variable of its id: a field of that id would overwrite it (moTa, phongBan, …).
    else if (Object.hasOwn(objects, p.getAttribute('id') as string)) problems.push(`Trường "${p.getAttribute('id')}" trùng mã dataObject của quy trình`)
    if (!['string', 'long', 'enum'].includes(p.getAttribute('type') || 'string')) problems.push(`Kiểu trường "${p.getAttribute('type')}" chưa hỗ trợ`)
  }

  // deviceFields: photo, signature, location and scan fields are string properties; passkeySteps: the user tasks that need a passkey (device spec 1, 4.1).
  const jsonObject = <T extends object>(name: string, test: (v: unknown) => v is T, what: string): T | null => {
    if (objects[name] === undefined) return null
    let v: unknown
    try { v = JSON.parse(objects[name]) } catch { v = undefined }
    if (!test(v)) { problems.push(`${name} phải là ${what}`); return null }
    if (Object.keys(v).length > 50) { problems.push(`${name} tối đa 50 mục`); return null }
    return v
  }
  const kinds = jsonObject('deviceFields', (v): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v), 'một đối tượng JSON')
  if (kinds) {
    const strings = new Set(byTag(doc, NS.flowable, 'formProperty').filter((p) => (p.getAttribute('type') || 'string') === 'string').map((p) => p.getAttribute('id')))
    for (const [id, k] of Object.entries(kinds)) {
      if (!DEVICE_KINDS.includes(k as DeviceKind)) problems.push(`deviceFields: kiểu "${String(k)}" của "${id}" chưa hỗ trợ`)
      else if (!strings.has(id)) problems.push(`deviceFields: "${id}" không phải trường chữ nào trong biểu mẫu`)
      if (id === 'attachment' || APPROVAL_FIELDS.has(id)) problems.push(`deviceFields: "${id}" là trường dành riêng của hệ thống, không dùng làm mục thiết bị`)
    }
    // Device values never go to an AI or a plugin (device spec 5.1).
    for (const f of screeningConfig(objects)?.fields ?? []) {
      if (Object.hasOwn(kinds, f)) problems.push(`screeningFields không nhận trường thiết bị "${f}" (ảnh, chữ ký, vị trí, quét mã)`)
    }
  }
  // dateFields: string properties that hold a day. One id has one kind, so a device field is never also a date.
  const dates = jsonObject('dateFields', Array.isArray as (v: unknown) => v is unknown[], 'một mảng JSON')
  if (dates) {
    const strings = new Set(byTag(doc, NS.flowable, 'formProperty').filter((p) => (p.getAttribute('type') || 'string') === 'string').map((p) => p.getAttribute('id')))
    dates.forEach((id, i) => {
      if (typeof id !== 'string' || !strings.has(id)) problems.push(`dateFields: "${String(id)}" không phải trường chữ nào trong biểu mẫu`)
      else if (dates.indexOf(id) !== i) problems.push(`dateFields: "${id}" bị khai báo hai lần`)
      else if (id === 'title' || id === 'attachment' || APPROVAL_FIELDS.has(id)) problems.push(`dateFields: "${id}" là trường dành riêng của hệ thống, không dùng làm mục ngày`)
      else if (kinds && Object.hasOwn(kinds, id)) problems.push(`dateFields: "${id}" đã là mục thiết bị`)
    })
  }
  const plainObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
  // countedFields: numbers of the sender's form worked out from two of its dates.
  const counted = jsonObject('countedFields', plainObject, 'một đối tượng JSON')
  if (counted) {
    const typeOf = new Map(startForm(doc).map((p) => [p.id, p.type])), days = fieldKindsOf(doc)
    const day = (id: unknown): boolean => typeof id === 'string' && typeOf.has(id) && Object.hasOwn(days, id) && days[id] === 'date'
    for (const [id, c] of Object.entries(counted)) {
      if (typeOf.get(id) !== 'long') problems.push(`countedFields: "${id}" không phải mục số trong biểu mẫu của người gửi`)
      else if (!plainObject(c) || Object.keys(c).sort().join() !== 'from,to' || !day(c.from) || !day(c.to) || c.from === c.to) problems.push(`countedFields: "${id}" phải tính từ hai mục ngày khác nhau của biểu mẫu`)
    }
  }
  // toldGroups: who learns of a result (D62). Whether a group exists is the canvas check's to say, as for every other group.
  const told = jsonObject('toldGroups', plainObject, 'một đối tượng JSON')
  if (told) {
    const ends = new Set(byTag(doc, NS.bpmn, 'endEvent').map((e) => e.getAttribute('id')))
    for (const [id, groups] of Object.entries(told)) {
      if (!ends.has(id) || outcomeOf(id) === 'cancelled') problems.push(`toldGroups: "${id}" không phải một kết quả của quy trình`)
      else if (!Array.isArray(groups) || !groups.length || groups.length > 20 || new Set(groups).size !== groups.length || !groups.every((g) => typeof g === 'string' && GROUP.test(g))) problems.push(`toldGroups: "${id}" cần từ 1 đến 20 nhóm`)
    }
  }
  const steps = jsonObject('passkeySteps', Array.isArray as (v: unknown) => v is unknown[], 'một mảng JSON')
  if (steps) {
    const tasks = new Set(byTag(doc, NS.bpmn, 'userTask').map((t) => t.getAttribute('id')))
    steps.forEach((id, i) => {
      if (typeof id !== 'string' || !tasks.has(id)) problems.push(`passkeySteps: "${String(id)}" không phải một bước người dùng của quy trình`)
      else if (steps.indexOf(id) !== i) problems.push(`passkeySteps: bước "${id}" bị khai báo hai lần`)
    })
  }

  // The four switches. The two attributes are accepted by exact value only: an open expression here would be code in a pack file.
  const tasksEl = byTag(doc, NS.bpmn, 'userTask') as Element[]
  const fl = (el: Element, name: string): string => el.getAttributeNS(NS.flowable, name) ?? ''
  const propsOf = (el: Element) => byTag(el, NS.flowable, 'formProperty') as Element[]
  const isReviewTask = (t: Element) => isReview(formRights(t))
  const dispatched: string[] = []
  for (const t of tasksEl) {
    const pr = fl(t, 'priority'), cat = fl(t, 'category'), id = t.getAttribute('id') as string
    if (!pr && !cat) continue
    if (pr && pr !== UU_TIEN_EXPR) problems.push(`Thuộc tính priority của bước "${id}" chỉ nhận ${UU_TIEN_EXPR}`)
    if (cat && cat !== HANG_CHO) problems.push(`Thuộc tính category của bước "${id}" chỉ nhận ${HANG_CHO}`)
    if (!pr || !cat || !fl(t, 'candidateGroups') || fl(t, 'assignee') || isReviewTask(t)) problems.push(`Bước "${id}" có dấu gọi số không đầy đủ: cần cả priority, category và nhóm xử lý`)
    else dispatched.push(id)
  }
  const parsed = (id: string): unknown => { if (!Object.hasOwn(objects, id)) return undefined; try { return JSON.parse(objects[id]) } catch { return null } }
  const fieldKinds = fieldKindsOf(doc)
  const hintsOf = fieldHints(objects) as Map<string, string>
  const proc = (byTag(doc, NS.bpmn, 'process') as Element[])[0]
  const starterGroups = fl(proc, 'candidateStarterGroups').split(',').map((s) => s.trim()).filter(Boolean)
  for (const p of switchProblems({
    congKhai: parsed('congKhai'), hangCho: parsed('hangCho'), caNhan: parsed('caNhan'),
    luuTru: Object.hasOwn(objects, 'luuTru') ? (/^\d{1,4}$/.test(objects.luuTru) ? Number(objects.luuTru) : NaN) : undefined,
    starters: starterGroups.length ? starterGroups : null,
    startFields: startForm(doc).map(({ id, type }) => ({ id, type: id === 'attachment' ? 'file' : fieldKinds[id] ?? type, hint: hintsOf.get(id) })),
    dispatched,
    blocks: [
      ...(tasksEl.some(isReviewTask) ? ['approval'] : []),
      ...(tasksEl.some((t) => fl(t, 'assignee')) ? ['revise'] : []),
      ...(Object.hasOwn(objects, 'documentTemplate') ? ['issue'] : []),
      ...(Object.keys(objects).some((k) => k.startsWith('ghi_')) ? ['write'] : []),
      ...(Object.keys(objects).some((k) => k.startsWith('screening')) ? ['screening'] : []),
      ...(passkeyStepsOf(doc).length ? ['passkey'] : []),
    ],
    otherFieldIds: tasksEl.flatMap((t) => propsOf(t).map((p) => p.getAttribute('id') as string)).filter((id) => !['decision', 'comment', 'exceptionNote'].includes(id)),
  })) if (p.severity === 'error') problems.push(p.message)
  // The declaration must name the same groups as the step it marks: the counter reads the declaration, Flowable the attribute.
  const sameGroups = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))
  const declared = parsed('hangCho')
  if (declared && typeof declared === 'object' && !Array.isArray(declared)) {
    for (const t of tasksEl.filter((x) => dispatched.includes(x.getAttribute('id') as string))) {
      const id = t.getAttribute('id') as string, d = (declared as Record<string, { groups?: string[]; from?: string }>)[id]
      const attr = fl(t, 'candidateGroups').split(',').map((s) => s.trim())
      if (d && !sameGroups(d.groups ?? [`\${${d.from}}`], attr)) problems.push(`hangCho của bước "${id}" không khớp với nhóm xử lý của bước`)
    }
  }

  // Each plugin task has one plugin_<task id> declaration of the same plugin and major; an enabled plugin's manifest bounds it.
  const staffFields = new Set([...byTag(doc, NS.bpmn, 'startEvent'), ...byTag(doc, NS.bpmn, 'userTask').filter((t) => t.hasAttributeNS(NS.flowable, 'assignee'))]
    .flatMap((o) => byTag(o, NS.flowable, 'formProperty').map((p) => p.getAttribute('id'))))
  for (const task of pluginTasks.keys()) {
    if (!/^[A-Za-z_][A-Za-z0-9_]{0,40}$/.test(task)) problems.push(`Mã bước tiện ích "${task}" chỉ gồm chữ, số và "_", không bắt đầu bằng số`)
    if (!Object.hasOwn(objects, `plugin_${task}`)) problems.push(`Bước tiện ích "${task}" thiếu khai báo plugin_${task}`)
  }
  for (const [id, value] of Object.entries(objects)) {
    if (!id.startsWith('plugin_')) continue
    const task = id.slice(7)
    if (!pluginTasks.has(task)) { problems.push(`dataObject "${id}" không thuộc bước tiện ích nào`); continue }
    let p
    try { p = parsePlugin(value) } catch (e) { problems.push(`${id}: ${(e as Error).message}`); continue }
    for (const [k, f] of Object.entries(p.inputs)) {
      if (kinds && Object.hasOwn(kinds, f)) problems.push(`${id}: dữ liệu "${k}" không được lấy từ trường thiết bị "${f}"`)
    }
    const topic = pluginTasks.get(task)
    if (topic !== `plugin.${p.plugin}.v${p.major}`) { problems.push(`${id} khai báo tiện ích "${p.plugin}" bản ${p.major}, không khớp topic "${topic}" của bước`); continue }
    const installed = plugins?.get(topic!)
    if (!installed) continue
    const m = resolveOperation(installed, p)
    if (!m) { problems.push(`${id}: thao tác hoặc phiên bản tiện ích không khớp bản đã cài`); continue }
    if (installed.schema === 2) {
      for (const r of m.reads) if (!Object.hasOwn(p.inputs, r.id)) problems.push(`${id}: chưa chọn dữ liệu cho "${r.label}"`)
      for (const c of m.config) {
        const v = Object.hasOwn(p.config, c.id) ? p.config[c.id] : undefined
        const missing = v === undefined || v === ''
        const valid = c.type === 'long' ? Number.isSafeInteger(v) : c.type === 'enum' ? c.options!.some((o) => o.value === v) : typeof v === 'string'
        if (missing ? c.required : !valid) problems.push(`${id}: thiết lập "${c.label}" không hợp lệ`)
      }
    }
    for (const k of Object.keys(p.config)) if (!m.config.some((c) => c.id === k)) problems.push(`${id}: tiện ích không có thiết lập "${k}"`)
    for (const [k, v] of Object.entries(p.inputs)) {
      if (!m.reads.some((r) => r.id === k)) problems.push(`${id}: tiện ích không đọc dữ liệu "${k}"`)
      else if (!staffFields.has(v)) problems.push(`${id}: dữ liệu "${k}" phải lấy từ một mục của biểu mẫu người nộp hoặc biểu mẫu bước nhập`)
    }
  }

  // The two forms a requester fills in.
  for (const owner of [...byTag(doc, NS.bpmn, 'startEvent'), ...byTag(doc, NS.bpmn, 'userTask').filter((t) => t.hasAttributeNS(NS.flowable, 'assignee'))]) {
    for (const p of byTag(owner, NS.flowable, 'formProperty')) {
      if (APPROVAL_FIELDS.has(p.getAttribute('id') as string)) problems.push(`Biểu mẫu của ${where(owner)} không được khai báo trường "${p.getAttribute('id')}"`)
    }
  }
  // comment and exceptionNote are a reviewer's: a step that writes them without a decision could unlock issuing (issuing.ts).
  for (const t of byTag(doc, NS.bpmn, 'userTask')) {
    const ids = byTag(t, NS.flowable, 'formProperty').map((p) => p.getAttribute('id'))
    if (ids.some((id) => id === 'comment' || id === 'exceptionNote') && !ids.includes('decision')) problems.push(`${where(t)} khai báo trường comment hoặc exceptionNote thì phải có trường decision`)
  }
  for (const t of byTag(doc, NS.bpmn, 'userTask')) {
    // A fixed person would bypass the candidate groups a reviewer is checked against; only the requester's own step has an assignee.
    if (t.hasAttributeNS(NS.flowable, 'assignee') && t.getAttributeNS(NS.flowable, 'assignee') !== '${initiator}') problems.push(`flowable:assignee của ${where(t)} chỉ được là \${initiator}`)
  }
  const form = startForm(doc)
  const known = new Set<string>(['initiator', ...form.map((f) => f.id)])
  const inputs = new Set<string>(['initiator', ...form.filter((f) => f.required).map((f) => f.id)])
  // What the intake derives and the BFF sets besides the form fields (cong-khai.ts bienSinhRa).
  // A blank optional personal field is skipped by the intake, so only required ones always have their derived variables.
  const requiredPersonal = Object.fromEntries(Object.entries(personalOf(objects)).filter(([id]) => form.some((f) => f.id === id && f.required)))
  for (const v of bienSinhRa(requiredPersonal, Object.keys(hangChoOf(objects)).length > 0)) { known.add(v.name); inputs.add(v.name) }
  // A required field of a staff step exists once the step is done, so a later rule table or branch may read it.
  // shortcut: the order (step before table) is checked on the canvas only (flow.ts); check paths here when packs are written by hand.
  for (const t of tasksEl.filter((x) => !isReviewTask(x) && !x.hasAttributeNS(NS.flowable, 'assignee'))) {
    for (const p of propsOf(t)) if (p.getAttribute('required') === 'true') { known.add(p.getAttribute('id') as string); inputs.add(p.getAttribute('id') as string) }
  }
  // Columns a source marks cot_nhom_duyet: the only ones that may name approvers (canvas rules.ts, builder spec.ts).
  const columns = new Set<string>()
  const allCols = new Map<string, [string, string]>() // every lookup column -> [column, view], for messages
  let lookups: LookupDecl[] = []
  try { lookups = parseLookups(objects) } catch (e) { problems.push((e as Error).message) }
  // <l>_<c> of a declared lookup l (only the first `before` lookups) that this install cannot resolve: l's view is not
  // registered (any <l>_…, <l>_found included), or it has no column c. Null for everything else.
  const refOf = (name: unknown, before = lookups.length): { kind: string; value: string; lookup: string } | null => {
    const l = typeof name === 'string' ? lookups.slice(0, before).find((x) => name.startsWith(`${x.name}_`)) : undefined
    if (!l) return null
    const source = Object.hasOwn(sources, l.view) ? sources[l.view] : null
    if (!source) return { kind: 'source', value: l.view, lookup: l.name }
    const column = (name as string).slice(l.name.length + 1)
    return column !== 'found' && !Object.hasOwn(source.cot!, column) ? { kind: 'column', value: column, lookup: l.name } : null
  }
  const fromSender = new Set<string>(['initiator'])
  // Lookups keyed from the sender, or from a column of one that mapping could fix, even when their own source is missing.
  const rooted = new Set<string>()
  for (const [i, l] of lookups.entries()) {
    const via = refOf(l.from, i)
    if (fromSender.has(l.from) || (via && rooted.has(via.lookup))) rooted.add(l.name)
    // Own properties only: "constructor" is a valid view or column name to the lookup syntax.
    const source = Object.hasOwn(sources, l.view) ? sources[l.view] : null
    if (!source) { unresolved({ kind: 'source', value: l.view, lookup: l.name, at: 'lookup' }, `Nguồn dữ liệu "${l.view}" chưa đăng ký trong api.nguon_du_lieu`); continue }
    if (!Object.hasOwn(source.cot!, l.column)) unresolved({ kind: 'column', value: l.column, lookup: l.name, at: 'key' }, `Nguồn "${l.view}" không có cột "${l.column}"`)
    if (!known.has(l.from)) {
      const message = `Tra cứu "${l.name}" dùng biến "${l.from}" chưa có ở bước trước`
      const r = refOf(l.from, i)
      r ? unresolved({ ...r, at: 'from' }, message) : problems.push(message)
    }
    // A requester must not read a colleague's row by typing a key (spec.ts checkLookups does the same for the form).
    // A chain from the sender through a source or column this install lacks is an unresolved reference, not a language problem.
    if (source.ca_nhan !== false && !fromSender.has(l.from) && !rooted.has(refOf(l.from, i)?.lookup!)) problems.push(`Tra cứu "${l.name}": nguồn "${l.view}" chứa dữ liệu cá nhân, chỉ tra theo người gửi hoặc cột của nguồn đã tra từ người gửi`)
    if (rooted.has(l.name)) for (const c of Object.keys(source.cot!)) fromSender.add(`${l.name}_${c}`)
    for (const c of Array.isArray(source.cot_nhom_duyet) ? source.cot_nhom_duyet : []) {
      if (Object.hasOwn(source.cot!, c)) columns.add(`${l.name}_${c}`)
    }
    for (const c of Object.keys(source.cot!)) allCols.set(`${l.name}_${c}`, [c, l.view])
    for (const v of [`${l.name}_found`, ...Object.keys(source.cot!).map((c) => `${l.name}_${c}`)]) { known.add(v); inputs.add(v) }
  }
  writeProblems(doc, objects, { sources, known: new Set([...known, ...fieldIds]), problems, unresolved })
  const lookupNames = lookups.map((l) => l.name)
  // The lookup worker writes <name>_found and <name>_<column>: a form field there would shadow a looked-up value.
  for (const id of fieldIds) {
    const l = lookupNames.find((n) => id.startsWith(`${n}_`))
    if (l) problems.push(`Trường "${id}" nằm trong vùng tên "${l}_…" của tra cứu "${l}"`)
  }
  // A ${…} group must come from looked-up data (e.g. the head of the unit): a form value would let the submitter
  // choose who approves.
  for (const t of byTag(doc, NS.bpmn, 'userTask')) {
    const groups = t.getAttributeNS(NS.flowable, 'candidateGroups')
    if (!groups || GROUPS.test(groups)) continue
    const name = VARIABLE.test(groups) ? groups.slice(2, -1) : null
    const vars = name === null ? null : columns.has(name) ? [name] : approvers.get(name)
    if (vars?.every((v) => columns.has(v))) continue
    // A lookup column (or approver output over one) that the source does not mark as an approval group.
    const bad = vars?.find((v) => !columns.has(v) && allCols.has(v)) ?? (allCols.has(name!) ? name : null)
    if (bad) { problems.push(`candidateGroups của ${where(t)}: cột "${allCols.get(bad)![0]}" của nguồn "${allCols.get(bad)![1]}" không được đánh dấu là nhóm duyệt`); continue }
    const message = `candidateGroups của ${where(t)}: danh sách nhóm cố định hoặc đúng một \${<tra cứu>_<cột>}`
    const r = name === null ? null : refOf(name)
    r ? unresolved({ ...r, at: 'group', element: t.getAttribute('id') }, message) : problems.push(message)
  }
  if (objects.screeningRule !== undefined && !decisions.includes(objects.screeningRule)) problems.push('screeningRule phải là mã của một bước DMN trong quy trình')
  if (objects.documentTemplate !== undefined && !templates.includes(objects.documentTemplate)) {
    unresolved({ kind: 'template', value: objects.documentTemplate, at: 'template', element: 'documentTemplate' }, `Không có mẫu văn bản "${objects.documentTemplate}"`)
  }
  problems.push(...screeningProblems(objects, form.map((f) => f.id), lookupNames,
    byTag(doc, NS.bpmn, 'serviceTask').some((t) => t.getAttributeNS(NS.flowable, 'topic') === 'ai-screen')))
  if (objects.moTa !== undefined && chars(objects.moTa) > 300) problems.push('moTa tối đa 300 ký tự')
  if (objects.phongBan !== undefined && chars(objects.phongBan) > 80) problems.push('phongBan tối đa 80 ký tự')
  if (objects.quanLyNhom !== undefined && !GROUPS.test(objects.quanLyNhom)) problems.push('quanLyNhom phải là danh sách nhóm cố định, cách nhau bằng dấu phẩy')
  const hinted = new Set<string>()
  for (const h of hintLines(objects)) {
    if (!h.id || !h.text) problems.push(`goiYMuc: dòng "${h.line}" phải có dạng mã_trường = gợi ý`)
    else if (!fieldIds.includes(h.id)) problems.push(`goiYMuc: không có trường "${h.id}"`)
    else if (hinted.has(h.id)) problems.push(`goiYMuc: trường "${h.id}" có hai gợi ý`)
    else if (chars(h.text) > HINT_MAX) problems.push(`goiYMuc: gợi ý của "${h.id}" tối đa ${HINT_MAX} ký tự`)
    if (h.id) hinted.add(h.id)
  }
  for (const name of ['ledgerAmount', 'ledgerUnit']) {
    if (objects[name] !== undefined && !known.has(objects[name])) {
      const message = `${name} trỏ tới biến "${objects[name]}" không có`
      const r = refOf(objects[name])
      r ? unresolved({ ...r, at: 'ledger', element: name }, message) : problems.push(message)
    }
  }
  // taken: every variable the process already has (data objects included), which a DMN output must not overwrite.
  // uuTien is the one derived name a rule table may write: that is how a pack ranks its queue.
  const context: BpmnValidationContext = { key, decisions: [...new Set(decisions)], inputs, lookupNames, taken: new Set([...known, ...fieldIds, ...Object.keys(objects)].filter((v) => v !== 'uuTien')), refOf }
  return { problems, places: placeProblems(doc), refs, context }
}

const WRITE_PLACE = 'Bước "Ghi vào dữ liệu phòng ban" phải nằm sau bước duyệt và chỉ dẫn tới kết quả được duyệt'

// Where an answer leads: a refusal never only to approved ends, an approval never only to rejected ones. And where write and issuing
// steps stand: only behind an approval that approved, and a write step only on the way to an approved end.
// Kept out of checkLanguage: a file that breaks this still opens on the canvas, which names the step and the way to change.
function placesOf(doc: Document): { problems: string[]; warnings: string[] } {
  const g = flowGraph(doc)
  const byTopic = (topic: string): string[] => byTag(doc, NS.bpmn, 'serviceTask').filter((t) => t.getAttributeNS(NS.flowable, 'topic') === topic).map((t) => t.getAttribute('id') as string)
  const writes = byTopic('ghi-du-lieu'), issues = byTopic('issue-document')
  const paths = [...defaultProblems(doc), ...(writes.length + issues.length ? pathProblems(doc) : [])]
  if (g.start === null) return { problems: paths, warnings: [] }
  const endsFrom = (id: string): string[] => {
    const seen = new Set<string>([id])
    for (const at of seen) for (const t of g.next.get(at) ?? []) seen.add(t)
    return [...seen].filter((x) => g.nodes.get(x)?.kind === 'endEvent')
  }
  type Way = { id: string; to: string; when: { var: string; op: string; value?: unknown }[] }
  const flows = new Map<string, Way[]>()
  for (const f of byTag(doc, NS.bpmn, 'sequenceFlow')) {
    const cond = byTag(f, NS.bpmn, 'conditionExpression')[0]?.textContent?.trim()
    const [, name, op, value] = /^\$\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*(==|!=)\s*'([^']*)'\s*\}$/.exec(cond ?? '') ?? []
    const from = f.getAttribute('sourceRef') as string, to = f.getAttribute('targetRef') as string
    if (g.nodes.has(to)) flows.set(from, [...flows.get(from) ?? [], { id: f.getAttribute('id') as string, to, when: name ? [{ var: name, op: op!, value }] : [] }])
  }
  const fallback = new Map(byTag(doc, NS.bpmn, 'exclusiveGateway').map((x) => [x.getAttribute('id') as string, x.getAttribute('default') || null]))
  const answersOf = new Map(byTag(doc, NS.bpmn, 'userTask').map((t) => [t.getAttribute('id') as string, byTag(t, NS.flowable, 'formProperty').filter((p) => p.getAttribute('id') === 'decision')
    .flatMap((p) => byTag(p, NS.flowable, 'value').map((v) => v.getAttribute('id') as string))]))
  const open = (id: string, decision?: string): Way[] => {
    const all = flows.get(id) ?? [], other = fallback.get(id)
    if (decision === undefined) return all
    // Only a gateway takes one way; any other step goes every way whose condition holds.
    if (!fallback.has(id)) return all.filter((f) => openWays([f], decision).has(f.id))
    const ways = openWays(all.filter((f) => f.id !== other), decision)
    return all.filter((f) => ways.has(f.id === other ? 'otherwise' : f.id))
  }
  const waysFrom = (id: string, decision?: string): Out[] => {
    const { review, supplement } = g.nodes.get(id)!
    const timers = (g.next.get(id) ?? []).filter((t) => g.nodes.get(t)?.attachedTo === id).map((to): Out => ({ to, ...(review && { answer: null }) }))
    if (!review) return [...open(id, decision).map(({ to }): Out => ({ to, ...(supplement && { answer: EDITED }) })), ...timers]
    const answers = answersOf.get(id)!
    return [...(answers.length ? answers : ['?']).flatMap((answer) => open(id, answer).map(({ to }) => ({ to, answer }))), ...timers]
  }
  const nameOf = (id: string): string => g.nodes.get(id)?.name || (writes.includes(id) ? 'Ghi vào dữ liệu phòng ban' : issues.includes(id) ? 'Cấp văn bản' : id)
  const wrong = unapprovedWays(g.start, waysFrom, [...writes, ...issues])
  const problems = [...writes, ...issues].flatMap((id) => {
    const ways = wrong.get(id) ?? [], write = writes.includes(id)
    if (write && !ways.length && endsFrom(id).some((e) => outcomeOf(e) !== 'approved')) return [WRITE_PLACE]
    return ways.map(({ passed }) => (passed ? unapprovedText(passed, id, nameOf) : write ? WRITE_PLACE : `Có đường tới bước "${nameOf(id)}" mà không qua bước duyệt nào`))
  })
  const form = new Map([...byTag(doc, NS.bpmn, 'startEvent'), ...byTag(doc, NS.bpmn, 'userTask')].map((e) => [e.getAttribute('id') as string,
    new Map(byTag(e, NS.flowable, 'formProperty').filter((p) => p.getAttribute('writable') !== 'false').map((p) => [p.getAttribute('id') as string, p.getAttribute('name')]))]))
  const fieldsOf = (id: string): string[] => (g.nodes.get(id)!.review ? [] : [...form.get(id)?.keys() ?? []])
  const objects = dataObjects(doc)
  const warnings = [...writes, ...issues].flatMap((id) => {
    let used: Set<string> | null = null // a paper may print any value
    if (writes.includes(id)) {
      try { const w = parseWrite(objects[`ghi_${id}`]); used = writeUses([w.key.from, ...w.fields.flatMap((f) => f.from ?? [])], parseLookups(objects)) } catch { return [] } // validateBpmn says what is wrong with it
    }
    return rewrites([...g.nodes.keys()], waysFrom, fieldsOf, id).filter((r) => !used || used.has(r.field)).map((r) => rewriteText(r, form.get(r.step)!.get(r.field) || r.field, id, nameOf))
  })
  // Behind a split another way may end the case, so only the steps every case is alone at are judged.
  const split = splitsAt(doc), alone = new Set([g.start])
  for (const id of alone) if (!split.has(id)) for (const to of g.next.get(id) ?? []) alone.add(to)
  const against = answersAgainst(g.start, waysFrom, (id) => (g.nodes.get(id)!.kind === 'endEvent' ? outcomeOf(id) : null)).filter((a) => alone.has(a.step)).map((a) => againstText(a, nameOf))
  return { problems: [...paths, ...against, ...problems], warnings }
}
export const placeProblems = (doc: Document): string[] => placesOf(doc).problems
export const placeWarnings = (doc: Document): string[] => placesOf(doc).warnings

// A write block (Liên thông, luồng ghi): its ghi_<id> declaration, a registered source with those columns, values from the forms
// or looked-up data. Where it may stand: placeProblems.
function writeProblems(doc: Document, objects: Record<string, string>, { sources, known, problems, unresolved }: { sources: SourceRegistry; known: Set<string>; problems: string[]; unresolved: UnresolvedFn }): void {
  const tasks = byTag(doc, NS.bpmn, 'serviceTask').filter((t) => t.getAttributeNS(NS.flowable, 'topic') === 'ghi-du-lieu').map((t) => t.getAttribute('id') as string)
  for (const id of Object.keys(objects)) if (id.startsWith('ghi_') && !tasks.includes(id.slice(4))) problems.push(`dataObject "${id}" không thuộc bước ghi dữ liệu nào`)
  if (!tasks.length) return
  for (const id of tasks) {
    let w: WriteDecl
    try { w = parseWrite(objects[`ghi_${id}`]) } catch (e) { problems.push(`ghi_${id}: ${(e as Error).message}`); continue }
    for (const v of [w.key.from, ...w.fields.filter((f) => f.from).map((f) => f.from!)]) {
      if (!known.has(v)) problems.push(`ghi_${id}: biến "${v}" không phải mục biểu mẫu hay dữ liệu tra cứu của quy trình`)
    }
    const source = Object.hasOwn(sources, w.view) ? sources[w.view] : null
    if (!source) { unresolved({ kind: 'source', value: w.view, at: 'ghi', element: id }, `Nguồn dữ liệu "${w.view}" chưa đăng ký trong api.nguon_du_lieu`); continue }
    for (const c of [w.key.column, ...w.fields.map((f) => f.column)]) if (!Object.hasOwn(source.cot!, c)) problems.push(`ghi_${id}: nguồn "${w.view}" không có cột "${c}"`)
  }
}

export function validateBpmn(xml: unknown, sources: SourceRegistry, templates: readonly string[] = availableTemplates(), approvers: Map<string, string[]> = new Map(), plugins: Map<string, PluginManifest> | null = new Map()): BpmnValidationContext {
  const { problems, places, context } = readBpmn(xml, sources, templates, approvers, plugins)
  if (problems.length + places.length) fail([...problems, ...places])
  return context
}

const kids = (el: Node, name: string): Element[] => all(el.childNodes).filter((c) => c.nodeType === 1 && (c as Element).namespaceURI === NS.dmn && (c as Element).localName === name) as Element[]
const textOf = (el: Element | undefined): string => (el && kids(el, 'text')[0]?.textContent!.trim()) ?? ''

// Names of the outputs a ${name} approval group may read: group/data values only, and a catch-all row whose cell is one of
// them, so the group is always set (the same rule as canvas/output-values.ts approverEligible, read from the file).
export function approverOutputs(dmns: readonly string[]): Map<string, string[]> {
  const names = new Map<string, string[]>() // output name -> its data variables, which the caller must find among the lookup columns
  const declared = new Map<string, number>() // output name -> how many outputs, in any table or file, declare it: a repeat is never eligible
  for (const xml of dmns) {
    let doc: Document | null
    try { doc = Buffer.byteLength(String(xml)) > MAX_FILE ? null : parseXml(xml) } catch { doc = null }
    for (const table of doc ? byTag(doc, NS.dmn, 'decisionTable') : []) {
      const rules = kids(table, 'rule').filter((r) => kids(r, 'inputEntry').every((e) => textOf(e) === '-'))
      kids(table, 'output').forEach((o, i) => {
        declared.set(o.getAttribute('name') as string, (declared.get(o.getAttribute('name') as string) ?? 0) + 1)
        const vs = kids(o, 'extensionElements').flatMap((e) => all(e.childNodes).filter((c) => isEl(c, NS.values, 'values')))
          .flatMap((v) => all(v.childNodes).filter((c) => isEl(c, NS.values, 'value')))
        const cells = vs.map((v) => (v.getAttribute('from') === 'data' ? v.getAttribute('var') : JSON.stringify(v.getAttribute('code'))))
        // Every row must give a listed value ("" is refused): a row without an approver would leave the task to anyone.
        if ((o.getAttribute('typeRef') || 'string') === 'string' && (table.getAttribute('hitPolicy') === 'FIRST' || kids(table, 'rule').length === 1) && vs.length && vs.every((v) => ['group', 'data'].includes(v.getAttribute('from') as string))
          && rules.some((r) => cells.includes(textOf(kids(r, 'outputEntry')[i])))
          && kids(table, 'rule').every((r) => cells.includes(textOf(kids(r, 'outputEntry')[i])))) {
          names.set(o.getAttribute('name') as string, vs.filter((v) => v.getAttribute('from') === 'data').map((v) => v.getAttribute('var') as string))
        }
      })
    }
  }
  for (const [name, n] of declared) if (n > 1) names.delete(name)
  return names
}

// A comma list split in one left-to-right pass; a comma inside double quotes does not split.
function splitList(text: string): string[] {
  const items: string[] = []
  let quoted = false
  let from = 0
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '"') quoted = !quoted
    else if (text[i] === ',' && !quoted) { items.push(text.slice(from, i).trim()); from = i + 1 }
  }
  items.push(text.slice(from).trim())
  return items
}
// A number as the canvas writes it: the one spelling String(Number(x)) gives.
const canonical = (x: string): boolean => /^-?\d+(\.\d+)?$/.test(x) && x === String(Number(x))

export function validateDmn(xml: unknown, context: DmnContext): { keys: string[] } {
  if (!(context.taken instanceof Set)) throw new TypeError('validateDmn needs the validateBpmn result (taken)')
  const { problems, keys } = readDmn(xml, context)
  if (problems.length) fail(problems)
  return { keys }
}

function readDmn(xml: unknown, { inputs, lookupNames, taken, refOf = () => null }: DmnContext): { problems: string[]; refs: IndexedRef[]; keys: string[] } {
  const problems: string[] = []
  const refs: IndexedRef[] = []
  const unresolved: UnresolvedFn = (entry, message) => { refs.push({ ...entry, message, index: problems.length }); problems.push(message) }
  const doc = readDoc(xml, problems)
  if (!isEl(doc.documentElement, NS.dmn, 'definitions')) problems.push('Phần tử gốc phải là <definitions> của DMN')
  for (const node of walk(doc)) {
    if (node.nodeType === 1) {
      if ((node as Element).namespaceURI === NS.values) {
        const ok = (node as Element).localName === 'values' ? isEl(node.parentNode, NS.dmn, 'extensionElements') : (node as Element).localName === 'value' && isEl(node.parentNode, NS.values, 'values')
        if (!ok) problems.push(`Phần tử DMN không được phép: ${where(node)}`)
      } else if ((node as Element).namespaceURI !== NS.dmn || !DMN_TAGS.has((node as Element).localName)) problems.push(`Phần tử DMN không được phép: ${where(node)}`)
      else {
        const parents = DMN_PARENT[(node as Element).localName]
        const parent = node.parentNode
        if (parents.length ? !parents.some((p) => isEl(parent, NS.dmn, p)) : parent !== doc) problems.push(`Phần tử DMN không được phép ở vị trí này: ${where(node)}`)
        const one = DMN_ONE[(node as Element).localName]
        if (one && kids(node, one).length > 1) problems.push(`DMN: ${where(node)} chỉ được có một <${one}>`)
        if ((node as Element).localName === 'output') for (const x of ['extensionElements', 'outputValues']) if (kids(node, x).length > 1) problems.push(`DMN: ${where(node)} chỉ được có một <${x}>`)
        if ((node as Element).localName === 'extensionElements' && all(node.childNodes).filter((c) => c.nodeType === 1).length > 1) problems.push(`DMN: ${where(node)} chỉ được có một <values>`)
      }
      for (const a of all((node as Element).attributes)) {
        if (isNamespaceDecl(a)) continue
        const allowed = (node as Element).namespaceURI === NS.values ? ((node as Element).localName === 'value' ? DX_ATTRS : new Set<string>())
          : ['extensionElements', 'outputValues'].includes((node as Element).localName) ? new Set(['id']) : DMN_ATTRS
        if (a.namespaceURI || !allowed.has(a.localName)) problems.push(`Thuộc tính DMN không được phép: ${a.name} trên ${where(node)}`)
      }
      const hit = (node as Element).getAttribute('hitPolicy')
      if (hit && !['COLLECT', 'FIRST', 'UNIQUE'].includes(hit)) problems.push(`hitPolicy "${hit}" chưa hỗ trợ`)
      const type = (node as Element).getAttribute('typeRef')
      if (type && !['string', 'number', 'boolean'].includes(type)) problems.push(`typeRef "${type}" chưa hỗ trợ`)
    }
    if (isText(node) && /[$#]\{/.test(node.data)) problems.push(`Biểu thức không được phép trong DMN: "${node.data.trim().slice(0, 80)}"`)
  }
  const lookupOf = (name: string) => lookupNames.find((n) => name.startsWith(`${n}_`) && name !== `${n}_found`)
  const keys: string[] = []
  for (const decision of byTag(doc, NS.dmn, 'decision')) {
    const key = decision.getAttribute('id') as string
    keys.push(key)
    if (!DECISION_KEY.test(key)) problems.push(`Mã DMN "${key}" không hợp lệ (chữ, số, "_" đơn; "__" dành cho hệ thống)`)
    // Deploy appends "__<32 hex>"; Flowable stores the key in a varchar(255).
    else if (key.length > MAX_DECISION_KEY) problems.push(`Mã DMN "${key.slice(0, 20)}…" dài quá ${MAX_DECISION_KEY} ký tự`)
    const table = kids(decision, 'decisionTable')[0]
    if (!table) { problems.push(`DMN ${key}: thiếu decisionTable`); continue }
    const names = kids(table, 'input').map((i) => textOf(kids(i, 'inputExpression')[0]))
    for (const n of names) {
      // Flowable evaluates each input entry as #{<input text> <entry>} (ELInputEntryExpressionPreParser), and the
      // entry is checked below: the input text must be a plain variable name, or it is a JUEL call.
      if (!NAME.test(n)) problems.push(`DMN ${key}: đầu vào "${n}" phải là tên biến (chữ, số, "_")`)
      else if (!inputs.has(n)) {
        const message = `DMN ${key}: đầu vào "${n}" không có (chỉ dùng trường bắt buộc của form, initiator hoặc cột tra cứu)`
        const r = refOf(n)
        r ? unresolved({ ...r, at: 'input', decision: key }, message) : problems.push(message)
      }
    }
    const outputs = kids(table, 'output')
    // A single matched row is written back with execution.setVariable(<output name>, value), whatever the hit policy:
    // an output named like an existing variable (initiator, documentTemplate, a field, a looked-up column) replaces it.
    // "__" is the pinned decision keys' suffix: such a name could replace another table's stored results.
    // The approval fields are read by issuing.ts as an approval or an audit note, whether or not a form declares them.
    for (const o of outputs) {
      const name = o.getAttribute('name') as string
      if (!NAME.test(name) || name.includes('__') || (RESERVED.test(name) && !DMN_OUTPUTS.has(name)) || APPROVAL_FIELDS.has(name) || taken.has(name)
        || lookupNames.some((n) => name.startsWith(`${n}_`))) {
        problems.push(`DMN ${key}: tên kết quả "${name}" phải là tên biến mới (không trùng biến của quy trình hay tên dành riêng)`)
      }
    }
    // Per output: the placetflow:value entries, the data variables among them, and the outputValues list (null when absent).
    const dxValues = (o: Element) => kids(o, 'extensionElements').flatMap((e) => all(e.childNodes).filter((c) => isEl(c, NS.values, 'values')))
      .flatMap((v) => all(v.childNodes).filter((c) => isEl(c, NS.values, 'value')))
    const cols = outputs.map((o) => {
      const type = o.getAttribute('typeRef')
      const values = dxValues(o)
      for (const v of values) {
        const from = v.getAttribute('from') as string
        const code = v.getAttribute('code') as string
        const grammar = from === 'group' ? GROUP : from === 'choice' ? ENUM_ID : CODE
        const bad = !DX_FROM.has(from) || (from !== 'custom' && type !== 'string')
          || (from === 'data' ? v.hasAttribute('code') || !NAME.test(v.getAttribute('var') as string) || !lookupOf(v.getAttribute('var') as string) : !v.hasAttribute('code') || v.hasAttribute('var')
            || (type === 'number' ? !canonical(code) : type === 'boolean' ? !['true', 'false'].includes(code) : !grammar.test(code) || code.length > 64))
          || (from !== 'choice' && v.hasAttribute('field')) || (from === 'choice' && !(ID.test(v.getAttribute('field') as string) && (v.getAttribute('field') as string).length <= 2000)) // as canvas/shape.ts: ID, MAX_STRING
        if (bad) problems.push(`DMN ${key}: giá trị của kết quả "${o.getAttribute('name')}" không hợp lệ (${v.getAttribute('from')}/${code})`)
      }
      // The same limits as the canvas shape check, so what validates also opens: names, unique codes, at most 50 values.
      const oname = o.getAttribute('name')
      const seen = new Set<string | null>()
      for (const v of values) {
        const label = v.getAttribute('label') as string
        if (v.hasAttribute('label') ? label.length > 200 || label !== label.normalize('NFC') || !label.isWellFormed() || CONTROL.test(label) || /[$#]\{/.test(label) : type === 'string' || !type) {
          problems.push(`DMN ${key}: tên giá trị của kết quả "${oname}" không hợp lệ`)
        }
        const id = v.getAttribute('from') === 'data' ? `data:${v.getAttribute('var')}` : v.getAttribute('code')
        if (seen.has(id)) problems.push(`DMN ${key}: kết quả "${oname}" có giá trị trùng mã`)
        seen.add(id)
      }
      if (type === 'boolean' && values.length && !(values.length === 2 && seen.has('true') && seen.has('false'))) problems.push(`DMN ${key}: kết quả đúng/sai "${oname}" phải có đúng hai giá trị true và false`)
      else if (values.length > 50) problems.push(`DMN ${key}: kết quả "${oname}" có quá 50 giá trị`)
      const ov = kids(o, 'outputValues')[0]
      const listText = ov ? textOf(ov) : null
      if (listText && listText.length > 4096) problems.push(`DMN ${key}: danh sách giá trị của "${o.getAttribute('name')}" quá dài`)
      const list = listText === null ? null : listText.length > 4096 ? [] : splitList(listText)
      if (list && list.some((x) => !OUTPUT.test(x) || (type === 'number' && !canonical(x)))) problems.push(`DMN ${key}: danh sách giá trị của "${o.getAttribute('name')}" phải là hằng ("chuỗi", số, true/false)`)
      // With both, the list must be the placetflow values' codes in order, so the file says one thing.
      if (list && values.length && !values.some((v) => v.getAttribute('from') === 'data')
        && values.map((v) => (type === 'string' ? JSON.stringify(v.getAttribute('code')) : v.getAttribute('code'))).join('\n') !== list.join('\n')) {
        problems.push(`DMN ${key}: danh sách giá trị của "${o.getAttribute('name')}" không khớp với placetflow:values`)
      }
      // Rows may return only a listed value (or an unfilled ""), with or without an outputValues list (a data value forbids the list).
      const declared = kids(o, 'extensionElements').length ? new Set(values.map((v) => (v.getAttribute('from') === 'data' ? v.getAttribute('var') : type === 'string' ? JSON.stringify(v.getAttribute('code')) : v.getAttribute('code')))) : null
      return { list, declared, data: new Set(values.filter((v) => v.getAttribute('from') === 'data').map((v) => v.getAttribute('var'))) }
    })
    for (const rule of kids(table, 'rule')) {
      const entries = kids(rule, 'inputEntry').map(textOf)
      if (entries.length !== names.length) { problems.push(`DMN ${key}: dòng ${where(rule)} thiếu ô điều kiện`); continue }
      const needsGuard = new Set<string>()
      entries.forEach((entry, i) => {
        if (entry === '-') return
        const m = ENTRY.exec(entry)
        if (!m) { problems.push(`DMN ${key}: ô điều kiện "${entry}" không hợp lệ (dùng -, hoặc == != < > <= >= với hằng hay tên biến)`); return }
        const named = NAME.test(m[2]) && !['true', 'false'].includes(m[2]) ? m[2] : null
        if (named && !inputs.has(named)) {
          const message = `DMN ${key}: biến "${named}" không có`
          const r = refOf(named)
          r ? unresolved({ ...r, at: 'entry', decision: key }, message) : problems.push(message)
        }
        for (const v of [names[i], named]) { const l = v && lookupOf(v); if (l) needsGuard.add(l) }
      })
      for (const l of needsGuard) {
        const g = names.indexOf(`${l}_found`)
        if (g < 0 || entries[g] !== '== true') problems.push(`DMN ${key}: dòng ${where(rule)} đọc cột tra cứu "${l}_…" phải có ô ${l}_found == true`)
      }
      const outs = kids(rule, 'outputEntry').map(textOf)
      // A bare name is a data value: declared on the column and read by the table itself.
      const named = (o: string, i: number) => cols[i]?.data.has(o) && names.includes(o)
      const listed = (o: string, i: number) => named(o, i) || o === '""' || (cols[i]?.declared ? cols[i].declared.has(o) : !cols[i]?.list || cols[i].list.includes(o))
      if (outs.length !== outputs.length || outs.some((o, i) => !OUTPUT.test(o) && !named(o, i))) problems.push(`DMN ${key}: kết quả của ${where(rule)} phải là hằng ("chuỗi", số, true/false)`)
      else if (outs.some((o, i) => !listed(o, i))) problems.push(`DMN ${key}: kết quả của ${where(rule)} không nằm trong danh sách giá trị của cột`)
    }
  }
  if (!keys.length) problems.push('Tệp DMN không có <decision>')
  return { problems, refs, keys }
}

// The tables of a try-out only (§7.6). They reach Flowable through this and never through validatePackage, so the name a
// startup cleanup deletes by can never belong to a real process.
export function validateDraftDmn(xml: unknown, context: DmnContext): { keys: string[] } {
  const { keys } = validateDmn(xml, context)
  if (!keys.length || keys.some((k) => !DRAFT_KEY.test(k))) fail(['Bảng chạy thử chỉ được mang mã nhap_<32 hex>_dieuKien, nhap_<32 hex>_capDuyet hoặc nhap_<32 hex>_t<1-9>'])
  return { keys }
}

// validatePackage's rules split for an import (spec §5.6 step 1): problems in the package's own language, and uses of
// what this install lacks, which the import dialog maps. validateBpmn and validatePackage still report both.
function checkPackage({ bpmn, dmns }: ProcessPackageInput, sources: SourceRegistry, templates: readonly string[]): { language: string[]; references: UnresolvedRef[] } {
  const language: string[] = []
  if (dmns.length > 9) language.push('Tối đa 10 tệp mỗi lần tải (1 BPMN + 9 DMN)')
  const b = readBpmn(bpmn, sources, templates, approverOutputs(dmns), null)
  const read = dmns.map((xml) => readDmn(xml, b.context))
  for (const r of [b, ...read]) {
    const taken = new Set(r.refs.map((x) => x.index))
    language.push(...r.problems.filter((_, i) => !taken.has(i)))
  }
  const keys = read.flatMap((r) => r.keys)
  if (keys.some((k) => /^nhap_/i.test(k))) language.push('Mã DMN không được bắt đầu bằng "nhap_": tên này dành cho bản chạy thử')
  if (new Set(keys).size !== keys.length) language.push('Mã DMN bị trùng giữa các tệp')
  const missing = b.context.decisions.filter((k) => !keys.includes(k))
  if (missing.length) language.push(`Thiếu tệp DMN cho: ${missing.join(', ')}`)
  return { language: [...new Set(language)], references: [b, ...read].flatMap((r) => r.refs.map(({ index, ...entry }) => entry)) }
}
export const checkLanguage = (pkg: ProcessPackageInput, sources: SourceRegistry, templates: readonly string[] = availableTemplates()): string[] => checkPackage(pkg, sources, templates).language
export const checkReferences = (pkg: ProcessPackageInput, sources: SourceRegistry, templates: readonly string[] = availableTemplates()): UnresolvedRef[] => checkPackage(pkg, sources, templates).references

export function validatePackage({ bpmn, dmns }: ProcessPackageInput, sources: SourceRegistry, templates: readonly string[] = availableTemplates(), plugins: Map<string, PluginManifest> | null = new Map()): ValidatePackageResult {
  if (dmns.length > 9) fail(['Tối đa 10 tệp mỗi lần tải (1 BPMN + 9 DMN)'])
  const process = validateBpmn(bpmn, sources, templates, approverOutputs(dmns), plugins)
  const keys = dmns.flatMap((xml) => validateDmn(xml, process).keys)
  if (keys.some((k) => /^nhap_/i.test(k))) fail(['Mã DMN không được bắt đầu bằng "nhap_": tên này dành cho bản chạy thử'])
  if (new Set(keys).size !== keys.length) fail(['Mã DMN bị trùng giữa các tệp'])
  const missing = process.decisions.filter((k) => !keys.includes(k))
  if (missing.length) fail([`Thiếu tệp DMN cho: ${missing.join(', ')}`])
  return { key: process.key, decisions: keys }
}
