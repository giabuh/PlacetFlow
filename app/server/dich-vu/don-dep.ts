// SPDX-License-Identifier: Apache-2.0
// The nightly job of public services (spec section 9), on a tick like the chat bulletin. Once a day after midnight in
// Vietnam: numbers of earlier days that are still open are closed (nothing carries to the next day), and ended cases of
// processes with a retention period are deleted once the period has passed.
import { luuTruOf } from '../workflow/cong-khai.ts'
import { flowableDate, vnDate } from '../ekg/dates.ts'
import type { Registry } from './registry.ts'
import type { SoThuTu } from './so-thu-tu.ts'
import { upstreamStatusOf } from '../requests/access.ts'
import type { GwCall } from '../workflow/types.ts'

const TICK_MS = 10 * 60_000
const DAY_MS = 86_400_000
type Log = { error(o: unknown, msg?: string): void; info(o: unknown, msg?: string): void }
type Deps = { gw: GwCall; bffToken: () => Promise<string>; soThuTu: Pick<SoThuTu, 'dangMoTruoc' | 'dong'>; registry: Pick<Registry, 'configOf'>; log: Log; now?: () => number }
const enc = encodeURIComponent

export function createDonDep({ gw, bffToken, soThuTu, registry, log, now = Date.now }: Deps): { tick(): Promise<void> } {
  let doneDay = ''
  // Each item on its own: one case that cannot be closed tonight is tried again tomorrow and never blocks the others.
  const each = async <T>(items: T[], what: string, fn: (x: T) => Promise<void>): Promise<void> => {
    for (const x of items) { try { await fn(x) } catch (err) { log.error({ err, what }, 'public-service clean-up step failed') } }
  }

  async function hetGio(svc: string, today: string): Promise<void> {
    await each(await soThuTu.dangMoTruoc(today), 'het-gio', async (row) => {
      if (!row.process_instance_id) { await soThuTu.dong(row.id, 'het-gio'); return }
      const url = `/workflow/runtime/process-instances/${enc(row.process_instance_id)}`
      const song = await gw(svc, url).then(() => true, (e: unknown) => { if (upstreamStatusOf(e) === 404) return false; throw e })
      // A case that ended while nobody was looking at its page was served, not expired.
      if (!song) { await soThuTu.dong(row.id, 'xong'); return }
      await gw(svc, `${url}?deleteReason=het-gio`, { method: 'DELETE' })
      await soThuTu.dong(row.id, 'het-gio')
    })
  }

  async function luuTru(svc: string): Promise<void> {
    const defs = ((await gw(svc, '/workflow/repository/process-definitions?size=1000')) as { data: { id: string; key: string }[] }).data
    await each(defs, 'luu-tru', async (d) => {
      // Each version keeps its own period (spec R16): a version without luuTru is never touched, whatever a later one says.
      const days = luuTruOf(await registry.configOf(d.id))
      if (days === null) return
      const cutoff = now() - days * DAY_MS
      const q = new URLSearchParams({ processDefinitionId: d.id, finished: 'true', finishedBefore: flowableDate(cutoff), size: '200' })
      // shortcut: 200 cases per process per night; a backlog larger than that drains over the following nights.
      const ended = ((await gw(svc, `/workflow/history/historic-process-instances?${q}`)) as { data: { id: string; endTime?: string | null }[] }).data
        // Defence in depth: a filter Flowable ignored must never widen an irreversible delete.
        .filter((h) => h.endTime && Date.parse(h.endTime) < cutoff)
      await each(ended, `luu-tru:${d.id}`, async (h) => {
        // SQL first: if the Flowable delete then fails, the case stays in Flowable history and the whole case is tried again tomorrow.
        await gw(svc, '/data/rpc/xoa_luu_tru', { method: 'POST', body: { p: { process_instance_id: h.id } } })
        await gw(svc, `/workflow/history/historic-process-instances/${enc(h.id)}`, { method: 'DELETE' })
      })
    })
  }

  return {
    async tick() {
      const today = vnDate(now())
      if (doneDay === today) return
      doneDay = today
      try {
        const svc = await bffToken()
        await hetGio(svc, today)
        await luuTru(svc)
      } catch (err) {
        doneDay = ''                                   // nothing ran: try again on the next tick
        log.error({ err }, 'public-service clean-up failed')
      }
    },
  }
}

export function startDonDep(deps: Deps): { tick(): Promise<void> } {
  const job = createDonDep(deps)
  setInterval(() => { void job.tick() }, TICK_MS).unref?.()
  return job
}
