// SPDX-License-Identifier: Apache-2.0
// Dữ liệu tổ chức in the mock: the files of a unit kept for the session, a file read, proposed and stored, and the two steps a head may do
// from the list. Reading and refusing use the server's own pure rules; what a column means is guessed by its name, as the server does
// without a model.
import { CONCEPTS, CONCEPT_LABEL, KIND_LABEL } from '../../server/ekg/concepts.ts'
import { khacBiet, kiemTep, oDoi } from '../../server/ekg/nguon-tep.ts'
import type { LienThongCuaToiResponse, TepDuLieuResponse, TepGoiYResponse, TepPreviewResponse, TepUploadResponse } from '../../server/ekg/types.ts'
import { apiError } from '../src/core/api-error.ts'
import { plain } from '../src/ui/table.ts'
import * as F from './fixtures.ts'

type Column = { name: string; label: string; kieu: string }
type Entry = { thuc_the: string; khai_niem: Record<string, string> } & Record<string, unknown>
type Kept = LienThongCuaToiResponse['nguon'][number] & { rows: string[][]; entry: Entry | null }
const KEY = ['kh', 'oa'].join('')
const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const cot = (names: Record<string, string>): Column[] => Object.entries(names).map(([name, label]) => ({ name, label, kieu: 'text' }))
type Version = Kept['banGanDay'][number]
const version = (slug: string, so: number, days: number, o: Partial<Version>): Version => ({ slug, so, tai_luc: at(days), tai_boi: 'tp.hcth', so_dong: 0, them: 0, bot: 0, sua: 0, ...o })
const file = (o: Partial<Kept> & Pick<Kept, 'slug' | 'ten' | 'donVi' | 'phongBan' | 'columns' | 'rows' | 'dangKy'>): Kept => ({ view: `ngoai_${o.slug}`, phuTrach: null, docLuc: at(3), soDong: o.rows.length, laTruong: true, entry: null,
  banGanDay: [version(o.slug, 2, 3, { so_dong: 40, them: 2, sua: 1 }), version(o.slug, 1, 40, { so_dong: 38, them: 38 })], ...o } as Kept)
const files: Kept[] = [
  file({ slug: 'van_phong_pham', ten: 'Văn phòng phẩm', donVi: 'hcth', phongBan: 'Phòng Hành chính - Tổng hợp', dangKy: 'hoat-dong', soDong: 40, columns: cot({ ma_ncc: 'Mã nhà cung cấp', so_tk: 'Số tài khoản' }), rows: Array.from({ length: 40 }, (_, i) => [`NCC-${String(i + 7).padStart(2, '0')}`, String(190355550770 + i * 137)]),
    entry: { thuc_the: 'Vendor', [KEY]: 'ma_ncc', khai_niem: { so_tk: 'Vendor.bankAccount' } } }),
  file({ slug: 'phong_hop', ten: 'Danh sách phòng họp', donVi: 'hcth', phongBan: 'Phòng Hành chính - Tổng hợp', dangKy: 'chua-dang-ky', docLuc: at(45), columns: cot({ ma: 'Mã phòng', ten: 'Tên phòng' }), rows: [['P1', 'Phòng họp 1'], ['P2', 'Phòng họp 2']] }),
  file({ slug: 'ton_kho', ten: 'Tồn kho văn phòng phẩm', donVi: 'hcth', phongBan: 'Phòng Hành chính - Tổng hợp', dangKy: 'hoat-dong', docLuc: at(1), columns: cot({ ma_hang: 'Mã hàng', ten_hang: 'Tên hàng', so_luong: 'Số lượng', don_vi_tinh: 'Đơn vị tính', ngay_kiem_ke: 'Ngày kiểm kê' }),
    rows: [['VPP-01', 'Giấy A4 Double A 80gsm', '1.250', 'ram', '15/12/2026'], ['VPP-02', 'Mực in Canon 2900', '18', 'hộp', '15/12/2026'], ['VPP-03', 'Bút bi xanh, loại nét 0,5 dùng cho hồ sơ lưu trữ lâu năm', '640', 'cây', '10/12/2026'], ['VPP-04', 'Kẹp tài liệu', '', 'hộp', '']],
    entry: { thuc_the: 'Asset', [KEY]: 'ma_hang', khai_niem: { ten_hang: 'Asset.name' } }, banGanDay: [version('ton_kho', 1, 1, { so_dong: 4, them: 4 })] }),
]
const concepts = Object.fromEntries(Object.entries(CONCEPTS).map(([kind, list]) => [kind, { label: KIND_LABEL[kind]!, concepts: list.map((c) => ({ value: `${kind}.${c}`, label: CONCEPT_LABEL[c]! })) }]))
const heads = (who: string) => (who === 'ht' ? F.BULLETIN_UNITS : F.BULLETIN_UNITS.filter((u) => F.USERS[who]!.realm_access.roles.includes(u.nhom_truong)))
const own = (who: string) => files.filter((f) => heads(who).some((u) => u.ma_dv === f.donVi))
const mayRead = (who: string, f: Pick<Kept, 'donVi' | 'banGanDay'>) => heads(who).some((u) => who !== 'ht' && u.ma_dv === f.donVi) || f.banGanDay[0]?.tai_boi === F.USERS[who]!.preferred_username
export const cuaToi = (who: string, empty = false): LienThongCuaToiResponse => ({
  nguon: empty ? [] : own(who).map(({ rows: _rows, entry: _entry, ...f }) => ({ ...f, xemDuoc: mayRead(who, f) })),
  donVi: heads(who).map((u) => ({ code: u.ma_dv, name: u.ten })),
  nhanSu: heads(who).flatMap((u) => [{ ma: `nv.${u.ma_dv}`, ten: 'Nguyễn Thị Phương Thảo', donVi: u.ma_dv }, { ma: `nv2.${u.ma_dv}`, ten: 'Trần Quốc Bảo', donVi: u.ma_dv }]),
  concepts,
})

const split = (line: string) => [...`,${line}`.matchAll(/,(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => (m[1]?.replaceAll('""', '"') ?? m[2] ?? '').trim())
function read(csv: unknown): { columns: Column[]; rows: string[][] } {
  const [head, ...rest] = String(csv ?? '').replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.replace(/[;,]/g, '').trim())
  if (!head) throw apiError(400, { message: 'Tệp CSV rỗng' })
  return { columns: split(head).map((label, i) => ({ name: plain(label).replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || `cot_${i + 1}`, label, kieu: 'text' })), rows: rest.map(split) }
}
const RULES: [RegExp, string][] = [[/thue|mst/, 'taxCode'], [/tai_khoan|stk|so_tk/, 'bankAccount'], [/dien_thoai|sdt/, 'phone'], [/email/, 'email'], [/^ten|_ten/, 'name']]
function propose(columns: Column[], rows: string[][]) {
  const khai_niem: Record<string, string> = {}
  for (const c of columns) { const hit = RULES.find(([re]) => re.test(c.name)); if (hit && !Object.values(khai_niem).includes(`Vendor.${hit[1]}`)) khai_niem[c.name] = `Vendor.${hit[1]}` }
  const shapes = Object.fromEntries(columns.map((c, i) => { const v = rows.map((r) => r[i] ?? '').filter(Boolean); return [c.name, { empty: rows.length ? 1 - v.length / rows.length : 1, digits: null, email: false, date: false, accents: v.some((x) => plain(x) !== x.toLowerCase()), distinct: v.length ? new Set(v).size / v.length : 0 }] }))
  return { thuc_the: 'Vendor', [KEY]: columns[0]!.name, khai_niem, don_vi: '', ly_do: 'Đề xuất theo tên cột.', nguon: 'quy-tac', shapes }
}
const checkOf = (entry: Entry) => entry as unknown as Parameters<typeof kiemTep>[1]

const over = new Set<string>()
export const isOver = (id: string) => over.has(id)
export const finish = (id: string) => over.add(id)
export const MINE = 'lt-2' // the conflict the head of HCTH settles from the list
export const conflict = () => ({ id: 2, loai: 'xung-dot', state: 'mo', title: 'Dữ liệu lệch: Số tài khoản của Công ty Giấy An Phát', concept: 'bankAccount', conceptLabel: 'Số tài khoản', entityLabel: 'Công ty Giấy An Phát',
  master: { view: 'ngoai_nha_cung_cap', department: 'Phòng Quản trị vật tư' }, deviating: { view: 'hc_doi_tac', department: 'Phòng Hành chính - Tổng hợp' },
  members: [{ view: 'hc_doi_tac', label: 'Đối tác thanh toán', id: 'DT-02', department: 'Phòng Hành chính - Tổng hợp', value: '060212345678', muc: 'tu-doc', docLuc: at(0) },
    { view: 'ngoai_nha_cung_cap', label: 'Nhà cung cấp', id: '0312000888', department: 'Phòng Quản trị vật tư', value: '060212349999', master: true, muc: 'ghi', docLuc: at(0) }] })
const PARTNERS = cot({ ma_dt: 'Mã đối tác', ten: 'Tên đối tác', mst: 'Mã số thuế', stk: 'Số tài khoản' })

// undefined: not a route of these screens.
export function dataRoute(who: string, route: string, method: string, body: Record<string, unknown> = {}, empty = false): unknown {
  if (route === '/lien-thong/cua-toi') return cuaToi(who, empty)
  if (route === `/tasks/${MINE}/lien-thong`) return conflict()
  const mine = (slug: unknown) => { const f = own(who).find((x) => x.slug === slug); if (!f) throw apiError(403, { message: 'Bạn không phụ trách dữ liệu này' }); return f }
  if (route === '/lien-thong/tep/xem-truoc') {
    const { columns, rows } = read(body.csv), old = body.slug ? mine(body.slug) : null
    return { columns, mau: rows.slice(0, 5), soDong: rows.length, khacBiet: old && khacBiet(old.rows, rows, 0), cotDoi: null, ...(old && mayRead(who, old) && { doi: oDoi(columns, old.rows, rows, 0) }), problems: old?.entry ? kiemTep({ columns, rows }, checkOf(old.entry)) : [] } satisfies TepPreviewResponse
  }
  if (route === '/lien-thong/tep/goi-y') { const { columns, rows } = read(body.csv), p = propose(columns, rows); return { ...p, don_vi: body.don_vi, problems: kiemTep({ columns, rows }, checkOf(p)) } as unknown as TepGoiYResponse }
  if (route === '/lien-thong/tep' && method === 'POST') {
    const { columns, rows } = read(body.csv)
    if (body.slug) {
      const f = mine(body.slug), khac = khacBiet(f.rows, rows, 0), so = f.banGanDay.length + 1
      Object.assign(f, { rows, soDong: rows.length, docLuc: at(0), banGanDay: [version(f.slug, so, 0, { tai_boi: F.USERS[who]!.preferred_username, so_dong: rows.length, ...khac }), ...f.banGanDay] })
      return { slug: f.slug, view: f.view, rows: rows.length, so, khacBiet: khac } satisfies TepUploadResponse
    }
    const slug = plain(String(body.ten)).replace(/[^a-z0-9]+/g, '_'), entry = (body.dang_ky as Entry | undefined) ?? null
    if (files.some((f) => f.slug === slug)) throw apiError(409, { message: 'Đã có dữ liệu mang tên này' })
    const problems = entry ? kiemTep({ columns, rows }, checkOf(entry)) : []
    if (problems.length) throw apiError(400, { message: `Dữ liệu chưa dùng được: ${problems[0]}` })
    const unit = F.BULLETIN_UNITS.find((u) => u.ma_dv === body.don_vi)!, dangKy = !entry ? 'chua-dang-ky' : who === 'ht' ? 'cho-xac-nhan' : 'hoat-dong', khac = { them: rows.length, bot: 0, sua: 0 }
    files.push(file({ slug, ten: String(body.ten), donVi: unit.ma_dv, phongBan: unit.ten, columns, rows, dangKy, entry, docLuc: at(0), banGanDay: [version(slug, 1, 0, { tai_boi: F.USERS[who]!.preferred_username, so_dong: rows.length, ...khac })] }))
    return { slug, view: `ngoai_${slug}`, rows: rows.length, so: 1, khacBiet: khac, dangKy } satisfies TepUploadResponse
  }
  if (/^\/lien-thong\/tep\/\w+\/phu-trach$/.test(route)) { const f = mine(route.split('/')[3]); f.phuTrach = String(body.username); return { slug: f.slug, phuTrach: f.phuTrach } }
  if (/^\/lien-thong\/tep\/\w+\/du-lieu$/.test(route)) {
    const f = mine(route.split('/')[3]), last = f.banGanDay[0]?.tai_boi
    if (!mayRead(who, f)) throw apiError(403, { message: 'Chỉ trưởng phòng và người đã tải bản đang dùng xem được các dòng.' })
    return { ten: f.ten, phongBan: f.phongBan, docLuc: f.docLuc, dangKy: f.dangKy, columns: f.columns, rows: f.rows, entry: f.entry as unknown as TepDuLieuResponse['entry'], cotNhanRa: (f.entry as Record<string, unknown> | null)?.[KEY] as string ?? null, laTruong: heads(who).some((u) => who !== 'ht' && u.ma_dv === f.donVi),
      nguoiTai: last && last !== F.USERS[who]!.preferred_username ? 'Trần Quốc Bảo' : null, quyTrinh: f.slug === 'van_phong_pham' ? ['Đề nghị mua sắm'] : [] } satisfies TepDuLieuResponse
  }
  if (/^\/lien-thong\/nguon\/\w+\/du-lieu$/.test(route)) {
    if (route.split('/')[3] !== 'hc_doi_tac' || !heads(who).some((u) => who !== 'ht' && u.ma_dv === 'hcth')) throw apiError(403, { message: 'Chỉ trưởng phòng giữ dữ liệu này xem được các dòng.' })
    return { muc: 'tu-doc', ten: 'Đối tác thanh toán', phongBan: 'Phòng Hành chính - Tổng hợp', docLuc: at(0), dangKy: 'hoat-dong', columns: PARTNERS, rows: [['DT-01', 'Công ty In Mẫu', '0312000777', '190355550777'], ['DT-02', 'Công ty Giấy An Phát', '0312000888', '060212345678'], ['DT-03', 'Công ty TNHH Thiết bị văn phòng và dịch vụ kỹ thuật Đại Thành Miền Nam', '', '']],
      entry: { thuc_the: 'Vendor', [KEY]: 'ma_dt', khai_niem: { ten: 'Vendor.name', mst: 'Vendor.taxCode', stk: 'Vendor.bankAccount' } } as unknown as TepDuLieuResponse['entry'], cotNhanRa: 'ma_dt', laTruong: true, nguoiTai: null, quyTrinh: [] } satisfies TepDuLieuResponse
  }
  if (/^\/lien-thong\/tep\/\w+\/mau$/.test(route)) return new Blob(['\uFEFF', mine(route.split('/')[3]).columns.map((c) => c.label).join(',')], { type: 'text/csv' })
  if (route === '/admin/lien-thong/goi-y') { const f = files.find((x) => x.view === body.view); return propose((f?.columns as Column[] | undefined) ?? cot({ ma: 'Mã', ten: 'Tên' }), f?.rows ?? []) }
  if (route === '/admin/lien-thong/nguon' && method === 'POST') { const f = files.find((x) => x.view === body.view); if (f) Object.assign(f, { dangKy: 'hoat-dong', entry: body }); return { id: 90, view: body.view, state: f ? 'hoat-dong' : 'cho-xac-nhan' } }
  return undefined
}
