// SPDX-License-Identifier: Apache-2.0
// Suppliers by name for the field of a start form that looks one up (spec D61). Nobody knows a tax code by heart; only the name and the
// number leave the server, and only of a source registered as a list of suppliers, never of one that holds people.
import { parseLookups } from '../workflow/bpmn.ts'
import { parseMeanings } from '../workflow/meanings.ts'
import { plain } from '../org/model.ts'
import type { SourceGw } from './types.ts'

export type Supplier = { number: string; name: string }
// Where a field finds its suppliers: the view with its two columns, and the department that keeps the list.
export type SupplierSource = { view: string; number: string; name: string; department: string }
export type SupplierField = { department: string; nameField?: string }
export type Registration = { view: string; khai_niem?: Record<string, string> | null; phong_ban?: string | null; ca_nhan?: boolean | null }

// The view keyed by tax code is built from this register and has its columns (sql/demo/doanh-nghiep/001_silo.sql).
const REGISTER_OF: Record<string, string> = { mh_ncc_mst: 'mh_ncc' }
export const SUPPLIERS_MAX = 8
const ROWS_MAX = 10_000

// A malformed declaration is the check of the process to report; here it only offers nobody.
export const lookupsOf = (objects: Record<string, unknown>) => { try { return parseLookups(objects) } catch { return [] } }
// Whether something is looked up for a form field: without that, nobody needs to read the registrations.
export const looksUp = (objects: Record<string, unknown>, fields: ReadonlyArray<{ id: string }>): boolean =>
  lookupsOf(objects).some((l) => fields.some((f) => f.id === l.from))

export const registrations = (gw: SourceGw, svc: string): Promise<Registration[]> =>
  gw(svc, '/data/ekg_nguon?thuc_the=eq.Vendor&trang_thai=eq.hoat-dong&select=view,khai_niem,phong_ban,ca_nhan') as Promise<Registration[]>

// The writable fields of a start form whose value is the tax code of a registered supplier list.
export function supplierFields(objects: Record<string, unknown>, fields: ReadonlyArray<{ id: string; type?: string; writable?: boolean }>, registered: Registration[]): Map<string, SupplierSource> {
  const out = new Map<string, SupplierSource>()
  for (const l of lookupsOf(objects)) {
    const r = registered.find((x) => x.view === (REGISTER_OF[l.view] ?? l.view))
    const name = Object.entries(r?.khai_niem ?? {}).find(([, means]) => means === 'Vendor.name')?.[0]
    if (!r || r.ca_nhan || !name || r.khai_niem![l.column] !== 'Vendor.taxCode') continue
    if (fields.some((f) => f.id === l.from && f.type === 'string' && f.writable)) out.set(l.from, { view: l.view, number: l.column, name, department: r.phong_ban ?? '' })
  }
  return out
}

// What the form shows for such a field. nameField: the field that takes the name of a supplier who is not in the list.
export function withSuppliers<F extends { id: string; type?: string; writable?: boolean }>(fields: F[], objects: Record<string, unknown>, registered: Registration[]): (F & { supplier?: SupplierField })[] {
  const found = supplierFields(objects, fields, registered)
  const nameField = Object.entries(parseMeanings(objects.fieldMeanings)).find(([id, meaning]) => meaning === 'vendorName' && fields.some((f) => f.id === id && f.writable))?.[0]
  return fields.map((f) => { const s = found.get(f.id); return s ? { ...f, supplier: { department: s.department, ...(nameField && { nameField }) } } : f })
}

// The suppliers of a case by name, with the number behind it (field id -> "Tên (số)"), from the look-up the case made itself: nothing is asked
// again. A number no list knew has none, and neither has one that changed since. canRead: what of the look-up this reader's step shows.
// look: reads the list for a case so new that it has not looked yet.
export async function supplierNames(objects: Record<string, unknown>, fields: ReadonlyArray<{ id: string; type?: string; writable?: boolean }>, vars: Record<string, unknown>,
  registered: () => Promise<Registration[]>, canRead: (id: string) => boolean = () => true, look?: (s: SupplierSource, number: string) => Promise<string>): Promise<Map<string, string>> {
  const given = lookupsOf(objects).filter((l) => fields.some((f) => f.id === l.from) && String(vars[l.from] ?? '') !== '')
  const made = given.filter((l) => String(vars[`${l.name}_found`]) === 'true' && String(vars[`${l.name}_${l.column}`]) === String(vars[l.from]))
  if (!(look ? given : made).length) return new Map()
  const lists = supplierFields(objects, fields, await registered())
  const looked = !look ? [] : await Promise.all(given.filter((l) => !made.includes(l) && lists.has(l.from)).map(async (l): Promise<[string, string][]> => {
    const number = String(vars[l.from]), name = (await look(lists.get(l.from)!, number)).trim()
    return name ? [[l.from, `${name} (${number})`]] : []
  }))
  return new Map([...looked.flat(), ...made.flatMap((l): [string, string][] => {
    const s = lists.get(l.from), id = s?.view === l.view ? `${l.name}_${s.name}` : '', name = id && canRead(id) ? String(vars[id] ?? '').trim() : ''
    return name ? [[l.from, `${name} (${vars[l.from]})`]] : []
  })])
}

// The name of one supplier by number; '' when the list does not know it.
export async function supplierByNumber(gw: SourceGw, svc: string, s: SupplierSource, number: string): Promise<string> {
  const [row] = await gw(svc, `/data/${s.view}?${s.number}=eq.${encodeURIComponent(number)}&select=${s.name}&limit=1`) as Record<string, unknown>[]
  return String(row?.[s.name] ?? '')
}

// Every word of the question begins a word of the name, or its digits are in the number. The start of the name or number comes first.
const wordsOf = (text: string): string => ` ${plain(text).replace(/[^a-z0-9]+/g, ' ').trim()}`
export async function findSuppliers(gw: SourceGw, svc: string, s: SupplierSource, question: string): Promise<Supplier[]> {
  const asked = wordsOf(question), digits = /^[\d ]+$/.test(asked) ? asked.replace(/\D/g, '') : ''
  if ((digits || asked.trim()).length < 2) return []
  const words = asked.trim().split(' ')
  // shortcut: the whole list is read and compared here, because the database compares marks; a list beyond ROWS_MAX needs a column without them.
  const rows = await gw(svc, `/data/${s.view}?select=${s.number},${s.name}&order=${s.name}&limit=${ROWS_MAX}`) as Record<string, unknown>[]
  const hits = rows.map((r) => ({ number: String(r[s.number] ?? '').trim(), name: String(r[s.name] ?? '').trim() })).filter((r) => {
    if (!r.number || !r.name) return false
    if (digits && r.number.replace(/\D/g, '').includes(digits)) return true
    const name = wordsOf(r.name)
    return words.every((w) => name.includes(` ${w}`))
  })
  const first = (r: Supplier) => (digits && r.number.replace(/\D/g, '').startsWith(digits)) || wordsOf(r.name).includes(asked) ? 0 : 1
  return hits.sort((a, b) => first(a) - first(b)).slice(0, SUPPLIERS_MAX)
}
