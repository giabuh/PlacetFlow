// SPDX-License-Identifier: Apache-2.0
// What the change-impact page says, as plain functions of the BFF answers (GET /api/thay-doi/:key, .../duong-di) and of
// the canvas draft the browser holds.
import { t, T } from '../../core/terms.js'
import { draftKey } from '../canvas/model/session.js'

const CHANGE = {
  them: { text: 'Mới', tone: 'good' }, bo: { text: 'Bỏ', tone: 'bad' }, doi: { text: 'Đổi', tone: 'wait' },
  'doi-cho': { text: 'Dời chỗ', tone: 'wait' }, giu: { text: 'Giữ', tone: 'neutral' },
}
const LINK = { ok: { text: 'Khớp', tone: 'good' }, 'xem-lai': { text: 'Cần xem lại', tone: 'wait' }, mat: { text: 'Mất chỗ thực thi', tone: 'bad' } }
export const changeBadge = (state) => CHANGE[state] ?? { text: String(state ?? ''), tone: 'neutral' }
export const linkBadge = (state) => LINK[state] ?? { text: String(state ?? ''), tone: 'neutral' }

// One sentence for the aria-live region.
export function summary(r) {
  if (!r) return ''
  const steps = r.buoc.filter((s) => s.trangThai !== 'giu').length
  const rows = r.luat.reduce((n, table) => n + table.dong.length, 0)
  const clauses = r.quyChe.lienKet.length
  const parts = [steps && `${steps} bước`, rows && `${rows} dòng luật`].filter(Boolean)
  let text = parts.length ? `Thay đổi chạm ${parts.join(' và ')}` : 'Không có bước hay dòng luật nào thay đổi'
  if (r.thayDoiKhac === true) text += ', còn thay đổi khác chưa liệt kê được'
  if (clauses) text += `; ${clauses} điều trong quy chế cần xem`
  const { tong, taiBuocDoi } = r.dangChay
  text += `; ${tong} ${t('hoSo')} đang chạy`
  if (taiBuocDoi) text += `, ${taiBuocDoi} đang chờ ở bước đổi`
  return `${text}.`
}

export function pathSummary(p) {
  if (!p || !p.soHoSo) return `Chưa có ${t('hoSo')} nào đi qua phiên bản này.`
  const off = p.canh.filter((c) => !c.thietKe).length
  return `${p.soHoSo} ${t('hoSo')}, ${p.soXong} đã xong; ${off} lối đi ngoài thiết kế, ${p.chuaDi.length} lối thiết kế chưa ai đi, ${p.lapLai.length} bước bị lặp lại.`
}

// "Tên: A → B; Người duyệt: X → Y" for the parts of a step that differ (a new or removed step lists its own).
export function stepDetail(row) {
  const side = (s, key) => (key === 'ten' ? s?.ten : (s?.[key] ?? []).map((x) => x.ten).join(', ')) || '—'
  if (row.trangThai === 'doi') return (row.doi ?? []).map((k) => `${label(k)}: ${side(row.truoc, k)} → ${side(row.sau, k)}`).join('; ')
  const own = row.trangThai === 'bo' ? row.truoc : row.sau
  return own ? ['nhom', 'tiepTheo'].map((k) => `${label(k)}: ${side(own, k)}`).join('; ') : ''
}
// The word is read when used, not at import: the terms are known only after main.js has loaded the config.
const label = (k) => ({ ten: 'Tên', nhom: T('nguoiDuyet'), tiepTheo: 'Bước kế tiếp' })[k]

// The canvas draft of this user for this process, or null when absent, unreadable or not a whole canvas graph.
export function draftOf(storage, username, key) {
  try {
    const { graph, baseVersion } = JSON.parse(storage.getItem(draftKey(username, key, 'canvas')))
    return graph?.format === 'dxos-canvas/1' && Number.isSafeInteger(baseVersion) ? { graph, baseVersion } : null
  } catch {
    return null
  }
}

// The query Làm mới asks again. A comparison repeats as it was; a draft query reads the draft anew, and when the draft is gone
// it becomes the comparison submit falls back to (latest against the one before), or null when there is nothing to compare.
export function reloadQuery(last, draft, process) {
  if (last.mode !== 'nhap') return last
  if (draft) return { ...last, body: draft }
  return process?.phienBanCu?.length ? { key: last.key, mode: 'phien-ban', tu: String(process.phienBanCu[0]), den: String(process.phienBan) } : null
}
