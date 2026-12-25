// SPDX-License-Identifier: Apache-2.0
// "Mua 5 laptop 80 triệu được không?" read before anything is sent (spec AI làm giúp, K3+K4): the unit's budget after this
// amount, the price against the same kind already approved, who may approve it, the reason such requests are sent back.
// Pure, rules only, in the shape of goi-y.ts so the same block shows it. The requester decides whether to send.
import { T } from '../ekg/thresholds.ts'
import { gon, one } from './goi-y.ts'
import type { GoiYChiBudget, GoiYChiLyDo, GoiYChiResult, GoiYChip, GoiYGia, GoiYMuc, GoiYNganSach } from './types.ts'

const ORDER: readonly GoiYMuc[] = ['chan', 'luu-y', 'ok', 'chua-kiem-tra']
const pct = (x: number): string => `${Math.round(x * 100)}%`
const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s)
const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

// budget: { limit, approved, pending, headThreshold } of the unit this year, or null. gia: amounts of approved requests of the
// same kind. lyDo: the reasons such requests were refused or sent back, most frequent first ({ text, count }).
export function goiYChi({ soTien, budget, gia = [], lyDo = [] }: {
  soTien: number | null | undefined
  budget: GoiYChiBudget | null | undefined
  gia?: number[]
  lyDo?: GoiYChiLyDo[]
}): GoiYChiResult {
  const chips: GoiYChip[] = []
  let nganSach: GoiYNganSach | null = null
  if (budget?.limit! > 0) {
    const [approved, pending] = [budget!.approved ?? 0, budget!.pending ?? 0]
    const used = approved + pending
    const cho = pending > 0 ? `, đang chờ ${gon(pending)}` : ''
    if (Number.isFinite(soTien) && soTien! > 0) {
      const after = used + soTien!
      const share = after / budget!.limit
      const muc: GoiYMuc = share > T.usage.over ? 'chan' : share >= T.usage.medium ? 'luu-y' : 'ok'
      chips.push({ ma: 'ngan-sach', muc, nhan: share > T.usage.over ? (approved + soTien! > budget!.limit ? `Vượt ngân sách ${gon(approved + soTien! - budget!.limit)}` : `Thiếu ${gon(after - budget!.limit)} nếu duyệt cả khoản chờ`) : `Ngân sách ${pct(share)} sau khoản này`,
        canCu: [{ fact: `hạn mức ${gon(budget!.limit)}, đã duyệt ${gon(approved)}${cho}` }] })
    } else {
      const left = budget!.limit - approved
      chips.push({ ma: 'ngan-sach', muc: used > budget!.limit ? 'chan' : 'ok', nhan: left < 0 ? `Đã vượt ngân sách ${gon(-left)}` : `Ngân sách còn ${gon(left)}`,
        canCu: pending > 0 ? [{ fact: `đang chờ ${gon(pending)}, duyệt hết thì ${left < pending ? `thiếu ${gon(pending - left)}` : `còn ${gon(left - pending)}`}` }] : [] })
    }
    nganSach = { han: budget!.limit, daDung: approved, khoanNay: Number.isFinite(soTien) ? soTien! : 0, con: budget!.limit - approved - (Number.isFinite(soTien) ? soTien! : 0), ...(pending > 0 && { dangCho: pending }) }
  }
  let giaOut: GoiYGia | null = null
  // Only amounts of a comparable size count (half to double), as the impact precedents do.
  const same = Number.isFinite(soTien) && soTien! > 0 ? gia.filter((a) => a >= soTien! * T.ratioLow && a <= soTien! * T.ratioHigh) : []
  if (same.length >= T.minSimilar) {
    const mid = median(same)
    const diff = Math.round(((soTien! - mid) / mid) * 1000) / 1000
    const muc: GoiYMuc = diff >= T.priceBlock ? 'chan' : diff >= T.priceWarn ? 'luu-y' : 'ok'
    chips.push({ ma: 'gia', muc, nhan: muc === 'ok' ? `Giá như ${same.length} lần trước` : diff >= 1 ? `Giá gấp ${one(1 + diff)} lần mức thường gặp` : `Giá cao hơn mức thường gặp ${pct(diff)}`,
      canCu: [{ fact: `giá thường gặp ${gon(mid)}, theo ${same.length} khoản cùng loại đã hoàn thành` }] })
    giaOut = { diem: [...same].sort((a, b) => a - b), trungVi: mid, khoanNay: soTien!, chenh: diff }
  }
  if (budget?.headThreshold! > 0 && Number.isFinite(soTien) && soTien! > 0) {
    chips.push(soTien! <= budget!.headThreshold!
      ? { ma: 'tham-quyen', muc: 'ok', nhan: `Trưởng phòng duyệt (≤ ${gon(budget!.headThreshold!)})`, canCu: [] }
      : { ma: 'tham-quyen', muc: 'ok', nhan: `Cần Ban Giám đốc duyệt (> ${gon(budget!.headThreshold!)})`, canCu: [] })
  }
  const top = lyDo.find((r) => r?.text && r.count >= 2)
  if (top) chips.push({ ma: 'ly-do', muc: 'luu-y', nhan: cut(`Hay bị trả vì: ${top.text}`, 40), canCu: [{ fact: `${top.count} đề nghị cùng loại` }] })

  // Worst first; at the same level the price speaks before the budget (it is what the requester can still change).
  const FIRST = ['gia', 'ngan-sach', 'ly-do', 'tham-quyen']
  const sorted = chips.sort((a, b) => ORDER.indexOf(a.muc) - ORDER.indexOf(b.muc) || FIRST.indexOf(a.ma) - FIRST.indexOf(b.ma)).slice(0, 4)
  const worst = sorted[0]
  const muc: GoiYMuc = worst?.muc ?? 'chua-kiem-tra'
  const lower = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1)
  const TOPIC: Record<string, string> = { 'ngan-sach': 'ngân sách', gia: 'giá', 'ly-do': 'hồ sơ cần kèm' }
  const ketLuan = muc === 'chan' ? `Nên cân nhắc: ${lower(worst.nhan)}`
    : muc === 'luu-y' ? `Gửi được, nhưng xem lại ${TOPIC[worst.ma] ?? 'hồ sơ'}`
      : muc === 'ok' ? 'Có thể gửi đề nghị' : 'Chưa đủ dữ liệu để gợi ý'
  return { muc, ketLuan, chips: sorted, nganSach, gia: giaOut }
}
