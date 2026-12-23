// SPDX-License-Identifier: Apache-2.0
// The number page: one sentence per state (spec section 18.1) and the asking loop. Public pages poll; there is no public
// stream. The pace is slow on purpose: a hall full of phones shares one address and one rate limit (600 a minute).
import type { PhieuTrangThai } from '../../../../server/dich-vu/types.ts'

export type Canh = { cau: string; phu: string[]; nen: 'cho' | 'goi' | 'xu-ly' | 'het'; conHieuLuc: boolean; huyDuoc: boolean }

const HET: Record<string, string> = {
  xong: 'Bạn đã được phục vụ xong. Cảm ơn bạn.',
  vang: 'Số này đã được gọi nhưng bạn không có mặt. Mời bạn lấy số mới.',
  huy: 'Bạn đã hủy số này.',
  'het-gio': 'Số này đã hết hạn vì qua ngày. Mời bạn lấy số mới.',
  'tu-choi': 'Hồ sơ này không được nhận. Mời bạn hỏi bàn hướng dẫn.',
}

export function canhCua(p: PhieuTrangThai): Canh {
  const buoc = p.buoc ? [`Bước ${p.buoc.thu} trên ${p.buoc.tong}: ${p.buoc.ten}`] : []
  if (p.trangThai === 'cho') {
    const cau = p.truoc === undefined ? 'Bạn đang trong hàng chờ' : p.truoc === 0 ? 'Sắp đến lượt bạn' : `Còn ${p.truoc} người trước bạn`
    return { cau, phu: [...(p.uocTinhPhut !== undefined ? [`Chờ khoảng ${p.uocTinhPhut} phút`] : []), ...buoc, 'Giữ trang này mở để được báo khi đến lượt. Nếu đang ở nơi khác, hãy có mặt trước khi đến lượt.'], nen: 'cho', conHieuLuc: true, huyDuoc: true }
  }
  if (p.trangThai === 'duoc-goi') return { cau: `Mời bạn đến ${p.quay ?? 'quầy'}`, phu: buoc, nen: 'goi', conHieuLuc: true, huyDuoc: false }
  if (p.trangThai === 'dang-xu-ly') return { cau: 'Hồ sơ đang được xử lý. Mời bạn ngồi chờ, số của bạn sẽ được gọi lại.', phu: [], nen: 'xu-ly', conHieuLuc: true, huyDuoc: false }
  return { cau: HET[p.trangThai] ?? HET['tu-choi'], phu: [], nen: 'het', conHieuLuc: false, huyDuoc: false }
}

const GIO = new Intl.DateTimeFormat('vi-VN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Ho_Chi_Minh' })
export const gioPhut = (iso: string): string => GIO.format(new Date(iso))

export type MoiTruong = { hen(f: () => void, ms: number): unknown; huyHen(id: unknown): void; an(): boolean; khiHien(f: () => void): () => void }
const TRINH_DUYET: MoiTruong = {
  hen: (f, ms) => setTimeout(f, ms),
  huyHen: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
  an: () => document.hidden,
  khiHien: (f) => { const g = () => { if (!document.hidden) f() }; document.addEventListener('visibilitychange', g); return () => document.removeEventListener('visibilitychange', g) },
}

// Asks now, then every `ms`. A failure (no network, 429) keeps the last answer on screen and asks again more slowly, up to
// `toiDa`. A hidden page asks nothing and asks at once when shown. `nhan` returning false ends it (a final state).
export function theoDoi<T>(lay: () => Promise<T>, nhan: (kq: { duLieu: T } | { loi: unknown }) => boolean | void,
  { ms = 15_000, toiDa = 60_000, moiTruong = TRINH_DUYET }: { ms?: number; toiDa?: number; moiTruong?: MoiTruong } = {}): { dung(): void } {
  let xong = false, dangLay = false, cho: unknown = null, tre = ms
  const ket = (): void => { xong = true; moiTruong.huyHen(cho); boNghe() }
  const lan = async (): Promise<void> => {
    if (xong || dangLay) return
    moiTruong.huyHen(cho)
    cho = null
    if (moiTruong.an()) return
    dangLay = true
    let tiep: boolean | void
    try { tiep = nhan({ duLieu: await lay() }); tre = ms } catch (loi) { tre = Math.min(tre * 2, toiDa); tiep = nhan({ loi }) }
    dangLay = false
    if (tiep === false) return ket()
    if (!xong) cho = moiTruong.hen(() => { void lan() }, tre)
  }
  const boNghe = moiTruong.khiHien(() => { void lan() })
  void lan()
  return { dung: ket }
}
