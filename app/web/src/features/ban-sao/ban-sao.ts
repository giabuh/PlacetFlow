// SPDX-License-Identifier: Apache-2.0
// The knowledge graph as people look things up in it: the words for its kinds, its links and its fields, and what the page of one thing
// shows first. No DOM and no Vue.
import type { BanSaoNutResponse, BanSaoTimResponse } from '../../../../server/ekg/types.ts'
import { t, T } from '../../core/terms.ts'
import { date, money, number } from '../../core/format.ts'

export type TwinLink = { canh: string; huong: string; key: string; kind: string; label: string }
export type TwinFoundItem = { key: string; kind: string; label: string }
export type TwinTimResponse = Omit<BanSaoTimResponse, 'items'> & { items: TwinFoundItem[] }
export type TwinNutResponse = Omit<BanSaoNutResponse, 'links'> & { links: TwinLink[] }

// Words come from t()/T() at call time: the organization's terms are known only after startup.
const KIND_LABELS = (): Record<string, string> => ({
  Organization: 'Tổ chức', Unit: T('donVi'), Person: 'Người', Role: 'Vai trò', Process: T('quyTrinh'), Step: 'Bước', Rule: 'Quy tắc',
  DataSource: 'Nguồn dữ liệu', Request: T('deNghi'), Decision: 'Quyết định', Document: T('vanBan'), Budget: 'Ngân sách',
  Vendor: 'Nhà cung cấp', Category: 'Loại chi', Record: 'Bản ghi', Policy: 'Quy chế', Clause: 'Điều',
})
export const kindLabel = (kind: string): string => KIND_LABELS()[kind] ?? kind

const EDGE_LABELS = (): Record<string, string> => ({
  memberOf: 'thuộc', subOrganizationOf: 'trực thuộc', hasRole: 'giữ vai trò', hasStep: 'có bước', reviewedBy: 'duyệt bởi',
  usesRule: 'dùng quy tắc', readsSource: 'đọc nguồn', ofProcess: `theo ${t('quyTrinh')}`, submittedBy: 'gửi bởi', chargedTo: 'tính vào',
  pays: 'trả cho', inCategory: 'loại chi', atStep: 'đang ở bước', on: 'về', by: 'do', issuedFor: 'cấp cho', ofUnit: `của ${t('donVi')}`,
  fromSource: 'từ nguồn', ownedBy: 'quản lý bởi', sameAs: 'là cùng', suppliedBy: 'cung cấp bởi', hasClause: 'có điều', enforcedBy: 'thực thi bởi',
})
const edgeLabel = (kind: string): string => EDGE_LABELS()[kind] ?? kind

const PROP_LABELS = (): Record<string, string> => ({
  code: 'Mã', key: 'Mã', version: 'Phiên bản', expense: 'Có chi tiền', process: T('quyTrinh'), id: 'Mã', review: 'Cách duyệt',
  unit: T('donVi'), position: 'Chức vụ', view: 'Nguồn', department: T('phongBan'), amount: 'Số tiền', year: 'Năm', category: 'Loại chi',
  submittedAt: 'Ngày gửi', status: 'Trạng thái', sentBack: 'Số lần trả lại', decidedAt: 'Ngày quyết định', title: 'Tiêu đề', decision: 'Quyết định',
  at: 'Ngày', step: 'Bước', issuedAt: 'Ngày cấp', revoked: 'Đã thu hồi', template: 'Mẫu', limit: 'Hạn mức', headThreshold: 'Trưởng phòng tự duyệt đến',
  name: 'Tên', purchasedAt: 'Ngày mua', expiresAt: 'Ngày hết hạn', ma: 'Mã', policy: 'Quy chế', ref: 'Điều', head: 'Vai trò trưởng', username: 'Tên đăng nhập',
  taxCodes: 'Mã số thuế', bankAccounts: 'Số tài khoản',
})
export const propLabel = (name: string): string => PROP_LABELS()[name] ?? name
const MONEY = new Set(['amount', 'limit', 'headThreshold'])
export function propValue(name: string, value: unknown): string {
  if (value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length)) return '—'
  if (MONEY.has(name) && typeof value === 'number') return money(value)
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  if (/(At|^at)$/.test(name)) return date(String(value)) || String(value)
  if (Array.isArray(value)) return value.map(String).join(', ')
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

// What the page of a thing says first, at most four facts: what a person asks about it, never a code. The rest stands under the technical
// details. figures: the money of a unit's year, where the reader may see it.
const FIRST = ['position', 'amount', 'decision', 'decidedAt', 'submittedAt', 'limit', 'headThreshold', 'sentBack', 'issuedAt', 'revoked', 'purchasedAt', 'expiresAt', 'year', 'version', 'at', 'taxCodes', 'bankAccounts']
export type Figures = { nam: number; head_label?: string | null; han_muc?: number | null; da_duyet?: number | null; dang_cho?: number | null; so_de_nghi?: number | null }
export type Fact = { label: string; value: string }
export function factsOf(node: { kind: string; props: Record<string, unknown> }, figures?: Figures | null): Fact[] {
  if (figures) {
    const sums = [[`Hạn mức năm ${figures.nam}`, figures.han_muc], ['Đã duyệt', figures.da_duyet], ['Đang chờ duyệt', figures.dang_cho]] as const
    return [...node.kind === 'Unit' && figures.head_label ? [{ label: 'Vai trò duyệt', value: figures.head_label }] : [],
      ...sums.flatMap(([label, n]) => (n == null ? [] : [{ label, value: money(Number(n)) }])),
      ...figures.so_de_nghi == null ? [] : [{ label: `${T('deNghi')} trong năm`, value: number(Number(figures.so_de_nghi), 0) }]].slice(0, 4)
  }
  return FIRST.flatMap((name) => { const value = propValue(name, node.props[name]); return value === '—' || node.props[name] === false ? [] : [{ label: propLabel(name), value }] }).slice(0, 4)
}

// The links of a thing by what they mean, in the order the server gives them.
export function groupsOf(links: TwinLink[]): { name: string; links: TwinLink[] }[] {
  const by = new Map<string, TwinLink[]>()
  for (const l of links) { const name = linkGroupTitle(l.canh, l.huong); by.set(name, [...(by.get(name) ?? []), l]) }
  return [...by].map(([name, list]) => ({ name, links: list }))
}

// The few neighbours a drawing holds: some of every kind of link before more of one.
export const DRAWN = 12
export function aroundOf(links: TwinLink[], max = DRAWN): (TwinLink & { says: string })[] {
  const seen = new Set<string>()
  const groups = groupsOf(links).map((g) => g.links.filter((l) => !seen.has(l.key) && seen.add(l.key)).map((l) => ({ ...l, says: g.name })))
  const out: (TwinLink & { says: string })[] = []
  for (let i = 0; out.length < max && groups.some((g) => i < g.length); i++) for (const g of groups) if (g[i] && out.length < max) out.push(g[i]!)
  return out
}

const SOURCE_REFS: Record<string, string> = {
  ns_can_bo: 'Danh sách nhân sự nội bộ',
  ns_lien_he: 'Danh bạ liên hệ nhân sự',
  ns_don_vi: 'Danh mục cơ cấu tổ chức',
  ns_ngan_sach: 'Bảng phân bổ ngân sách',
  dm_don_vi: 'Danh mục cơ cấu tổ chức',
  dm_ncc: 'Danh mục nhà cung cấp',
  dm_loai_chi: 'Danh mục khoản mục chi',
  ts_tai_san: 'Sổ quản lý tài sản',
  cntt_tai_khoan: 'Hệ thống tài khoản CNTT',
}

export function sourceLabel(nguon: { kind?: string | null; ref?: string | null } | null | undefined): string {
  if (!nguon?.kind && !nguon?.ref) return 'Hệ thống nội bộ'
  if (nguon.ref && SOURCE_REFS[nguon.ref]) return SOURCE_REFS[nguon.ref]
  if (nguon.kind === 'view') return 'Bảng dữ liệu nội bộ'
  if (nguon.kind === 'bpmn') return `Sơ đồ ${t('quyTrinh')}`
  if (nguon.kind === 'dmn') return 'Bảng quy tắc'
  if (nguon.kind === 'engine') return `${T('hoSo')} đã chạy`
  if (nguon.kind === 'keycloak') return 'Danh sách tài khoản'
  return 'Dữ liệu hệ thống'
}

export function linkGroupTitle(canh: string, huong: string): string {
  const dir = huong === 'vao' ? 'vao' : 'ra'
  const map: Record<string, string> = {
    'memberOf:ra': `Thuộc ${t('donVi')}`,
    'memberOf:vao': `Người của ${t('donVi')}`,
    'subOrganizationOf:ra': 'Trực thuộc tổ chức',
    'subOrganizationOf:vao': `${T('donVi')} trực thuộc`,
    'hasRole:ra': 'Vai trò',
    'hasRole:vao': 'Người giữ vai trò này',
    'by:vao': 'Đã quyết định',
    'by:ra': T('nguoiDuyet'),
    'submittedBy:vao': `${T('deNghi')} đã gửi`,
    'submittedBy:ra': T('nguoiGui'),
    'ofUnit:vao': `Ngân sách và ${t('deNghi')}`,
    'ofUnit:ra': `Của ${t('donVi')}`,
    'chargedTo:vao': 'Khoản chi tính vào ngân sách này',
    'chargedTo:ra': 'Tính vào ngân sách',
    'pays:vao': `${T('deNghi')} thanh toán cho nhà cung cấp`,
    'pays:ra': 'Thanh toán cho nhà cung cấp',
    'inCategory:vao': `${T('deNghi')} thuộc loại chi này`,
    'inCategory:ra': 'Thuộc loại chi',
    'ofProcess:vao': `${T('deNghi')} theo ${t('quyTrinh')} này`,
    'ofProcess:ra': `Chạy theo ${t('quyTrinh')}`,
    'hasStep:ra': `Các bước trong ${t('quyTrinh')}`,
    'hasStep:vao': `Thuộc ${t('quyTrinh')}`,
    'reviewedBy:ra': 'Ai duyệt bước này',
    'reviewedBy:vao': 'Các bước được giao duyệt',
    'usesRule:ra': 'Quy tắc áp dụng',
    'usesRule:vao': 'Bước dùng quy tắc này',
    'readsSource:ra': 'Dữ liệu được đọc',
    'readsSource:vao': 'Bước đọc dữ liệu này',
    'on:ra': `Áp dụng cho ${t('deNghi')}`,
    'on:vao': `Quyết định trên ${t('deNghi')} này`,
    'issuedFor:ra': `Cấp cho ${t('deNghi')}`,
    'issuedFor:vao': `${T('vanBan')} đã cấp`,
    'sameAs:ra': 'Cũng được ghi ở',
    'sameAs:vao': 'Cũng được ghi ở',
    'hasClause:ra': 'Các điều',
    'hasClause:vao': 'Thuộc quy chế',
    'enforcedBy:ra': 'Được kiểm tra ở',
    'enforcedBy:vao': 'Kiểm tra theo điều',
  }
  if (map[`${canh}:${dir}`]) return map[`${canh}:${dir}`]
  const name = edgeLabel(canh)
  return dir === 'vao' ? `${name} (từ)` : name
}

// Name of the downloaded file, as the route's Content-Disposition.
export const exportName = (dang: string, ngay: string, today: string): string => `ban-sao-${ngay || today}${dang === 'ngsi' ? '.ngsi' : ''}.jsonld`
