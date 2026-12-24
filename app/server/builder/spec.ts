// SPDX-License-Identifier: Apache-2.0
// The strict check of a ProcessSpec (spec §6.4). It runs after normalizeSpec and before build, and answers in plain
// Vietnamese on the step and field the form shows. The validator stays the last barrier, but it does not check meaning:
// `soTien > "abc"` passes it and then strands a request at run time. Field paths are dotted: fields.0.name.
import { camel, MAX_PROCESS_KEY, LIMITS, normalizeSpec, SPEC_VERSION } from './spec-normalize.ts'
import { build } from './build.ts'
import { RESERVED } from '../workflow/validate.ts'
import { NS, byTag } from '../workflow/bpmn.ts'
import { availableTemplates } from '../workflow/templates.ts'
import { mayStayEmpty } from '../canvas/lookup-key.ts'
import type { ProcessSpec, SourceDef, SourceRegistry, SpecValidationError } from './types.ts'

type AddError = (step: number, field: string, message: string) => void
type VarInfo = { kind: string; values?: unknown[]; lookup?: string; found?: boolean }

const STEP_OF = { key: 1, specVersion: 1, nextFieldNo: 2, nextStepNo: 5, name: 1, description: 1, department: 1, managers: 1, starterGroups: 1, openToAll: 1,
  fields: 2, lookups: 3, rules: 4, routing: 5, approvals: 5, supplementName: 5, ai: 6, document: 6 }
const ROOT_KEYS = Object.keys(STEP_OF)
const NAME_MAX = 100
export const ID = /^[a-zA-Z][a-zA-Z0-9_]*$/
export const ENUM_ID = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/
export const LOOKUP_NAME = /^[a-z]+$/
export const VIEW_OR_COLUMN = /^[a-z][a-z0-9_]*$/
export const GROUP = /^[a-z0-9-]+$/
// No hyphen at the end or twice: camel() drops them, so "a-" and "a" would be one decision key.
export const KEY = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/
const STEP_ID = /^[a-z][a-zA-Z0-9]*Review$/
const FLOW_VALUE = /^[a-z0-9-]+$/
const NUMBER = /^-?\d+(\.\d+)?$/
const OPS = new Set(['==', '!=', '<', '>', '<=', '>='])
const EQUALITY = new Set(['==', '!='])
export const UNSAFE_LITERAL = /["\\$#{}]/
// U+FFFE and U+FFFF are not XML 1.0: Flowable's parser refuses the file, though xmldom reads it.
export const CONTROL = /[\p{Cc}\uFFFE\uFFFF]/u
// No real key is near this. Each string under a key carries its path, so a long one would be copied thousands of times.
const MAX_KEY_LENGTH = 100
const MAX_ERRORS = 100
export const NOT_FIELD_IDS = new Set(['moTa', 'phongBan', 'quanLyNhom', 'goiYMuc', 'reason', 'decision', 'comment', 'exceptionNote', '__proto__', 'constructor', 'prototype'])
export const DECISIONS = new Set(['duyet', 'tu-choi', 'bo-sung'])
const BAD_STEMS = new Set(['issue', 'issued', 'recheck'])
export const FIELD_TYPES = new Set(['string', 'long', 'date', 'enum', 'file'])

const chars = (text: unknown): number => [...String(text).normalize('NFC')].length
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const blank = (v: unknown): boolean => typeof v !== 'string' || !v.trim()
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

// Every string of the spec, values and keys, wherever it sits: no expression may reach the XML, and the file must read the same to xmldom and Flowable.
const KEY_TOO_LONG = Symbol('key too long')
function* strings(value: unknown, path: string, depth = 0): Generator<[string, string | null | typeof KEY_TOO_LONG]> {
  if (typeof value === 'string') yield [path, value]
  else if (depth > 8) yield [path, null]
  else if (Array.isArray(value)) for (const [i, v] of value.entries()) yield* strings(v, `${path}[${i}]`, depth + 1)
  else if (isObject(value)) {
    for (const [k, v] of Object.entries(value)) {
      if (k.length > MAX_KEY_LENGTH) { yield [path || 'name', KEY_TOO_LONG]; continue }
      const at = path ? `${path}.${k}` : k
      yield [at, k]
      yield* strings(v, at, depth + 1)
    }
  }
}
// Own keys only: a root key named "constructor" must not answer with a function as its step.
const stepOfPath = (path: string): number => {
  const root = /^[a-zA-Z]+/.exec(path)?.[0]
  return root && Object.hasOwn(STEP_OF, root) ? STEP_OF[root as keyof typeof STEP_OF] : 1
}
// Only a whole number reads as a version: JSON can hold { "toString": 1 }, which String() throws on, and 1e999 is Infinity.
const shown = (v: unknown): string => (Number.isSafeInteger(v) ? String(v) : 'không rõ')

// What a condition may read. kind is number, text or boolean; values lists the ids of an enum field. Only a required
// field, the initiator or a lookup variable can be an input: a missing DMN variable gives no match, which reads as a pass.
function variablesOf(spec: Record<string, unknown>, sources: SourceRegistry): Map<string, VarInfo> {
  const vars = new Map<string, VarInfo>([['initiator', { kind: 'text' }]])
  for (const f of list(spec.fields)) {
    if (!isObject(f) || !f.required || f.type === 'file') continue
    vars.set(f.id as string, { kind: f.type === 'long' ? 'number' : 'text', values: f.type === 'enum' ? list(f.values).map((v) => (v as Record<string, unknown> | null | undefined)?.id) : undefined })
  }
  for (const l of list(spec.lookups)) {
    const cot = sourceOf(sources, (l as Record<string, unknown> | null | undefined)?.view)?.cot
    if (!cot || typeof (l as Record<string, unknown>).name !== 'string') continue
    vars.set(`${(l as Record<string, unknown>).name}_found`, { kind: 'boolean', lookup: (l as Record<string, unknown>).name as string, found: true })
    for (const [c, { kieu }] of Object.entries(cot)) vars.set(`${(l as Record<string, unknown>).name}_${c}`, { kind: kieu === 'text' ? 'text' : kieu, lookup: (l as Record<string, unknown>).name as string })
  }
  return vars
}
const sourceOf = (sources: SourceRegistry, view: unknown): SourceDef | null => (typeof view === 'string' && Object.hasOwn(sources, view) ? sources[view] : null)
const isPersonal = (source: SourceDef): boolean => source.ca_nhan !== false

function checkConditions(when: unknown, path: string, step: number, vars: Map<string, VarInfo>, add: AddError): string[] {
  if (!Array.isArray(when) || !when.length) { add(step, path, 'Cần ít nhất một điều kiện'); return [] }
  const seen = new Set<unknown>()
  const read = new Set<string>()
  when.forEach((c, i) => {
    const at = `${path}[${i}]`
    if (!isObject(c) || Object.keys(c).some((k) => !['var', 'op', 'value', 'ref'].includes(k))) { add(step, at, 'Điều kiện không hợp lệ'); return }
    const left = vars.get(c.var as string)
    if (!left) { add(step, `${at}.var`, 'Điều kiện đọc một mục không còn tồn tại hoặc không bắt buộc'); return }
    if (seen.has(c.var)) add(step, `${at}.var`, 'Mỗi mục chỉ được so sánh một lần trong một điều kiện')
    seen.add(c.var)
    if (!OPS.has(c.op as string)) add(step, `${at}.op`, 'Phép so sánh không hợp lệ')
    else if (left.kind !== 'number' && !EQUALITY.has(c.op as string)) add(step, `${at}.op`, 'Chỉ so sánh lớn, nhỏ với mục kiểu số')
    if (Object.hasOwn(c, 'ref') === Object.hasOwn(c, 'value')) { add(step, at, 'Cần so với đúng một giá trị hoặc một mục khác'); return }
    if (Object.hasOwn(c, 'ref')) {
      const right = vars.get(c.ref as string)
      if (!right) add(step, `${at}.ref`, 'Điều kiện đọc một mục không còn tồn tại hoặc không bắt buộc')
      else if (right.kind !== left.kind) add(step, `${at}.ref`, 'Hai mục so sánh phải cùng kiểu')
      if (left.lookup && !left.found) read.add(left.lookup)
      if (right?.lookup && !right.found) read.add(right.lookup)
      return
    }
    if (left.lookup && !left.found) read.add(left.lookup)
    const v = c.value
    if (left.kind === 'number' && !(typeof v === 'number' && Number.isFinite(v) && NUMBER.test(String(v)))) add(step, `${at}.value`, 'Giá trị phải là số')
    if (left.kind === 'boolean' && typeof v !== 'boolean') add(step, `${at}.value`, 'Giá trị phải là đúng hoặc sai')
    if (left.kind === 'text') {
      if (typeof v !== 'string') add(step, `${at}.value`, 'Giá trị phải là chữ')
      else if (!v.trim()) add(step, `${at}.value`, 'Hãy nhập giá trị để so sánh')
      else if (UNSAFE_LITERAL.test(v)) add(step, `${at}.value`, 'Giá trị không được chứa các ký tự " \\ $ # { }')
      else if (left.values && !left.values.includes(v)) add(step, `${at}.value`, 'Giá trị không có trong danh sách lựa chọn')
    }
  })
  // A column of a lookup that found nothing holds a default, so such a row cannot also ask for "not found".
  for (const l of read) {
    if (when.some((c) => (c as Record<string, unknown> | null | undefined)?.var === `${l}_found` && !((c as Record<string, unknown>).op === '==' && (c as Record<string, unknown>).value === true))) add(step, path, `Điều kiện đọc cột của nguồn "${l}" chỉ được đi cùng "tìm thấy"`)
  }
  return [...read]
}

const hasNotFound = (when: unknown, lookup: string): boolean => list(when).some((c) => (c as Record<string, unknown> | null | undefined)?.var === `${lookup}_found` && (c as Record<string, unknown>).op === '==' && (c as Record<string, unknown>).value === false)
// Only a case that asks nothing else sends every person not found there: "not found and over 10 million" lets the others fall through.
const onlyNotFound = (when: unknown, lookup: string): boolean => list(when).length === 1 && hasNotFound(when, lookup)

function checkReason(reason: unknown, path: string, step: number, add: AddError): void {
  if (blank(reason)) add(step, path, 'Hãy nhập lý do')
  else if (UNSAFE_LITERAL.test(reason as string)) add(step, path, 'Lý do không được chứa các ký tự " \\ $ # { }')
  else if ((reason as string).includes('; ')) add(step, path, 'Lý do không được chứa dấu "; "')
}

function checkName(value: unknown, path: string, step: number, add: AddError): void {
  if (blank(value)) add(step, path, 'Hãy nhập tên')
  else if (chars(value) > NAME_MAX) add(step, path, `Tên tối đa ${NAME_MAX} ký tự`)
}

function checkGroups(groups: unknown[], path: string, step: number, add: AddError): void {
  for (const [i, g] of groups.entries()) if (typeof g !== 'string' || !GROUP.test(g)) add(step, `${path}[${i}]`, 'Mã nhóm không hợp lệ')
}

function checkFields(spec: Record<string, unknown>, lookupNames: string[], add: AddError): void {
  if (!Array.isArray(spec.fields)) { add(2, 'fields', 'Danh sách mục không hợp lệ'); return }
  const ids = new Set<unknown>()
  spec.fields.forEach((f, i) => {
    const at = `fields[${i}]`
    if (!isObject(f)) { add(2, at, 'Mục không hợp lệ'); return }
    for (const k of Object.keys(f)) if (!['id', 'name', 'type', 'required', 'values'].includes(k)) add(2, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    checkName(f.name, `${at}.name`, 2, add)
    if (typeof f.required !== 'boolean') add(2, `${at}.required`, 'Giá trị bắt buộc phải là đúng hoặc sai')
    if (!FIELD_TYPES.has(f.type as string)) add(2, `${at}.type`, 'Kiểu của mục không hợp lệ')
    // The form shows no id: it is generated, so its errors belong to the name the person sees.
    if (typeof f.id !== 'string' || !ID.test(f.id)) add(2, `${at}.name`, 'Mã của mục không hợp lệ')
    else if (RESERVED.test(f.id) || NOT_FIELD_IDS.has(f.id) || lookupNames.some((n) => (f.id as string).startsWith(`${n}_`))) add(2, `${at}.name`, 'Mã của mục trùng tên dành riêng của hệ thống')
    if (ids.has(f.id)) add(2, `${at}.name`, 'Mã của mục bị trùng')
    ids.add(f.id)
    if (f.id === 'title' && (f.type !== 'string' || f.required !== true)) add(2, `${at}.type`, 'Mục tiêu đề phải là chữ và bắt buộc')
    if (f.type === 'file' && f.id !== 'attachment') add(2, `${at}.type`, 'Mục tệp đính kèm phải có mã attachment')
    if (f.id === 'attachment' && f.type !== 'file') add(2, `${at}.type`, 'Mục attachment phải là tệp đính kèm')
    if (f.type === 'enum') checkEnumValues(f.values, `${at}.values`, add)
    else if (f.values !== undefined) add(2, `${at}.values`, 'Chỉ mục kiểu lựa chọn mới có danh sách giá trị')
  })
  if (spec.fields.filter((f) => (f as Record<string, unknown> | null | undefined)?.type === 'file').length > 1) add(2, 'fields', 'Chỉ được có một mục tệp đính kèm')
  if (spec.fields.filter((f) => (f as Record<string, unknown> | null | undefined)?.id === 'title').length !== 1) add(2, 'fields', 'Cần đúng một mục tiêu đề')
}

function checkEnumValues(values: unknown, path: string, add: AddError): void {
  if (!Array.isArray(values) || !values.length) { add(2, path, 'Hãy nhập các giá trị để chọn'); return }
  const ids = new Set<unknown>()
  values.forEach((v, j) => {
    const at = `${path}[${j}]`
    if (!isObject(v)) { add(2, at, 'Giá trị không hợp lệ'); return }
    for (const k of Object.keys(v)) if (!['id', 'name'].includes(k)) add(2, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    checkName(v.name, `${at}.name`, 2, add)
    if (typeof v.id !== 'string' || !ENUM_ID.test(v.id)) add(2, `${at}.name`, 'Mã của giá trị không hợp lệ')
    if (ids.has(v.id)) add(2, `${at}.name`, 'Mã của giá trị bị trùng')
    ids.add(v.id)
  })
}

// issue_document looks the budget up by this value (003_ledger.sql:156), so it must be what the budget lookup itself
// reads by, or the column it matched. Any other column gives a wrong unit, or a number or a name in its place.
export function isLedgerUnit(unit: unknown, lookups: unknown[], sources: SourceRegistry): boolean {
  if (typeof unit !== 'string') return false
  const named = lookups.filter((l): l is { name: string; view?: unknown; from?: unknown; column?: unknown } => typeof (l as Record<string, unknown> | null | undefined)?.name === 'string')
  const isTextColumn = named.some((l) => {
    const cot = sourceOf(sources, l.view)?.cot
    const column = unit.slice(l.name.length + 1)
    return unit.startsWith(`${l.name}_`) && cot && Object.hasOwn(cot, column) && cot[column].kieu === 'text'
  })
  return isTextColumn && named.some((l) => l.view === 'dinh_muc_con_lai' && (unit === l.from || unit === `${l.name}_${l.column}`))
}

function checkDocument(spec: Record<string, unknown>, sources: SourceRegistry, templates: Set<string>, add: AddError): void {
  const doc = spec.document
  if (!isObject(doc)) { add(6, 'document.template', 'Hãy chọn mẫu văn bản'); return }
  for (const k of Object.keys(doc)) if (!['template', 'stepName', 'ledger'].includes(k)) add(6, `document.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
  if (!templates.has(doc.template as string)) add(6, 'document.template', 'Mẫu văn bản không có trong hệ thống này')
  if (doc.stepName !== undefined) checkName(doc.stepName, 'document.stepName', 6, add)
  if (doc.ledger === undefined) return
  const lookups = list(spec.lookups)
  const approvals = list(spec.approvals)
  // issue_document hard-codes this group for an amount over budget (003_ledger.sql:155), so another last step could never sign it.
  if (doc.template !== 'phieu-phe-duyet' || !lookups.some((l) => (l as Record<string, unknown> | null | undefined)?.view === 'dinh_muc_con_lai') || !list((approvals[approvals.length - 1] as Record<string, unknown> | null | undefined)?.group).includes('ban-giam-doc')) {
    add(6, 'document.ledger', 'Sổ định mức cần mẫu phiếu phê duyệt, một nguồn định mức và bước cuối do Ban Giám đốc duyệt')
  }
  const ledger: Record<string, unknown> = isObject(doc.ledger) ? doc.ledger : {}
  for (const k of Object.keys(ledger)) if (!['amount', 'unit'].includes(k)) add(6, `document.ledger.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
  if (!list(spec.fields).some((f) => isObject(f) && f.id === ledger.amount && f.required === true && f.type === 'long')) add(6, 'document.ledger.amount', 'Số tiền phải là một mục kiểu số và bắt buộc')
  if (!isLedgerUnit(ledger.unit, lookups, sources)) add(6, 'document.ledger.unit', 'Đơn vị phải là cột mà nguồn định mức dùng để tra')
}

function checkLines(lines: unknown, path: string, max: number, add: AddError): void {
  if (!Array.isArray(lines) || !lines.length || lines.some(blank)) add(6, path, 'Hãy nhập ít nhất một dòng, không để dòng trống')
  else if (chars(lines.join('\n')) > max) add(6, path, `Tối đa ${max} ký tự`)
}

function checkAi(spec: Record<string, unknown>, add: AddError): void {
  const { ai } = spec
  if (ai === undefined) return
  if (!isObject(ai)) { add(6, 'ai.criteria', 'Thiết lập bước nhận xét không hợp lệ'); return }
  for (const k of Object.keys(ai)) if (!['criteria', 'normal', 'fields', 'context', 'attachment'].includes(k)) add(6, `ai.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
  checkLines(ai.criteria, 'ai.criteria', 2000, add)
  if (ai.normal !== undefined) checkLines(ai.normal, 'ai.normal', 1000, add)
  const fields = list(spec.fields).filter(isObject)
  // normalizeSpec fills both lists in, and build reads both.
  if (!Array.isArray(ai.fields)) add(6, 'ai.fields', 'Danh sách mục không hợp lệ')
  else {
    const ids = new Set(fields.map((f) => f.id))
    for (const [i, id] of ai.fields.entries()) {
      if (id === 'attachment' || !ids.has(id)) add(6, `ai.fields[${i}]`, 'Chỉ đọc các mục của biểu mẫu, không đọc tệp đính kèm')
    }
    if (!ai.fields.length && !ids.has('title') && !ids.has('note')) add(6, 'ai.fields', 'Hãy chọn các mục để đọc')
  }
  if (!Array.isArray(ai.context)) add(6, 'ai.context', 'Danh sách nguồn không hợp lệ')
  else {
    const names = new Set(list(spec.lookups).filter(isObject).map((l) => l.name))
    for (const [i, name] of ai.context.entries()) if (!names.has(name)) add(6, `ai.context[${i}]`, 'Nguồn này chưa được khai báo')
  }
  if (ai.attachment !== undefined && (ai.attachment !== true || !fields.some((f) => f.id === 'attachment' && f.required === true))) {
    add(6, 'ai.attachment', 'Chỉ đọc tệp khi biểu mẫu có mục tệp đính kèm bắt buộc')
  }
}

function checkLookups(spec: Record<string, unknown>, sources: SourceRegistry, add: AddError): void {
  if (!Array.isArray(spec.lookups)) { add(3, 'lookups', 'Danh sách nguồn không hợp lệ'); return }
  const earlier = new Set(['initiator'])
  // What traces back to the sender: a column of a lookup keyed by a typed field is still chosen by whoever typed it.
  const fromSender = new Set(['initiator'])
  const required = new Set(list(spec.fields).filter((f): f is Record<string, unknown> => isObject(f) && f.required as boolean && f.type !== 'file').map((f) => f.id))
  const text = new Set(list(spec.fields).filter((f) => isObject(f) && f.type === 'string').map((f) => (f as { id: unknown }).id))
  const names = new Set<unknown>()
  spec.lookups.forEach((l, i) => {
    const at = `lookups[${i}]`
    if (!isObject(l)) { add(3, at, 'Nguồn không hợp lệ'); return }
    for (const k of Object.keys(l)) if (!['name', 'view', 'column', 'from', 'missingOk'].includes(k)) add(3, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    if (typeof l.name !== 'string' || !LOOKUP_NAME.test(l.name) || RESERVED.test(l.name)) add(3, `${at}.name`, 'Tên nguồn không hợp lệ')
    if (names.has(l.name)) add(3, `${at}.name`, 'Tên nguồn bị trùng')
    names.add(l.name)
    const source = sourceOf(sources, l.view)
    if (!source || !VIEW_OR_COLUMN.test(l.view as string)) { add(3, `${at}.view`, 'Nguồn dữ liệu chưa được đăng ký'); return }
    if (typeof l.column !== 'string' || !VIEW_OR_COLUMN.test(l.column) || !Object.hasOwn(source.cot, l.column)) add(3, `${at}.column`, 'Nguồn không có cột này')
    // Only the first column is a key: another can match several rows, and the lookup job then dead-letters (lookup.ts:40).
    else if (source.cot[l.column].thu_tu !== 1) add(3, `${at}.column`, 'Chỉ tra theo cột đầu tiên của nguồn')
    if (typeof l.from !== 'string') add(3, `${at}.from`, 'Hãy chọn tra theo gì')
    else if (!earlier.has(l.from) && !required.has(l.from) && !(mayStayEmpty(String(l.column)) && text.has(l.from))) add(3, `${at}.from`, 'Chỉ tra theo người gửi, một mục bắt buộc hoặc cột của nguồn trước')
    // A requester must not read a colleague's row, or choose an approver, by typing a key.
    else if (isPersonal(source) && !fromSender.has(l.from)) add(3, `${at}.from`, 'Nguồn chứa dữ liệu cá nhân chỉ tra theo người gửi hoặc cột của nguồn đã tra từ người gửi')
    if (typeof l.name !== 'string') return
    for (const c of Object.keys(source.cot)) {
      earlier.add(`${l.name}_${c}`)
      if (fromSender.has(l.from as string)) fromSender.add(`${l.name}_${c}`)
    }
  })
}

function checkRules(spec: Record<string, unknown>, vars: Map<string, VarInfo>, add: AddError): void {
  if (!Array.isArray(spec.rules)) { add(4, 'rules', 'Danh sách quy tắc không hợp lệ'); return }
  const reads = new Set<string>()
  spec.rules.forEach((r, i) => {
    const at = `rules[${i}]`
    if (!isObject(r)) { add(4, at, 'Quy tắc không hợp lệ'); return }
    for (const k of Object.keys(r)) if (!['when', 'reason'].includes(k)) add(4, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    for (const l of checkConditions(r.when, `${at}.when`, 4, vars, add)) reads.add(l)
    checkReason(r.reason, `${at}.reason`, 4, add)
  })
  // Without this a person with no record passes every rule on that lookup, through the automatic guard.
  for (const name of reads) {
    if (spec.rules.some((r) => hasNotFound((r as Record<string, unknown> | null | undefined)?.when, name)) || list(spec.lookups).some((l) => (l as Record<string, unknown> | null | undefined)?.name === name && (l as Record<string, unknown>).missingOk)) continue
    const index = list(spec.lookups).findIndex((l) => (l as Record<string, unknown> | null | undefined)?.name === name)
    add(3, `lookups[${index}].missingOk`, `Hãy chọn "Không tìm thấy thì" cho nguồn "${name}"`)
  }
}

function checkRouting(spec: Record<string, unknown>, vars: Map<string, VarInfo>, add: AddError): void {
  if (spec.routing === undefined) return
  if (!isObject(spec.routing)) { add(5, 'routing', 'Phân cấp duyệt không hợp lệ'); return }
  const { cases, default: fallback } = spec.routing
  for (const k of Object.keys(spec.routing)) if (!['cases', 'default'].includes(k)) add(5, `routing.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
  if (typeof fallback !== 'string' || !FLOW_VALUE.test(fallback)) add(5, 'routing.default', 'Cần một cấp duyệt mặc định')
  // A table with no input columns has never run on Flowable, and routing with no case decides nothing.
  if (!Array.isArray(cases) || !cases.length) { add(5, 'routing.cases', 'Cần ít nhất một trường hợp'); return }
  const notFoundEarlier = new Set<string>()
  cases.forEach((c, i) => {
    const at = `routing.cases[${i}]`
    if (!isObject(c)) { add(5, at, 'Trường hợp không hợp lệ'); return }
    for (const k of Object.keys(c)) if (!['when', 'value', 'reason'].includes(k)) add(5, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    if (typeof c.value !== 'string' || !FLOW_VALUE.test(c.value)) add(5, `${at}.value`, 'Cấp duyệt chỉ gồm chữ thường, số và dấu gạch ngang')
    checkReason(c.reason, `${at}.reason`, 5, add)
    for (const l of checkConditions(c.when, `${at}.when`, 5, vars, add)) {
      const handled = notFoundEarlier.has(l) || list(spec.lookups).some((x) => (x as Record<string, unknown> | null | undefined)?.name === l && (x as Record<string, unknown>).missingOk)
      // Otherwise a person with no record falls to the default, usually the lowest approver.
      if (!handled) add(5, `${at}.when`, `Cần một trường hợp chỉ hỏi "không tìm thấy" của nguồn "${l}" đứng trước`)
    }
    const asked = (list(c.when)[0] as Record<string, unknown> | null | undefined)?.var
    const lookup = typeof asked === 'string' && asked.endsWith('_found') ? asked.slice(0, -'_found'.length) : null
    if (lookup && onlyNotFound(c.when, lookup)) notFoundEarlier.add(lookup)
  })
}

// onlyIf and escalateIf decide who approves, so they never read a form field (the sender would choose the path).
// escalateIf on capDuyet may list several levels (go on at any of them): a cumulative chain goes on from the first step at two levels.
function checkFlowCondition(c: unknown, path: string, spec: Record<string, unknown>, vars: Map<string, VarInfo>, add: AddError, { levelList = false } = {}): void {
  if (!isObject(c) || Object.keys(c).some((k) => !['var', 'value'].includes(k))) { add(5, path, 'Điều kiện của bước không hợp lệ'); return }
  if (c.var === 'capDuyet') {
    if (!isObject(spec.routing)) { add(5, `${path}.var`, 'Quy trình chưa có phân cấp duyệt'); return }
    const allowed = [...list(spec.routing.cases).map((x) => (x as Record<string, unknown> | null | undefined)?.value), spec.routing.default]
    const values = levelList && Array.isArray(c.value) ? c.value : [c.value]
    if ((Array.isArray(c.value) && (values.length < 2 || new Set(values).size !== values.length)) || !values.every((v) => typeof v === 'string' && allowed.includes(v))) {
      add(5, `${path}.value`, 'Giá trị không phải một cấp duyệt của quy trình')
    }
    return
  }
  const info = vars.get(c.var as string)
  if (!info?.lookup) { add(5, `${path}.var`, 'Chỉ dùng cấp duyệt hoặc dữ liệu tra từ nguồn, không dùng mục người gửi điền'); return }
  const okValue = info.kind === 'boolean' ? typeof c.value === 'boolean'
    : info.kind === 'number' ? Number.isSafeInteger(c.value) : typeof c.value === 'string' && FLOW_VALUE.test(c.value)
  if (!okValue) add(5, `${path}.value`, 'Giá trị không đúng kiểu của dữ liệu này')
}

// A step whose group comes from a lookup is seen by nobody when the lookup found nothing, so the spec must prove it is
// reached only after a found row.
function groupFromReached(spec: Record<string, unknown>, a: Record<string, unknown>, index: number, lookup: string): boolean {
  const found = `${lookup}_found`
  if ((a.onlyIf as Record<string, unknown> | null | undefined)?.var === found && (a.onlyIf as Record<string, unknown>).value === true) return true
  if ((a.onlyIf as Record<string, unknown> | null | undefined)?.var !== 'capDuyet' || !isObject(spec.routing)) return false
  const cases = list(spec.routing.cases)
  const v = (a.onlyIf as Record<string, unknown>).value
  if (cases.some((c) => (c as Record<string, unknown> | null | undefined)?.value === v && hasNotFound((c as Record<string, unknown>).when, lookup))) return false
  const firstOnly = cases.findIndex((c) => onlyNotFound((c as Record<string, unknown> | null | undefined)?.when, lookup))
  if (firstOnly < 0) return false
  const firstV = cases.findIndex((c) => (c as Record<string, unknown> | null | undefined)?.value === v)
  // The default counts as last, so a case at firstOnly always precedes it.
  if (firstV >= 0 && firstV < firstOnly) return false
  // A recheck that does not rerun the route leaves capDuyet from before the lookup changed.
  return !list(spec.approvals).slice(0, index).some((e) => (e as Record<string, unknown> | null | undefined)?.escalateIf && ((e as Record<string, unknown>).escalateIf as Record<string, unknown>).var !== 'capDuyet')
}

function checkApprovals(spec: Record<string, unknown>, sources: SourceRegistry, vars: Map<string, VarInfo>, add: AddError): void {
  if (!Array.isArray(spec.approvals)) { add(5, 'approvals', 'Danh sách bước duyệt không hợp lệ'); return }
  if (!spec.approvals.length) add(5, 'approvals', 'Cần ít nhất một bước duyệt')
  const ids = new Set<unknown>()
  const names = new Set<unknown>()
  const last = spec.approvals.length - 1
  spec.approvals.forEach((a, i) => {
    const at = `approvals[${i}]`
    if (!isObject(a)) { add(5, at, 'Bước duyệt không hợp lệ'); return }
    for (const k of Object.keys(a)) if (!['id', 'name', 'group', 'groupFrom', 'decisions', 'onlyIf', 'escalateIf'].includes(k)) add(5, `${at}.${k}`, `Thuộc tính "${k}" không được hỗ trợ`)
    checkName(a.name, `${at}.name`, 5, add)
    // The approval trail joins on names (progress.ts:49).
    if (names.has(a.name)) add(5, `${at}.name`, 'Tên bước duyệt bị trùng')
    names.add(a.name)
    if (typeof a.id !== 'string' || !STEP_ID.test(a.id) || BAD_STEMS.has(a.id.replace(/Review$/, ''))) add(5, `${at}.name`, 'Mã bước duyệt không hợp lệ')
    if (ids.has(a.id)) add(5, `${at}.name`, 'Mã bước duyệt bị trùng')
    ids.add(a.id)
    const decisions = list(a.decisions)
    if (!decisions.includes('duyet') || !decisions.includes('tu-choi') || decisions.some((d) => !DECISIONS.has(d as string)) || new Set(decisions).size !== decisions.length) {
      add(5, `${at}.decisions`, 'Bước duyệt phải có Duyệt và Từ chối, và chỉ thêm Yêu cầu bổ sung')
    }
    if (Object.hasOwn(a, 'group') === Object.hasOwn(a, 'groupFrom')) add(5, `${at}.group`, 'Chọn nhóm cố định hoặc một cột của nguồn')
    else if (Object.hasOwn(a, 'group')) {
      if (!Array.isArray(a.group) || !a.group.length) add(5, `${at}.group`, 'Hãy chọn nhóm duyệt')
      else checkGroups(a.group, `${at}.group`, 5, add)
    } else {
      const lookup = list(spec.lookups).find((l): l is { name: string; view?: unknown } => typeof a.groupFrom === 'string' && typeof (l as Record<string, unknown> | null | undefined)?.name === 'string' && (l as Record<string, unknown>).name as unknown as boolean && a.groupFrom.startsWith(`${(l as Record<string, unknown>).name}_`))
      const column = lookup && (a.groupFrom as string).slice(lookup.name.length + 1)
      if (!lookup || !list(sourceOf(sources, lookup.view)?.cot_nhom_duyet).includes(column)) add(5, `${at}.groupFrom`, 'Cột này không được đánh dấu là nhóm duyệt')
      else if (!groupFromReached(spec, a, i, lookup.name)) add(5, `${at}.onlyIf`, 'Bước này chỉ được chạy khi đã tìm thấy dòng dữ liệu của nguồn')
    }
    if (a.onlyIf !== undefined) checkFlowCondition(a.onlyIf, `${at}.onlyIf`, spec, vars, add)
    if (a.escalateIf !== undefined) checkFlowCondition(a.escalateIf, `${at}.escalateIf`, spec, vars, add, { levelList: true })
    if (i === last && (a.onlyIf !== undefined || a.escalateIf !== undefined || a.groupFrom !== undefined)) {
      add(5, `${at}.group`, 'Bước cuối phải luôn chạy và có nhóm duyệt cố định, để mọi hồ sơ đều qua một người')
    }
  })
}

// Each list is checked against its limit before anything reads its items: a spec over one is refused, whatever else it holds.
function overLimit(spec: Record<string, unknown>, add: AddError): boolean {
  let any = false
  const over = (items: unknown, max: number, step: number, path: string): boolean => {
    if (!Array.isArray(items) || items.length <= max) return false
    add(step, path, `Tối đa ${max} mục`)
    any = true
    return true
  }
  if (!over(spec.fields, LIMITS.fields, 2, 'fields')) for (const [i, f] of list(spec.fields).entries()) over((f as Record<string, unknown> | null | undefined)?.values, LIMITS.values, 2, `fields[${i}].values`)
  over(spec.lookups, LIMITS.lookups, 3, 'lookups')
  if (!over(spec.rules, LIMITS.rules, 4, 'rules')) for (const [i, r] of list(spec.rules).entries()) over((r as Record<string, unknown> | null | undefined)?.when, LIMITS.when, 4, `rules[${i}].when`)
  const cases = (spec.routing as Record<string, unknown> | null | undefined)?.cases
  if (!over(cases, LIMITS.cases, 5, 'routing.cases')) for (const [i, c] of list(cases).entries()) over((c as Record<string, unknown> | null | undefined)?.when, LIMITS.when, 5, `routing.cases[${i}].when`)
  over(spec.approvals, LIMITS.approvals, 5, 'approvals')
  return any
}

// Only what the builder writes as <tag id="…"> under the process: form properties repeat by design, as in validate.ts.
// A step's own words are what can repeat: the fields do not matter, and leaving them out keeps a large form fast.
function repeatedIds(spec: ProcessSpec, sources: SourceRegistry): Set<string> {
  const { bpmn } = build({ ...spec, fields: [] }, sources)
  const seen = new Set<string>()
  const repeated = new Set<string>()
  for (const [, id] of bpmn.matchAll(/<(?!process )[a-zA-Z]+ id="([^"]*)"/g)) (seen.has(id) ? repeated : seen).add(id)
  return repeated
}

// The ids of the elements are made from the step ids (doneReview from reviewReview, toLookup from toReview), and no list
// of stems can hold them all, so the built process is what is checked. Renaming a step finds which one causes a repeat:
// generated ids cannot repeat, and buoc0 is never generated.
function checkElementIds(spec: ProcessSpec, sources: SourceRegistry, add: AddError): void {
  const repeated = repeatedIds(spec, sources)
  if (!repeated.size) return
  const steps = spec.approvals
  const without = steps.map((_, i) => repeatedIds({ ...spec, approvals: steps.with(i, { ...steps[i], id: 'buoc0Review' }) }, sources))
  const causes = new Set<number>()
  for (const id of repeated) causes.add(without.findLastIndex((left) => !left.has(id)))
  for (const i of causes) add(5, `approvals[${i < 0 ? steps.length - 1 : i}].id`, 'Mã của bước này trùng với một thành phần khác của quy trình. Hãy đổi mã bước')
}

const dotted = (errors: SpecValidationError[]): SpecValidationError[] => errors.map((e) => ({ ...e, field: e.field.replace(/\[(\d+)\]/g, '.$1') }))

// Returns [{ step, field, message }], empty when the spec may be built. Never throws on any JSON value.
export function validateSpec(spec: unknown, { sources, templates = availableTemplates() }: { sources?: SourceRegistry; templates?: string[] }): SpecValidationError[] {
  const errors: SpecValidationError[] = []
  // A form shows a handful; a crafted list of 60,000 bad items must not cost 60,000 answers.
  const add: AddError = (step, field, message) => { if (errors.length < MAX_ERRORS) errors.push({ step, field, message }) }
  if (!isObject(spec)) return [{ step: 1, field: 'name', message: 'Bản thiết kế không hợp lệ' }]
  for (const k of Object.keys(spec)) if (!ROOT_KEYS.includes(k)) add(1, k, `Thuộc tính "${k}" không được hỗ trợ`)
  let tooDeep = false
  for (const [path, value] of strings(spec, '')) {
    const step = stepOfPath(path)
    if (value === null) { tooDeep = true; add(step, path, 'Dữ liệu lồng quá sâu') }
    else if (value === KEY_TOO_LONG) add(step, path, 'Tên thuộc tính quá dài')
    else if (value !== value.normalize('NFC') || !value.isWellFormed() || CONTROL.test(value)) add(step, path, 'Có ký tự không hợp lệ')
    else if (value.includes('${') || value.includes('#{')) add(step, path, 'Không được chứa ${ hoặc #{')
  }
  if (tooDeep || overLimit(spec, add)) return dotted(errors)

  if (spec.specVersion !== SPEC_VERSION) add(1, 'specVersion', `Phiên bản bản thiết kế không được hỗ trợ: ${shown(spec.specVersion)}`)
  checkName(spec.name, 'name', 1, add)
  // The form shows no key: its errors belong to the name it comes from (§6.2).
  if (typeof spec.key === 'string' && KEY.test(spec.key) && spec.key.length > MAX_PROCESS_KEY) add(1, 'name', `Mã quy trình dài quá ${MAX_PROCESS_KEY} ký tự`)
  else if (typeof spec.key !== 'string' || !KEY.test(spec.key) || camel(spec.key).length > 55 || camel(spec.key).toLowerCase() === 'nhap') {
    if (!blank(spec.name)) add(1, 'name', 'Tên này không tạo được mã quy trình, hãy đặt tên có chữ cái')
  }
  for (const [name, value, max] of [['description', spec.description, 300], ['department', spec.department, 80]] as const) {
    if (value !== undefined && (typeof value !== 'string' || chars(value) > max)) add(1, name, `Tối đa ${max} ký tự`)
  }
  if (!Array.isArray(spec.managers) || !spec.managers.length) add(1, 'managers', 'Hãy chọn nhóm quản lý')
  else {
    checkGroups(spec.managers, 'managers', 1, add)
    if (spec.managers.includes('quan-tri-quy-trinh')) add(1, 'managers', 'Nhóm quản lý phải là một đơn vị, không phải vai trò quản trị quy trình')
  }
  // Everyone is a choice someone makes on purpose, so only a plain true means it.
  if (spec.openToAll !== undefined && spec.openToAll !== true) add(1, 'openToAll', 'Giá trị "Mọi người" không hợp lệ')
  const groups = Array.isArray(spec.starterGroups) ? spec.starterGroups : null
  if (!groups) add(1, 'starterGroups', 'Danh sách người gửi không hợp lệ')
  else {
    checkGroups(groups, 'starterGroups', 1, add)
    if (spec.openToAll === true ? groups.length > 0 : !groups.length) add(1, 'starterGroups', 'Hãy chọn nhóm được gửi, hoặc chọn "Mọi người"')
  }
  for (const n of ['nextFieldNo', 'nextStepNo'] as const) if (!Number.isSafeInteger(spec[n]) || (spec[n] as number) < 1) add(STEP_OF[n], n, 'Bộ đếm mã không hợp lệ')
  if (spec.supplementName !== undefined) checkName(spec.supplementName, 'supplementName', 5, add)

  const sourcesKnown = sources ?? {}
  const lookupNames = list(spec.lookups).map((l) => (l as Record<string, unknown> | null | undefined)?.name).filter((n): n is string => typeof n === 'string')
  checkFields(spec, lookupNames, add)
  checkLookups(spec, sourcesKnown, add)
  const vars = variablesOf(spec, sourcesKnown)
  checkRules(spec, vars, add)
  checkRouting(spec, vars, add)
  checkApprovals(spec, sourcesKnown, vars, add)
  checkDocument(spec, sourcesKnown, new Set(templates), add)
  checkAi(spec, add)
  if (!errors.length) {
    // build may throw on a spec the schema should have refused. That is a bug in here, and it must still reach the form as a refusal.
    try { checkElementIds(spec as unknown as ProcessSpec, sourcesKnown, add) } catch { add(1, 'name', 'Không tạo được quy trình từ bản thiết kế này') }
  }
  return dotted(errors)
}

// What the form may open from a deployed BPMN. The BPMN decides at run time; a spec that fails here only means view-only.
export function openSpec(doc: Document, { sources, templates }: { sources: SourceRegistry; templates?: string[] }): { spec: ProcessSpec | null; viewOnlyReason: string | null } {
  const element = byTag(doc, NS.spec, 'spec')[0]
  if (!element) return { spec: null, viewOnlyReason: 'Quy trình này được tải lên bằng tệp, không có bản thiết kế' }
  let spec: ProcessSpec
  try { spec = normalizeSpec(JSON.parse(element.textContent!)) } catch { return { spec: null, viewOnlyReason: 'Bản thiết kế trong tệp không đọc được' } }
  if (spec.specVersion !== SPEC_VERSION) return { spec: null, viewOnlyReason: `Bản thiết kế dùng phiên bản ${shown(spec.specVersion)}, hệ thống này chưa hỗ trợ` }
  const errors = validateSpec(spec, { sources, ...(templates && { templates }) })
  if (errors.length) return { spec: null, viewOnlyReason: `Bản thiết kế không còn hợp lệ: ${errors[0].message}` }
  return { spec, viewOnlyReason: null }
}
