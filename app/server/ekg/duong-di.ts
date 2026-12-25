// SPDX-License-Identifier: Apache-2.0
// Designed vs actual paths (spec 6, C2): turns Flowable activity history rows of one process version into the step
// transitions requests really took. Pure: no IO.
import { outcomeOf } from '../workflow/progress.ts'
import type { ActivityHistoryRow, PathEdgeBase, PathStep, PathsResult } from './types.ts'

const START = 'bat-dau'
const END = 'ket-thuc'
// Tenths of an hour; under one hour a minute must not become nothing.
const rounded = (h: number): number => (h < 1 ? Math.round(h * 1000) / 1000 : Math.round(h * 10) / 10)
const time = (s: string | null | undefined): number => (s == null ? Infinity : Date.parse(s))

// cases: how each one stands. An activity does not tell whether a case without an end was taken back, stopped or is still open.
export type PathCase = { id: string; endTime?: string | null; endActivityId?: string | null; deleteReason?: string | null }
export function pathsOf({ activities, steps, designed, cases = [], now = Date.now() }: {
  activities: ActivityHistoryRow[] | null | undefined
  steps: PathStep[]
  designed: Array<[string, string]> | null | undefined
  cases?: PathCase[]
  now?: number
}): PathsResult {
  const names = new Map(steps.map((s) => [s.id, s.ten]))
  const nameOf = (id: string): string => (id === START ? 'Bắt đầu' : id === END ? 'Kết thúc' : names.get(id) ?? id)
  const byInst = new Map<string, Array<ActivityHistoryRow & { processInstanceId: string; activityId: string; i: number }>>()
  ;(activities || []).forEach((a, i) => {
    if (!a?.processInstanceId || !a.activityId) return
    if (!byInst.has(a.processInstanceId)) byInst.set(a.processInstanceId, [])
    byInst.get(a.processInstanceId)!.push({ ...a, i } as ActivityHistoryRow & { processInstanceId: string; activityId: string; i: number })
  })
  const counts = new Map<string, number>()
  const loops = new Map<string, number>()
  const hours = new Map<string, { n: number; sum: number }>()
  // What waits now is no part of an average, but it is where a process is slow.
  const waiting = new Map<string, { n: number; since: number }>()
  const caseOf = new Map(cases.map((c) => [c.id, c]))
  let soXong = 0, dangMo = 0, daRut = 0, daHuy = 0
  for (const [id, rows] of byInst) {
    rows.sort((x, y) => time(x.startTime) - time(y.startTime) || time(x.endTime) - time(y.endTime)
      || (x.activityId < y.activityId ? -1 : x.activityId > y.activityId ? 1 : 0) || x.i - y.i)
    const path = [START]
    const seen = new Map<string, number>()
    for (const a of rows) {
      if (a.activityType !== 'userTask') continue
      path.push(a.activityId)
      seen.set(a.activityId, (seen.get(a.activityId) || 0) + 1)
      const d = a.startTime && a.endTime ? (Date.parse(a.endTime) - Date.parse(a.startTime)) / 36e5 : NaN
      if (a.startTime && !a.endTime) {
        const w = waiting.get(a.activityId) || { n: 0, since: Infinity }
        waiting.set(a.activityId, { n: w.n + 1, since: Math.min(w.since, Date.parse(a.startTime)) })
      }
      if (Number.isFinite(d) && d >= 0) {
        const h = hours.get(a.activityId) || { n: 0, sum: 0 }
        h.n++; h.sum += d
        hours.set(a.activityId, h)
      }
    }
    if (rows.some((a) => a.activityType === 'endEvent')) { soXong++; path.push(END) }
    else {
      const c = caseOf.get(id)
      if (!c?.endTime) dangMo++
      else if (outcomeOf(c.endActivityId, c.deleteReason) === 'withdrawn') daRut++
      else daHuy++
    }
    for (let k = 1; k < path.length; k++) {
      const key = JSON.stringify([path[k - 1], path[k]])
      counts.set(key, (counts.get(key) || 0) + 1)
    }
    for (const [id, n] of seen) if (n >= 2) loops.set(id, (loops.get(id) || 0) + 1)
  }
  const isDesigned = new Set((designed || []).map((e) => JSON.stringify(e)))
  const pair = ([tu, den]: [string, string]): PathEdgeBase => ({ tu, den, tuTen: nameOf(tu), denTen: nameOf(den) })
  const canh = [...counts].map(([k, so]) => ({ ...pair(JSON.parse(k) as [string, string]), so, thietKe: isDesigned.has(k) }))
    .sort((a, b) => b.so - a.so || (a.tu < b.tu ? -1 : a.tu > b.tu ? 1 : 0) || (a.den < b.den ? -1 : a.den > b.den ? 1 : 0))
  const chuaDi = [...new Set((designed || []).map((e) => JSON.stringify(e)))].filter((k) => !counts.has(k)).map((k) => JSON.parse(k) as [string, string]).map(pair)
  const lapLai = [...loops].map(([buoc, soHoSo]) => ({ buoc, ten: nameOf(buoc), soHoSo }))
    .sort((a, b) => b.soHoSo - a.soHoSo || (a.buoc < b.buoc ? -1 : 1))
  const order = (id: string): number => { const i = steps.findIndex((s) => s.id === id); return i < 0 ? Infinity : i }
  const thoiGian = [...new Set([...hours.keys(), ...waiting.keys()])].map((buoc) => {
    const h = hours.get(buoc), w = waiting.get(buoc)
    return { buoc, ten: nameOf(buoc), so: h?.n ?? 0, gioTrungBinh: h ? rounded(h.sum / h.n) : null, dangCho: w?.n ?? 0, choLauNhat: w ? Math.max(0, Math.floor((now - w.since) / 36e5)) : null }
  })
    .sort((a, b) => order(a.buoc) - order(b.buoc) || (a.buoc < b.buoc ? -1 : 1))
  return { soHoSo: byInst.size, soXong, dangMo, daRut, daHuy, canh, chuaDi, lapLai, thoiGian }
}
