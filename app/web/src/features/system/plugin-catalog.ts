// SPDX-License-Identifier: Apache-2.0
// Pure helpers of the plugin catalog tab: labels, the action an entry offers, search, source of an installed plugin.
import type { CatalogEntryState, PluginPreviewResponse, PluginSource } from '../../../../server/plugins/types.ts'
import type { Tone } from '../../ui/status.ts'

export type CatalogAction = 'cai' | 'cap-nhat' | 'thay-nguon' | 'thu-hoi'
export type EntryBadgeLike = { state: CatalogEntryState | string; installedVersion?: string | null; reason?: string | null; installedSource?: string | null }
export type FilterableEntry = { id: string; title: string; author?: { name?: string } | string | null }
export type RevokedRunsInfo = { text: string; ids: string }

const TRUST: Record<string, string> = { 'chinh-thuc': 'Chính thức', 'da-kiem': 'Đã kiểm', 'cong-dong': 'Cộng đồng' }
const TRUST_TONE: Record<string, Tone> = { 'chinh-thuc': 'good', 'da-kiem': 'current', 'cong-dong': 'neutral' }

export const trustLabel = (t: string | null | undefined): string => TRUST[t!] ?? 'Chưa rõ'
export const trustTone = (t: string | null | undefined): Tone => TRUST_TONE[t!] ?? 'neutral'

// The state badge of an entry: [tone, text].
export function entryBadge(e: EntryBadgeLike): [Tone, string] {
  switch (e.state) {
    case 'da-cai': return ['good', 'Đã cài']
    case 'co-ban-moi': return ['wait', `Có bản mới${e.installedVersion ? ` (đang dùng ${e.installedVersion})` : ''}`]
    case 'bi-thu-hoi': return ['bad', `Bị thu hồi${e.reason ? `: ${e.reason}` : ''}`]
    case 'nguon-khac': return ['wait', `Đã cài từ nguồn khác: ${e.installedSource ?? 'không rõ'}`]
    case 'cu-hon': return ['neutral', 'Bản cũ hơn bản đang dùng']
    default: return ['neutral', 'Chưa cài']
  }
}

// 'cai' | 'cap-nhat' | 'thay-nguon' (needs the replace-source tick) | 'thu-hoi' (nothing to click, the reason shows) | null (installed, or older).
export const actionOf = (e: { state: CatalogEntryState | string }): CatalogAction | null => ({ 'chua-cai': 'cai', 'co-ban-moi': 'cap-nhat', 'bi-thu-hoi': 'thu-hoi', 'nguon-khac': 'thay-nguon' })[e.state as 'chua-cai' | 'co-ban-moi' | 'bi-thu-hoi' | 'nguon-khac'] as CatalogAction ?? null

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

// Where an installed plugin came from, for the badge on the installed tab.
export function sourceLabel(source: Pick<PluginSource, 'kind'> | null | undefined): string {
  if (source?.kind === 'catalog') return 'Từ danh mục'
  if (source?.kind === 'url') return 'Từ đường dẫn'
  return 'Cài tay'
}

// The server's answer for a plugin installed from another source (preview warning or install 400): the page then asks for the replace tick.
export const sourceChanged = (preview: Pick<PluginPreviewResponse, 'warnings'> | null | undefined, error: { code?: string; message?: string } | null | undefined): boolean =>
  error?.code === 'NGUON_KHAC' || (preview?.warnings ?? []).some((m) => String(m).startsWith('Tiện ích này đã cài từ nguồn khác'))

// After installing a fixed version over a plugin the revocation switched off (answer flag replaceContainer): nothing starts by itself,
// the revoked image may still be running. `hasRun` is true when the answer carries a run command to show.
export const replaceContainerNote = (hasRun: boolean): string =>
  `Bản cũ của plugin này đã bị thu hồi nên plugin đang tắt, và container cũ có thể vẫn đang chạy. Hãy thay container bằng ${hasRun ? 'lệnh chạy bên dưới' : 'ảnh của bản mới'}, rồi bấm “Bật” ở thẻ Đã cài. Hệ thống không tự bật lại.`

// The installed tab's line for runs made with a now-revoked version (row.revokedRuns from GET /api/admin/plugins): { text, ids } or null.
export function revokedRunsInfo(row: { revokedRuns?: { count: number; truncated?: boolean; requestIds?: string[] } | null } | null | undefined, show = 20): RevokedRunsInfo | null {
  const r = row?.revokedRuns
  if (!r?.count) return null
  const ids = r.requestIds ?? []
  return { text: `${r.count}${r.truncated ? '+' : ''} lần chạy bằng bản bị thu hồi`, ids: ids.slice(0, show).join(', ') + (ids.length > show ? ` và ${ids.length - show} mã khác` : '') }
}

export const shortSha = (s: string | null | undefined): string => String(s ?? '').slice(0, 12)
