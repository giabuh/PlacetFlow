// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// What a start-form field means to the knowledge graph (spec B9): the BPMN data object `fieldMeanings`, "fieldId=meaning, …".
// Set by hand on the canvas; the AI builder and its frozen spec format do not know it. Every data object is also a process
// variable, so an instance carries its process's meanings.
import { esc } from '../builder/build.ts'

export const MEANINGS = ['amount', 'unit', 'category', 'vendor']
export const MEANING_LABEL = { amount: 'Số tiền', unit: 'Đơn vị chịu chi', category: 'Loại chi', vendor: 'Nhà cung cấp (mã số thuế)' }

export const formatMeanings = (fields) => fields.filter((f) => MEANINGS.includes(f.meaning)).map((f) => `${f.id}=${f.meaning}`).join(', ')

export function parseMeanings(value) {
  const out = {}
  for (const part of String(value ?? '').split(',')) {
    const [id, meaning, extra] = part.split('=').map((s) => s.trim())
    if (id && extra === undefined && MEANINGS.includes(meaning)) out[id] = meaning
  }
  return out
}

export const meaningObjectXml = (value) =>
  `    <dataObject id="fieldMeanings" name="fieldMeanings" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${esc(value)}</flowable:value></extensionElements>\n    </dataObject>`

// After the lookups, else after quanLyNhom: where builder/build.ts's dataObjectXml would have put a lookup, so a package the
// canvas rewrites keeps its bytes.
export function meaningIndex(objects) {
  let at = objects.findIndex((o) => o.includes('id="quanLyNhom"'))
  objects.forEach((o, i) => { if (o.includes('id="lookup_')) at = i })
  return at + 1
}

// The same place in a whole built BPMN (scripts/build-bundled.mts): the objects there are joined by newlines.
export function withMeanings(xml, value) {
  if (!value) return xml
  let end = -1
  for (const m of xml.matchAll(/ {4}<dataObject id="(?:quanLyNhom|lookup_\d+_[a-z]+)"[\s\S]*?<\/dataObject>/g)) end = m.index + m[0].length
  if (end < 0) throw new Error('withMeanings: the BPMN has no quanLyNhom data object')
  return `${xml.slice(0, end)}\n${meaningObjectXml(value)}${xml.slice(end)}`
}
