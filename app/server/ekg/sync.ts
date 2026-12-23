// SPDX-License-Identifier: Apache-2.0
// Keeps the graph in step with its sources (spec B3): read everything, project it, send it to api.ekg_sync, which writes only
// what changed under an advisory lock, then the proposals, the data change tickets and the index follow it. One run at a
// time in this process. A full sync takes seconds at demo size, so a change runs one a few seconds later instead of patching
// the neighbourhood it touched.
import { readSources } from './sources.ts'
import { project } from './project.ts'
import { ORG_NAME } from '../org/config.ts'
import type { ShownReader } from '../workspaces/shown.ts'
import type { BffTokenFn, EkgLog, EkgSyncResult, ErrorWithDetail, GwFn, IdpFn, SourcesData } from './types.ts'

// shortcut: the whole graph in one request; above 5 MB, send the diff by source instead.
const WARN_BYTES = 5 * 1024 * 1024

export type CreateSyncOpts = {
  gw: GwFn
  bffToken: BffTokenFn
  idp?: IdpFn
  shown: ShownReader
  log: EkgLog
  read?: typeof readSources
  orgName?: string
  everyMs?: number
  debounceMs?: number
  reconcile?: ((svc: string, rows: SourcesData, readAt: string) => Promise<unknown>) | null
  verify?: ((svc: string) => Promise<unknown>) | null
  index?: ((svc: string) => Promise<unknown>) | null
  onSynced?: ((written: EkgSyncResult) => void) | null
}

export function createSync({ gw, bffToken, idp, shown, log, read = readSources, orgName = ORG_NAME, everyMs = 300_000, debounceMs = 3_000, reconcile = null, verify = null, index = null, onSynced = null }: CreateSyncOpts) {
  let running: Promise<EkgSyncResult> | null = null
  let started = false
  let timer: ReturnType<typeof setTimeout> | null = null

  async function once(): Promise<EkgSyncResult> {
    const svc = await bffToken()
    try {
      // Before the read: a decision taken while it runs is newer than this data, and reconcile leaves it alone.
      const readAt = new Date().toISOString()
      const rows = await read({ gw, svc, idp, log, shown })
      const p = { at: new Date().toISOString(), ...project({ ...rows, orgName }) }
      const bytes = Buffer.byteLength(JSON.stringify(p))
      if (bytes > WARN_BYTES) log.warn({ bytes }, 'ekg sync payload above 5 MB')
      const written = await gw(svc, '/data/rpc/ekg_sync', { method: 'POST', body: { p } }) as EkgSyncResult
      // The live screen (spec 10) hears of the graph before reconcile and index; never fails the sync.
      try { onSynced?.(written) } catch (err) { log.warn({ err }, 'ekg onSynced failed') }
      // Proposals and conflicts follow the graph just written (spec 2, C6); the next sync retries what fails here.
      if (reconcile) await reconcile(svc, rows, readAt).catch((err: ErrorWithDetail) => log.warn({ err, detail: err.detail }, 'ekg reconcile failed'))
      // Tickets whose new values the sources now hold close (Liên thông, luồng ghi); a failure here never fails the sync.
      if (verify) await verify(svc).catch((err: ErrorWithDetail) => log.warn({ err, detail: err.detail }, 'phieu verify failed'))
      // The texts of open requests for question answering (spec 9); a failure here never fails the sync.
      if (index) await index(svc).catch((err: ErrorWithDetail) => log.warn({ err, detail: err.detail }, 'ekg index failed'))
      return written
    } catch (e) {
      // The panel shows the last error next to the last sync time, so a stale graph is never silent.
      await gw(svc, '/data/rpc/ekg_sync_error', { method: 'POST', body: { p: { error: String((e as ErrorWithDetail).detail ?? (e as Error).message) } } })
        .catch((err) => log.warn({ err }, 'ekg sync error not recorded'))
      throw e
    }
  }

  async function run(): Promise<EkgSyncResult> {
    while (running) await running.catch(() => {})
    const mine = once()
    running = mine
    try { return await mine } finally { if (running === mine) running = null }
  }

  const quietly = (): Promise<unknown> => run().catch((e: ErrorWithDetail) => log.warn({ err: e, detail: e.detail }, 'ekg sync failed'))

  // After a request or a decision. Before start (tests, a buildApp without the main block) it does nothing.
  function touch(): void {
    if (!started) return
    clearTimeout(timer!)
    timer = setTimeout(quietly, debounceMs)
    timer.unref?.()
  }

  function start(): void {
    started = true
    quietly()
    setInterval(quietly, everyMs).unref()
  }

  return { run, touch, start }
}
