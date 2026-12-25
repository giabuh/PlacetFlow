// SPDX-License-Identifier: Apache-2.0
// The fixed vocabulary of the knowledge graph (spec 1, B2-B4): node and edge kinds (W3C ORG and PROV-O in spirit, for the
// JSON-LD export of spec 10), the concepts a department column can mean, how a key is normalized, node keys and scopes.
import type { ConceptKind, EdgeKind, NodeKind, ParsedConcept } from './types.ts'

export const NODE_KINDS: NodeKind[] = ['Organization', 'Unit', 'Person', 'Role', 'Process', 'Step', 'Rule', 'DataSource', 'Request', 'Decision',
  'Document', 'Budget', 'Vendor', 'Category', 'Record', 'Policy', 'Clause']
export const EDGE_KINDS: EdgeKind[] = ['memberOf', 'subOrganizationOf', 'hasRole', 'hasStep', 'reviewedBy', 'usesRule', 'readsSource', 'ofProcess',
  'submittedBy', 'chargedTo', 'pays', 'inCategory', 'atStep', 'on', 'by', 'issuedFor', 'ofUnit', 'fromSource', 'ownedBy', 'sameAs', 'sharesContact',
  'suppliedBy', 'hasClause', 'enforcedBy']
// What a column of a registered department view can mean (api.ekg_nguon.khai_niem: {"mst": "Vendor.taxCode"}).
export const CONCEPTS: Record<ConceptKind, string[]> = {
  Person: ['id', 'username', 'email', 'phone', 'bankAccount', 'unit'],
  Vendor: ['taxCode', 'name', 'phone', 'email', 'bankAccount'],
  Category: ['code', 'name'],
  // Spec 2: an asset row stays a Record; its vendor is linked only by a confirmed name match (suppliedBy).
  Asset: ['name', 'vendorName', 'purchasedAt', 'expiresAt'],
}
// The concepts whose values must agree across the records of one entity (spec 2, C1); names, phones and emails may differ.
export const CONFLICT: Record<string, string[]> = { Vendor: ['taxCode', 'bankAccount'] }
export const CONCEPT_LABEL: Record<string, string> = {
  id: 'Mã nhân viên', username: 'Tên đăng nhập', email: 'Email', phone: 'Số điện thoại', bankAccount: 'Số tài khoản', unit: 'Mã bộ phận',
  taxCode: 'Mã số thuế', name: 'Tên', code: 'Mã', vendorName: 'Tên nhà cung cấp (ghi tay)', purchasedAt: 'Ngày mua', expiresAt: 'Ngày hết hạn',
}
export const KIND_LABEL: Record<string, string> = { Person: 'Người', Vendor: 'Nhà cung cấp', Category: 'Danh mục', Asset: 'Tài sản' }
// Exact keys that make two records one entity, in order of trust. Names are never keys in spec 1.
export const RESOLVE_BY: Record<string, string[]> = { Vendor: ['taxCode', 'bankAccount'], Person: ['id', 'username', 'email'], Category: ['code'] }
// Values a vendor and a person must never share without someone checking (sharesContact).
export const CONTACT: string[] = ['phone', 'email', 'bankAccount']
// Roles that read every unit's budget besides the unit's own head (spec B4).
export const BUDGET_READERS: string[] = ['tai-chinh', 'ke-toan', 'ban-giam-doc']
// The same rule for somebody's roles, before anything is read (project.ts grants by it): heads are the head roles of the units asked about.
export const readsBudget = (roles: string[], heads: Array<string | null | undefined> = []): boolean => roles.some((r) => BUDGET_READERS.includes(r) || heads.includes(r))

const text = (v: unknown): string => String(v ?? '').trim()
const digits = (v: unknown): string => text(v).replace(/\D/g, '')
// A department writes dates as ISO (what PostgREST returns for a date column) or as D/M/YYYY; anything else is no date.
function isoDate(v: unknown): string {
  const s = text(v)
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s)
  const vn = iso ? null : /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s)
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : vn ? [vn[3], vn[2], vn[1]] : []
  if (!y) return ''
  const t = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)))
  return t.getUTCFullYear() === Number(y) && t.getUTCMonth() === Number(m) - 1 && t.getUTCDate() === Number(d) ? t.toISOString().slice(0, 10) : ''
}
const NORMALIZE: Record<string, (v: unknown) => string> = {
  taxCode: digits,
  bankAccount: digits,
  phone: (v: unknown): string => {
    const d = digits(v)
    const n = text(v).startsWith('+84') ? `0${d.slice(2)}` : d
    return n.length >= 9 ? n : ''
  },
  email: (v: unknown): string => {
    const e = text(v).toLowerCase()
    return /^[^@\s]+@[^@\s]+$/.test(e) ? e : ''
  },
  purchasedAt: isoDate,
  expiresAt: isoDate,
}
// '' means "no usable key".
export const normalize = (concept: string, value: unknown): string => (NORMALIZE[concept] ?? text)(value)
export function parseConcept(value: unknown): ParsedConcept | null {
  const [kind, concept, extra] = String(value ?? '').split('.')
  return extra === undefined && Object.hasOwn(CONCEPTS, kind) && CONCEPTS[kind as ConceptKind].includes(concept) ? { kind, concept } as ParsedConcept : null
}

// Whole phrases, so "co phan" never removes the "phan" of "phan mem".
const LEGAL_FORMS = [['cong', 'ty'], ['co', 'phan'], ['cty'], ['tnhh'], ['cp'], ['mtv'], ['jsc'], ['ltd']]
// A vendor name as comparable words (spec 2, C1): diacritics folded, đ → d, lower case, "(mẫu)" and legal-form phrases removed.
export function foldName(value: unknown): string[] {
  const words = String(value ?? '').normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase()
    .replace(/\(\s*mau\s*\)/g, ' ').split(/[^a-z0-9]+/).filter(Boolean)
  const out: string[] = []
  for (let i = 0; i < words.length;) {
    const form = LEGAL_FORMS.find((f) => f.every((w, j) => words[i + j] === w))
    if (form) i += form.length
    else out.push(words[i++])
  }
  return out
}

export const KEY = {
  org: (): string => 'Organization:org',
  unit: (code: string): string => `Unit:${code}`,
  person: (id: string | number): string => `Person:cb:${id}`,
  user: (username: string): string => `Person:kc:${username}`,
  role: (name: string): string => `Role:${name}`,
  process: (key: string): string => `Process:${key}`,
  step: (key: string, id: string): string => `Step:${key}:${id}`,
  rule: (key: string): string => `Rule:${key}`,
  source: (view: string): string => `DataSource:${view}`,
  request: (pid: string): string => `Request:pi:${pid}`,
  imported: (id: string | number): string => `Request:import:${id}`,
  decision: (pid: string, i: number | string): string => `Decision:pi:${pid}:${i}`,
  decisionImported: (id: string | number): string => `Decision:import:${id}`,
  document: (id: string | number): string => `Document:${id}`,
  budget: (unit: string, year: number | string): string => `Budget:${unit}:${year}`,
  vendorTax: (taxCode: string): string => `Vendor:mst:${taxCode}`,
  vendorBank: (account: string): string => `Vendor:stk:${account}`,
  category: (code: string): string => `Category:${code}`,
  record: (view: string, id: string | number): string => `Record:${view}:${id}`,
  policy: (ma: string): string => `Policy:${ma}`,
  clause: (ma: string, ref: string): string => `Clause:${ma}:${ref}`,
}

// The SQL CHECK accepts only these shapes; anything else is unreadable to users rather than refused, so one odd code never
// stops a sync.
const CODE = /^[a-z0-9-]+$/
export const processScope = (key: unknown): string => (CODE.test(String(key ?? '')) ? `process:${key}` : 'restricted')
export const unitScope = (code: unknown): string => (CODE.test(String(code ?? '')) ? `unit:${code}` : 'restricted')
