// SPDX-License-Identifier: Apache-2.0
// Rules of the public form (spec section 18.1): what is sent, what counts as a mistake, and the sentence shown for it.
// The server checks again (workflow/intake.ts); these only spare the person a round trip.
import type { TruongCongKhai } from '../../../../server/dich-vu/types.ts'
import { isDay } from '../../../../server/workflow/day.ts'
import { dateTime } from '../../core/format.ts'

export type Tu = { phieu: string; quay: string }
type LoiGoi = { status?: number; body?: { code?: string; message?: string } | null }

type GioNhan = { gioMo: string; gioDong: string }
// "09:41" in Vietnam: compares with the opening hours as text.
export const bayGio = (): string => dateTime(new Date()).slice(-5)

// A closed service knows the time: before opening and after closing are not the same thing to do.
export function cauNgoaiGio({ gioMo, gioDong }: GioNhan, luc = bayGio()): string {
  if (luc < gioMo) return `Chưa đến giờ nhận số. Hôm nay mở lúc ${gioMo}.`
  if (luc >= gioDong) return `Đã hết giờ nhận số hôm nay. Mở lại lúc ${gioMo} ngày làm việc tới.`
  return `Hiện chưa nhận số. Giờ nhận số từ ${gioMo} đến ${gioDong}.`
}

// One state per service of the list, in the order people can use them.
export type TinhTrang = 'mo' | 'het' | 'dong'
export function tinhTrang(d: GioNhan & { moCua: boolean; conTuXa: number }, luc = bayGio()): { loai: TinhTrang; cau: string } {
  if (!d.moCua) return { loai: 'dong', cau: luc < d.gioMo ? `Mở lúc ${d.gioMo}` : luc >= d.gioDong ? `Mở lại lúc ${d.gioMo}` : `Chưa nhận số, giờ nhận từ ${d.gioMo} đến ${d.gioDong}` }
  return d.conTuXa > 0 ? { loai: 'mo', cau: 'Đang nhận số' } : { loai: 'het', cau: 'Hết số lấy từ xa, còn lấy tại quầy' }
}

const thuong = (s: string): string => s.charAt(0).toLocaleLowerCase('vi') + s.slice(1)

// Outer spaces go; a digits field also loses the spaces, dots and dashes people type to group a long number.
export const chuanHoa = (t: TruongCongKhai, raw: string): string => {
  const v = (raw ?? '').trim()
  return t.caNhan?.chars === 'digits' ? v.replace(/[\s.-]/g, '') : v
}

// "9/12 số" under a number of fixed length.
export const demSo = (t: TruongCongKhai, raw: string): { co: number; can: number } | null =>
  (t.caNhan?.chars === 'digits' && t.caNhan.max && t.caNhan.min === t.caNhan.max ? { co: chuanHoa(t, raw).length, can: t.caNhan.max } : null)

export function loiTruong(t: TruongCongKhai, raw: string): string | null {
  const v = chuanHoa(t, raw)
  const chon = `Mời bạn chọn ${thuong(t.ten)}.`
  if (!v) return t.batBuoc ? (t.kieu === 'enum' || t.kieu === 'date' ? chon : `Mời bạn nhập ${thuong(t.ten)}.`) : null
  if (t.kieu === 'enum') return t.giaTri?.some((g) => g.id === v) ? null : chon
  if (t.kieu === 'date') return isDay(v) ? null : chon
  const c = t.caNhan
  if ((t.kieu === 'long' && !/^\d{1,15}$/.test(v)) || (c?.chars === 'digits' && !/^\d+$/.test(v))) return `${t.ten} chỉ gồm chữ số.`
  if (c?.chars === 'alnum' && !/^[A-Za-z0-9]+$/.test(v)) return `${t.ten} chỉ gồm chữ và số, không có dấu cách.`
  if (c?.min && c.max && (v.length < c.min || v.length > c.max)) {
    return c.min === c.max ? `${t.ten} cần đủ ${c.max} ${c.chars === 'digits' ? 'số' : 'ký tự'}. Bạn đã nhập ${v.length}.` : `${t.ten} cần từ ${c.min} đến ${c.max} ký tự.`
  }
  return v.length > 500 ? `${t.ten} quá dài.` : null
}

export function kiemTatCa(truong: TruongCongKhai[], values: Record<string, string>): Record<string, string> {
  const loi: Record<string, string> = {}
  for (const t of truong) { const l = loiTruong(t, values[t.id] ?? ''); if (l) loi[t.id] = l }
  return loi
}

export function giaTriGui(truong: TruongCongKhai[], values: Record<string, string>): Record<string, string> {
  return Object.fromEntries(truong.map((t) => [t.id, chuanHoa(t, values[t.id] ?? '')] as const).filter(([, v]) => v !== ''))
}

// A refusal of the server: a field error goes under its field; anything else is one sentence with one next action.
// The server's own text is used only for a field (it is written for the person); never a status code or a stack.
export function tuChoi(e: unknown, dv: GioNhan, tu: Tu, luc = bayGio()): { truong?: string; cau: string } {
  const { status, body } = (e ?? {}) as LoiGoi
  const code = body?.code ?? ''
  if (code.startsWith('truong:') && body?.message) return { truong: code.slice('truong:'.length), cau: body.message }
  if (code === 'ngoai-gio') return { cau: cauNgoaiGio(dv, luc) }
  if (code === 'het-so') return { cau: `Đã hết ${tu.phieu} lấy từ xa hôm nay. Mời bạn đến trực tiếp để lấy ${tu.phieu} tại ${tu.quay}.` }
  if (code === 'trung') return { cau: `Bạn đã có ${tu.phieu} hôm nay. Mời bạn hỏi bàn hướng dẫn để xem lại số của mình.` }
  if (code === 'tu-choi') return { cau: 'Hồ sơ này không được nhận. Mời bạn hỏi bàn hướng dẫn.' }
  if (status === 429) return { cau: 'Đang có nhiều người lấy số. Mời bạn chờ một phút rồi bấm lại.' }
  if (status === undefined) return { cau: 'Mất mạng. Mời bạn kiểm tra kết nối rồi bấm lại.' }
  return { cau: `Chưa lấy được ${tu.phieu}. Mời bạn thử lại sau ít phút.` }
}

// Known before the person types anything: closed now, or (from outside only) no remote number left today.
export function chanLaySo(dv: GioNhan & { moCua: boolean; conTuXa: number }, tu: Tu, { tuXa, luc }: { tuXa: boolean; luc?: string }): string | null {
  if (!dv.moCua) return cauNgoaiGio(dv, luc)
  return tuXa && dv.conTuXa <= 0 ? tuChoi({ status: 409, body: { code: 'het-so' } }, dv, tu).cau : null
}
