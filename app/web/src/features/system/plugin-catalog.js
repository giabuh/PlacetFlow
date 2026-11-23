// SPDX-License-Identifier: Apache-2.0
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

export const shortSha = (s) => String(s ?? '').slice(0, 12)
