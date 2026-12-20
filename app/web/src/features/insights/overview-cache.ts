// SPDX-License-Identifier: Apache-2.0
// Per-user in-memory cache for Overview figures and the daily risk bulletin so switching pages and returning renders
// immediately without re-fetching or clearing already-visible cards.
import type { OverviewResponse } from '../../../../server/insights/types.ts'
import type { BanTinResponse } from '../../../../server/ekg/types.ts'
import type { TruyenThongKpi } from '../../../../server/truyen-thong/types.ts'

type UserOverviewCache = {
  banTin?: BanTinResponse
  overview: Map<number, OverviewResponse>
  kpi: Map<number, TruyenThongKpi>
}

export type CachedOverviewSnapshot = {
  banTin: BanTinResponse | null
  overview: OverviewResponse | null
  kpi: TruyenThongKpi | null
}

const store = new Map<string, UserOverviewCache>()

function bucket(userKey: string): UserOverviewCache {
  let entry = store.get(userKey)
  if (!entry) {
    entry = { overview: new Map(), kpi: new Map() }
    store.set(userKey, entry)
  }
  return entry
}

export function readCachedOverview(userKey: string, days: number): CachedOverviewSnapshot {
  if (!userKey) return { banTin: null, overview: null, kpi: null }
  const entry = store.get(userKey)
  if (!entry) return { banTin: null, overview: null, kpi: null }
  return {
    banTin: entry.banTin ?? null,
    overview: entry.overview.get(days) ?? null,
    kpi: entry.kpi.get(days) ?? null,
  }
}

export function writeCachedBanTin(userKey: string, value: BanTinResponse): void {
  if (!userKey) return
  bucket(userKey).banTin = value
}

export function writeCachedOverview(userKey: string, days: number, value: OverviewResponse): void {
  if (!userKey) return
  bucket(userKey).overview.set(days, value)
}

export function writeCachedKpi(userKey: string, days: number, value: TruyenThongKpi): void {
  if (!userKey) return
  bucket(userKey).kpi.set(days, value)
}

export function clearOverviewCache(userKey?: string): void {
  if (userKey === undefined) store.clear()
  else if (userKey) store.delete(userKey)
}
