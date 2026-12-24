// SPDX-License-Identifier: Apache-2.0
// Pure helpers behind the form builder: field kinds, meaning/type fit, and the single setProps op each edit of the sender form emits.
import { newFieldId, newEnumId } from './blocks.ts'
import { MEANINGS } from './contract.ts'
import type { CanvasEnumValue, CanvasField, CanvasFieldType, CanvasFinding, CanvasGraph, DeviceKind, GraphOp, ReviseNode, StaffNode, StartNode } from './types.ts'

export type FormFieldNode = StartNode | StaffNode | ReviseNode

export type DeviceKindOption = {
  value: DeviceKind
  label: string
  hint: string
  icon: string
}

export type FieldKindOption = {
  value: CanvasFieldType
  label: string
  hint?: string
  icon?: string
}

export type FormPreviewField = {
  id: string
  name: string
  type: CanvasFieldType
  required: boolean
  writable: boolean
  enumValues: CanvasEnumValue[]
  hint?: string
  count?: CanvasField['count']
}

// Device kinds (spec B §1): the BPMN keeps type="string"; the server tells them apart by the process data object deviceFields.
export const DEVICE_KINDS: DeviceKindOption[] = [
  { value: 'photo', label: 'Ảnh chụp', hint: 'Người điền chụp tối đa 5 ảnh bằng camera hoặc chọn từ máy.', icon: '📷' },
  { value: 'signature', label: 'Chữ ký tay', hint: 'Người điền ký bằng ngón tay hoặc chuột trên màn hình.', icon: '✍' },
  { value: 'location', label: 'Vị trí', hint: 'Lấy vị trí hiện tại của thiết bị, không nhập tay.', icon: '📍' },
  { value: 'scan', label: 'Quét mã', hint: 'Quét mã QR hoặc mã vạch bằng camera, hoặc nhập mã.', icon: '▦' },
]
export const isDeviceKind = (type: string): type is DeviceKind => DEVICE_KINDS.some((k) => k.value === type)
export const KINDS: FieldKindOption[] = [{ value: 'string', label: 'Chữ' }, { value: 'long', label: 'Số' }, { value: 'date', label: 'Ngày' }, { value: 'enum', label: 'Chọn một' }, { value: 'file', label: 'Tệp' },
  ...DEVICE_KINDS]
export const KIND_MIME = 'application/x-dx-field-kind'
const NAME: Record<string, string> = { string: 'Mục chữ', long: 'Mục số', date: 'Mục ngày', enum: 'Mục chọn', photo: 'Ảnh chụp', signature: 'Chữ ký tay', location: 'Vị trí', scan: 'Quét mã' }

// The amount is a number, a deadline a date, wording and the name of a supplier text; the unit, category and vendor's tax code are text or a choice.
const HOLDS: Record<string, string[]> = { amount: ['long'], deadline: ['date'], wording: ['string'], vendorName: ['string'] }
const fits = (meaning: string, type: string): boolean => (HOLDS[meaning] ?? ['string', 'enum']).includes(type)
// The checks of server/canvas (structure.ts, rules.ts) that concern the start form's fields; the builder shows only these, not flow findings.
export const FIELD_FINDING_CODES = ['title-field', 'file-field-id', 'attachment-field-type', 'reserved-field', 'field-meaning-duplicate', 'field-meaning-amount', 'field-meaning-type', 'field-meaning-pair', 'ledger-amount']
export const fieldFindings = (list: CanvasFinding[]): CanvasFinding[] => list.filter((f) => FIELD_FINDING_CODES.includes(f.code) || f.field)
export const meaningsOf = (f: Pick<CanvasField, 'type'>): (typeof MEANINGS)[number][] => MEANINGS.filter((m) => fits(m, f.type))
// `values` exists exactly on a choice (shape check), so leaving the kind drops it and a choice starts with one value (named
// `first`); a meaning the new kind cannot hold is dropped too.
export function retypeField(f: CanvasField, type: CanvasFieldType, first = ''): CanvasField {
  const { values, meaning, personal, count, ...rest } = f
  const kept = meaning && fits(meaning, type) ? { meaning } : {}
  const keep = { ...kept, ...(type === 'string' && personal && { personal }), ...(type === 'long' && count && { count }) }
  return type === 'enum' ? { ...rest, type, values: values ?? [{ id: newEnumId({}), name: first }], ...keep } : { ...rest, type, ...keep }
}

export const toFormFields = (fields: CanvasField[]): FormPreviewField[] => fields.map((f) => ({ id: f.id, name: f.name, type: f.type, required: !!f.required, writable: true, enumValues: f.values ?? [], ...(f.hint && { hint: f.hint }), ...(f.count && { count: f.count }) }))

// The steps that send a case back hold their own copy of the sender's form. A change of that form goes on into them: a new field where
// the sender may correct everything, and what was renamed, changed or removed everywhere.
export function withReturnForms(graph: CanvasGraph, ops: GraphOp[]): GraphOp[] {
  const start = graph.nodes.find((n): n is StartNode => n.kind === 'start')
  const change = ops.find((o) => o.op === 'setProps' && o.id === start?.id && o.path === 'props.fields') as { value: CanvasField[] } | undefined
  if (!start || !change) return ops
  const old = new Map(start.props.fields.map((f) => [f.id, f]))
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
  return [...ops, ...graph.nodes.filter((n): n is ReviseNode => n.kind === 'revise').flatMap((n): GraphOp[] => {
    const own = new Map(n.props.fields.map((f) => [f.id, f]))
    const whole = start.props.fields.every((f) => own.has(f.id))
    const next = change.value.filter((f) => own.has(f.id) || (whole && !old.has(f.id))).map((f) => {
      const { meaning: _, ...plain } = f
      return own.has(f.id) && same(f, old.get(f.id)) ? own.get(f.id)! : structuredClone(plain)
    })
    return same(next, n.props.fields) ? [] : put(n, next)
  })]
}

const fieldsOf = (node: FormFieldNode): CanvasField[] => node.props.fields ?? []
const put = (node: FormFieldNode, fields: CanvasField[]): GraphOp[] => [{ op: 'setProps', id: node.id, path: 'props.fields', value: fields }]

export function addFieldOps(graph: CanvasGraph, node: FormFieldNode, type: CanvasFieldType, at = fieldsOf(node).length): GraphOp[] {
  const list = fieldsOf(node)
  let field: CanvasField
  if (type === 'file') {
    if (list.some((f) => f.type === 'file' || f.id === 'attachment')) return []
    field = { id: 'attachment', name: 'Tệp đính kèm', type, required: false }
  } else {
    const used = new Set(list.map((f) => f.name))
    let n = 1
    while (used.has(`${NAME[type]} ${n}`)) n++
    field = { id: newFieldId(graph), name: `${NAME[type]} ${n}`, type, required: false }
    if (type === 'enum') field.values = [{ id: newEnumId({}), name: 'Lựa chọn 1' }]
  }
  const next = [...list]
  next.splice(Math.max(0, Math.min(at, list.length)), 0, field)
  return put(node, next)
}

export function moveFieldOps(node: FormFieldNode, from: number, to: number): GraphOp[] {
  const list = [...fieldsOf(node)]
  if (from === to || from < 0 || from >= list.length || to < 0 || to >= list.length) return []
  list.splice(to, 0, list.splice(from, 1)[0])
  return put(node, list)
}

// A number may be the days between two dates of the form. null while the form has no two of them; the first two stand for a start.
export const datesOf = (fields: CanvasField[]): CanvasField[] => fields.filter((f) => f.type === 'date')
export const firstDates = (fields: CanvasField[]): CanvasField['count'] | null => { const [from, to] = datesOf(fields); return from && to ? { from: from.id, to: to.id } : null }

// The title is the one field every request needs: it cannot go.
export const removeFieldOps = (node: FormFieldNode, index: number): GraphOp[] => (fieldsOf(node)[index]?.id === 'title' ? [] : put(node, fieldsOf(node).filter((_, k) => k !== index)))

export function patchFieldOps(node: FormFieldNode, index: number, change: Partial<CanvasField>): GraphOp[] {
  const cur = fieldsOf(node)[index]
  const keep = cur?.id === 'title'
    ? Object.fromEntries(Object.entries(change).filter(([k, v]) => !((k === 'type' && v !== 'string') || (k === 'required' && v !== true))))
    : change
  return put(node, fieldsOf(node).map((f, k) => (k === index ? { ...f, ...keep } : f)))
}
