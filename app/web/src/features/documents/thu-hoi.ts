// SPDX-License-Identifier: Apache-2.0
// The kinds of a revocation's reason, the only part the public page shows. The same words as server/documents/routes.ts
// LOAI_THU_HOI and api.revoke_kind (app/sql/003_ledger.sql); web code may not import server code.
export const LOAI_THU_HOI: readonly string[] = ['Cấp nhầm', 'Thông tin trên văn bản sai', 'Hết nhu cầu sử dụng', 'Lý do khác']

// The short code printed on a card: VB-<year of issue>-<first 4 hex of the id>.
// shortcut: a linked paper whose issue date the page does not have takes the given one's year; pass its own when known.
export function docCode(id: string | null | undefined, issuedAt?: string | number | Date | null): string {
  const year = issuedAt ? new Date(issuedAt).getFullYear() : 2026
  const tail = String(id ?? '').replace(/-/g, '').slice(0, 4).toUpperCase() || '0000'
  return `VB-${Number.isNaN(year) ? 2026 : year}-${tail}`
}
