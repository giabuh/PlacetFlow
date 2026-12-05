// SPDX-License-Identifier: Apache-2.0
// The waiting-time estimate on the citizen's page (spec section 8): people ahead x mean service time of the last ten
// served at this step today / counters at work, rounded up to 5 minutes. Service time is end minus claim: a task's own
// duration would count the wait in line. Shown only once three people were served.
import type { GwCall } from '../workflow/types.ts'
import { flowableDate } from '../ekg/dates.ts'

export type Xong = { nhan: number; xong: number; nguoi: string | null }
const RECENT_MS = 15 * 60_000

export function uocTinhPhut(truoc: number, xong: readonly Xong[], dangGoi: readonly string[], nowMs: number): number | undefined {
  if (truoc < 1 || xong.length < 3) return undefined
  const mean = xong.reduce((n, x) => n + (x.xong - x.nhan), 0) / xong.length
  const quay = new Set([...dangGoi, ...xong.filter((x) => nowMs - x.xong <= RECENT_MS && x.nguoi).map((x) => x.nguoi as string)]).size || 1
  return Math.ceil((truoc * mean) / quay / 60_000 / 5) * 5
}

export type LichSu = { cua(definitionKey: string, buocId: string): Promise<Xong[]> }
type Row = { claimTime: string | null; endTime: string | null; assignee: string | null; deleteReason: string | null }

// The last ten tasks of one step completed today (Vietnam time), kept for a minute.
export function createLichSu({ gw, bffToken, now = Date.now, ttlMs = 60_000 }: { gw: GwCall; bffToken: () => Promise<string>; now?: () => number; ttlMs?: number }): LichSu {
  const kept = new Map<string, { at: number; rows: Promise<Xong[]> }>()
  const load = async (definitionKey: string, buocId: string): Promise<Xong[]> => {
    // Flowable 7.1 answers 400 to a date with fractions of a second ("…00.000Z"), which this reader would hide as no history.
    const dayStart = flowableDate(Math.floor((now() + 7 * 3_600_000) / 86_400_000) * 86_400_000 - 7 * 3_600_000)
    const q = new URLSearchParams({ processDefinitionKey: definitionKey, taskDefinitionKey: buocId, finished: 'true', taskCompletedAfter: dayStart, sort: 'endTime', order: 'desc', size: '10' })
    const res = (await gw(await bffToken(), `/workflow/history/historic-task-instances?${q}`)) as { data: Row[] }
    // A no-show or a cancellation ends the task with a delete reason: nobody was served.
    return res.data.filter((r) => !r.deleteReason && r.claimTime && r.endTime).map((r) => ({ nhan: Date.parse(r.claimTime!), xong: Date.parse(r.endTime!), nguoi: r.assignee }))
  }
  return {
    cua(definitionKey, buocId) {
      const key = `${definitionKey}:${buocId}`, hit = kept.get(key)
      if (hit && now() - hit.at <= ttlMs) return hit.rows
      const rows = load(definitionKey, buocId).catch(() => [] as Xong[])   // an estimate that cannot be read is no estimate
      kept.set(key, { at: now(), rows })
      return rows
    },
  }
}
