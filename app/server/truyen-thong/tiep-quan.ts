// SPDX-License-Identifier: Apache-2.0
// Staff takeover of Messenger conversations: exactly one holder per customer, fair auto-assignment
// (branch → available → least load → previous consultant), first-click-wins claim, transfer requests,
// and automatic hand-back to the auto-reply after the holder stays silent.
import type { GwFn } from './nguon-tri-thuc.ts'
import type { HoiThoaiRow, KhachTuKenhRow, TruyenThongCauHinh, TuVanVienRow } from './types.ts'

const enc = encodeURIComponent

const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

// Phrases meaning "I want a real person" or a problem the auto-reply must not handle alone.
const CAN_NGUOI_RULES: Array<{ re: RegExp; lyDo: string }> = [
  { re: /\b(gap|noi chuyen|chat|lien he)\b.{0,20}\b(nguoi|nhan vien|tu van vien|chuyen vien|ban tu van|admin)\b/, lyDo: 'Khách xin gặp người tư vấn' },
  { re: /\b(nguoi that|tu van vien|nhan vien tu van|chuyen vien tu van)\b/, lyDo: 'Khách xin gặp người tư vấn' },
  { re: /\b(goi lai|goi dien|call)\b.{0,15}\b(cho|minh|em|toi|anh|chi)\b/, lyDo: 'Khách muốn được gọi lại' },
  { re: /\b(khieu nai|phan nan|buc minh|khong hai long|lua dao|hoan tien|tra lai tien)\b/, lyDo: 'Khách phàn nàn / cần xử lý riêng' },
  { re: /\b(chuyen khoan|da ck|da chuyen)\b.{0,30}\b(chua|khong)\b.{0,20}\b(thay|nhan|xac nhan)\b/, lyDo: 'Khách hỏi xác nhận chuyển khoản' },
]

export function canGapNguoi(text: string): string | null {
  const f = fold(text)
  if (!f) return null
  for (const r of CAN_NGUOI_RULES) if (r.re.test(f)) return r.lyDo
  return null
}

const STOP_RE = /^(dung|stop|huy|khong nhan nua|dung gui|ngung gui|thoi khong nhan)\b/
export function laTuChoiChamSoc(text: string, payload?: string): boolean {
  if (payload === 'QR_DUNG_CHAM_SOC') return true
  return STOP_RE.test(fold(text))
}

export function laDongYUuDai(text: string, payload?: string): boolean {
  if (payload === 'QR_NHAN_UU_DAI') return true
  return /^nhan uu dai( qua messenger)?$/.test(fold(text))
}

export type ChonNguoiInput = {
  roster: ReadonlyArray<{ username: string; chiNhanh?: string }>
  sanSang: ReadonlySet<string>
  dangGiu: ReadonlyMap<string, number>
  chiNhanh?: string | null
  nguoiCu?: string | null
  gioiHan: number
}

// Pick who should hold a customer: previous consultant first (if available & not full),
// otherwise same-branch available staff with the fewest held customers. '' means nobody available.
export function chonNguoiGiu(input: ChonNguoiInput): string {
  const roster = input.roster.filter((r) => r.username?.trim())
  const free = (u: string) => input.sanSang.has(u) && (input.dangGiu.get(u) ?? 0) < input.gioiHan
  const prev = input.nguoiCu?.trim()
  if (prev && roster.some((r) => r.username === prev) && free(prev)) return prev

  const available = roster.filter((r) => free(r.username))
  if (!available.length) return ''
  const branch = input.chiNhanh ? fold(input.chiNhanh) : ''
  const sameBranch = branch
    ? available.filter((r) => r.chiNhanh && (fold(r.chiNhanh).includes(branch) || branch.includes(fold(r.chiNhanh))))
    : []
  const pool = sameBranch.length ? sameBranch : available
  return [...pool].sort((a, b) => (input.dangGiu.get(a.username) ?? 0) - (input.dangGiu.get(b.username) ?? 0))[0].username
}

export type QuyenGui = { duocGui: boolean; lyDo: string }

// Only the current holder may type; everyone else (manager included) must claim first.
export function quyenGuiTin(ht: Pick<HoiThoaiRow, 'trang_thai' | 'nguoi_giu'> | null, username: string): QuyenGui {
  if (!ht) return { duocGui: false, lyDo: 'Khách chưa có cuộc trò chuyện nào' }
  if (ht.trang_thai === 'da-chot') return { duocGui: true, lyDo: '' }
  if (ht.nguoi_giu && ht.nguoi_giu !== username) {
    return { duocGui: false, lyDo: `${ht.nguoi_giu} đang tư vấn khách này. Bấm “Xin nhận lại” để đề nghị chuyển.` }
  }
  if (!ht.nguoi_giu) return { duocGui: false, lyDo: 'Bấm “Nhận khách” trước khi trả lời để không ai trả lời chồng.' }
  return { duocGui: true, lyDo: '' }
}

export function hetHanGiu(ht: Pick<HoiThoaiRow, 'trang_thai' | 'nguoi_giu' | 'nv_tra_loi_cuoi' | 'giao_luc'>, phut: number, now = Date.now()): boolean {
  if (ht.trang_thai !== 'nhan-vien' || !ht.nguoi_giu) return false
  const last = Math.max(Date.parse(ht.nv_tra_loi_cuoi ?? '') || 0, Date.parse(ht.giao_luc ?? '') || 0)
  return last > 0 && now - last > phut * 60_000
}

export function laQuanLy(roles: readonly string[]): boolean {
  return roles.some((r) =>
    r === 'quan-tri-he-thong' || r === 'quan-tri-quy-trinh' || r === 'ban-giam-doc' || r.startsWith('tp-') || r.startsWith('truong-'))
}

// ---------------- Persistence helpers (PostgREST via gw) ----------------

export async function docHoiThoai(gw: GwFn, svc: string, senderId: string): Promise<HoiThoaiRow | null> {
  const rows = await gw(svc, `/data/hoi_thoai?sender_id=eq.${enc(senderId)}&limit=1`).catch(() => []) as HoiThoaiRow[]
  return Array.isArray(rows) ? rows[0] ?? null : null
}

export async function damBaoHoiThoai(
  gw: GwFn,
  svc: string,
  seed: { senderId: string; hoTen?: string; baiId?: string | null; sanPham?: string; chiNhanh?: string; cheDo?: 'sandbox' | 'facebook' },
): Promise<HoiThoaiRow | null> {
  const found = await docHoiThoai(gw, svc, seed.senderId)
  if (found) return found
  await gw(svc, '/data/hoi_thoai', {
    method: 'POST',
    prefer: 'resolution=ignore-duplicates',
    body: {
      sender_id: seed.senderId,
      ho_ten: (seed.hoTen ?? '').slice(0, 80),
      bai_id: seed.baiId ?? null,
      san_pham: (seed.sanPham ?? '').slice(0, 200),
      chi_nhanh: (seed.chiNhanh ?? '').slice(0, 80),
      che_do: seed.cheDo === 'facebook' ? 'facebook' : 'sandbox',
    },
  }).catch(() => null)
  return docHoiThoai(gw, svc, seed.senderId)
}

export async function capNhatHoiThoai(
  gw: GwFn,
  svc: string,
  senderId: string,
  patch: Partial<HoiThoaiRow>,
  extraFilter = '',
): Promise<HoiThoaiRow[]> {
  const rows = await gw(svc, `/data/hoi_thoai?sender_id=eq.${enc(senderId)}${extraFilter}`, {
    method: 'PATCH',
    prefer: 'return=representation',
    body: { ...patch, cap_nhat_luc: new Date().toISOString() },
  }).catch(() => []) as HoiThoaiRow[]
  return Array.isArray(rows) ? rows : []
}

// Keep the legacy per-customer pause flag (khach_tu_kenh.bot_tam_dung) in sync for older code paths.
export async function dongBoTamDung(gw: GwFn, svc: string, senderId: string, paused: boolean, nguoiGiu?: string): Promise<void> {
  await gw(svc, `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}`, {
    method: 'PATCH',
    body: { bot_tam_dung: paused, ...(nguoiGiu ? { nguoi_phu_trach: nguoiGiu } : {}) },
  }).catch(() => null)
}

export async function docSanSang(gw: GwFn, svc: string): Promise<Set<string>> {
  const rows = await gw(svc, '/data/tu_van_vien?san_sang=eq.true&select=username').catch(() => []) as TuVanVienRow[]
  return new Set((Array.isArray(rows) ? rows : []).map((r) => r.username))
}

export async function demDangGiu(gw: GwFn, svc: string): Promise<Map<string, number>> {
  const rows = await gw(
    svc,
    '/data/hoi_thoai?nguoi_giu=neq.&trang_thai=in.(cho-nguoi,nhan-vien)&select=nguoi_giu',
  ).catch(() => []) as Array<{ nguoi_giu: string }>
  const m = new Map<string, number>()
  for (const r of Array.isArray(rows) ? rows : []) m.set(r.nguoi_giu, (m.get(r.nguoi_giu) ?? 0) + 1)
  return m
}

async function nguoiTuVanTruoc(gw: GwFn, svc: string, senderId: string): Promise<string> {
  const rows = await gw(
    svc,
    `/data/khach_tu_kenh?sender_id=eq.${enc(senderId)}&nguoi_phu_trach=neq.&order=lan_tuong_tac_cuoi.desc&limit=1&select=nguoi_phu_trach`,
  ).catch(() => []) as Array<Pick<KhachTuKenhRow, 'nguoi_phu_trach'>>
  return (Array.isArray(rows) ? rows[0]?.nguoi_phu_trach : '') || ''
}

// Move a customer to "waiting for a person" and auto-assign one holder (or leave unassigned for the manager).
export async function giaoChoNguoi(
  gw: GwFn,
  svc: string,
  cauHinh: TruyenThongCauHinh,
  senderId: string,
  lyDo: string,
  opts: { chiNhanh?: string; nguoiUuTien?: string } = {},
): Promise<{ nguoiGiu: string; hoiThoai: HoiThoaiRow | null }> {
  const cur = await docHoiThoai(gw, svc, senderId)
  if (cur && (cur.trang_thai === 'nhan-vien' || cur.trang_thai === 'cho-nguoi') && cur.nguoi_giu) {
    return { nguoiGiu: cur.nguoi_giu, hoiThoai: cur }
  }
  const [sanSang, dangGiu, truoc] = await Promise.all([
    docSanSang(gw, svc),
    demDangGiu(gw, svc),
    opts.nguoiUuTien ? Promise.resolve(opts.nguoiUuTien) : nguoiTuVanTruoc(gw, svc, senderId),
  ])
  const nguoiGiu = chonNguoiGiu({
    roster: cauHinh.danh_sach_tu_van ?? [],
    sanSang,
    dangGiu,
    chiNhanh: opts.chiNhanh || cur?.chi_nhanh || '',
    nguoiCu: truoc,
    gioiHan: cauHinh.gioi_han_khach ?? 5,
  })
  const nowIso = new Date().toISOString()
  const [row] = await capNhatHoiThoai(gw, svc, senderId, {
    trang_thai: 'cho-nguoi',
    nguoi_giu: nguoiGiu,
    ly_do_cho: lyDo.slice(0, 160),
    giao_luc: nowIso,
    nhan_tu_app_fb: false,
  })
  await dongBoTamDung(gw, svc, senderId, true, nguoiGiu || undefined)
  return { nguoiGiu, hoiThoai: row ?? cur }
}

// First click wins: succeeds only if nobody holds the customer, or it was already assigned to this user.
export async function nhanKhach(gw: GwFn, svc: string, senderId: string, username: string): Promise<HoiThoaiRow | null> {
  const nowIso = new Date().toISOString()
  const rows = await capNhatHoiThoai(
    gw,
    svc,
    senderId,
    { trang_thai: 'nhan-vien', nguoi_giu: username, giao_luc: nowIso, xin_nhan_boi: '' },
    `&nguoi_giu=in.(${enc(`"","${username.replace(/"/g, '')}"`)})&trang_thai=neq.da-chot`,
  )
  if (!rows[0]) return null
  await dongBoTamDung(gw, svc, senderId, true, username)
  return rows[0]
}

export async function traVeTuDong(gw: GwFn, svc: string, senderId: string): Promise<HoiThoaiRow | null> {
  const [row] = await capNhatHoiThoai(gw, svc, senderId, {
    trang_thai: 'tu-dong',
    nguoi_giu: '',
    ly_do_cho: '',
    xin_nhan_boi: '',
    nhan_tu_app_fb: false,
    giao_luc: null,
  })
  await dongBoTamDung(gw, svc, senderId, false)
  return row ?? null
}

export async function chuyenNguoiGiu(gw: GwFn, svc: string, senderId: string, toUser: string): Promise<HoiThoaiRow | null> {
  const [row] = await capNhatHoiThoai(gw, svc, senderId, {
    trang_thai: 'cho-nguoi',
    nguoi_giu: toUser,
    giao_luc: new Date().toISOString(),
    xin_nhan_boi: '',
    ly_do_cho: 'Được chuyển khách',
  })
  await dongBoTamDung(gw, svc, senderId, true, toUser)
  return row ?? null
}
