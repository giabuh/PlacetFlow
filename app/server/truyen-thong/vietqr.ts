// SPDX-License-Identifier: Apache-2.0
// Self-contained VietQR (NAPAS / EMVCo merchant-presented) encoder inside app/server/
// mirroring plugins/vietqr-tao-ma/logic.mts so app/Dockerfile builds cleanly with context app/.

const toLong = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isSafeInteger(v) ? v : null
  if (typeof v === 'string' && /^\s*-?\d+\s*$/.test(v)) {
    const n = Number(v)
    return Number.isSafeInteger(n) ? n : null
  }
  return null
}

const tlv = (tag: string, value: string): string =>
  tag + String(value.length).padStart(2, '0') + value

// CRC16/CCITT-FALSE: poly 0x1021, init 0xFFFF, no reflection, no xor-out.
export function crc16(s: string): string {
  let crc = 0xffff
  for (const b of Buffer.from(s, 'utf8')) {
    crc ^= b << 8
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

export function cleanVietQrText(s: unknown): string {
  return String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .replace(/ +/g, ' ')
    .trim()
    .slice(0, 50)
    .trim()
}

export function taoChuoiVietQr(input: {
  maNganHang: string
  soTaiKhoan: string
  soTien?: number | string | null
  noiDung?: string
}): string | null {
  const bin = String(input.maNganHang ?? '').trim()
  const tk = String(input.soTaiKhoan ?? '').replace(/\s+/g, '').trim()
  const raw = input.soTien
  const tien = raw === null || raw === undefined || raw === '' ? 0 : toLong(raw)
  if (!/^\d{6}$/.test(bin) || !/^\d{6,19}$/.test(tk) || tien === null || tien < 0) return null
  const nd = cleanVietQrText(input.noiDung)
  const body =
    tlv('00', '01')
    + tlv('01', tien > 0 ? '12' : '11')
    + tlv('38', tlv('00', 'A000000727') + tlv('01', tlv('00', bin) + tlv('01', tk)) + tlv('02', 'QRIBFTTA'))
    + tlv('53', '704')
    + (tien > 0 ? tlv('54', String(tien)) : '')
    + tlv('58', 'VN')
    + (nd ? tlv('62', tlv('08', nd)) : '')
    + '6304'
  return body + crc16(body)
}
