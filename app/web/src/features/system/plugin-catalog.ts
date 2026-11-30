// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Pure helpers of the plugin catalog tab: labels, the action an entry offers, search, source of an installed plugin.
const TRUST = { 'chinh-thuc': 'Chính thức', 'da-kiem': 'Đã kiểm', 'cong-dong': 'Cộng đồng' }
const TRUST_TONE = { 'chinh-thuc': 'good', 'da-kiem': 'current', 'cong-dong': 'neutral' }

export const trustLabel = (t) => TRUST[t] ?? 'Chưa rõ'
export const trustTone = (t) => TRUST_TONE[t] ?? 'neutral'

// The state badge of an entry: [tone, text].
export function entryBadge(e) {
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
export const actionOf = (e) => ({ 'chua-cai': 'cai', 'co-ban-moi': 'cap-nhat', 'bi-thu-hoi': 'thu-hoi', 'nguon-khac': 'thay-nguon' })[e.state] ?? null

const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase()

// Accent-insensitive search on title, id and author name; every word must match.
export function filterEntries(entries, q) {
  const words = fold(q).split(/\s+/).filter(Boolean)
  if (!words.length) return entries
  return entries.filter((e) => {
    const hay = fold(`${e.title} ${e.id} ${e.author?.name ?? e.author ?? ''}`)
    return words.every((w) => hay.includes(w))
  })
}

// Where an installed plugin came from, for the badge on the installed tab.
export function sourceLabel(source) {
  if (source?.kind === 'catalog') return 'Từ danh mục'
  if (source?.kind === 'url') return 'Từ đường dẫn'
  return 'Cài tay'
}

// The server's answer for a plugin installed from another source (preview warning or install 400): the page then asks for the replace tick.
export const sourceChanged = (preview, error) =>
  error?.code === 'NGUON_KHAC' || (preview?.warnings ?? []).some((m) => String(m).startsWith('Plugin này đã cài từ nguồn khác'))

// After installing a fixed version over a plugin the revocation switched off (answer flag replaceContainer): nothing starts by itself,
// the revoked image may still be running. `hasRun` is true when the answer carries a run command to show.
export const replaceContainerNote = (hasRun) =>
  `Bản cũ của plugin này đã bị thu hồi nên plugin đang tắt, và container cũ có thể vẫn đang chạy. Hãy thay container bằng ${hasRun ? 'lệnh chạy bên dưới' : 'ảnh của bản mới'}, rồi bấm “Bật” ở thẻ Đã cài. Hệ thống không tự bật lại.`

// The installed tab's line for runs made with a now-revoked version (row.revokedRuns from GET /api/admin/plugins): { text, ids } or null.
export function revokedRunsInfo(row, show = 20) {
  const r = row?.revokedRuns
  if (!r?.count) return null
  const ids = r.requestIds ?? []
  return { text: `${r.count}${r.truncated ? '+' : ''} lần chạy bằng bản bị thu hồi`, ids: ids.slice(0, show).join(', ') + (ids.length > show ? ` và ${ids.length - show} mã khác` : '') }
}

export const shortSha = (s) => String(s ?? '').slice(0, 12)
