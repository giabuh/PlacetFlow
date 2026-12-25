// SPDX-License-Identifier: Apache-2.0
// Pure parts of the device page (Thiết bị): the shape GET /api/thiet-bi answers, how a value, a threshold and
// an incident read, which metric opens first, and the sparkline path.
import { number } from '../../core/format.ts'
import { t, T } from '../../core/terms.ts'

export type OtPoint = { luc: string; giaTri: number }
export type OtIncident = { mo: boolean; pid: string | null; tieuDe: string | null; taoLuc: string; loi: string | null; href?: string | null }
export type OtMetric = {
  chiSo: string
  ten: string
  giaTri: number
  donVi: string
  luc: string
  toiThieu: number | null
  toiDa: number | null
  vuot: boolean
  lichSu: OtPoint[]
  suCo: OtIncident | null
}
export type OtDevice = { id: string; ten: string; viTri: string; donVi: string; chiSo: OtMetric[] }
export type OtResponse = { coSoLieu: boolean; thietBi: OtDevice[] }

// A reading older than this means the sensor (or the simulator) went quiet.
export const STALE_MS = 60_000

export const withUnit = (n: number, unit: string): string => `${number(n, 1)}${unit ? ` ${unit}` : ''}`

export function threshold({ toiThieu, toiDa, donVi }: Pick<OtMetric, 'toiThieu' | 'toiDa' | 'donVi'>): string {
  if (toiThieu != null && toiDa != null) return `${number(toiThieu, 1)}–${withUnit(toiDa, donVi)}`
  if (toiDa != null) return `≤ ${withUnit(toiDa, donVi)}`
  return toiThieu != null ? `≥ ${withUnit(toiThieu, donVi)}` : 'Chưa đặt mức cho phép'
}

// The state badge of a metric: colour is never alone, the text says it.
export function stateOf(m: Pick<OtMetric, 'vuot' | 'luc'>, now = Date.now()): { tone: string; label: string } {
  if (!(now - Date.parse(m.luc) <= STALE_MS)) return { tone: 'neutral', label: 'Không có số liệu mới' }
  return m.vuot ? { tone: 'bad', label: 'Vượt mức cho phép' } : { tone: 'good', label: 'Trong mức cho phép' }
}

// The request a breach opened, as the page shows it; href only where the server says the viewer may open it.
export function incidentOf(s: OtIncident | null): { tone: string; label: string; href?: string | null; title?: string; detail?: string } | null {
  if (!s) return null
  if (s.mo && s.pid) return { tone: 'current', label: `${T('deNghi')} đã mở`, href: s.href, title: s.tieuDe ?? s.pid }
  if (s.mo) return { tone: 'system', label: `Đang mở ${t('deNghi')}` }
  if (s.pid) return { tone: 'good', label: `${T('deNghi')} đã kết thúc`, href: s.href, title: s.tieuDe ?? s.pid }
  return { tone: 'bad', label: `Chưa mở được ${t('deNghi')}`, detail: s.loi ?? '' }
}

// The metric opened at first: a breach, else one with an open request, else none.
export function firstOpen(devices: OtDevice[]): string | null {
  const all = devices.flatMap((d) => d.chiSo.map((m) => ({ key: `${d.id}/${m.chiSo}`, m })))
  return (all.find((x) => x.m.vuot) ?? all.find((x) => x.m.suCo?.mo))?.key ?? null
}

// What is over its threshold is what the reader came for: such devices first, and such metrics first in their device.
export function breachedFirst(devices: OtDevice[]): OtDevice[] {
  const over = (d: OtDevice) => Number(d.chiSo.some((m) => m.vuot))
  return [...devices].sort((a, b) => over(b) - over(a)).map((d) => ({ ...d, chiSo: [...d.chiSo].sort((a, b) => Number(b.vuot) - Number(a.vuot)) }))
}

// The line of the readings in a w×h box, with the y of each threshold inside the drawn range. The range takes in the
// thresholds, so a breach is seen crossing its line.
export function spark(values: number[], w: number, h: number, lines: Array<number | null> = []): { d: string; ys: number[] } {
  const marks = lines.filter((v): v is number => v != null && Number.isFinite(v))
  if (!values.length) return { d: '', ys: [] }
  let lo = Math.min(...values, ...marks)
  let hi = Math.max(...values, ...marks)
  if (hi === lo) { hi += 1; lo -= 1 }
  const pad = (hi - lo) * 0.08
  lo -= pad
  hi += pad
  const r = (n: number) => Math.round(n * 10) / 10
  const y = (v: number) => r(h - ((v - lo) / (hi - lo)) * h)
  const x = (i: number) => r(values.length === 1 ? w / 2 : (i * w) / (values.length - 1))
  return { d: values.map((v, i) => `${i ? 'L' : 'M'}${x(i)},${y(v)}`).join(' '), ys: marks.map(y) }
}
