// SPDX-License-Identifier: Apache-2.0
// The fixed vocabulary of the knowledge graph (spec 1, B2-B4): node and edge kinds (W3C ORG and PROV-O in spirit, for the
// JSON-LD export of spec 10), the concepts a department column can mean, how a key is normalized, node keys and scopes.
export const NODE_KINDS = ['Organization', 'Unit', 'Person', 'Role', 'Process', 'Step', 'Rule', 'DataSource', 'Request', 'Decision',
  'Document', 'Budget', 'Vendor', 'Category', 'Record']
export const EDGE_KINDS = ['memberOf', 'subOrganizationOf', 'hasRole', 'hasStep', 'reviewedBy', 'usesRule', 'readsSource', 'ofProcess',
  'submittedBy', 'chargedTo', 'pays', 'inCategory', 'atStep', 'on', 'by', 'issuedFor', 'ofUnit', 'fromSource', 'ownedBy', 'sameAs', 'sharesContact']
// What a column of a registered department view can mean (api.ekg_nguon.khai_niem: {"mst": "Vendor.taxCode"}).
export const CONCEPTS = {
  Person: ['id', 'username', 'email', 'phone', 'bankAccount', 'unit'],
  Vendor: ['taxCode', 'name', 'phone', 'email', 'bankAccount'],
  Category: ['code', 'name'],
}
// Exact keys that make two records one entity, in order of trust. Names are never keys in spec 1.
export const RESOLVE_BY = { Vendor: ['taxCode', 'bankAccount'], Person: ['id', 'username', 'email'], Category: ['code'] }
// Values a vendor and a person must never share without someone checking (sharesContact).
export const CONTACT = ['phone', 'email', 'bankAccount']
// Roles that read every unit's budget besides the unit's own head (spec B4).
export const BUDGET_READERS = ['tai-chinh', 'ke-toan', 'ban-giam-doc']

const text = (v) => String(v ?? '').trim()
const digits = (v) => text(v).replace(/\D/g, '')
const NORMALIZE = {
  taxCode: digits,
  bankAccount: digits,
  phone: (v) => {
    const d = digits(v)
    const n = text(v).startsWith('+84') ? `0${d.slice(2)}` : d
    return n.length >= 9 ? n : ''
  },
  email: (v) => {
    const e = text(v).toLowerCase()
    return /^[^@\s]+@[^@\s]+$/.test(e) ? e : ''
  },
}
// '' means "no usable key".
export const normalize = (concept, value) => (NORMALIZE[concept] ?? text)(value)
export function parseConcept(value) {
  const [kind, concept, extra] = String(value ?? '').split('.')
  return extra === undefined && CONCEPTS[kind]?.includes(concept) ? { kind, concept } : null
}

export const KEY = {
  org: () => 'Organization:org',
  unit: (code) => `Unit:${code}`,
  person: (id) => `Person:cb:${id}`,
  user: (username) => `Person:kc:${username}`,
  role: (name) => `Role:${name}`,
  process: (key) => `Process:${key}`,
  step: (key, id) => `Step:${key}:${id}`,
  rule: (key) => `Rule:${key}`,
  source: (view) => `DataSource:${view}`,
  request: (pid) => `Request:pi:${pid}`,
  imported: (id) => `Request:import:${id}`,
  decision: (pid, i) => `Decision:pi:${pid}:${i}`,
  decisionImported: (id) => `Decision:import:${id}`,
  document: (id) => `Document:${id}`,
  budget: (unit, year) => `Budget:${unit}:${year}`,
  vendorTax: (taxCode) => `Vendor:mst:${taxCode}`,
  vendorBank: (account) => `Vendor:stk:${account}`,
  category: (code) => `Category:${code}`,
  record: (view, id) => `Record:${view}:${id}`,
}

// The SQL CHECK accepts only these shapes; anything else is unreadable to users rather than refused, so one odd code never
// stops a sync.
const CODE = /^[a-z0-9-]+$/
export const processScope = (key) => (CODE.test(String(key ?? '')) ? `process:${key}` : 'restricted')
export const unitScope = (code) => (CODE.test(String(code ?? '')) ? `unit:${code}` : 'restricted')
