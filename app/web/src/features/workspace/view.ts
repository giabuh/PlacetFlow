// SPDX-License-Identifier: Apache-2.0
// How the blocks arrange and write records. Pure: no component, no request.
import type { Measure } from '../../../../server/studio/workspace.ts'
import type { FlowField } from '../../../../server/studio/app.ts'
import type { RecordPage, RecordRow, RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import { date, dateTime, number } from '../../core/format.ts'
import { parseLocation } from '../requests/device/capture.ts'

type Steps = Pick<WorkspaceView['steps'][number], 'id' | 'name'>[]
// The step id the server gives a case that runs by itself (server/insights/operations.ts).
export const AUTO = 'auto'
export const OUTCOME: Record<'approved' | 'rejected', string> = { approved: 'Hoàn thành', rejected: 'Từ chối' }
const ENDED = ['approved', 'rejected'] as const

// An administrator's word inside a sentence: "Lô hàng" reads "lô hàng", "KPI" stays.
export const inline = (word: string): string => /^\p{Lu}\p{Ll}/u.test(word) || /^\p{Lu}(\s|$)/u.test(word) ? word.charAt(0).toLocaleLowerCase('vi') + word.slice(1) : word

export type Column = { id: string; name: string; total: number; rows: RecordRow[] }
export function boardColumns(steps: Steps, page: RecordPage, { stages, searching = false }: { stages?: string[]; searching?: boolean } = {}): Column[] {
  const only = stages?.length ? new Set(stages) : null
  const placeOf = (r: RecordRow) => r.outcome === 'open' ? r.step?.id ?? '' : r.outcome
  const names = new Map(steps.filter((s) => !only || only.has(s.id)).map((s) => [s.id, s.name]))
  // A case started on an older version can stand on a step the current one no longer has.
  for (const r of page.rows) if (r.outcome === 'open' && !names.has(placeOf(r))) names.set(placeOf(r), r.step?.name ?? 'Đang xử lý tự động')
  const column = (id: string, name: string): Column => {
    const rows = page.rows.filter((r) => placeOf(r) === id)
    return { id, name, rows, total: searching ? rows.length : Math.max(page.counts[id] ?? 0, rows.length) }
  }
  return [...[...names].map(([id, name]) => column(id, name)), ...(only ? [] : ENDED.map((id) => column(id, OUTCOME[id])).filter((c) => c.total))]
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const isDay = (v: string) => DAY.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v
// The day in Vietnam (UTC+7, no summer time) as yyyy-mm-dd; '' for anything that is not a time.
export function dayOf(at: RecordValue | undefined): string {
  if (typeof at !== 'string' || !/^\d{4}-\d{2}-\d{2}(T|$)/.test(at)) return ''
  if (DAY.test(at)) return isDay(at) ? at : ''
  const ms = Date.parse(at)
  return Number.isNaN(ms) ? '' : new Date(ms + 7 * 3600_000).toISOString().slice(0, 10)
}
export function calendarField(fields: FlowField[], rows: RecordRow[]): FlowField | undefined {
  return fields.find((f) => {
    const filled = rows.map((r) => r.values[f.id]).filter((v) => v !== null && v !== undefined && v !== '')
    return filled.length > 0 && filled.every((v) => dayOf(v))
  })
}
export const dayIn = (row: RecordRow, field: FlowField | undefined): string => dayOf(field ? row.values[field.id] : row.startedAt)
export const shiftMonth = (month: string, by: number): string => {
  const [y, m] = month.split('-').map(Number) as [number, number]
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7)
}
export const monthName = (month: string): string => month.split('-').reverse().join('/')
export function monthGrid(month: string): string[][] {
  const first = new Date(month + '-01T00:00:00Z')
  const start = first.getTime() - ((first.getUTCDay() + 6) % 7) * 86400_000
  const after = Date.parse(shiftMonth(month, 1) + '-01T00:00:00Z')
  const weeks: string[][] = []
  for (let at = start; at < after; at += 7 * 86400_000)
    weeks.push(Array.from({ length: 7 }, (_, i) => new Date(at + i * 86400_000).toISOString().slice(0, 10)))
  return weeks
}

const numberOf = (v: RecordValue | undefined): number => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN
  return Number.isFinite(n) ? n : 0
}
export type Figure = { id: string; label: string; value: number }
// partial: the figures come from the rows at hand and there are more cases than that, so the screen must say so.
export function figures(measure: Measure, page: RecordPage, { steps, fields, stages }: { steps: Steps; fields: FlowField[]; stages?: string[] }): { items: Figure[]; partial: boolean } {
  const { sum, by, field } = measure
  if (by === 'stage' && !sum) return { items: boardColumns(steps, page, { stages }).map(({ id, name, total }) => ({ id, label: name, value: total })), partial: false }
  const partial = page.truncated || page.total > page.rows.length
  const value = (rows: RecordRow[]) => sum ? rows.reduce((n, r) => n + numberOf(r.values[sum]), 0) : rows.length
  if (by === 'stage') return { items: boardColumns(steps, page, { stages, searching: true }).map((c) => ({ id: c.id, label: c.name, value: value(c.rows) })), partial }
  if (!by) return { items: [{ id: 'sum', label: sum ? 'Tổng ' + inline(fields.find((f) => f.id === sum)?.name ?? sum) : 'Tổng số', value: value(page.rows) }], partial }
  const groups = new Map<string, RecordRow[]>()
  for (const r of page.rows) {
    const found = by === 'month' ? dayOf(r.startedAt).slice(0, 7) : String(r.values[field!] ?? '').trim()
    groups.set(found, [...groups.get(found) ?? [], r])
  }
  const items = [...groups].map(([id, rows]) => ({ id, label: !id ? 'Chưa điền' : by === 'month' ? monthName(id) : id, value: value(rows) }))
  // A stable sort: equal groups keep the order they were met in, "Chưa điền" last.
  items.sort((a, b) => by === 'month' ? a.id.localeCompare(b.id) : Number(!a.id) - Number(!b.id) || b.value - a.value)
  return { items, partial }
}

export function showValue(type: string, value: RecordValue | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  // The server sends a count of photos and the name of a file, never where they are stored. They open on the step's page.
  if (type === 'photo') return `${value} ảnh`
  if (type === 'signature') return 'Đã ký'
  if (type === 'file') return typeof value === 'number' ? `${value} tệp` : value
  if (type === 'location') { const at = parseLocation(String(value)); return at ? `${at.lat.toFixed(6)}, ${at.lng.toFixed(6)}` : String(value) }
  if (typeof value === 'number') return String(number(value, 2))
  if (type === 'long' && Number.isFinite(Number(value))) return String(number(Number(value), 2))
  if (isDay(value)) return date(value)
  return /^\d{4}-\d{2}-\d{2}T/.test(value) ? dateTime(value) || value : value
}
// The columns of a list: the case title is already its heading.
export const columnsOf = (fields: FlowField[] | undefined): FlowField[] => (fields ?? []).filter((f) => f.id !== 'title')
