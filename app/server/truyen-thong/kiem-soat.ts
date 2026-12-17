// SPDX-License-Identifier: Apache-2.0
// Pure fact-checker against EKG product rows & internal communication regulations: zero I/O, deterministic.
import type { KiemSoatLoi, KiemSoatResult, SanPhamTriThuc, TruyenThongCauHinh } from './types.ts'

const fold = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim()

const normPhone = (raw: string): string => {
  const digits = raw.replace(/\D/g, '')
  if (digits.startsWith('84') && digits.length >= 10) return `0${digits.slice(2)}`
  return digits
}

const PHONE_RE = /(?<!\d)(?:\+84|0)(?:[\s.-]?\d){8,10}(?!\d)|(?<!\d)1[89]00(?:[\s.-]?\d){4,6}(?!\d)/g

function phoneSpans(text: string): Array<[number, number]> {
  const spans: Array<[number, number]> = []
  for (const m of text.matchAll(PHONE_RE)) {
    const p = normPhone(m[0])
    if ((p.startsWith('0') && (p.length === 10 || p.length === 11)) || /^1[89]00\d{4,6}$/.test(p)) {
      const start = m.index ?? 0
      spans.push([start, start + m[0].length])
    }
  }
  return spans
}

const overlaps = (start: number, end: number, spans: ReadonlyArray<[number, number]>): boolean =>
  spans.some(([a, b]) => start < b && end > a)

export function tachSoTienVnd(text: string): Array<{ raw: string; value: number }> {
  const phones = phoneSpans(text)
  const found: Array<{ index: number; end: number; raw: string; value: number }> = []
  const seen = new Set<string>()

  const add = (index: number, raw: string, value: number, minVal = 10_000): void => {
    const end = index + raw.length
    if (!Number.isFinite(value) || value < minVal) return
    if (overlaps(index, end, phones)) return
    const rounded = Math.round(value)
    const key = `${index}:${end}:${rounded}`
    if (seen.has(key)) return
    seen.add(key)
    found.push({ index, end, raw, value: rounded })
  }

  // 1) "4,5 triệu", "4.5tr", "45tr", "450k", "250 nghìn"
  const unitRe = /(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)\s*(triệu|trieu|tr|nghìn|nghin|ngàn|ngan|k)(?![\p{L}\p{N}])/giu
  for (const m of text.matchAll(unitRe)) {
    const num = Number(m[1].replace(',', '.'))
    const u = fold(m[2])
    const mult = u === 'tr' || u === 'trieu' ? 1_000_000 : 1_000
    add(m.index ?? 0, m[0], num * mult, 1_000)
  }

  // 2) "4.500.000đ", "4,500,000 VNĐ", "45.000.000", "4500000đ"
  const vndRe = /(?<![\p{L}\p{N}])(\d{1,3}(?:[.,]\d{3})+)(?:\s*(đ|₫|vnđ|vnd|đồng|dong))?(?![\p{L}\p{N}])/giu
  for (const m of text.matchAll(vndRe)) {
    if (m[1].startsWith('0')) continue
    const num = Number(m[1].replace(/[.,]/g, ''))
    const hasCurrency = Boolean(m[2])
    add(m.index ?? 0, m[0], num, hasCurrency ? 1_000 : 10_000)
  }

  const plainVndRe = /(?<![\p{L}\p{N}])(\d{4,})\s*(đ|₫|vnđ|vnd|đồng|dong)(?![\p{L}\p{N}])/giu
  for (const m of text.matchAll(plainVndRe)) {
    if (m[1].startsWith('0')) continue
    const start = m.index ?? 0
    const end = start + m[0].length
    if (found.some((f) => start < f.end && end > f.index)) continue
    add(start, m[0], Number(m[1]), 1_000)
  }

  found.sort((a, b) => a.index - b.index)
  return found.map(({ raw, value }) => ({ raw, value }))
}

export function tachPhanTram(text: string): Array<{ raw: string; value: number }> {
  const out: Array<{ raw: string; value: number }> = []
  for (const m of text.matchAll(/(?<![\p{L}\p{N}])(\d+(?:[.,]\d+)?)\s*%/gu)) {
    const value = Number(m[1].replace(',', '.'))
    if (Number.isFinite(value)) out.push({ raw: m[0], value })
  }
  return out
}

export function tachSoDienThoai(text: string): string[] {
  const found = new Set<string>()
  for (const m of text.matchAll(PHONE_RE)) {
    const p = normPhone(m[0])
    if ((p.startsWith('0') && (p.length === 10 || p.length === 11)) || /^1[89]00\d{4,6}$/.test(p)) {
      found.add(p)
    }
  }
  return [...found]
}

export function tachDuongDan(text: string): string[] {
  const found = new Set<string>()
  const urlRe = /(?<![\p{L}\p{N}])(?:https?:\/\/[^\s)>,;"]+|(?:bit\.ly|tinyurl\.com|zalo\.me)\/[^\s)>,;"]+)/giu
  for (const m of text.matchAll(urlRe)) {
    found.add(m[0].replace(/[.,!?]+$/, '').toLowerCase())
  }
  return [...found]
}

function tuCamTuQuyChe(texts: readonly string[]): string[] {
  const out: string[] = []
  for (const t of texts) {
    if (!/(cấm|không được|khong duoc|nghiêm cấm)/i.test(t)) continue
    for (const m of t.matchAll(/["“]([^"”]{2,80})["”]/g)) {
      const phrase = m[1].trim()
      if (phrase) out.push(phrase)
    }
  }
  return out
}

export function kiemSoatNoiDung(
  text: string,
  input: { sanPham: readonly SanPhamTriThuc[]; tuCam: readonly string[]; quyCheTexts?: readonly string[] },
): KiemSoatResult {
  const loi: KiemSoatLoi[] = []
  const quyCheTexts = input.quyCheTexts ?? []
  const truthCorpus = [
    ...input.sanPham.flatMap((sp) => [sp.ten, sp.giaHienThi, sp.uuDai, sp.hotline, sp.moTa, ...Object.values(sp.raw ?? {})]),
    ...quyCheTexts,
  ].join('\n')

  // Allowed numbers, percents, phones, URLs
  const allowedMoney = new Set<number>()
  for (const sp of input.sanPham) if (sp.gia && sp.gia > 0) allowedMoney.add(Math.round(sp.gia))
  for (const m of tachSoTienVnd(truthCorpus)) allowedMoney.add(m.value)

  const allowedPercent = new Set<number>(tachPhanTram(truthCorpus).map((p) => p.value))
  const allowedPhones = new Set<string>(tachSoDienThoai(truthCorpus))
  const allowedUrls = new Set<string>(tachDuongDan(truthCorpus))

  // Check money
  for (const m of tachSoTienVnd(text)) {
    if (!allowedMoney.has(m.value)) {
      loi.push({ loai: 'gia-sai', giaTri: m.raw, lyDo: `Số tiền "${m.raw}" không khớp dữ liệu EKG/danh mục hiện tại` })
    }
  }

  // Check percentages
  for (const p of tachPhanTram(text)) {
    if (!allowedPercent.has(p.value)) {
      loi.push({ loai: 'phan-tram-sai', giaTri: p.raw, lyDo: `Mức ưu đãi "${p.raw}" không có trong dữ liệu EKG` })
    }
  }

  // Check phone numbers
  for (const phone of tachSoDienThoai(text)) {
    if (!allowedPhones.has(phone)) {
      loi.push({ loai: 'sdt-la', giaTri: phone, lyDo: `Số điện thoại "${phone}" không thuộc hotline chính thức trong EKG/Quy chế` })
    }
  }

  // Check URLs
  for (const url of tachDuongDan(text)) {
    if (!allowedUrls.has(url)) {
      loi.push({ loai: 'link-la', giaTri: url, lyDo: `Đường dẫn "${url}" không có trong danh mục/quy chế cho phép` })
    }
  }

  // Check forbidden phrases
  const foldedText = fold(text)
  const forbiddenList = [...new Set([...input.tuCam, ...tuCamTuQuyChe(quyCheTexts)].map((w) => w.trim()).filter(Boolean))]
  for (const phrase of forbiddenList) {
    if (foldedText.includes(fold(phrase))) {
      loi.push({ loai: 'tu-cam', giaTri: phrase, lyDo: `Chứa cụm từ bị cấm theo Quy chế truyền thông: "${phrase}"` })
    }
  }

  return { trangThai: loi.length ? 'chan' : 'hop-le', loi }
}

const fmtVnd = (n: number): string => `${new Intl.NumberFormat('vi-VN').format(Math.round(n))}đ`

export function xayMauAnToan(
  sanPham: readonly SanPhamTriThuc[],
  cauHinh: Pick<TruyenThongCauHinh, 'mau_du_phong'>,
): string {
  if (!sanPham.length) return cauHinh.mau_du_phong
  const lines = sanPham.slice(0, 3).map((sp) => {
    const gia = sp.gia ? fmtVnd(sp.gia) : (sp.giaHienThi || 'Liên hệ tư vấn')
    const extras = [sp.chiNhanh && `Chi nhánh: ${sp.chiNhanh}`, sp.uuDai && `Ưu đãi: ${sp.uuDai}`].filter(Boolean).join(' · ')
    return `• ${sp.ten}: ${gia}${extras ? ` (${extras})` : ''}`
  })
  const hotline = sanPham.find((s) => s.hotline)?.hotline
  return [
    'Thông tin chính thức từ hệ thống:',
    ...lines,
    hotline ? `Hotline hỗ trợ: ${hotline}. Anh/chị để lại SĐT để chuyên viên liên hệ chi tiết ạ.` : cauHinh.mau_du_phong,
  ].join('\n')
}
