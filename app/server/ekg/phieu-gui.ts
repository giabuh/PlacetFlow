// SPDX-License-Identifier: Apache-2.0
// Mức 3 "Tự đọc và ghi": a ticket the owner agreed to goes to the receive address IT set for its source, signed as the webhook
// signs (X-PlacetFlow-Signature over the exact body kept on the ticket) and retried on the chat's schedule. The department's software
// writes the change itself: 2xx means it took it (PlacetFlow reads the source again at once to check), 409 means it refused it (its
// message is kept), anything else is tried again until MAX_ATTEMPTS, then the ticket shows as gui-loi for the administrator.
import { signature } from '../integrations/webhook.ts'
import { MAX_ATTEMPTS, retryDelay } from '../integrations/chat-notify.ts'
import { maPhieu, receiveUrlOk } from './phieu.ts'
import type { BffTokenFn, EkgLog, ErrorWithDetail, GwFn } from './types.ts'

const TICK_MS = 20_000
const enc = encodeURIComponent

type DuePhieuRow = {
  id: number
  view: string
  gui_lan: number
  gui_than: string
}

type NguonGhiRow = {
  view: string
  dia_chi: string | null
  khoa_bi_mat: string | null
}

export type PhieuGuiDeps = {
  gw: GwFn
  bffToken: BffTokenFn
  fetcher?: (url: string, init?: RequestInit) => Promise<{ status: number; text: () => Promise<string> }>
  log?: EkgLog
  now?: () => number
  reread?: (view: string) => unknown
  env?: NodeJS.ProcessEnv
}

export function createPhieuGui({ gw, bffToken, fetcher = fetch, log = console, now = Date.now, reread = () => {}, env = process.env }: PhieuGuiDeps) {
  const iso = (ms: number): string => new Date(ms).toISOString()
  const move = (svc: string, p: Record<string, unknown>): Promise<unknown> => gw(svc, '/data/rpc/phieu_chuyen', { method: 'POST', body: { p } })
  const patch = (svc: string, id: number, body: Record<string, unknown>): Promise<unknown> => gw(svc, `/data/phieu_du_lieu?id=eq.${id}`, { method: 'PATCH', body })

  async function send(row: DuePhieuRow, to: NguonGhiRow | undefined): Promise<{ status: number; text: () => Promise<string> }> {
    if (!to?.dia_chi || !receiveUrlOk(to.dia_chi, env)) throw new Error('Nguồn chưa có địa chỉ nhận thay đổi hợp lệ')
    return fetcher(to.dia_chi, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-PlacetFlow-Event': 'phieu.thay-doi', 'X-PlacetFlow-Delivery': maPhieu(row.id),
        'X-PlacetFlow-Signature': signature(to.khoa_bi_mat!, row.gui_than) as string },
      body: row.gui_than,
      // A redirect is a failure: the change goes to the address IT set, nothing else.
      redirect: 'manual',
      signal: AbortSignal.timeout(5000),
    })
  }

  async function flush(): Promise<number> {
    const svc = await bffToken()
    const due = await gw(svc, `/data/phieu_du_lieu?trang_thai=eq.dang-ap-dung&muc=eq.ghi&gui_sau=lte.${enc(iso(now()))}&select=id,view,gui_lan,gui_than&order=id&limit=20`) as DuePhieuRow[]
    if (!due.length) return 0
    const views = [...new Set(due.map((r) => r.view))]
    const dich = new Map((await gw(svc, `/data/nguon_ghi?view=in.(${views.map(enc).join(',')})&select=view,dia_chi,khoa_bi_mat`) as NguonGhiRow[]).map((d) => [d.view, d]))
    for (const row of due) {
      try {
        const res = await send(row, dich.get(row.view))
        if (res.status >= 200 && res.status <= 299) {
          await move(svc, { id: row.id, den: 'da-gui', boi: 'he-thong' })
          // Already sent: a failing read again must not count as a failed send.
          await Promise.resolve().then(() => reread(row.view)).catch((err) => log.warn({ err, view: row.view }, 'phieu: source not read again'))
          continue
        }
        if (res.status === 409) {
          const text = String(await res.text().catch(() => '')).trim().slice(0, 500)
          await move(svc, { id: row.id, den: 'tu-choi', boi: 'he-thong', loi_nhan: text || 'Phần mềm của phòng từ chối thay đổi', ghi_chu: 'Phần mềm của phòng trả 409' })
          continue
        }
        throw new Error(`HTTP ${res.status}`)
      } catch (e) {
        const attempts = row.gui_lan + 1
        const gui_loi = String((e as Error).message).slice(0, 300)
        if (attempts >= MAX_ATTEMPTS) {
          await patch(svc, row.id, { gui_lan: attempts, gui_loi })
          await move(svc, { id: row.id, den: 'gui-loi', boi: 'he-thong', ghi_chu: gui_loi })
        } else {
          await patch(svc, row.id, { gui_lan: attempts, gui_loi, gui_sau: iso(now() + (retryDelay(attempts) as number) * 1000) })
        }
      }
    }
    return due.length
  }

  let busy = false
  async function tick(): Promise<void> {
    if (busy) return
    busy = true
    try { await flush() } catch (e) { log.warn({ err: (e as Error).message, detail: (e as ErrorWithDetail).detail }, 'phieu send failed') } finally { busy = false }
  }
  return { flush, tick }
}

export function startPhieuGui(deps: PhieuGuiDeps) {
  const gui = createPhieuGui(deps)
  setInterval(gui.tick, TICK_MS).unref?.()
  return gui
}
