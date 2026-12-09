// SPDX-License-Identifier: Apache-2.0
// The pending-confirmations list as plain data, no DOM and no Vue: the kind filter with its counts, how long an item has
// waited, who handles it, and the summary the page's strip shows. The new fields are optional so an older response still renders.
import { OPEN_KIND, openRows, type MapOpenItem, type MapSource } from './ban-do.ts'

export type ViecItem = MapOpenItem & { taoLuc?: string; nguoiXuLy?: string; viecId?: string }

export const UNASSIGNED = 'Chưa giao'
export const ALL = 'tat-ca'
const DAY = 86_400_000

// "Hôm nay" or "n ngày", counted from when the item was created; empty when the date is missing or unreadable.
export function ageText(taoLuc: string | null | undefined, now: number = Date.now()): string {
  const at = taoLuc ? new Date(taoLuc).getTime() : NaN
  if (!Number.isFinite(at)) return ''
  const days = Math.floor((now - at) / DAY)
  return days >= 1 ? `${days} ngày` : 'Hôm nay'
}

// The server names the handler; without it the unit decides ("Trưởng <đơn vị>", or nobody).
export const handlerOf = (o: ViecItem): string => o.nguoiXuLy || (o.unit ? `Trưởng ${o.unitName ?? o.unit}` : UNASSIGNED)

// "Tất cả · n" first, then each kind that is present, in the order of OPEN_KIND.
export function kindFilters(open: Array<{ loai: string }>): Array<{ key: string; label: string; count: number }> {
  const out = [{ key: ALL, label: 'Tất cả', count: open.length }]
  for (const [key, label] of Object.entries(OPEN_KIND)) {
    const count = open.filter((o) => o.loai === key).length
    if (count) out.push({ key, label, count })
  }
  return out
}

// Grouped by who handles them: the system administrator's items are their own group, items without a unit are one group.
export function pendingSummary(open: Array<{ unit: string; nguoiXuLy?: string }>): { count: number; units: number } {
  return { count: open.length, units: new Set(open.map((o) => o.nguoiXuLy || o.unit || UNASSIGNED)).size }
}

export function viecRows(open: ViecItem[], sources: MapSource[], kind: string = ALL): Array<ReturnType<typeof openRows<ViecItem>>[number]> {
  return openRows(open, sources).filter((o) => kind === ALL || o.loai === kind)
}
