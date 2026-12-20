// SPDX-License-Identifier: Apache-2.0
// Customer nurture schedule: 24h schedule for pre-case price inquiries and full schedule after "Hẹn chăm sóc lại",
// respecting Messenger's 24-hour rule and opening a Flowable call case instead of a parallel task list (Spec 4.5).
import type { GwFn } from './nguon-tri-thuc.ts'
import type { ChamSocBuocRow, LoaiChamSoc, QuickReplyOption, SanPhamTriThuc } from './types.ts'

const enc = encodeURIComponent
const MINUTE = 60_000
const HOUR = 60 * MINUTE
export const CUA_SO_24H_MS = 24 * HOUR

export type LoaiLich = '24h' | 'day-du'
export type LoaiBuoc = 'nhac' | 'uu-dai' | 'goi-dien'
export type BuocLichMau = { buoc: string; sauPhut: number; loai: LoaiBuoc }
export type QuyetDinhBuoc = 'gui' | 'gui-token' | 'lap-ho-so-goi' | 'bo-qua' | 'tam-dung'

const LICH_24H: readonly BuocLichMau[] = [
  { buoc: 'nhac-3h', sauPhut: 180, loai: 'nhac' },
  { buoc: 'uu-dai-20h', sauPhut: 1200, loai: 'uu-dai' },
]

const LICH_DAY_DU: readonly BuocLichMau[] = [
  { buoc: 'uu-dai-20h', sauPhut: 1200, loai: 'uu-dai' },
  { buoc: 'goi-dien-n2', sauPhut: 2880, loai: 'goi-dien' },
  { buoc: 'uu-dai-n3', sauPhut: 4320, loai: 'uu-dai' },
  { buoc: 'uu-dai-n7', sauPhut: 10080, loai: 'uu-dai' },
  { buoc: 'uu-dai-n14', sauPhut: 20160, loai: 'uu-dai' },
]

const BUOC_META: Record<string, { soBuoc: number; tieuDe: string }> = {
  'nhac-3h': { soBuoc: 1, tieuDe: 'Nhắc nhẹ' },
  'uu-dai-20h': { soBuoc: 2, tieuDe: 'Gửi ưu đãi' },
  'goi-dien-n2': { soBuoc: 3, tieuDe: 'Gọi điện / nhắn Zalo' },
  'uu-dai-n3': { soBuoc: 4, tieuDe: 'Lịch khai giảng mới' },
  'uu-dai-n7': { soBuoc: 5, tieuDe: 'Ưu đãi sắp hết hạn' },
  'uu-dai-n14': { soBuoc: 6, tieuDe: 'Lời mời cuối' },
}

export const NUT_UU_DAI: QuickReplyOption[] = [
  { title: 'Giữ chỗ cho tôi', payload: 'QR_DANG_KY', prompt: 'Mình muốn giữ chỗ' },
  { title: 'Nhận ưu đãi', payload: 'QR_NHAN_UU_DAI', prompt: 'Nhận ưu đãi qua Messenger' },
  { title: 'Không nhận nữa', payload: 'QR_DUNG_CHAM_SOC', prompt: 'Không nhận nữa' },
]

export function lichMau(loai: LoaiLich): Array<{ buoc: string; sauPhut: number; loai: 'nhac' | 'uu-dai' | 'goi-dien' }> {
  const src = loai === '24h' ? LICH_24H : LICH_DAY_DU
  return src.map((m) => ({ buoc: m.buoc, sauPhut: m.sauPhut, loai: m.loai }))
}

// Map domain step types ('nhac' | 'uu-dai' | 'goi-dien') onto api.cham_soc_buoc.loai CHECK ('messenger' | 'uu-dai' | 'goi-dien').
export function loaiSangDb(loai: LoaiBuoc): LoaiChamSoc {
  return loai === 'nhac' ? 'messenger' : loai
}

export function loaiTuDb(loai: LoaiChamSoc | LoaiBuoc): LoaiBuoc {
  return loai === 'messenger' ? 'nhac' : loai
}

export function noiDungBuoc(
  mau: { buoc: number | string; loai: LoaiBuoc | LoaiChamSoc },
  ctx: { hoTen?: string; sp?: SanPhamTriThuc | null; sanPham?: string; pageName?: string },
): string {
  const ten = ctx.hoTen?.trim() ? ctx.hoTen.trim().split(/\s+/).slice(-1)[0] : 'bạn'
  const sp = ctx.sp
  const tenSp = sp?.ten || ctx.sanPham?.trim() || 'chương trình bạn quan tâm'
  const uuDai = sp?.uuDai ? ` Ưu đãi hiện có: ${sp.uuDai}.` : ''
  const gia = sp?.giaHienThi ? ` Học phí/giá niêm yết: ${sp.giaHienThi}.` : ''
  const noi = sp?.chiNhanh ? ` tại ${sp.chiNhanh}` : ''
  const soBuoc = typeof mau.buoc === 'number' ? mau.buoc : (BUOC_META[mau.buoc]?.soBuoc ?? 6)
  switch (soBuoc) {
    case 1:
      return `Chào ${ten}, ${ctx.pageName || 'bên em'} hỏi thăm một chút: ${ten} còn băn khoăn gì về ${tenSp}${noi} không ạ? Em sẵn sàng giải đáp thêm nhé.`
    case 2:
      return `${ten} ơi, ${tenSp}${noi} vẫn đang mở đăng ký.${gia}${uuDai} ${ten} muốn em giữ chỗ hoặc báo khi có ưu đãi mới không ạ?`
    case 3:
      return `Gọi điện / nhắn Zalo cho khách về ${tenSp}${noi}.${gia}${uuDai} Hỏi khách còn vướng gì và mời đăng ký.`
    case 4:
      return `${ten} ơi, ${tenSp}${noi} có lịch khai giảng mới.${uuDai} Nhắn em để giữ chỗ sớm nhé!`
    case 5:
      return `Nhắc ${ten}: ưu đãi cho ${tenSp} sắp kết thúc.${uuDai}${gia} Nhắn em trước khi hết suất ạ.`
    default:
      return `${ten} ơi, ${ctx.pageName || 'bên em'} vẫn giữ thông tin ${tenSp} cho ${ten}. Khi cần tư vấn thêm chỉ cần nhắn lại là có người hỗ trợ ngay ạ.`
  }
}

export function trong24h(khachNhanCuoi: string | null | undefined, nowMs = Date.now()): boolean {
  const t = Date.parse(khachNhanCuoi ?? '')
  return Number.isFinite(t) && nowMs - t < CUA_SO_24H_MS
}

// Decide what to do with one due nurture step (Spec 4.5).
export function quyetDinhBuoc(x: {
  buoc: { loai: 'nhac' | 'uu-dai' | 'goi-dien' }
  khachNhanCuoi: string | null
  dongYUuDai: boolean
  coSdt: boolean
  tuChoi: boolean
  coNguoiGiu: boolean
  now: number
}): QuyetDinhBuoc {
  if (x.tuChoi) return 'bo-qua'
  if (x.coNguoiGiu) return 'tam-dung'
  if (x.buoc.loai === 'goi-dien') {
    return x.coSdt ? 'lap-ho-so-goi' : 'bo-qua'
  }
  if (trong24h(x.khachNhanCuoi, x.now)) return 'gui'
  if (x.dongYUuDai) return 'gui-token'
  return x.coSdt ? 'lap-ho-so-goi' : 'bo-qua'
}

const DAY_DU_STEP_NAMES = new Set(['goi-dien-n2', 'uu-dai-n3', 'uu-dai-n7', 'uu-dai-n14'])

export async function coLichDangCho(gw: GwFn, svc: string, senderId: string): Promise<boolean> {
  const rows = await gw(
    svc,
    `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&trang_thai=in.(cho,tam-dung)&select=id,trang_thai&limit=10`,
  ).catch(() => []) as Array<{ id: string; trang_thai?: string }>
  return Array.isArray(rows) && rows.some((r) => !r.trang_thai || r.trang_thai === 'cho' || r.trang_thai === 'tam-dung')
}

// Full ('day-du') nurture always carries steps beyond 24h (buoc >= 3 / goi-dien), whereas '24h' only has buoc 1..2.
export async function dangTrongLichDayDu(gw: GwFn, svc: string, senderId: string): Promise<boolean> {
  const rows = await gw(
    svc,
    `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&trang_thai=in.(cho,tam-dung)&select=buoc,loai,trang_thai&limit=10`,
  ).catch(() => []) as Array<Pick<ChamSocBuocRow, 'buoc' | 'loai'> & { trang_thai?: string }>
  return Array.isArray(rows) && rows.some((r) => {
    if (r.trang_thai && r.trang_thai !== 'cho' && r.trang_thai !== 'tam-dung') return false
    return Number(r.buoc) >= 3 || r.loai === 'goi-dien' || DAY_DU_STEP_NAMES.has(String(r.buoc))
  })
}

export type TaoLichOpts = {
  hoTen?: string
  sanPham?: string
  sp?: SanPhamTriThuc | null
  pageName?: string
  nguoiPhuTrach?: string
  now?: number
  replace?: boolean
}

export async function taoLichChamSoc(
  gw: GwFn,
  svc: string,
  senderId: string,
  loai: LoaiLich,
  opts: TaoLichOpts = {},
): Promise<void> {
  if (opts.replace !== false) {
    await dungLichChamSoc(gw, svc, senderId, `Khởi tạo lịch chăm sóc ${loai}`)
  } else if (await coLichDangCho(gw, svc, senderId)) {
    return
  }
  const nowMs = opts.now ?? Date.now()
  const steps: Array<Omit<ChamSocBuocRow, 'id'>> = lichMau(loai).map((m) => {
    const meta = BUOC_META[m.buoc] ?? { soBuoc: 6, tieuDe: m.buoc }
    return {
      sender_id: senderId,
      buoc: meta.soBuoc,
      loai: loaiSangDb(m.loai),
      tieu_de: meta.tieuDe,
      noi_dung: noiDungBuoc(
        { buoc: m.buoc, loai: m.loai },
        { hoTen: opts.hoTen, sp: opts.sp, sanPham: opts.sanPham, pageName: opts.pageName },
      ),
      gui_luc: new Date(nowMs + m.sauPhut * MINUTE).toISOString(),
      trang_thai: 'cho',
      ket_qua: '',
      nguoi_phu_trach: opts.nguoiPhuTrach ?? '',
    }
  })
  await gw(svc, '/data/cham_soc_buoc', { method: 'POST', body: steps }).catch(() => null)
}

export async function dungLichChamSoc(
  gw: GwFn,
  svc: string,
  senderId: string,
  lyDo: string,
  opts?: { strict?: boolean },
): Promise<void> {
  const req = gw(svc, `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&trang_thai=in.(cho,tam-dung)`, {
    method: 'PATCH',
    body: { trang_thai: 'bo-qua', ket_qua: lyDo.slice(0, 200), xu_ly_luc: new Date().toISOString() },
  })
  if (opts?.strict) {
    await req
  } else {
    await req.catch(() => null)
  }
}
