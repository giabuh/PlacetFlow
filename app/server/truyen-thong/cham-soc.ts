// SPDX-License-Identifier: Apache-2.0
// Customer nurture schedule: follow up customers who asked but did not close, until they close or opt out,
// while respecting Messenger's 24-hour rule (promotions after 24h only to customers who opted in;
// otherwise the step becomes a call / Zalo task for the consultant).
import type { GwFn } from './nguon-tri-thuc.ts'
import type { ChamSocBuocRow, HoiThoaiRow, LoaiChamSoc, QuickReplyOption, SanPhamTriThuc } from './types.ts'

const enc = encodeURIComponent
const HOUR = 3_600_000
const DAY = 24 * HOUR
export const CUA_SO_24H_MS = 23.5 * HOUR

export type BuocMau = { buoc: number; loai: LoaiChamSoc; sauMs: number; tieuDe: string }

export const LICH_MAC_DINH: readonly BuocMau[] = [
  { buoc: 1, loai: 'messenger', sauMs: 3 * HOUR, tieuDe: 'Nhắc nhẹ' },
  { buoc: 2, loai: 'messenger', sauMs: 20 * HOUR, tieuDe: 'Gửi ưu đãi' },
  { buoc: 3, loai: 'goi-dien', sauMs: 2 * DAY, tieuDe: 'Gọi điện / nhắn Zalo' },
  { buoc: 4, loai: 'uu-dai', sauMs: 3 * DAY, tieuDe: 'Lịch khai giảng mới' },
  { buoc: 5, loai: 'uu-dai', sauMs: 7 * DAY, tieuDe: 'Ưu đãi sắp hết hạn' },
  { buoc: 6, loai: 'uu-dai', sauMs: 14 * DAY, tieuDe: 'Lời mời cuối' },
]

export const NUT_UU_DAI: QuickReplyOption[] = [
  { title: 'Giữ chỗ cho tôi', payload: 'QR_DANG_KY', prompt: 'Mình muốn giữ chỗ' },
  { title: 'Nhận ưu đãi', payload: 'QR_NHAN_UU_DAI', prompt: 'Nhận ưu đãi qua Messenger' },
  { title: 'Không nhận nữa', payload: 'QR_DUNG_CHAM_SOC', prompt: 'Không nhận nữa' },
]

export function noiDungBuoc(
  mau: Pick<BuocMau, 'buoc' | 'loai'>,
  ctx: { hoTen?: string; sp?: SanPhamTriThuc | null; pageName?: string },
): string {
  const ten = ctx.hoTen?.trim() ? ctx.hoTen.trim().split(/\s+/).slice(-1)[0] : 'bạn'
  const sp = ctx.sp
  const tenSp = sp?.ten || 'chương trình bạn quan tâm'
  const uuDai = sp?.uuDai ? ` Ưu đãi hiện có: ${sp.uuDai}.` : ''
  const gia = sp?.giaHienThi ? ` Học phí/giá niêm yết: ${sp.giaHienThi}.` : ''
  const noi = sp?.chiNhanh ? ` tại ${sp.chiNhanh}` : ''
  switch (mau.buoc) {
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

export function taoLichChamSoc(
  senderId: string,
  ctx: { hoTen?: string; sp?: SanPhamTriThuc | null; pageName?: string; nguoiPhuTrach?: string },
  nowMs = Date.now(),
  lich: readonly BuocMau[] = LICH_MAC_DINH,
): Array<Omit<ChamSocBuocRow, 'id'>> {
  return lich.map((m) => ({
    sender_id: senderId,
    buoc: m.buoc,
    loai: m.loai,
    tieu_de: m.tieuDe,
    noi_dung: noiDungBuoc(m, ctx),
    gui_luc: new Date(nowMs + m.sauMs).toISOString(),
    trang_thai: 'cho',
    ket_qua: '',
    nguoi_phu_trach: ctx.nguoiPhuTrach ?? '',
  }))
}

export type QuyetDinh =
  | { hanhDong: 'gui'; kenh: 'trong-24h' | 'uu-dai-da-dong-y' }
  | { hanhDong: 'viec'; lyDo: string }
  | { hanhDong: 'hoan'; lyDo: string }
  | { hanhDong: 'bo-qua'; lyDo: string }

export function trong24h(khachNhanCuoi: string | null | undefined, nowMs = Date.now()): boolean {
  const t = Date.parse(khachNhanCuoi ?? '')
  return Number.isFinite(t) && nowMs - t < CUA_SO_24H_MS
}

// Decide what to do with one due step, given the conversation state.
export function quyetDinhBuoc(
  step: Pick<ChamSocBuocRow, 'loai'>,
  ht: Pick<HoiThoaiRow, 'trang_thai' | 'tu_choi_cham_soc' | 'dong_y_uu_dai' | 'khach_nhan_cuoi'> | null,
  coSdt: boolean,
  nowMs = Date.now(),
): QuyetDinh {
  if (!ht) return { hanhDong: 'bo-qua', lyDo: 'Không tìm thấy cuộc trò chuyện' }
  if (ht.tu_choi_cham_soc) return { hanhDong: 'bo-qua', lyDo: 'Khách đã từ chối nhận tin' }
  if (ht.trang_thai === 'da-chot') return { hanhDong: 'bo-qua', lyDo: 'Khách đã chốt' }
  if (ht.trang_thai === 'nhan-vien' || ht.trang_thai === 'cho-nguoi') {
    return { hanhDong: 'hoan', lyDo: 'Nhân viên đang giữ cuộc trò chuyện' }
  }
  if (step.loai === 'goi-dien') {
    return coSdt ? { hanhDong: 'viec', lyDo: 'Gọi điện / nhắn Zalo' } : { hanhDong: 'bo-qua', lyDo: 'Khách chưa để lại SĐT' }
  }
  if (trong24h(ht.khach_nhan_cuoi, nowMs)) return { hanhDong: 'gui', kenh: 'trong-24h' }
  if (ht.dong_y_uu_dai) return { hanhDong: 'gui', kenh: 'uu-dai-da-dong-y' }
  if (coSdt) return { hanhDong: 'viec', lyDo: 'Quá 24 giờ, khách chưa đồng ý nhận ưu đãi → gọi điện / Zalo' }
  return { hanhDong: 'bo-qua', lyDo: 'Quá 24 giờ và khách chưa đồng ý nhận ưu đãi qua Messenger' }
}

export async function coLichDangCho(gw: GwFn, svc: string, senderId: string): Promise<boolean> {
  const rows = await gw(
    svc,
    `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&trang_thai=in.(cho,tam-dung)&select=id&limit=1`,
  ).catch(() => []) as Array<{ id: string }>
  return Array.isArray(rows) && rows.length > 0
}

export async function damBaoLichChamSoc(
  gw: GwFn,
  svc: string,
  senderId: string,
  ctx: { hoTen?: string; sp?: SanPhamTriThuc | null; pageName?: string; nguoiPhuTrach?: string },
): Promise<boolean> {
  if (await coLichDangCho(gw, svc, senderId)) return false
  const steps = taoLichChamSoc(senderId, ctx)
  await gw(svc, '/data/cham_soc_buoc', { method: 'POST', body: steps }).catch(() => null)
  return true
}

export async function dungLichChamSoc(gw: GwFn, svc: string, senderId: string, lyDo: string): Promise<void> {
  await gw(svc, `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&trang_thai=in.(cho,tam-dung)`, {
    method: 'PATCH',
    body: { trang_thai: 'bo-qua', ket_qua: lyDo.slice(0, 200), xu_ly_luc: new Date().toISOString() },
  }).catch(() => null)
}

export async function tamDungLichChamSoc(gw: GwFn, svc: string, senderId: string, tamDung: boolean): Promise<void> {
  await gw(svc, `/data/cham_soc_buoc?sender_id=eq.${enc(senderId)}&trang_thai=eq.${tamDung ? 'cho' : 'tam-dung'}`, {
    method: 'PATCH',
    body: { trang_thai: tamDung ? 'tam-dung' : 'cho' },
  }).catch(() => null)
}
