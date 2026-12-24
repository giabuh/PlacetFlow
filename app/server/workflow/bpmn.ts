// SPDX-License-Identifier: Apache-2.0
import { SEMVER } from '../plugins/manifest.ts'
// Reads what a process declares in its BPMN: data objects (lookups, rule, template) and the start form.
// The deployed BPMN is the only copy of a process's configuration; the BFF keeps none of its own.
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import { HttpError } from '../errors.ts'
import type { DayCount } from './day.ts'
import type { DeviceKind, GwCall, HintLine, LookupDecl, PluginDecl, PluginTaskDecl, ProcessMeta, ScreeningConfig, StartFormProp, WriteDecl, WriteFieldDecl, WriteTaskDecl } from './types.ts'

export const NS = {
  bpmn: 'http://www.omg.org/spec/BPMN/20100524/MODEL',
  flowable: 'http://flowable.org/bpmn',
  dmn: 'https://www.omg.org/spec/DMN/20191111/MODEL/',
  xsi: 'http://www.w3.org/2001/XMLSchema-instance',
  xmlns: 'http://www.w3.org/2000/xmlns/',
  spec: 'https://placetflow.local/spec',
  values: 'https://placetflow.local/values',
} as const
// Diagram interchange namespaces: layout data, safe only inside a top-level bpmndi:BPMNDiagram.
// Flowable reads extension elements by local name whatever their namespace, so a DI element elsewhere
// (e.g. <di:taskListener> in extensionElements) is executed; validate.ts must enforce where they appear.
export const DI_NS = new Set<string>(['http://www.omg.org/spec/BPMN/20100524/DI', 'http://www.omg.org/spec/DD/20100524/DC', 'http://www.omg.org/spec/DD/20100524/DI'])

// "[xmldom warning]\tmsg\n@#[line:1,col:4]" -> "msg @#[line:1,col:4]"; a position xmldom could not fill is dropped.
const cleanError = (msg: unknown): string => String(msg).replace(/^\[xmldom [^\]]*\]\s*/, '').replace(/@#\[[^\]]*undefined[^\]]*\]/, '')
  .replace(/\s+/g, ' ').trim()

export function parseXml(xml: unknown): Document {
  const errors: string[] = []
  const onError = (msg: unknown) => errors.push(cleanError(msg))
  let doc: Document | undefined
  try {
    // xmldom 0.8 reports unclosed tags and bad attributes only as warnings; in text/xml each one is a well-formedness error.
    // A byte-order mark would otherwise become a text node in front of the declaration.
    doc = new DOMParser({ locator: {}, errorHandler: { warning: onError, error: onError, fatalError: onError } })
      .parseFromString(String(xml).replace(/^\uFEFF/, ''), 'text/xml')
  } catch (e) {
    errors.push(cleanError((e as Error).message))
  }
  if (errors.length || !doc?.documentElement) throw new HttpError(400, `Tệp XML không đọc được: ${(errors[0] ?? 'rỗng').slice(0, 200)}`)
  // xmldom keeps text after the root element instead of rejecting it.
  if (all(doc.childNodes).some((n) => (n.nodeType === 3 || n.nodeType === 4) && (n as CharacterData).data.trim())) {
    throw new HttpError(400, 'Tệp XML không đọc được: có nội dung thừa sau phần tử gốc')
  }
  // xmldom keeps the <?xml ...?> declaration as a processing instruction; it is not part of the document.
  if (doc.firstChild?.nodeType === 7 && (doc.firstChild as ProcessingInstruction).target === 'xml') doc.removeChild(doc.firstChild)
  return doc
}

export const serializeXml = (doc: Node): string => new XMLSerializer().serializeToString(doc)
type ItemList<T> = { readonly length: number; item(index: number): T | null } | null | undefined
export const all = <T>(list: ItemList<T>): T[] => Array.from({ length: list?.length ?? 0 }, (_, i) => list!.item(i) as T)
export const byTag = (node: Document | Element, ns: string, name: string): Element[] => all(node.getElementsByTagNameNS(ns, name))

// Pre-order (document order) with an explicit stack: nesting depth is attacker-controlled in uploads.
export function* walk(root: Node): Generator<Node, void, undefined> {
  const stack: Node[] = []
  for (let c = root.lastChild; c; c = c.previousSibling) stack.push(c)
  while (stack.length) {
    const node = stack.pop()!
    yield node
    if (node.nodeType === 1) for (let c = node.lastChild; c; c = c.previousSibling) stack.push(c)
  }
}

export const dataObjects = (doc: Document | Element): Record<string, string> => Object.fromEntries(byTag(doc, NS.bpmn, 'dataObject')
  .map((d) => [d.getAttribute('id') as string, byTag(d, NS.flowable, 'value')[0]?.textContent!.trim() ?? '']))

// Device fields (photo, signature, location, scan) and passkey approval steps ride as two data objects (spec B 1, 4.1).
// Like every reader here these never throw: a missing or unreadable object is none, and the canvas read and validatePackage say why.
export const DEVICE_KINDS: readonly DeviceKind[] = ['photo', 'signature', 'location', 'scan']
const jsonOf = (text: unknown): unknown => { try { return JSON.parse(String(text ?? '')) } catch { return null } }
export const deviceFieldsOf = (doc: Document | Element): Record<string, DeviceKind> => {
  const o = jsonOf(dataObjects(doc).deviceFields)
  return o && typeof o === 'object' && !Array.isArray(o)
    ? Object.fromEntries(Object.entries(o).filter(([, k]) => DEVICE_KINDS.includes(k as DeviceKind))) as Record<string, DeviceKind> : {}
}
const idsOf = (doc: Document | Element, object: string): string[] => {
  const a = jsonOf(dataObjects(doc)[object])
  return Array.isArray(a) ? [...new Set(a.filter((s) => typeof s === 'string'))] as string[] : []
}
export const passkeyStepsOf = (doc: Document | Element): string[] => idsOf(doc, 'passkeySteps')
// Date fields are string properties too, listed apart from deviceFields: a date is typed, so no device rule applies to it.
export const dateFieldsOf = (doc: Document | Element): string[] => idsOf(doc, 'dateFields')
// Number fields that hold the days between two dates of the sender's form, by field id.
export const countedFieldsOf = (objects: Record<string, unknown>): Record<string, DayCount> => {
  const o = jsonOf(objects.countedFields)
  return isPlainObject(o) ? Object.fromEntries(Object.entries(o).filter((e): e is [string, DayCount] => exactly(e[1], ['from', 'to']) && typeof e[1].from === 'string' && typeof e[1].to === 'string')) : {}
}
// "Báo cho" (D62): the groups that learn of each result, by the id of the end. One that cannot be read tells nobody.
export const toldGroupsOf = (objects: Record<string, unknown>): Record<string, string[]> => {
  const o = jsonOf(objects.toldGroups)
  return isPlainObject(o) ? Object.fromEntries(Object.entries(o).filter((e): e is [string, string[]] => Array.isArray(e[1]) && e[1].every((g) => typeof g === 'string'))) : {}
}
// What each declared string property really is, by field id.
export const fieldKindsOf = (doc: Document | Element): Record<string, DeviceKind | 'date'> => ({ ...Object.fromEntries(dateFieldsOf(doc).map((id) => [id, 'date' as const])), ...deviceFieldsOf(doc) })

// What a process says about itself: moTa (description), phongBan (owning office), quanLyNhom (comma-separated groups
// that manage it). An undeclared entry reads as '' / [].
export const processMeta = (objects: Record<string, unknown>): ProcessMeta => ({
  description: String(objects.moTa ?? '').trim(),
  department: String(objects.phongBan ?? '').trim(),
  managers: String(objects.quanLyNhom ?? '').split(',').map((g) => g.trim()).filter(Boolean),
})

const linesOf = (text: unknown): string[] => String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
const listOf = (text: unknown): string[] => String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean)

// What a process asks the AI to do; null when it declares no criteria, so the AI is not called. Data objects are
// written by hand inside XML: indentation and blank lines mean nothing.
export function screeningConfig(objects: Record<string, unknown> | null | undefined): ScreeningConfig | null {
  const criteria = linesOf(objects?.screeningCriteria)
  if (!criteria.length) return null
  const fields = listOf(objects!.screeningFields)
  return { criteria, normal: linesOf(objects!.screeningNormal), fields: fields.length ? fields : ['title', 'note'],
    context: listOf(objects!.screeningContext), attachment: objects!.screeningAttachment === 'true' }
}

// goiYMuc: one "<field id> = <hint>" per line, the hint people read under that field. hintLines keeps every line so
// validate.ts can refuse a bad one; a line without "=" has id null.
export const HINT_MAX = 200
export const hintLines = (objects: Record<string, unknown> | null | undefined): HintLine[] => linesOf(objects?.goiYMuc).map((line) => {
  const at = line.indexOf('=')
  return at < 0 ? { line, id: null, text: '' } : { line, id: line.slice(0, at).trim(), text: line.slice(at + 1).trim() }
})
// A Map, so a field named constructor or __proto__ never reads an inherited value.
export const fieldHints = (objects: Record<string, unknown> | null | undefined): Map<string, string> => new Map(hintLines(objects).filter((h) => h.id && h.text).map((h) => [h.id as string, h.text]))

// A review step: a user task whose form shows a `decision` the person can answer. The one rule for the engine's forms and for the file
// (formRights); a decision that is only shown, or hidden, was given by somebody else.
export const isReview = (form: unknown): boolean => Array.isArray(form) && form.some((p: { id?: string | null; writable?: boolean; readable?: boolean }) => p.id === 'decision' && p.writable === true && p.readable !== false)
export const formRights = (task: Element): { id: string | null; writable: boolean; readable: boolean }[] => byTag(task, NS.flowable, 'formProperty')
  .map((p) => ({ id: p.getAttribute('id'), writable: p.getAttribute('writable') !== 'false', readable: p.getAttribute('readable') !== 'false' }))

const childElements = (node: Node | null | undefined): Element[] => all(node?.childNodes).filter((n) => n.nodeType === 1) as Element[]

// Flowable takes the start form from the process's none start event (no *EventDefinition child).
export function startForm(doc: Document | Element): StartFormProp[] {
  const start = childElements(byTag(doc, NS.bpmn, 'process')[0]).find((e) => e.namespaceURI === NS.bpmn && e.localName === 'startEvent'
    && !childElements(e).some((c) => c.localName.endsWith('EventDefinition')))
  return start ? byTag(start, NS.flowable, 'formProperty').map((p) => ({
    id: p.getAttribute('id') as string, type: p.getAttribute('type') || 'string', required: p.getAttribute('required') === 'true',
  })) : []
}

const LOOKUP_ID = /^lookup_(\d+)_([a-z]+)$/
const LOOKUP_SPEC = /^([a-z][a-z0-9_]*):([a-z][a-z0-9_]*)=([a-zA-Z][a-zA-Z0-9_]*)$/

// lookup_<n>_<name> = "<view>:<column>=<variable>", run in <n> order so a later lookup can use an earlier one's columns.
// A shared order would leave the run order to Flowable's variable map; a shared name would overwrite <name>_* variables.
export function parseLookups(objects: Record<string, unknown>): LookupDecl[] {
  const lookups = Object.entries(objects).flatMap(([id, value]) => {
    const m = LOOKUP_ID.exec(id)
    if (!m) return []
    const s = LOOKUP_SPEC.exec(String(value ?? '').trim())
    if (!s) throw new HttpError(400, `Khai báo tra cứu "${id}" phải có dạng view:cot=bien`)
    return [{ order: Number(m[1]), name: m[2], view: s[1], column: s[2], from: s[3] }]
  }).sort((a, b) => a.order - b.order)
  const orders = new Set<number>()
  const names = new Set<string>()
  for (const { order, name } of lookups) {
    if (orders.has(order)) throw new HttpError(400, `Khai báo tra cứu trùng thứ tự ${order}`)
    if (names.has(name)) throw new HttpError(400, `Khai báo tra cứu trùng tên "${name}"`)
    orders.add(order)
    names.add(name)
  }
  return lookups
}

const WRITE_OBJECT = /^ghi_([A-Za-z_][A-Za-z0-9_-]{0,63})$/
const WRITE_COLUMN = /^[a-z][a-z0-9_]*$/
const WRITE_VAR = /^[a-zA-Z_][a-zA-Z0-9_]*$/
export const WRITE_FIELDS_MAX = 20
const exactly = (o: unknown, keys: readonly string[]): o is Record<string, unknown> => o !== null && typeof o === 'object' && !Array.isArray(o)
  && Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k))

// ghi_<task id> = the JSON of a write block (Liên thông, luồng ghi): which source, add or change a row, the key column and the
// field holding its value, and each column from a field or a fixed value. The worker turns it into a data change ticket.
export function parseWrite(text: unknown): WriteDecl {
  const bad: (why: string) => never = (why) => { throw new HttpError(400, `Khai báo ghi dữ liệu không hợp lệ: ${why}`) }
  let w: unknown = null
  try { w = JSON.parse(String(text ?? '')) } catch { bad('không đọc được JSON') }
  if (!exactly(w, ['view', 'op', 'key', 'fields'])) bad('cần đúng các mục view, op, key, fields')
  if (!WRITE_COLUMN.test(String(w.view))) bad('tên nguồn')
  if (w.op !== 'them' && w.op !== 'sua') bad('thao tác chỉ là them hoặc sua')
  if (!exactly(w.key, ['column', 'from']) || !WRITE_COLUMN.test(String(w.key.column)) || !WRITE_VAR.test(String(w.key.from))) bad('khóa cần column và from')
  if (!Array.isArray(w.fields) || !w.fields.length || w.fields.length > WRITE_FIELDS_MAX) bad(`từ 1 đến ${WRITE_FIELDS_MAX} cột`)
  const seen = new Set<string>([w.key.column as string])
  for (const f of w.fields) {
    const ok = (exactly(f, ['column', 'from']) && WRITE_VAR.test(String(f.from)))
      || (exactly(f, ['column', 'value']) && typeof f.value === 'string' && f.value.length <= 200 && !/[$#]\{/.test(f.value))
    if (!ok || !WRITE_COLUMN.test(String((f as Record<string, unknown>).column))) bad('mỗi cột cần column và from, hoặc column và value')
    if (seen.has((f as { column: string }).column)) bad(`cột "${(f as { column: string }).column}" được nối hai lần`)
    seen.add((f as { column: string }).column)
  }
  return { view: w.view as string, op: w.op, key: { column: w.key.column as string, from: w.key.from as string }, fields: (w.fields as WriteFieldDecl[]).map((f) => ({ ...f })) }
}

// Every ghi_<task id> of a process with the task it belongs to; the first bad one throws.
export const parseWrites = (objects: Record<string, unknown>): WriteTaskDecl[] => Object.entries(objects).flatMap(([id, value]) => {
  const m = WRITE_OBJECT.exec(id)
  return m ? [{ task: m[1], ...parseWrite(value) }] : []
})

const PLUGIN_OBJECT = /^plugin_([A-Za-z_][A-Za-z0-9_]{0,40})$/
const PLUGIN_ID = /^[a-z0-9]+(-[a-z0-9]+)*$/
export const PLUGIN_VALUES_MAX = 20
const valuesOf = (o: unknown): o is Record<string, string | number> => isPlainObject(o) && Object.keys(o).length <= PLUGIN_VALUES_MAX
  && Object.values(o).every((v) => (typeof v === 'string' && v.length <= 2000) || Number.isSafeInteger(v))
const isPlainObject = (o: unknown): o is Record<string, unknown> => o !== null && typeof o === 'object' && !Array.isArray(o)

// plugin_<task id> = the JSON of a plugin block: which plugin and major, its config values, and the form field each read comes from.
export function parsePlugin(text: unknown): PluginDecl {
  const bad: (why: string) => never = (why) => { throw new HttpError(400, `Khai báo bước tiện ích không hợp lệ: ${why}`) }
  let p: unknown = null
  try { p = JSON.parse(String(text ?? '')) } catch { bad('không đọc được JSON') }
  const keys = ['plugin', 'major', 'config', 'inputs']
  if (!exactly(p, keys) && !exactly(p, [...keys, 'operation', 'version'])) bad('cần đúng các mục plugin, major, config, inputs và cặp operation, version nếu có')
  if (Object.hasOwn(p, 'operation') && (typeof p.operation !== 'string' || !/^[a-zA-Z][a-zA-Z0-9]{0,39}$/.test(p.operation)
    || typeof p.version !== 'string' || p.version.length > 80 || !SEMVER.test(p.version))) bad('mã thao tác hoặc phiên bản')
  if (typeof p.plugin !== 'string' || p.plugin.length > 29 || !PLUGIN_ID.test(p.plugin)) bad('mã tiện ích')
  if (!Number.isSafeInteger(p.major) || (p.major as number) < 1) bad('major phải là số nguyên dương')
  if (!valuesOf(p.config)) bad(`config là một đối tượng tối đa ${PLUGIN_VALUES_MAX} giá trị chữ hoặc số`)
  if (!valuesOf(p.inputs) || !Object.values(p.inputs).every((v) => typeof v === 'string')) bad(`inputs là một đối tượng tối đa ${PLUGIN_VALUES_MAX} mục, mỗi mục trỏ tới một mã dữ liệu`)
  return { plugin: p.plugin, major: p.major as number, ...(typeof p.operation === 'string' ? { operation: p.operation, version: p.version as string } : {}), config: { ...p.config }, inputs: { ...p.inputs as Record<string, string> } }
}

// Every plugin_<task id> of a process with the task it belongs to; the first bad one throws.
export const parsePlugins = (objects: Record<string, unknown>): PluginTaskDecl[] => Object.entries(objects).flatMap(([id, value]) => {
  const m = PLUGIN_OBJECT.exec(id)
  return m ? [{ task: m[1], ...parsePlugin(value) }] : []
})

export async function definitionConfig(gw: GwCall, svc: string, definitionId: string): Promise<Record<string, string>> {
  const xml = await gw(svc, `/workflow/repository/process-definitions/${encodeURIComponent(definitionId)}/resourcedata`, { raw: true })
  return dataObjects(parseXml(xml))
}
