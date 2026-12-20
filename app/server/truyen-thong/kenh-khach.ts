// SPDX-License-Identifier: Apache-2.0
export type LyDoHoSo = 'can-nguoi' | 'de-sdt' | 'bi-chan' | 'nhan-vien-nhan' | 'cham-soc'

export function lyDoLapHoSo(x: {
  canNguoi: boolean
  sdt: string
  biChan: boolean
  lyDoChan?: string
}): { lyDo: LyDoHoSo; moTa: string } | null {
  const trimmedSdt = typeof x.sdt === 'string' ? x.sdt.trim() : ''
  const trimmedLyDoChan = typeof x.lyDoChan === 'string' ? x.lyDoChan.trim() : ''

  if (x.canNguoi) {
    return { lyDo: 'can-nguoi', moTa: 'Khách xin gặp người tư vấn' }
  }
  if (trimmedSdt !== '') {
    return { lyDo: 'de-sdt', moTa: 'Khách để lại số điện thoại' }
  }
  if (x.biChan) {
    const moTa = trimmedLyDoChan !== ''
      ? `Trả lời tự động bị Quy chế giữ lại: ${trimmedLyDoChan}`
      : 'Trả lời tự động bị Quy chế giữ lại'
    return { lyDo: 'bi-chan', moTa }
  }
  return null
}

export type CheDoTraLoi = 'binh-thuong' | 'trong-gioi-han' | 'im-lang' | 'tam-dung-app'

export function cheDoTraLoi(x: {
  coHoSoMo: boolean
  nguoiGiu: string
  tamDungAppDen?: string | null
  now?: number
}): CheDoTraLoi {
  const nguoiGiuTrim = typeof x.nguoiGiu === 'string' ? x.nguoiGiu.trim() : ''
  if (nguoiGiuTrim !== '') {
    return 'im-lang'
  }

  const now = x.now ?? Date.now()
  if (x.tamDungAppDen) {
    const pauseTime = Date.parse(x.tamDungAppDen)
    if (!Number.isNaN(pauseTime) && pauseTime > now) {
      return 'tam-dung-app'
    }
  }

  if (x.coHoSoMo) {
    return 'trong-gioi-han'
  }

  return 'binh-thuong'
}

export type NutQuyetDinh = 'chot' | 'hen-lai' | 'khong-tiep-tuc'

export function quyetDinhTuNut(n: NutQuyetDinh): { decision: 'duyet' | 'tu-choi'; chamSoc: 'co' | 'khong' } {
  switch (n) {
    case 'chot':
      return { decision: 'duyet', chamSoc: 'khong' }
    case 'hen-lai':
      return { decision: 'tu-choi', chamSoc: 'co' }
    case 'khong-tiep-tuc':
      return { decision: 'tu-choi', chamSoc: 'khong' }
  }
}

export function hetHanGiu(x: {
  khachNhanCuoi?: string | null
  nvTraLoiCuoi?: string | null
  phut: number
  now?: number
}): boolean {
  if (!x.khachNhanCuoi || x.phut <= 0) {
    return false
  }

  const khachMs = Date.parse(x.khachNhanCuoi)
  if (Number.isNaN(khachMs)) {
    return false
  }

  if (x.nvTraLoiCuoi) {
    const nvMs = Date.parse(x.nvTraLoiCuoi)
    if (!Number.isNaN(nvMs) && nvMs >= khachMs) {
      return false
    }
  }

  const now = x.now ?? Date.now()
  return (now - khachMs) >= x.phut * 60_000
}

export function laSenderThat(senderId: string): boolean {
  if (typeof senderId !== 'string') {
    return false
  }
  return /^\d{5,32}$/.test(senderId)
}

const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

// Phrases meaning "I want a real person" or a problem the auto-reply must not handle alone.
const CAN_NGUOI_RULES: Array<{ re: RegExp; lyDo: string }> = [
  { re: /\b(gap|noi chuyen|chat|lien he)\b.{0,20}\b(nguoi|nhan vien|tu van vien|chuyen vien|ban tu van|admin)\b/, lyDo: 'Khách xin gặp người tư vấn' },
  { re: /\b(nguoi that|tu van vien|nhan vien tu van|chuyen vien tu van)\b/, lyDo: 'Khách xin gặp người tư vấn' },
  { re: /\b(goi lai|goi dien|call)\b.{0,15}\b(cho|minh|em|toi|anh|chi)\b/, lyDo: 'Khách muốn được gọi lại' },
  { re: /\b(khieu nai|phan nan|buc minh|khong hai long|lua dao|hoan tien|tra lai tien)\b/, lyDo: 'Khách phàn nàn / cần xử lý riêng' },
  { re: /\b(chuyen khoan|da ck|da chuyen)\b.{0,30}\b(chua|khong)\b.{0,20}\b(thay|nhan|xac nhan)\b/, lyDo: 'Khách hỏi xác nhận chuyển khoản' },
  { re: /\b(xin giam|giam them|giam rieng|bot gia|bot them|chiet khau them)\b|\bgiam\b.{0,20}\b(cho|giup)\b.{0,12}\b(em|minh|toi|anh|chi)\b|\bbot\b(?:\s+(?:gia|them|chut|ti|hoc phi|\d+\s*[k%]))?\s+(?:cho|giup)\b.{0,12}\b(em|minh|toi|anh|chi)\b|\b(giam|chiet khau)\b.{0,20}\b\d+\s*%.{0,20}\b(nhe|di|duoc khong|dc k|nha)\b/, lyDo: 'Khách đề nghị giảm giá ngoài bảng giá chuẩn' },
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

export function laQuanLy(roles: readonly string[]): boolean {
  return roles.some((r) =>
    r === 'quan-tri-he-thong' || r === 'quan-tri-quy-trinh' || r === 'ban-giam-doc' || r.startsWith('tp-') || r.startsWith('truong-'))
}
