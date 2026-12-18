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
