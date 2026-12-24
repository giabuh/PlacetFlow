// SPDX-License-Identifier: Apache-2.0
// Turns user input into typed Flowable variables, using the BPMN form definition as the schema.
import { HttpError } from '../errors.ts'
import { deviceValue } from '../requests/device.ts'
import { BAD_DAY, PAST_DAY, daysCounted, isDay, showDay, today, wrongOrder } from './day.ts'
import { readWhole } from './number.ts'
import type { DescribedField, EmptyField, FlowableVariable, FormEnumValue, FormProperty, TypedFlowableVariable } from './types.ts'

const MAX_TEXT = 2000

export function toVariables(props: readonly FormProperty[], values: Record<string, unknown> = {}, { previous }: { previous?: Record<string, unknown> } = {}): TypedFlowableVariable[] {
  // A date this form does not take stands as it was stored.
  const dated = (id: string): unknown => { const v = props.some((p) => p.id === id && p.writable) ? values[id] : previous?.[id]; return typeof v === 'string' ? v.trim() : v }
  return props.filter((p) => p.writable).flatMap((p): TypedFlowableVariable[] => {
    // Counted here whatever was sent.
    if (p.count && wrongOrder(dated(p.count.from), dated(p.count.to))) {
      const name = (id: string) => props.find((x) => x.id === id)?.name ?? id
      throw new HttpError(400, `"${name(p.count.to)}" phải từ "${name(p.count.from)}" trở đi`)
    }
    const raw = p.count ? daysCounted(dated(p.count.from), dated(p.count.to)) : values[p.id]
    if (raw === undefined || raw === null || raw === '') {
      if (p.required) throw new HttpError(400, `Thiếu "${p.name}"`)
      return []
    }
    if (p.device) return [{ name: p.id, type: 'string', value: deviceValue(p.device, raw, { previous: previous?.[p.id], label: p.name }) }]
    if (p.type === 'long') {
      const n = readWhole(raw)
      if (n === null) throw new HttpError(400, `"${p.name}" phải là số nguyên`)
      return [{ name: p.id, type: 'long', value: n }]
    }
    const text = String(raw).trim()
    if (p.type === 'enum' && !(p.enumValues ?? []).some((e) => e.id === text)) {
      throw new HttpError(400, `"${p.name}" không hợp lệ`)
    }
    if (p.type === 'date' && !isDay(text)) throw new HttpError(400, `"${p.name}" ${BAD_DAY}`)
    if (p.type === 'date' && p.notPast && text < today()) throw new HttpError(400, `"${p.name}" ${PAST_DAY}`)
    if (text.length > MAX_TEXT) throw new HttpError(400, `"${p.name}" quá dài`)
    return [{ name: p.id, type: 'string', value: text }]
  })
}

const NUMBER = new Intl.NumberFormat('vi-VN')

// The one place a process without a name gets one: its key. Flowable gives name null for a nameless BPMN.
export const processName = (def: { name?: string | null; key?: string | null } | null | undefined): string | null => def?.name || def?.key || null

// A stored value as a person reads it: an enum's label, a date as dd/mm/yyyy, a whole number with vi-VN separators. Anything else, or a value
// that is not one of the field's options or not a number, is shown as stored (text, file keys).
// A `long` form field means a quantity (an amount, a count) and is grouped "12.500.000": a year or a code must be
// declared as enum or string, or it would read "2.026".
export function shownValue(p: { id?: string; type: string; enumValues?: readonly FormEnumValue[] }, value: unknown): unknown {
  if (p.type === 'enum') return (p.enumValues ?? []).find((e) => e.id === String(value))?.name ?? value
  if (p.type === 'date') return showDay(value)
  if (p.type === 'long') {
    const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN
    return Number.isFinite(n) ? NUMBER.format(n) : value
  }
  return value
}

// What the sender left empty, in the order of the form. asked: the process speaks of it, so whoever decides is told before they decide: a
// required field, a file the form explains with a hint, and the paper behind a request for money. Any other field may be empty. A supplier from
// the list and the name of one who is not in it answer the same question: with one of them, nothing was left out.
export function leftEmpty(props: readonly FormProperty[], values: Record<string, unknown>, { hints, money, meanings = {} }: { hints: ReadonlyMap<string, unknown>; money: boolean; meanings?: Record<string, string> }): EmptyField[] {
  const blank = (p: FormProperty) => ['', '[]'].includes(String(values[p.id] ?? '').trim())
  const supplier = props.filter((p) => meanings[p.id] === 'vendor' || meanings[p.id] === 'vendorName'), named = supplier.some((p) => !blank(p))
  return props.filter((p) => p.writable && !p.count && blank(p) && !(named && supplier.includes(p))).map((p) => {
    const file = p.id === 'attachment' || !!p.device
    return { id: p.id, name: p.name, ...((p.required || (file && hints.has(p.id)) || (p.id === 'attachment' && money)) && { asked: true as const }) }
  })
}

// Label/value pairs of a process instance, in form order, for people and for the agent: the reviewer's case details
// and the issued document's content (issuing.ts).
export function describe(props: readonly FormProperty[], variables: readonly FlowableVariable[]): DescribedField[] {
  const byName = new Map(variables.map((v) => [v.name, v.value]))
  return props
    .filter((p) => byName.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, value: shownValue(p, byName.get(p.id)), ...(p.device && { device: p.device }) }))
}
