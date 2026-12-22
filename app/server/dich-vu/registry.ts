// SPDX-License-Identifier: Apache-2.0
// Which deployed processes are public services, by their service code (spec section 3.1). The deployed BPMN is the
// source of truth, so this reads each latest definition's congKhai declaration. A definition id never changes its XML,
// so that read is kept for good; the list of latest definitions is refreshed every 30 seconds and after a deploy here.
import { definitionConfig } from '../workflow/bpmn.ts'
import { congKhaiOf } from '../workflow/cong-khai.ts'
import type { CongKhai } from '../workflow/cong-khai.ts'
import type { GwCall } from '../workflow/types.ts'
import { startableNow } from '../studio/generic-active.ts'

export type DichVu = { ma: string; definitionId: string; key: string; ten: string; cfg: CongKhai; config: Record<string, string> }
export type Registry = { list(): Promise<DichVu[]>; byMa(ma: string): Promise<DichVu | null>; configOf(definitionId: string): Promise<Record<string, string>>; reset(): void }
type Def = { id: string; key: string; name: string | null }

export function createRegistry({ gw, bffToken, now = Date.now, ttlMs = 30_000 }: { gw: GwCall; bffToken: () => Promise<string>; now?: () => number; ttlMs?: number }): Registry {
  const configs = new Map<string, Promise<Record<string, string>>>()
  let cached: { at: number; list: Promise<DichVu[]> } | null = null
  const configOf = (id: string): Promise<Record<string, string>> => {
    let c = configs.get(id)
    if (!c) {
      c = bffToken().then((svc) => definitionConfig(gw, svc, id))
      c.catch(() => { configs.delete(id) })          // a failed read is not remembered
      configs.set(id, c)
    }
    return c
  }
  const load = async (): Promise<DichVu[]> => {
    const svc = await bffToken()
    const latest = ((await gw(svc, '/workflow/repository/process-definitions?latest=true&suspended=false&size=1000&sort=name')) as { data: Def[] }).data
    const defs = await startableNow(gw, svc, latest)
    const rows = await Promise.all(defs.map(async (d): Promise<DichVu | null> => {
      // One definition whose read fails is left out of this load; it is not remembered (configOf drops it) and is tried again next time.
      const config = await configOf(d.id).catch(() => null)
      if (!config) return null
      const cfg = congKhaiOf(config)
      return cfg ? { ma: cfg.ma, definitionId: d.id, key: d.key, ten: d.name ?? d.key, cfg, config } : null
    }))
    return rows.filter((r): r is DichVu => r !== null)
  }
  const list = (): Promise<DichVu[]> => {
    if (!cached || now() - cached.at > ttlMs) {
      const l = load()
      const mine = { at: now(), list: l }
      l.catch(() => { if (cached === mine) cached = null })
      cached = mine
    }
    return cached.list
  }
  return { list, byMa: async (ma) => (await list()).find((d) => d.ma === ma) ?? null, configOf, reset: () => { cached = null } }
}

// Twin of vnMinutes in integrations/chat-notify.ts, copied so this module does not pull the chat client in.
const vnMinutes = (ms: number): number => Math.floor((ms + 7 * 3600_000) / 60_000) % 1440
const minutes = (hhmm: string): number => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))
export const moCua = (cfg: CongKhai, nowMs: number): boolean => { const m = vnMinutes(nowMs); return m >= minutes(cfg.gioMo) && m < minutes(cfg.gioDong) }
