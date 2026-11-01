// SPDX-License-Identifier: Apache-2.0
// Turns user input into typed Flowable variables, using the BPMN form definition as the schema.

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

const MAX_TEXT = 2000

export function toVariables(props, values = {}) {
  return props.filter((p) => p.writable).flatMap((p) => {
    const raw = values[p.id]
    if (raw === undefined || raw === null || raw === '') {
      if (p.required) throw new HttpError(400, `Thiếu "${p.name}"`)
      return []
    }
    if (p.type === 'long') {
      const n = typeof raw === 'number' ? raw : Number(String(raw).trim())
      if (!Number.isSafeInteger(n)) throw new HttpError(400, `"${p.name}" phải là số nguyên`)
      return [{ name: p.id, type: 'long', value: n }]
    }
    const text = String(raw).trim()
    if (p.type === 'enum' && !(p.enumValues ?? []).some((e) => e.id === text)) {
      throw new HttpError(400, `"${p.name}" không hợp lệ`)
    }
    if (text.length > MAX_TEXT) throw new HttpError(400, `"${p.name}" quá dài`)
    return [{ name: p.id, type: 'string', value: text }]
  })
}

const NUMBER = new Intl.NumberFormat('vi-VN')

// A stored value as a person reads it: an enum's label, a whole number with vi-VN separators. Anything else, or a value
// that is not one of the field's options or not a number, is shown as stored (text, file keys).
function shown(p, value) {
  if (p.type === 'enum') return (p.enumValues ?? []).find((e) => e.id === String(value))?.name ?? value
  if (p.type === 'long') {
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
    return Number.isFinite(n) ? NUMBER.format(n) : value
  }
  return value
}

// Label/value pairs of a process instance, in form order, for people and for the agent: the reviewer's case details
// and the issued document's content (issuing.js).
export function describe(props, variables) {
  const byName = new Map(variables.map((v) => [v.name, v.value]))
  return props
    .filter((p) => byName.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, value: shown(p, byName.get(p.id)) }))
}
