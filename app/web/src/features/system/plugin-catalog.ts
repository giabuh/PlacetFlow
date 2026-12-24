// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the extensions page for what comes from a catalog: labels, search, source of an installed extension.
import type { PluginPreviewResponse, PluginSource } from '../../../../server/plugins/types.ts'

export type FilterableEntry = { id: string; title: string; author?: { name?: string } | string | null }
export type RevokedRunsInfo = { text: string; ids: string }

const TRUST: Record<string, string> = { 'chinh-thuc': 'Chính thức', 'da-kiem': 'Đã kiểm tra', 'cong-dong': 'Cộng đồng' }

export const trustLabel = (t: string | null | undefined): string => TRUST[t!] ?? 'Chưa rõ nguồn'

const fold = (s: unknown): string => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()

// Accent-insensitive search on title, id and author name; every word must match.
export function filterEntries<T extends FilterableEntry>(entries: T[], q: string): T[] {
  const words = fold(q).split(/\s+/).filter(Boolean)
  if (!words.length) return entries
  return entries.filter((e) => {
    const hay = fold(`${e.title} ${e.id} ${(e.author as { name?: string } | null | undefined)?.name ?? e.author ?? ''}`)
    return words.every((w) => hay.includes(w))
  })
}

// Where an installed plugin came from, in its details.
export function sourceLabel(source: Pick<PluginSource, 'kind'> | null | undefined): string {
  if (source?.kind === 'catalog') return 'Kho tiện ích'
  if (source?.kind === 'url') return 'Địa chỉ trên mạng'
  return 'Tệp plugin.json'
}

// The server's answer for a plugin installed from another source (preview warning or install 400): the page then asks for the replace tick.
export const sourceChanged = (preview: Pick<PluginPreviewResponse, 'warnings'> | null | undefined, error: { code?: string; message?: string } | null | undefined): boolean =>
  error?.code === 'NGUON_KHAC' || (preview?.warnings ?? []).some((m) => String(m).startsWith('Tiện ích này đã cài từ nguồn khác'))

// After installing a fixed version over a plugin the revocation switched off (answer flag replaceContainer): nothing starts by itself,
// the revoked image may still be running. `hasRun` is true when the answer carries a run command to show.
export const replaceContainerNote = (hasRun: boolean): string =>
  `Bản cũ đã bị thu hồi nên tiện ích đang tắt, và dịch vụ cũ có thể vẫn đang chạy. Hãy thay dịch vụ bằng ${hasRun ? 'lệnh dưới đây' : 'bản mới'}, rồi bấm Bật trong danh sách. Hệ thống không tự bật lại.`

// The line for runs made with a now-revoked version (row.revokedRuns from GET /api/admin/plugins): { text, ids } or null.
export function revokedRunsInfo(row: { revokedRuns?: { count: number; truncated?: boolean; requestIds?: string[] } | null } | null | undefined, show = 20): RevokedRunsInfo | null {
  const r = row?.revokedRuns
  if (!r?.count) return null
  const ids = r.requestIds ?? []
  return { text: `${r.count}${r.truncated ? '+' : ''} lần chạy bằng bản bị thu hồi`, ids: ids.slice(0, show).join(', ') + (ids.length > show ? ` và ${ids.length - show} mã khác` : '') }
}

export const shortSha = (s: string | null | undefined): string => String(s ?? '').slice(0, 12)
