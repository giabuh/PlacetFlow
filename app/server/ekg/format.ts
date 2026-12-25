// SPDX-License-Identifier: Apache-2.0
// How impact numbers read on screen and in the summary. The summary's number guard compares these exact strings, so every
// factor text is built with them.
import { addDays } from './dates.ts'
import type { BudgetRunOutInput, BudgetShares, BudgetSharesInput, ImpactLevel } from './types.ts'

export const LEVELS: ImpactLevel[] = ['thap', 'trung-binh', 'cao', 'nghiem-trong']
export const LEVEL_LABEL: Record<ImpactLevel, string> = { thap: 'Thấp', 'trung-binh': 'Trung bình', cao: 'Cao', 'nghiem-trong': 'Nghiêm trọng' }
// How a request stands. approved means its money is spent, which also happens in a process nobody has to approve, so the word for a group
// of them is the neutral one.
export const STATUS_LABEL: Record<string, string> = { approved: 'Hoàn thành', rejected: 'Bị từ chối', pending: 'Đang chờ', returned: 'Phải bổ sung', other: 'Không thành' }
// The word for one request. reviewed (project.ts) is missing on what was synced before it was kept: then nobody is said to have approved.
export const statusWord = (p: { status?: unknown; reviewed?: unknown } | null | undefined): string | undefined =>
  p?.status === 'approved' && p.reviewed === true ? 'Đã duyệt' : STATUS_LABEL[p?.status as string]
export const highest = (levels: ReadonlyArray<ImpactLevel | null | undefined>): ImpactLevel | null =>
  levels.reduce<ImpactLevel | null>((top, l) => (l && (top === null || LEVELS.indexOf(l) > LEVELS.indexOf(top)) ? l : top), null)

export function vnd(n: number): string {
  const r = Math.round(n)
  return `${r < 0 ? '-' : ''}${String(Math.abs(r)).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} đ`
}
// A list in an answer: each item on its own line under the sentence before it (the web bubble and the chat keep line breaks).
export const dong = (items: ReadonlyArray<string>, mark = '•'): string => items.map((x) => `\n${mark ? `${mark} ` : ''}${x}`).join('')
// The steps of a guide, in the order they are done.
export const buoc = (items: ReadonlyArray<string>): string => items.map((x, i) => `\n${i + 1}. ${x}`).join('')
// Floored, so "92%" never claims more than was used; the epsilon keeps 1.2 from reading 119%.
export const pct = (x: number): string => `${Math.floor(x * 100 + 1e-9)}%`
export const day = (d: string): string => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`
export const month = (d: string): string => `${d.slice(5, 7)}/${d.slice(0, 4)}`

const pctFloor = (num: number, den: number): number => Math.max(0, Math.floor((num / den) * 100 + 1e-9))

// Cumulative floored shares so approvedPct matches ekg_ngan_sach.ti_le_da_dung, withPendingPct matches impact.ts pct(used),
// and approvedPct + pendingPct + leftPct === 100 whenever approved + pending <= limit.
export function budgetShares({ limit, approved, pending = 0 }: BudgetSharesInput = {}): BudgetShares | null {
  if (!(typeof limit === 'number' && Number.isFinite(limit) && limit > 0
    && typeof approved === 'number' && Number.isFinite(approved) && approved >= 0)) return null
  const pend = typeof pending === 'number' && Number.isFinite(pending) && pending > 0 ? pending : 0
  const total = approved + pend
  const rawTotal = pctFloor(total, limit)
  const withPendingPct = total <= limit ? Math.min(100, rawTotal) : rawTotal
  const rawApproved = pctFloor(approved, limit)
  const approvedPct = total <= limit ? Math.min(withPendingPct, rawApproved) : rawApproved
  const pendingPct = withPendingPct - approvedPct
  const leftPct = total <= limit ? 100 - withPendingPct : 0
  return { approvedPct, pendingPct, withPendingPct, leftPct, hasPending: pend > 0, over: total > limit }
}

const runOutRank = (ns: BudgetRunOutInput | null | undefined): number =>
  (Number.isInteger(ns?.so_ngay_den_khi_can) && ns!.so_ngay_den_khi_can! >= 0 ? ns!.so_ngay_den_khi_can! : Infinity)

// Earliest projected exhaustion first; units with no recent spending (-1) or no indicator come last.
export function compareRunOut(a: BudgetRunOutInput | null | undefined, b: BudgetRunOutInput | null | undefined): number {
  const d = runOutRank(a) - runOutRank(b)
  return d !== 0 ? d : (b?.ti_le_da_dung ?? -1) - (a?.ti_le_da_dung ?? -1)
}

export function budgetRunOutLines(ns: BudgetRunOutInput | null | undefined, today?: string | null): string[] {
  if (!ns || typeof ns !== 'object') return []
  const out: string[] = []
  const hasPendingField = typeof ns.pending === 'number' && Number.isFinite(ns.pending)
  const shares = budgetShares({ limit: ns.limit, approved: ns.approved, pending: ns.pending })
  if (shares) {
    const pend = shares.hasPending ? ns.pending! : 0
    const rem = ns.limit! - ns.approved! - pend
    if (shares.hasPending) {
      const now = rem + pend
      const rest = `${now < 0 ? `đã vượt ${vnd(-now)}` : `còn lại ${vnd(now)}`}, nếu duyệt hết các khoản đang chờ thì ${shares.over ? `thiếu ${vnd(-rem)}` : `còn ${vnd(rem)} (${shares.leftPct}% hạn mức)`}`
      out.push(`Tỷ lệ hạn mức: đã duyệt ${shares.approvedPct}% hạn mức, đang chờ ${shares.pendingPct}% (tính cả khoản đang chờ là ${shares.withPendingPct}%); ${rest}`)
    } else if (hasPendingField) {
      const rest = shares.over ? `đã vượt ${vnd(-rem)}` : `còn lại ${vnd(rem)} (${shares.leftPct}% hạn mức)`
      out.push(`Tỷ lệ hạn mức: đã duyệt ${shares.approvedPct}% hạn mức, đang chờ 0%; ${rest}`)
    } else {
      const rest = shares.over
        ? `đã vượt ${vnd(-rem)} (chỉ tính khoản đã duyệt)`
        : `còn lại ${vnd(rem)} (${shares.leftPct}% hạn mức, chỉ tính khoản đã duyệt)`
      out.push(`Tỷ lệ hạn mức: đã duyệt ${shares.approvedPct}% hạn mức; ${rest}`)
    }
  } else if (Number.isInteger(ns.ti_le_da_dung)) {
    const u = ns.ti_le_da_dung!
    out.push(u <= 100
      ? `Tỷ lệ hạn mức: đã duyệt ${u}% hạn mức, còn lại ${100 - u}% hạn mức (chỉ tính khoản đã duyệt)`
      : `Tỷ lệ hạn mức: đã duyệt ${u}% hạn mức (đã vượt hạn mức, chỉ tính khoản đã duyệt)`)
  }
  if (Number.isInteger(ns.so_ngay_den_khi_can)) {
    const n = ns.so_ngay_den_khi_can!
    const isIso = typeof today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(today)
    const dateOf = (k: number): string | null => (k >= 0 && isIso ? day(addDays(today!, k)) : null)
    const whenOf = (k: number, can: boolean): string => {
      const d = dateOf(k)
      return k < 0 ? 'chưa phát sinh chi gần đây'
        : k === 0 ? `đã hết hạn mức${d ? ` (${d})` : ''}`
          : `còn khoảng ${k} ngày thì hết${d && can ? ` (khoảng ${d})` : ''}`
    }
    if (n < 0) {
      out.push('Dự kiến hết: chưa phát sinh chi gần đây, không hết trước cuối năm')
    } else if (ns.pending! > 0 && Number.isInteger(ns.so_ngay_sau_cho) && ns.so_ngay_sau_cho! >= 0) {
      const wApp = whenOf(n, Boolean(ns.can_truoc_cuoi_nam))
      const dPend = dateOf(ns.so_ngay_sau_cho!)
      const wPend = ns.so_ngay_sau_cho === 0 ? `đã hết hạn mức${dPend ? ` (${dPend})` : ''}`
        : `còn khoảng ${ns.so_ngay_sau_cho} ngày${dPend && ns.can_sau_cho ? ` (khoảng ${dPend})` : ''}`
      if (ns.can_truoc_cuoi_nam) {
        out.push(`Dự kiến hết: tính theo khoản đã duyệt ${wApp}, tính cả khoản đang chờ ${wPend}, hết trước cuối năm`)
      } else if (ns.can_sau_cho) {
        out.push(`Dự kiến hết: tính theo khoản đã duyệt ${wApp} (không hết trước cuối năm); tính cả khoản đang chờ ${wPend}, hết trước cuối năm`)
      } else {
        out.push(`Dự kiến hết: tính theo khoản đã duyệt ${wApp}, tính cả khoản đang chờ ${wPend}, không hết trước cuối năm`)
      }
    } else {
      const prefix = ns.pending! > 0 || !hasPendingField ? 'tính theo khoản đã duyệt ' : ''
      const tail = ns.can_truoc_cuoi_nam ? 'hết trước cuối năm' : 'không hết trước cuối năm'
      out.push(`Dự kiến hết: ${prefix}${whenOf(n, Boolean(ns.can_truoc_cuoi_nam))}, ${tail}`)
    }
  }
  return out
}
