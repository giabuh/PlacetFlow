// SPDX-License-Identifier: Apache-2.0
// How the blocks arrange and write records. Pure: no component, no request.
import type { Measure } from '../../../../server/studio/workspace.ts'
import type { FlowField } from '../../../../server/studio/app.ts'
import type { MeasurePage, RecordPage, RecordRow, RecordTally, RecordValue, WorkspaceView } from '../../../../server/workspaces/types.ts'
import { isDay } from '../../../../server/workflow/day.ts'
import { date, dateTime, number } from '../../core/format.ts'
import { parseLocation } from '../requests/device/capture.ts'

type Steps = Pick<WorkspaceView['steps'][number], 'id' | 'name'>[]
// The step id the server gives a case that runs by itself (server/insights/operations.ts).
export const AUTO = 'auto'
export const OUTCOME: Record<Exclude<RecordRow['outcome'], 'open'>, string> = { approved: 'Hoàn thành', rejected: 'Từ chối', cancelled: 'Đã hủy', withdrawn: 'Đã rút lại' }
const ENDED = ['approved', 'rejected', 'cancelled', 'withdrawn'] as const
// A step that waited three days is late, as the server counts it (server/insights/operations.ts OVERDUE_HOURS).
export const isLate = (since: string | null, now = Date.now()): boolean => !!since && now - Date.parse(since) >= 72 * 3600_000

// Which cases a list shows: one chip, and under "Đang xử lý" one step of them (?buoc= in the address of an application).
export type Chip = keyof RecordTally
export type ListPlace = { chip: Chip; stages: string[] }
const CHIP: Record<Chip, string> = { waiting: 'Chờ bạn', open: 'Đang xử lý', ...OUTCOME, all: 'Tất cả' }
const CODE: Partial<Record<Chip, string>> = { waiting: 'cho-toi', open: 'dang-mo', all: 'tat-ca' }
export const placeCode = ({ chip, stages }: ListPlace): string => chip === 'open' && stages.length ? stages[0]! : [CODE[chip] ?? chip, ...(chip === 'waiting' ? stages : [])].join(',')
// An address that names nothing known gives undefined: the list opens as it does without one.
export function readPlace(code: string | undefined, steps: Steps): ListPlace | undefined {
  const [first = '', ...rest] = (code ?? '').split(',')
  if (first === AUTO || steps.some((s) => s.id === first)) return { chip: 'open', stages: [first] }
  const chip = (Object.keys(CHIP) as Chip[]).find((c) => (CODE[c] ?? c) === first)
  return chip && { chip, stages: chip === 'waiting' ? rest : [] }
}
// An ending no case had is left out, and so is what waits when nothing does.
export const chipsOf = (tally: RecordTally, chosen: Chip): { id: Chip; label: string; count: number }[] =>
  (Object.keys(CHIP) as Chip[]).filter((id) => tally[id] || id === chosen || ['open', 'approved', 'all'].includes(id)).map((id) => ({ id, label: CHIP[id], count: tally[id] }))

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
  return [...[...names].map(([id, name]) => column(id, name)), ...ENDED.filter((id) => !only || only.has(id)).map((id) => column(id, OUTCOME[id])).filter((c) => c.total)]
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
// The day in Vietnam (UTC+7, no summer time) as yyyy-mm-dd; '' for anything that is not a time.
export function dayOf(at: RecordValue | undefined): string {
  if (typeof at !== 'string' || !/^\d{4}-\d{2}-\d{2}(T|$)/.test(at)) return ''
  if (DAY.test(at)) return isDay(at) ? at : ''
  const ms = Date.parse(at)
  return Number.isNaN(ms) ? '' : new Date(ms + 7 * 3600_000).toISOString().slice(0, 10)
}
// The first date field with a value, else the first field that holds nothing but days (forms made before there were date fields).
export function calendarField(fields: FlowField[], rows: RecordRow[]): FlowField | undefined {
  const holdsDays = (f: FlowField) => {
    const filled = rows.map((r) => r.values[f.id]).filter((v) => v !== null && v !== undefined && v !== '')
    return filled.length > 0 && filled.every((v) => dayOf(v))
  }
  return fields.find((f) => f.type === 'date' && holdsDays(f)) ?? fields.find(holdsDays)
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

export type Figure = { id: string; label: string; value: number }
// What /measure counted (server/workspaces/routes.ts), in its order. An end no case reached is left out.
export function figures(measure: Measure, page: MeasurePage, fields: FlowField[]): Figure[] {
  const { sum, by } = measure
  if (!by) return [{ id: 'sum', label: sum ? 'Tổng ' + inline(fields.find((f) => f.id === sum)?.name ?? sum) : 'Tổng số', value: page.sum ?? page.count }]
  return page.groups.filter((g) => g.count || by !== 'stage' || !Object.hasOwn(OUTCOME, g.key)).map((g) => ({ id: g.key, label: g.name, value: g.sum ?? g.count }))
}

export function showValue(type: string, value: RecordValue | undefined): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Có' : 'Không'
  // The server sends a count of photos and the name of a file, never where they are stored. CaseFile.vue opens them.
  if (type === 'photo') return `${value} ảnh`
  if (type === 'signature') return 'Đã ký'
  if (type === 'file') return typeof value === 'number' ? `${value} tệp` : value
  if (type === 'location') { const at = parseLocation(String(value)); return at ? `${at.lat.toFixed(6)}, ${at.lng.toFixed(6)}` : String(value) }
  if (typeof value === 'number') return String(number(value, 2))
  if (type === 'long' && Number.isFinite(Number(value))) return String(number(Number(value), 2))
  if (isDay(value)) return date(value)
  return /^\d{4}-\d{2}-\d{2}T/.test(value) ? dateTime(value) || value : value
}
export const isFile = (type: string): boolean => type === 'photo' || type === 'signature' || type === 'file'
// The columns of a list: the case title is already its heading.
export const columnsOf = (fields: FlowField[] | undefined): FlowField[] => (fields ?? []).filter((f) => f.id !== 'title')
