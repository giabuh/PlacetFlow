// SPDX-License-Identifier: Apache-2.0
// Reads what a process declares in its BPMN: data objects (lookups, rule, template) and the start form.
// The deployed BPMN is the only copy of a process's configuration; the BFF keeps none of its own.
import { DOMParser, XMLSerializer } from '@xmldom/xmldom'
import { HttpError } from '../errors.js'

export const NS = {
  bpmn: 'http://www.omg.org/spec/BPMN/20100524/MODEL',
  flowable: 'http://flowable.org/bpmn',
  dmn: 'https://www.omg.org/spec/DMN/20191111/MODEL/',
  xsi: 'http://www.w3.org/2001/XMLSchema-instance',
  xmlns: 'http://www.w3.org/2000/xmlns/',
  spec: 'https://dxos.local/spec',
  values: 'https://dxos.local/values',
}
// Diagram interchange namespaces: layout data, safe only inside a top-level bpmndi:BPMNDiagram.
// Flowable reads extension elements by local name whatever their namespace, so a DI element elsewhere
// (e.g. <di:taskListener> in extensionElements) is executed; validate.js must enforce where they appear.
export const DI_NS = new Set(['http://www.omg.org/spec/BPMN/20100524/DI', 'http://www.omg.org/spec/DD/20100524/DC', 'http://www.omg.org/spec/DD/20100524/DI'])

// "[xmldom warning]\tmsg\n@#[line:1,col:4]" -> "msg @#[line:1,col:4]"; a position xmldom could not fill is dropped.
const cleanError = (msg) => String(msg).replace(/^\[xmldom [^\]]*\]\s*/, '').replace(/@#\[[^\]]*undefined[^\]]*\]/, '')
  .replace(/\s+/g, ' ').trim()

export function parseXml(xml) {
  const errors = []
  const onError = (msg) => errors.push(cleanError(msg))
  let doc
  try {
    // xmldom 0.8 reports unclosed tags and bad attributes only as warnings; in text/xml each one is a well-formedness error.
    // A byte-order mark would otherwise become a text node in front of the declaration.
    doc = new DOMParser({ locator: {}, errorHandler: { warning: onError, error: onError, fatalError: onError } })
      .parseFromString(String(xml).replace(/^\uFEFF/, ''), 'text/xml')
  } catch (e) {
    errors.push(cleanError(e.message))
  }
  if (errors.length || !doc?.documentElement) throw new HttpError(400, `Tệp XML không đọc được: ${(errors[0] ?? 'rỗng').slice(0, 200)}`)
  // xmldom keeps text after the root element instead of rejecting it.
  if (all(doc.childNodes).some((n) => (n.nodeType === 3 || n.nodeType === 4) && n.data.trim())) {
    throw new HttpError(400, 'Tệp XML không đọc được: có nội dung thừa sau phần tử gốc')
  }
  // xmldom keeps the <?xml ...?> declaration as a processing instruction; it is not part of the document.
  if (doc.firstChild?.nodeType === 7 && doc.firstChild.target === 'xml') doc.removeChild(doc.firstChild)
  return doc
}

export const serializeXml = (doc) => new XMLSerializer().serializeToString(doc)
export const all = (list) => Array.from({ length: list?.length ?? 0 }, (_, i) => list.item(i))
export const byTag = (node, ns, name) => all(node.getElementsByTagNameNS(ns, name))

// Pre-order (document order) with an explicit stack: nesting depth is attacker-controlled in uploads.
export function* walk(root) {
  const stack = []
  for (let c = root.lastChild; c; c = c.previousSibling) stack.push(c)
  while (stack.length) {
    const node = stack.pop()
    yield node
    if (node.nodeType === 1) for (let c = node.lastChild; c; c = c.previousSibling) stack.push(c)
  }
}

export const dataObjects = (doc) => Object.fromEntries(byTag(doc, NS.bpmn, 'dataObject')
  .map((d) => [d.getAttribute('id'), byTag(d, NS.flowable, 'value')[0]?.textContent.trim() ?? '']))

// What a process says about itself: moTa (description), phongBan (owning office), quanLyNhom (comma-separated groups
// that manage it). An undeclared entry reads as '' / [].
export const processMeta = (objects) => ({
  description: String(objects.moTa ?? '').trim(),
  department: String(objects.phongBan ?? '').trim(),
  managers: String(objects.quanLyNhom ?? '').split(',').map((g) => g.trim()).filter(Boolean),
})

const linesOf = (text) => String(text ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
const listOf = (text) => String(text ?? '').split(',').map((s) => s.trim()).filter(Boolean)

// What a process asks the AI to do; null when it declares no criteria, so the AI is not called. Data objects are
// written by hand inside XML: indentation and blank lines mean nothing.
export function screeningConfig(objects) {
  const criteria = linesOf(objects?.screeningCriteria)
  if (!criteria.length) return null
  const fields = listOf(objects.screeningFields)
  return { criteria, normal: linesOf(objects.screeningNormal), fields: fields.length ? fields : ['title', 'note'],
    context: listOf(objects.screeningContext), attachment: objects.screeningAttachment === 'true' }
}

// goiYMuc: one "<field id> = <hint>" per line, the hint people read under that field. hintLines keeps every line so
// validate.js can refuse a bad one; a line without "=" has id null.
export const HINT_MAX = 200
export const hintLines = (objects) => linesOf(objects?.goiYMuc).map((line) => {
  const at = line.indexOf('=')
  return at < 0 ? { line, id: null, text: '' } : { line, id: line.slice(0, at).trim(), text: line.slice(at + 1).trim() }
})
// A Map, so a field named constructor or __proto__ never reads an inherited value.
export const fieldHints = (objects) => new Map(hintLines(objects).filter((h) => h.id && h.text).map((h) => [h.id, h.text]))

const childElements = (node) => all(node?.childNodes).filter((n) => n.nodeType === 1)

// Flowable takes the start form from the process's none start event (no *EventDefinition child).
export function startForm(doc) {
  const start = childElements(byTag(doc, NS.bpmn, 'process')[0]).find((e) => e.namespaceURI === NS.bpmn && e.localName === 'startEvent'
    && !childElements(e).some((c) => c.localName.endsWith('EventDefinition')))
  return start ? byTag(start, NS.flowable, 'formProperty').map((p) => ({
    id: p.getAttribute('id'), type: p.getAttribute('type') || 'string', required: p.getAttribute('required') === 'true',
  })) : []
}

const LOOKUP_ID = /^lookup_(\d+)_([a-z]+)$/
const LOOKUP_SPEC = /^([a-z][a-z0-9_]*):([a-z][a-z0-9_]*)=([a-zA-Z][a-zA-Z0-9_]*)$/

// lookup_<n>_<name> = "<view>:<column>=<variable>", run in <n> order so a later lookup can use an earlier one's columns.
// A shared order would leave the run order to Flowable's variable map; a shared name would overwrite <name>_* variables.
export function parseLookups(objects) {
  const lookups = Object.entries(objects).flatMap(([id, value]) => {
    const m = LOOKUP_ID.exec(id)
    if (!m) return []
    const s = LOOKUP_SPEC.exec(String(value ?? '').trim())
    if (!s) throw new HttpError(400, `Khai báo tra cứu "${id}" phải có dạng view:cot=bien`)
    return [{ order: Number(m[1]), name: m[2], view: s[1], column: s[2], from: s[3] }]
  }).sort((a, b) => a.order - b.order)
  const orders = new Set()
  const names = new Set()
  for (const { order, name } of lookups) {
    if (orders.has(order)) throw new HttpError(400, `Khai báo tra cứu trùng thứ tự ${order}`)
    if (names.has(name)) throw new HttpError(400, `Khai báo tra cứu trùng tên "${name}"`)
    orders.add(order)
    names.add(name)
  }
  return lookups
}

export async function definitionConfig(gw, svc, definitionId) {
  const xml = await gw(svc, `/workflow/repository/process-definitions/${encodeURIComponent(definitionId)}/resourcedata`, { raw: true })
  return dataObjects(parseXml(xml))
}
