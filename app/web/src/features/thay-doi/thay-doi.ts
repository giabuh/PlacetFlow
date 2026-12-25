// SPDX-License-Identifier: Apache-2.0
// What the change-impact view says, as plain functions of the BFF answers (GET /api/thay-doi/:key, .../nhap, .../duong-di).
import type { PathsResult } from '../../../../server/ekg/types.ts'
import { number } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'

export type BadgeSpec = { text: string; tone: string }

export type ThayDoiSummaryInput = {
  buoc: Array<{ trangThai: string }>
  luat: Array<{ dong: readonly unknown[] }>
  quyChe: { lienKet: readonly unknown[] }
  thayDoiKhac?: boolean | null
  dangChay: { tong: number; taiBuocDoi: number }
}

export type PathSummaryInput = Pick<PathsResult, 'soHoSo' | 'soXong' | 'dangMo' | 'daRut' | 'daHuy'> & {
  canh: Array<{ thietKe: boolean }>
  chuaDi: readonly unknown[]
  lapLai: readonly unknown[]
}

export type StepDetailKey = 'ten' | 'nhom' | 'tiepTheo'
export type StepDetailSide = {
  ten?: string
  nhom?: Array<{ ma?: string; ten: string }>
  tiepTheo?: Array<{ id?: string; ten: string }>
}
export type StepDetailRow = {
  trangThai: string
  doi?: StepDetailKey[]
  truoc?: StepDetailSide | null
  sau?: StepDetailSide | null
}

const CHANGE: Record<string, BadgeSpec> = {
  them: { text: 'Mới', tone: 'good' }, bo: { text: 'Bỏ', tone: 'bad' }, doi: { text: 'Đổi', tone: 'wait' },
  'doi-cho': { text: 'Dời chỗ', tone: 'wait' }, giu: { text: 'Giữ', tone: 'neutral' },
}
const LINK: Record<string, BadgeSpec> = { ok: { text: 'Khớp', tone: 'good' }, 'xem-lai': { text: 'Cần xem lại', tone: 'wait' }, mat: { text: 'Mất chỗ thực thi', tone: 'bad' } }
export const changeBadge = (state: string | null | undefined): BadgeSpec => CHANGE[state as string] ?? { text: String(state ?? ''), tone: 'neutral' }
export const linkBadge = (state: string | null | undefined): BadgeSpec => LINK[state as string] ?? { text: String(state ?? ''), tone: 'neutral' }

// One sentence for the aria-live region.
export function summary(r: ThayDoiSummaryInput | null | undefined): string {
  if (!r) return ''
  const steps = r.buoc.filter((s) => s.trangThai !== 'giu').length
  const rows = r.luat.reduce((n, table) => n + table.dong.length, 0)
  const clauses = r.quyChe.lienKet.length
  const parts = [steps && `${steps} bước`, rows && `${rows} quy tắc`].filter(Boolean)
  let text = parts.length ? `Thay đổi chạm ${parts.join(' và ')}` : r.thayDoiKhac === true ? 'Thứ tự bước và quy tắc giữ nguyên' : 'Không có bước hay quy tắc nào thay đổi'
  if (r.thayDoiKhac === true) text += ', có thay đổi khác'
  if (clauses) text += `; ${clauses} điều trong quy chế cần xem`
  const { tong, taiBuocDoi } = r.dangChay
  text += `; ${tong} ${t('hoSo')} đang xử lý`
  if (taiBuocDoi) text += `, ${taiBuocDoi} đang chờ ở bước đổi`
  return `${text}.`
}

export function pathSummary(p: PathSummaryInput | null | undefined): string {
  if (!p || !p.soHoSo) return `Chưa có ${t('hoSo')} nào đi qua phiên bản này.`
  const off = p.canh.filter((c) => !c.thietKe).length
  // Every case stands in one of these, so they add up to the first figure.
  const stand = ([[p.soXong, 'đã xong'], [p.dangMo, 'đang xử lý'], [p.daRut, 'đã rút lại'], [p.daHuy, 'đã hủy']] as const).filter(([n]) => n).map(([n, word]) => `${n} ${word}`)
  return `${p.soHoSo} ${t('hoSo')}: ${stand.join(', ')}; ${off} đường đi khác với quy trình, ${p.chuaDi.length} đường của quy trình chưa ai đi, ${p.lapLai.length} bước bị lặp lại.`
}

// "Tên: A → B; Người duyệt: X → Y" for the parts of a step that differ (a new or removed step lists its own).
export function stepDetail(row: StepDetailRow): string {
  const side = (s: StepDetailSide | null | undefined, key: StepDetailKey): string => (key === 'ten' ? s?.ten : (s?.[key] ?? []).map((x) => x.ten).join(', ')) || '—'
  if (row.trangThai === 'doi') return (row.doi ?? []).map((k) => `${label(k)}: ${side(row.truoc, k)} → ${side(row.sau, k)}`).join('; ')
  const own = row.trangThai === 'bo' ? row.truoc : row.sau
  return own ? ['nhom' as const, 'tiepTheo' as const].map((k) => `${label(k)}: ${side(own, k)}`).join('; ') : ''
}
// The word is read when used, not at import: the terms are known only after main.ts has loaded the config.
const label = (k: StepDetailKey): string => ({ ten: 'Tên', nhom: T('nguoiDuyet'), tiepTheo: 'Bước kế tiếp' })[k]

// The average time a step takes: minutes under an hour, days from two days on. asShown is the number those words stand for: a bar or a
// ranking made from it never rests on a difference nobody can read.
export const asShown = (h: number): number => (h * 60 < 1 ? 0 : h < 1 ? Math.round(h * 60) / 60 : h < 48 ? Math.round(h * 10) / 10 : Math.round(h / 2.4) * 2.4)
export const averageTime = (h: number): string => (h * 60 < 1 ? 'dưới 1 phút' : h < 1 ? `${Math.round(h * 60)} phút` : h < 48 ? `${number(h)} giờ` : `${number(h / 24)} ngày`)
