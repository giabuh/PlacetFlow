// SPDX-License-Identifier: Apache-2.0
// IT/OT convergence: sensor readings in, the device page out. POST /ot/chi-so (outside /api: no Keycloak token, so no new client)
// takes a batch signed with OT_INGEST_SECRET the way the outgoing webhook signs (X-PlacetFlow-Signature: sha256=<hex> of the
// body) and can only insert readings; it answers 404 while the secret is empty. The page reads with the service token behind
// the twin's role guard and hears new readings on its own live hub.
import { timingSafeEqual } from 'node:crypto'
import type { FastifyBaseLogger, FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { signature } from '../integrations/webhook.ts'
import { guard } from '../ekg/hop-den-routes.ts'
import { createLive } from '../ekg/live.ts'
import type { LiveHub } from '../ekg/types.ts'
import { createSuCo } from './su-co.ts'
import type { Vuot } from './su-co.ts'

const BAD = 'Gói số liệu không hợp lệ'
const ID = /^[a-z0-9-]{1,40}$/
const MAX_READINGS = 200
// A gateway may buffer readings while the link is down; older ones are refused, and so are clocks far in the future.
const MAX_AGE_MS = 24 * 3600_000
const MAX_AHEAD_MS = 5 * 60_000
const TIMING = { heartbeatMs: 15_000, maxMs: 900_000 }

export type Reading = { thietBi: string; chiSo: string; giaTri: number; donVi: string; luc: string }

// The signed body as readings, or a 400. now is injectable for tests.
export function parseReadings(raw: string, now = Date.now()): Reading[] {
  let body: unknown
  try { body = JSON.parse(raw) } catch { throw new HttpError(400, BAD) }
  const list = (body as { chiSo?: unknown } | null)?.chiSo
  if (!Array.isArray(list) || !list.length || list.length > MAX_READINGS) throw new HttpError(400, BAD)
  return list.map((x: Record<string, unknown> | null) => {
    const at = typeof x?.luc === 'string' ? Date.parse(x.luc) : NaN
    const donVi = x?.donVi ?? ''
    if (typeof x?.thietBi !== 'string' || !ID.test(x.thietBi) || typeof x.chiSo !== 'string' || !ID.test(x.chiSo)
      || typeof x.giaTri !== 'number' || !Number.isFinite(x.giaTri) || Math.abs(x.giaTri) > 1e9
      || typeof donVi !== 'string' || donVi.length > 16 || !(at >= now - MAX_AGE_MS && at <= now + MAX_AHEAD_MS)) throw new HttpError(400, BAD)
    return { thietBi: x.thietBi, chiSo: x.chiSo, giaTri: x.giaTri, donVi, luc: new Date(at).toISOString() }
  })
}

const signed = (secret: string, raw: string, header: unknown): boolean => {
  const got = Buffer.from(String(header ?? ''))
  const want = Buffer.from(signature(secret, raw))
  return got.length === want.length && timingSafeEqual(got, want)
}

// Readings older than 7 days go (api.ot_don_dep), hourly from the main block.
export function startDonDep({ gw, bffToken, log }: Pick<Ctx, 'gw' | 'bffToken'> & { log: FastifyBaseLogger }): void {
  const run = async () => { try { await gw(await bffToken(), '/data/rpc/ot_don_dep', { method: 'POST', body: {} }) } catch (err) { log.warn({ err }, 'ot: old readings not removed') } }
  void run()
  setInterval(run, 3600_000).unref()
}

export function otRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, putFile } = ctx
const env = (): NodeJS.ProcessEnv => ctx.deps.env ?? process.env
const hub = (ctx.deps.otLive as LiveHub | undefined) ?? createLive({ kinds: ['ot'] })
const suCo = createSuCo({ gw, bffToken, putFile, start: (...a) => app.startRequest(...a), log: app.log })

// Its own JSON parser in this scope only: the signature is over the exact bytes sent. (The scope is named app so the
// route list check of test/governance.test.ts sees this door.)
app.register(async (app) => {
  app.removeContentTypeParser('application/json')
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => done(null, body))
  app.post('/ot/chi-so', { bodyLimit: 64 * 1024, config: { rateLimit: { max: 120, timeWindow: '1 minute' } } }, async (req, reply) => {
    const secret = env().OT_INGEST_SECRET ?? ''
    if (!secret) throw new HttpError(404, 'Không tìm thấy')
    const raw = typeof req.body === 'string' ? req.body : ''
    if (!signed(secret, raw, req.headers['x-placetflow-signature'])) throw new HttpError(401, 'Sai chữ ký')
    const chiSo = parseReadings(raw)
    const r = await gw<{ nhan?: number; boQua?: number; vuot?: Vuot[] }>(await bffToken(), '/data/rpc/ot_ghi', { method: 'POST', body: { p: { chiSo } } })
    if (r?.nhan) hub.publish({ loai: 'ot' })
    await suCo.handle(r?.vuot ?? [])
    return reply.code(202).send({ nhan: r?.nhan ?? 0, boQua: r?.boQua ?? 0 })
  })
})

// The request a breach opened comes with the address this viewer may open, or none (null).
type Incident = { pid?: string | null; href?: string | null }
app.get('/api/thiet-bi', async (req: FastifyRequest) => {
  guard(req)
  const r = await gw<{ coSoLieu?: boolean; thietBi?: { chiSo?: { suCo?: Incident | null }[] }[] } | null>(await bffToken(), '/data/rpc/ot_tong_quan', { method: 'POST', body: {} })
  const incidents = (r?.thietBi ?? []).flatMap((d) => (d.chiSo ?? []).flatMap((m) => m.suCo ? [m.suCo] : []))
  const links = await app.caseLinks(req.user, incidents.flatMap((s) => s.pid ? [s.pid] : []))
    .catch((err: unknown) => { req.log.warn({ err }, 'addresses of device requests unavailable'); return null })
  for (const s of incidents) s.href = (s.pid && links?.cases.get(s.pid)) || null
  return { coSoLieu: Boolean(r?.coSoLieu), thietBi: r?.thietBi ?? [] }
})

// The ban-sao stream's shape (chao first, a ping every 15 s, ends at the token's expiry); an 'ot' event says "read again".
app.get('/api/thiet-bi/truc-tiep', async (req: FastifyRequest, reply: FastifyReply) => {
  guard(req)
  const { heartbeatMs, maxMs } = ctx.liveTiming as { heartbeatMs: number; maxMs: number } | undefined ?? TIMING
  const raw = reply.raw
  let closed = false
  let heartbeat: ReturnType<typeof setInterval> | undefined
  let ender: ReturnType<typeof setTimeout> | undefined
  const write = (text: string): void => { if (!closed) try { raw.write(text) } catch { cleanup() } }
  const off = hub.subscribe(req.user.username, (e) => write(`event: ${e.loai}\ndata: ${JSON.stringify(e)}\n\n`))
  if (!off) throw new HttpError(503, 'Màn hình trực tiếp đang có quá nhiều người xem, hãy thử lại sau')
  function cleanup(): void { closed = true; off!(); clearInterval(heartbeat); clearTimeout(ender) }
  req.raw.once('close', cleanup)
  raw.once('close', cleanup)
  reply.hijack()
  try {
    raw.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    raw.flushHeaders()
  } catch { cleanup(); return raw.destroy() }
  write('event: chao\ndata: {}\n\n')
  heartbeat = setInterval(() => write(': ping\n\n'), heartbeatMs)
  heartbeat.unref()
  const left = Number.isFinite(req.user.exp) ? req.user.exp! * 1000 - Date.now() : Infinity
  ender = setTimeout(() => { cleanup(); try { raw.end() } catch { /* already closed */ } }, Math.max(0, Math.min(maxMs, left)))
  ender.unref()
})
}
