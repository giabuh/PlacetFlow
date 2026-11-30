// SPDX-License-Identifier: Apache-2.0
// Exact-key entity resolution (spec B3): records of one kind whose normalized key matches are one entity. Names are never
// keys; a record without a usable key stays a lone Record (spec 2 proposes merges for it).
import { KEY, RESOLVE_BY, normalize, parseConcept } from './concepts.ts'
import type {
  AccountUser,
  CategoryEntity,
  EntityLink,
  IndexedPerson,
  PersonIndex,
  RegistryEntry,
  ResolvedCategories,
  ResolvedRecord,
  ResolvedVendors,
  StaffRow,
  VendorEntity,
} from './types.ts'

const byKey = (a: { key: string }, b: { key: string }): number => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)

// One registered view's rows as records: { key, view, id, kind, label, personal, values: { concept: normalized value } }.
export function recordsOf(entry: RegistryEntry, rows: Array<Record<string, unknown>>): ResolvedRecord[] {
  const mapping = Object.entries(entry.khai_niem ?? {}).map(([column, c]) => [column, parseConcept(c)] as const).filter(([, c]) => c?.kind === entry.thuc_the)
  return rows.filter((row) => String(row[entry.khoa] ?? '').trim()).map((row) => {
    const id = String(row[entry.khoa]).trim()
    const values: Record<string, string> = {}
    for (const [column, c] of mapping) {
      const v = normalize(c!.concept, row[column])
      if (v) values[c!.concept] = v
    }
    return { key: KEY.record(entry.view, id), view: entry.view, id, kind: entry.thuc_the, label: `${entry.nhan}: ${id}`, personal: entry.ca_nhan !== false, values }
  }).sort(byKey)
}

// Vendors: union of records that share a tax code or a bank account. The entity is keyed by its smallest tax code, else its
// smallest bank account, and named by a record that has a tax code (the purchasing department's name), else any name.
export function resolveVendors(records: ResolvedRecord[]): ResolvedVendors {
  const vendors = records.filter((r) => r.kind === 'Vendor' && RESOLVE_BY.Vendor.some((c) => r.values[c]))
  const parent = vendors.map((_, i) => i)
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])))
  const seen = new Map<string, number>()
  vendors.forEach((r, i) => {
    for (const c of RESOLVE_BY.Vendor) {
      if (!r.values[c]) continue
      const k = `${c}:${r.values[c]}`
      if (seen.has(k)) parent[find(i)] = find(seen.get(k)!)
      else seen.set(k, i)
    }
  })
  const groups = new Map<number, ResolvedRecord[]>()
  vendors.forEach((r, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), r]))
  const entities: VendorEntity[] = []
  const entityOf = new Map<string, EntityLink>()
  for (const members of groups.values()) {
    const taxCodes = [...new Set(members.map((r) => r.values.taxCode).filter(Boolean))].sort()
    const bankAccounts = [...new Set(members.map((r) => r.values.bankAccount).filter(Boolean))].sort()
    const key = taxCodes.length ? KEY.vendorTax(taxCodes[0]) : KEY.vendorBank(bankAccounts[0])
    // A personal record names the vendor only when no other member can (the entity is restricted then anyway).
    const named = [members.filter((r) => !r.personal), members].flatMap((m) => [m.find((r) => r.values.taxCode && r.values.name), m.find((r) => r.values.name)]).find(Boolean)
    entities.push({ key, kind: 'Vendor', label: named?.values.name ?? key, props: { taxCodes, bankAccounts }, personal: members.some((r) => r.personal) })
    for (const r of members) entityOf.set(r.key, { entity: key, via: r.values.taxCode ? 'taxCode' : 'bankAccount' })
  }
  return { entities: entities.sort(byKey), entityOf }
}

export function resolveCategories(records: ResolvedRecord[]): ResolvedCategories {
  const entities = new Map<string, CategoryEntity>()
  const entityOf = new Map<string, EntityLink>()
  for (const r of records.filter((x) => x.kind === 'Category' && x.values.code)) {
    const key = KEY.category(r.values.code)
    if (!entities.has(key)) entities.set(key, { key, kind: 'Category', label: r.values.name ?? r.values.code, props: { code: r.values.code } })
    entityOf.set(r.key, { entity: key, via: 'code' })
  }
  return { entities: [...entities.values()].sort(byKey), entityOf }
}

// People are the staff directory plus the accounts: an account whose username is a staff id is that person (as in both
// demos); any other account is a person of its own. Emails only resolve records here; they are never stored on a node.
export function personIndex(staff: StaffRow[], users: AccountUser[]): PersonIndex {
  const persons = new Map<string, IndexedPerson>()
  const byId = new Map<string, string>()
  const byUsername = new Map<string, string>()
  const byEmail = new Map<string, string>()
  for (const s of staff) {
    const key = KEY.person(s.ma_cb)
    persons.set(key, { key, id: s.ma_cb, name: s.ho_ten, unit: s.don_vi, position: s.chuc_vu ?? '', username: null })
    byId.set(s.ma_cb, key)
  }
  for (const u of users) {
    let key = byId.get(u.username)
    if (key) persons.get(key)!.username = u.username
    else {
      key = KEY.user(u.username)
      persons.set(key, { key, id: null, name: [u.lastName, u.firstName].filter(Boolean).join(' ') || u.username, unit: null, position: '', username: u.username })
    }
    byUsername.set(u.username, key)
    const email = normalize('email', u.email)
    if (email) byEmail.set(email, key)
  }
  const match = (values: Record<string, string>): EntityLink | null => {
    for (const [concept, index] of [['id', byId], ['username', byUsername], ['email', byEmail]] as const) {
      if (values[concept] && index.has(values[concept])) return { entity: index.get(values[concept])!, via: concept }
    }
    return null
  }
  return { persons: [...persons.values()].sort(byKey), match, who: (name: string) => byId.get(name) ?? byUsername.get(name) ?? null }
}
