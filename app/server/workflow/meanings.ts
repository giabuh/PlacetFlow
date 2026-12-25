// SPDX-License-Identifier: Apache-2.0
// What a start-form field means: the BPMN data object `fieldMeanings`, "fieldId=meaning, …". The first four are read by the knowledge
// graph (spec B9), one field each. deadline: a date that must not be past when it is sent. wording: text a paper issued again may correct,
// because it says nothing about who is paid, how much or what was approved (documents/issuing.ts). vendorName: asked only of a sender whose
// supplier is not in the list, beside the field with the tax code (sources/suppliers.ts).
// Set by hand on the canvas; the AI builder and its frozen spec format do not know it. Every data object is also a process
// variable, so an instance carries its process's meanings.
import { esc } from '../builder/build.ts'
import type { FieldMeaning } from './types.ts'

export const MEANINGS: readonly FieldMeaning[] = ['amount', 'unit', 'category', 'vendor', 'deadline', 'wording', 'vendorName']
export const GRAPH_MEANINGS: readonly string[] = MEANINGS.slice(0, 4)
export const MEANING_LABEL: Record<FieldMeaning, string> = { amount: 'Số tiền', unit: 'Đơn vị chịu chi', category: 'Loại chi', vendor: 'Nhà cung cấp (mã số thuế)', deadline: 'Hạn: từ hôm nay trở đi', wording: 'Lời văn: được sửa khi cấp lại', vendorName: 'Tên nhà cung cấp chưa có trong danh sách' }

export const formatMeanings = (fields: ReadonlyArray<{ id: string; meaning?: string }>): string => fields.filter((f) => MEANINGS.includes(f.meaning as FieldMeaning)).map((f) => `${f.id}=${f.meaning}`).join(', ')

export function parseMeanings(value: unknown): Record<string, FieldMeaning> {
  const out: Record<string, FieldMeaning> = {}
  for (const part of String(value ?? '').split(',')) {
    const [id, meaning, extra] = part.split('=').map((s) => s.trim())
    if (id && extra === undefined && MEANINGS.includes(meaning as FieldMeaning)) out[id] = meaning as FieldMeaning
  }
  return out
}

export const meaningObjectXml = (value: string): string =>
  `    <dataObject id="fieldMeanings" name="fieldMeanings" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>${esc(value)}</flowable:value></extensionElements>\n    </dataObject>`

// After the lookups, else after quanLyNhom: where builder/build.ts's dataObjectXml would have put a lookup, so a package the
// canvas rewrites keeps its bytes.
export function meaningIndex(objects: readonly string[]): number {
  let at = objects.findIndex((o) => o.includes('id="quanLyNhom"'))
  objects.forEach((o, i) => { if (o.includes('id="lookup_')) at = i })
  return at + 1
}

// The hint people read under each field (bpmn.ts fieldHints), one line per field.
export const hintObjectXml = (hints: Iterable<readonly [string, string]>): string =>
  `    <dataObject id="goiYMuc" name="goiYMuc" itemSubjectRef="xsd:string">\n      <extensionElements><flowable:value>\n${[...hints].map(([id, hint]) => esc(`${id} = ${hint}`)).join('\n')}\n      </flowable:value></extensionElements>\n    </dataObject>`

// After every other data object of a built BPMN, where the canvas writes them.
export function withHints(xml: string, hints: Record<string, string>): string {
  if (!Object.keys(hints).length) return xml
  const end = xml.lastIndexOf('</dataObject>') + '</dataObject>'.length
  return `${xml.slice(0, end)}\n${hintObjectXml(Object.entries(hints))}${xml.slice(end)}`
}

// The same place in a whole built BPMN (scripts/build-bundled.mts): the objects there are joined by newlines.
export function withMeanings(xml: string, value: string): string {
  if (!value) return xml
  let end = -1
  for (const m of xml.matchAll(/ {4}<dataObject id="(?:quanLyNhom|lookup_\d+_[a-z]+)"[\s\S]*?<\/dataObject>/g)) end = m.index! + m[0].length
  if (end < 0) throw new Error('withMeanings: the BPMN has no quanLyNhom data object')
  return `${xml.slice(0, end)}\n${meaningObjectXml(value)}${xml.slice(end)}`
}
