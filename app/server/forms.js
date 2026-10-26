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

// Label/value pairs of a process instance, in form order, for people and for the agent.
export function describe(props, variables) {
  const byName = new Map(variables.map((v) => [v.name, v.value]))
  return props
    .filter((p) => byName.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, value: byName.get(p.id) }))
}
