// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Pure helpers behind the form builder: field kinds, meaning/type fit, and the single setProps op each edit of the sender form emits.
import { newFieldId, newEnumId } from './blocks.ts'
import { MEANINGS } from './contract.ts'

// Device kinds (spec B §1): the BPMN keeps type="string"; the server tells them apart by the process data object deviceFields.
export const DEVICE_KINDS = [
  { value: 'photo', label: 'Ảnh chụp', hint: 'Người điền chụp tối đa 5 ảnh bằng camera hoặc chọn từ máy.', icon: '📷' },
  { value: 'signature', label: 'Chữ ký tay', hint: 'Người điền ký bằng ngón tay hoặc chuột trên khung vẽ.', icon: '✍' },
  { value: 'location', label: 'Vị trí', hint: 'Lấy vị trí hiện tại của thiết bị, không nhập tay.', icon: '📍' },
  { value: 'scan', label: 'Quét mã', hint: 'Quét mã QR hoặc mã vạch bằng camera, hoặc nhập mã.', icon: '▦' },
]
export const isDeviceKind = (type) => DEVICE_KINDS.some((k) => k.value === type)
export const KINDS = [{ value: 'string', label: 'Chữ' }, { value: 'long', label: 'Số' }, { value: 'enum', label: 'Chọn một' }, { value: 'file', label: 'Tệp' },
  ...DEVICE_KINDS]
export const KIND_MIME = 'application/x-dx-field-kind'
const NAME = { string: 'Mục chữ', long: 'Mục số', enum: 'Mục chọn', photo: 'Ảnh chụp', signature: 'Chữ ký tay', location: 'Vị trí', scan: 'Quét mã' }

// The amount is a number; the unit, category and vendor's tax code are text or a choice.
const fits = (meaning, type) => (meaning === 'amount' ? type === 'long' : type === 'string' || type === 'enum')
// The checks of server/canvas (structure.js, rules.js) that concern the start form's fields; the builder shows only these, not flow findings.
export const FIELD_FINDING_CODES = ['title-field', 'file-field-id', 'attachment-field-type', 'reserved-field', 'field-meaning-duplicate', 'field-meaning-amount', 'field-meaning-type', 'field-meaning-pair', 'ledger-amount']
export const fieldFindings = (list) => list.filter((f) => FIELD_FINDING_CODES.includes(f.code) || f.field)
export const meaningsOf = (f) => MEANINGS.filter((m) => fits(m, f.type))
// `values` exists exactly on a choice (shape check), so leaving the kind drops it and a choice starts with one value (named
// `first`); a meaning the new kind cannot hold is dropped too.
export function retypeField(f, type, first = '') {
  const { values, meaning, ...rest } = f
  const kept = meaning && fits(meaning, type) ? { meaning } : {}
  return type === 'enum' ? { ...rest, type, values: values ?? [{ id: newEnumId({}), name: first }], ...kept } : { ...rest, type, ...kept }
}

export const toFormFields = (fields) => fields.map((f) => ({ id: f.id, name: f.name, type: f.type, required: !!f.required, writable: true, enumValues: f.values ?? [] }))

const fieldsOf = (node) => node.props.fields ?? []
const put = (node, fields) => [{ op: 'setProps', id: node.id, path: 'props.fields', value: fields }]

export function addFieldOps(graph, node, type, at = fieldsOf(node).length) {
  const list = fieldsOf(node)
  let field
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

export function moveFieldOps(node, from, to) {
  const list = [...fieldsOf(node)]
  if (from === to || from < 0 || from >= list.length || to < 0 || to >= list.length) return []
  list.splice(to, 0, list.splice(from, 1)[0])
  return put(node, list)
}

// The title is the one field every request needs: it cannot go.
export const removeFieldOps = (node, index) => (fieldsOf(node)[index]?.id === 'title' ? [] : put(node, fieldsOf(node).filter((_, k) => k !== index)))

export function patchFieldOps(node, index, change) {
  const cur = fieldsOf(node)[index]
  const keep = cur?.id === 'title'
    ? Object.fromEntries(Object.entries(change).filter(([k, v]) => !((k === 'type' && v !== 'string') || (k === 'required' && v !== true))))
    : change
  return put(node, fieldsOf(node).map((f, k) => (k === index ? { ...f, ...keep } : f)))
}
