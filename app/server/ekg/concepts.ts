// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The fixed vocabulary of the knowledge graph (spec 1, B2-B4): node and edge kinds (W3C ORG and PROV-O in spirit, for the
// JSON-LD export of spec 10), the concepts a department column can mean, how a key is normalized, node keys and scopes.
export const NODE_KINDS = ['Organization', 'Unit', 'Person', 'Role', 'Process', 'Step', 'Rule', 'DataSource', 'Request', 'Decision',
  'Document', 'Budget', 'Vendor', 'Category', 'Record', 'Policy', 'Clause']
export const EDGE_KINDS = ['memberOf', 'subOrganizationOf', 'hasRole', 'hasStep', 'reviewedBy', 'usesRule', 'readsSource', 'ofProcess',
  'submittedBy', 'chargedTo', 'pays', 'inCategory', 'atStep', 'on', 'by', 'issuedFor', 'ofUnit', 'fromSource', 'ownedBy', 'sameAs', 'sharesContact',
  'suppliedBy', 'hasClause', 'enforcedBy']
// What a column of a registered department view can mean (api.ekg_nguon.khai_niem: {"mst": "Vendor.taxCode"}).
export const CONCEPTS = {
  Person: ['id', 'username', 'email', 'phone', 'bankAccount', 'unit'],
  Vendor: ['taxCode', 'name', 'phone', 'email', 'bankAccount'],
  Category: ['code', 'name'],
  // Spec 2: an asset row stays a Record; its vendor is linked only by a confirmed name match (suppliedBy).
  Asset: ['name', 'vendorName', 'purchasedAt', 'expiresAt'],
}
// The concepts whose values must agree across the records of one entity (spec 2, C1); names, phones and emails may differ.
export const CONFLICT = { Vendor: ['taxCode', 'bankAccount'] }
export const CONCEPT_LABEL = {
  id: 'Mã nhân viên', username: 'Tên đăng nhập', email: 'Email', phone: 'Số điện thoại', bankAccount: 'Số tài khoản', unit: 'Mã bộ phận',
  taxCode: 'Mã số thuế', name: 'Tên', code: 'Mã', vendorName: 'Tên nhà cung cấp (ghi tay)', purchasedAt: 'Ngày mua', expiresAt: 'Ngày hết hạn',
}
export const KIND_LABEL = { Person: 'Người', Vendor: 'Nhà cung cấp', Category: 'Danh mục', Asset: 'Tài sản' }
// Exact keys that make two records one entity, in order of trust. Names are never keys in spec 1.
export const RESOLVE_BY = { Vendor: ['taxCode', 'bankAccount'], Person: ['id', 'username', 'email'], Category: ['code'] }
// Values a vendor and a person must never share without someone checking (sharesContact).
export const CONTACT = ['phone', 'email', 'bankAccount']
// Roles that read every unit's budget besides the unit's own head (spec B4).
export const BUDGET_READERS = ['tai-chinh', 'ke-toan', 'ban-giam-doc']

const text = (v) => String(v ?? '').trim()
const digits = (v) => text(v).replace(/\D/g, '')
// A department writes dates as ISO (what PostgREST returns for a date column) or as D/M/YYYY; anything else is no date.
function isoDate(v) {
  const s = text(v)
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  const vn = iso ? null : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : vn ? [vn[3], vn[2], vn[1]] : []
  if (!y) return ''
  const t = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
  return t.getUTCFullYear() === Number(y) && t.getUTCMonth() === Number(m) - 1 && t.getUTCDate() === Number(d) ? t.toISOString().slice(0, 10) : ''
}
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
  purchasedAt: isoDate,
  expiresAt: isoDate,
}
// '' means "no usable key".
export const normalize = (concept, value) => (NORMALIZE[concept] ?? text)(value)
export function parseConcept(value) {
  const [kind, concept, extra] = String(value ?? '').split('.')
  return extra === undefined && Object.hasOwn(CONCEPTS, kind) && CONCEPTS[kind].includes(concept) ? { kind, concept } : null
}

// Whole phrases, so "co phan" never removes the "phan" of "phan mem".
const LEGAL_FORMS = [['cong', 'ty'], ['co', 'phan'], ['cty'], ['tnhh'], ['cp'], ['mtv'], ['jsc'], ['ltd']]
// A vendor name as comparable words (spec 2, C1): diacritics folded, đ → d, lower case, "(mẫu)" and legal-form phrases removed.
export function foldName(value) {
  const words = String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
    .replace(/\(\s*mau\s*\)/g, ' ').split(/[^a-z0-9]+/).filter(Boolean)
  const out = []
  for (let i = 0; i < words.length;) {
    const form = LEGAL_FORMS.find((f) => f.every((w, j) => words[i + j] === w))
    if (form) i += form.length
    else out.push(words[i++])
  }
  return out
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
  policy: (ma) => `Policy:${ma}`,
  clause: (ma, ref) => `Clause:${ma}:${ref}`,
}

// The SQL CHECK accepts only these shapes; anything else is unreadable to users rather than refused, so one odd code never
// stops a sync.
const CODE = /^[a-z0-9-]+$/
export const processScope = (key) => (CODE.test(String(key ?? '')) ? `process:${key}` : 'restricted')
export const unitScope = (code) => (CODE.test(String(code ?? '')) ? `unit:${code}` : 'restricted')
