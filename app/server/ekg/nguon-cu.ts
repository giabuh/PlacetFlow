// SPDX-License-Identifier: Apache-2.0
// Registered department sources (Liên thông mức 1–2) the anomaly checks may be reading stale: one not read well for
// T.staleFileDays days, never read, or whose last read failed. "No warning" from such a source is not "clean" (spec nguồn cũ).
// Pure: the rows of api.nguon_ngoai, the active views of api.ekg_nguon and today in; the stale ones, by name, out.
import { T } from './thresholds.ts'
import { vnDate, daysBetween } from './dates.ts'
import type { NguonCuItem, NguonNgoaiStaleRow } from './types.ts'

export function nguonCu({ nguon, dangKy, today }: { nguon: NguonNgoaiStaleRow[]; dangKy: Iterable<string>; today: string }): NguonCuItem[] {
  const active = new Set(dangKy)
  return nguon.filter((n) => active.has(`ngoai_${n.slug}`))
    .map((n) => ({ ten: n.ten, phongBan: n.phong_ban, ngay: n.doc_luc ? daysBetween(vnDate(n.doc_luc), today) : null,
      loiTu: n.loi ? vnDate(n.loi_luc ?? today) : null }))
    .filter((n) => n.loiTu || n.ngay === null || n.ngay >= T.staleFileDays)
    .sort((a, b) => (a.ten < b.ten ? -1 : a.ten > b.ten ? 1 : 0))
}
