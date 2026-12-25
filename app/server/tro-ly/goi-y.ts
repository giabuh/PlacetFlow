// SPDX-License-Identifier: Apache-2.0
// "Gợi ý theo quy tắc" for whoever reviews a request (spec AI làm giúp, K1): the impact of approving (ekg/impact.ts) read as
// one verdict of at most 12 words, at most 4 chips (the worst signal of each dimension) plus one for stale sources, and the two pictures (budget, price).
// Rules only, no AI: every word traces back to a factor the reviewer can open. The reviewer decides; nut only says which
// button leads. A grave factor is never followed by the advice to approve, and then no button leads.
import { T } from '../ekg/thresholds.ts'
import { day } from '../ekg/format.ts'
import type { GoiYChip, GoiYMuc, GoiYResult, ImpactData, ImpactFactor, ImpactPrice, StaleSource } from './types.ts'

type DimensionChip = GoiYChip & { chieu: string }

const MUC: Record<string, GoiYMuc> = { thap: 'ok', 'trung-binh': 'luu-y', cao: 'xem-ky', 'nghiem-trong': 'chan' }
const ORDER: readonly GoiYMuc[] = ['chan', 'xem-ky', 'luu-y', 'ok', 'chua-kiem-tra']
const worse = (a: DimensionChip, b: DimensionChip): boolean => ORDER.indexOf(a.muc) <= ORDER.indexOf(b.muc)
export const one = (x: number): string => String(Math.round(x * 10) / 10).replace('.', ',')
// 9,9 tr · 1,1 tỷ · 850 nghìn: the suggestion's short money; the proof keeps the full amount.
export function gon(n: number): string {
  const a = Math.abs(n)
  const s = n < 0 ? '-' : ''
  return a >= 1e9 ? `${s}${one(a / 1e9)} tỷ` : a >= 1e6 ? `${s}${one(a / 1e6)} tr` : `${s}${Math.round(a / 1e3)} nghìn`
}
const pct = (x: number): string => `${Math.round(x * 100)}%`

// A chip's words (≤ 40 characters) from the factor's own numbers.
const NHAN: Record<string, (x: ImpactFactor) => string> = {
  'budget.usage': (x) => `Ngân sách ${x.facts!.used}% sau khoản này`,
  'budget.crowded': (x) => `${x.facts!.count} đề nghị đang chờ vượt phần còn lại`,
  'budget.none': () => 'Phòng chưa có ngân sách năm nay',
  'budget.runOut': () => 'Ngân sách hết trước cuối năm',
  'budget.nearThreshold': (x) => `Sát mức trưởng phòng được duyệt ${gon(x.facts!.headThreshold as number)}`,
  'knockon.pendingShortfall': (x) => `Thiếu tiền cho ${x.facts!.count} đề nghị đang chờ`,
  'knockon.recurring': () => 'Sắp có khoản tiếp theo',
  'precedent.insufficient': () => 'Chưa đủ tiền lệ',
  'precedent.similar': (x) => (x.level === 'cao' ? `${x.facts!.bad}/${x.facts!.similar} khoản tương tự bị trả`
    : `${(x.facts!.similar as number) - (x.facts!.bad as number)}/${x.facts!.similar} khoản tương tự duyệt ngay`),
  'precedent.highAmount': () => 'Cao hơn 90% khoản cùng loại',
  'anomaly.split': (x) => `Có thể chia nhỏ, cộng lại ${gon(x.facts!.total as number)}`,
  'anomaly.sharedContact': () => 'Nhà cung cấp trùng liên hệ với nhân viên',
  'anomaly.selfReview': () => 'Bạn tự duyệt đề nghị của mình',
  'anomaly.newVendor': () => 'Nhà cung cấp mới',
  'anomaly.assetHeld': () => 'Phòng khác đang có tài sản này',
  'anomaly.dataConflict': (x) => (x.facts!.concept === 'bankAccount' ? 'Hai phòng ghi khác số tài khoản' : 'Hai phòng ghi khác về nhà cung cấp'),
}
const DIM: Record<string, string> = { budget: 'Ngân sách', precedent: 'Tiền lệ', anomaly: 'Bất thường', knockon: 'Ảnh hưởng' }
// What "xem lại …" names for a warning.
const CHU_DE: Record<string, string> = { gia: 'giá', 'precedent.highAmount': 'giá', 'anomaly.split': 'việc chia nhỏ', 'anomaly.newVendor': 'nhà cung cấp',
  'anomaly.sharedContact': 'nhà cung cấp', 'anomaly.dataConflict': 'dữ liệu nhà cung cấp', 'anomaly.assetHeld': 'tài sản đang có',
  'budget.nearThreshold': 'thẩm quyền', 'knockon.pendingShortfall': 'các đề nghị đang chờ', 'budget.crowded': 'các đề nghị đang chờ', 'precedent.similar': 'lý do hay bị trả' }
const TOPIC: Record<string, string> = { budget: 'ngân sách', precedent: 'tiền lệ', anomaly: 'điểm bất thường', knockon: 'ảnh hưởng' }

function chipOf(x: ImpactFactor): DimensionChip {
  // Most budgets are used for the greater part late in the year: that is no reason for a second look until little is left.
  const far = x.code === 'budget.usage' && x.level === 'trung-binh'
  return { ma: x.code, chieu: x.dimension, muc: far ? 'ok' : x.level ? MUC[x.level] : 'chua-kiem-tra',
    nhan: (NHAN[x.code] ?? (() => DIM[x.dimension] ?? 'Tín hiệu khác'))(x), canCu: x.path ?? [], lienQuan: x.related ?? [] }
}
function priceChip(p: ImpactPrice): DimensionChip {
  const muc: GoiYMuc = p.diff >= T.priceBlock ? 'chan' : p.diff >= T.priceWarn ? 'luu-y' : 'ok'
  // From twice the usual on, a share says nothing any more: "+2567%".
  const nhan = muc === 'ok' ? 'Giá đúng mức thường gặp' : p.diff >= 1 ? `Giá gấp ${one(1 + p.diff)} lần mức thường gặp` : `Giá cao hơn mức thường gặp ${pct(p.diff)}`
  return { ma: 'gia', chieu: 'precedent', muc, nhan, canCu: [{ fact: `giá thường gặp ${gon(p.median)}, theo ${p.amounts.length} khoản cùng loại đã hoàn thành` }], lienQuan: [] }
}

// One chip for every stale source (spec nguồn cũ): the checks above may have missed what those sources would have shown.
const nguonFact = (n: StaleSource): string => `${n.ten} (${n.phongBan}): ${n.loiTu ? `đọc lỗi từ ${day(n.loiTu)}`
  : n.ngay === null ? 'chưa đọc được lần nào' : `${n.ngay} ngày chưa cập nhật`}`
const nguonChip = (cu: StaleSource[]): DimensionChip => ({ ma: 'nguon.cu', chieu: 'du-lieu', muc: 'luu-y', nhan: `${cu.length} nguồn dữ liệu cũ`,
  canCu: cu.map((n) => [{ fact: nguonFact(n) }]), lienQuan: [] })

export function goiYOf(impact: ImpactData, nguonCu: StaleSource[] = []): GoiYResult {
  const all: DimensionChip[] = [...(impact.factors ?? []).map(chipOf), ...(impact.price ? [priceChip(impact.price)] : [])]
  // The worst chip of each dimension, the worst dimensions first.
  const best = new Map<string, DimensionChip>()
  for (const c of all) if (!best.has(c.chieu) || (worse(c, best.get(c.chieu)!) && c.muc !== best.get(c.chieu)!.muc)) best.set(c.chieu, c)
  const chips: DimensionChip[] = [...best.values()].sort((a, b) => ORDER.indexOf(a.muc) - ORDER.indexOf(b.muc)).slice(0, 4)
  const top = chips[0]
  let muc: GoiYMuc = top?.muc ?? 'chua-kiem-tra'
  const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)
  let ketLuan = top?.ma === 'anomaly.selfReview' ? 'Đề nghị này do bạn gửi, người khác phải duyệt'
    : muc === 'chan' ? `Nên yêu cầu bổ sung: ${lower(top.nhan)}`
      : muc === 'xem-ky' ? `Cần xem kỹ: ${lower(top.nhan)}`
        : muc === 'luu-y' ? `Xem lại ${CHU_DE[top.ma] ?? TOPIC[top.chieu] ?? 'hồ sơ'}`
          : muc === 'ok' ? 'Có thể duyệt' : 'Chưa đủ dữ liệu để gợi ý'
  // Stale sources only lower "Có thể duyệt": a warning or a block already asks for a second look. Their chip is never cut.
  if (nguonCu.length) {
    chips.push(nguonChip(nguonCu))
    if (muc === 'ok') [muc, ketLuan] = ['luu-y', 'Xem lại dữ liệu nguồn']
  }
  const b = impact.budget
  const p = impact.price
  return { muc, ketLuan, nut: muc === 'xem-ky' || top?.ma === 'anomaly.selfReview' ? 'xem' : muc === 'chan' ? 'tra-lai' : 'duyet', chips,
    nganSach: b ? { han: b.limit, daDung: b.approved, khoanNay: b.amount, con: b.remaining } : null,
    gia: p ? { diem: p.amounts, trungVi: p.median, khoanNay: p.amount, chenh: p.diff } : null }
}

// Did the reviewer follow the suggestion? null when there was none to follow (grey, something to look at again, or a decision sealed before suggestions).
export function theoGoiY(muc: string | undefined, quyetDinh: string): boolean | null {
  if (muc === 'ok') return quyetDinh === 'duyet'
  if (muc === 'chan') return quyetDinh === 'bo-sung'
  return null
}
