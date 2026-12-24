// SPDX-License-Identifier: Apache-2.0
// Spec 10 (C3): the digital twin. Every graph read runs with the user's own token, so row-level security decides what each leader
// sees; only the first live event reads the sync state with the service token.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { orDown } from './gateway-errors.ts'
import { vnToday } from './dates.ts'
import { realDate, latestDefinitions, managedKeys, guard } from './hop-den-routes.ts'
import { processName } from '../workflow/forms.ts'
import { outcomeOf } from '../workflow/progress.ts'
import { UNDONE } from '../requests/access.ts'
import { NODE_TYPES, publicProps, toJsonLd, toNgsiLd } from './ban-sao.ts'
import type {
  BanSaoEdge,
  BanSaoHomNayResponse,
  BanSaoHomNaySuKien,
  BanSaoKhungResponse,
  BanSaoNode,
  BanSaoNutResponse,
  BanSaoTimResponse,
  GwClient,
  NodeKind,
} from './types.ts'

const BAD = 'Thiếu hoặc sai thông tin'
const NOT_FOUND = 'Không tìm thấy mục này trong bản sao số'
const DOWN = 'Chưa đọc được bản sao số, hãy thử lại sau'
const FULL = 'Màn hình trực tiếp đang có quá nhiều người xem, hãy thử lại sau'
const PAGE = 5000
const MAX_NODES = 5000
const MAX_EDGES = 20000
const TIMING = { heartbeatMs: 15_000, maxMs: 900_000 }

// An optional date: a real day from 2000-01-01 to today (Vietnam), like /api/theo-ngay.
function dayOf(v: unknown): string | null {
  if (v === undefined || v === '') return null
  if (typeof v !== 'string' || !realDate(v) || v < '2000-01-01' || v > vnToday()) throw new HttpError(400, BAD)
  return v
}

// 22023 is the SQL's own "bad input"; any other failure of the platform is a 502 that says so.
const read = (gw: GwClient, token: string, fn: string, p: Record<string, unknown>): Promise<unknown> =>
  orDown(DOWN, () => gw(token, `/data/rpc/${fn}`, { method: 'POST', body: { p } }), BAD)

export function banSaoRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, live, definitionXml } = ctx
const rpc = (req: FastifyRequest, fn: string, p: Record<string, unknown>): Promise<unknown> => read(gw, req.user.token, fn, p)

app.get('/api/ban-sao/khung', async (req: FastifyRequest): Promise<BanSaoKhungResponse> => {
  guard(req)
  const ngay = dayOf((req.query as { ngay?: unknown }).ngay)
  const r = await rpc(req, 'ekg_ban_sao_khung', ngay ? { ngay } : {}) as { nodes?: unknown[]; edges?: unknown[]; limited?: boolean } | null
  return { ngay, nodes: r?.nodes ?? [], edges: r?.edges ?? [], limited: Boolean(r?.limited) }
})

app.get('/api/ban-sao/tim', async (req: FastifyRequest): Promise<BanSaoTimResponse> => {
  guard(req)
  const { loai } = req.query as { loai?: unknown; q?: unknown }
  // ekg.bo_dau folds NFC text only; a browser may send decomposed letters.
  const q = typeof (req.query as { q?: unknown }).q === 'string' ? (req.query as { q: string }).q.trim().normalize('NFC') : ''
  if (q.length < 2 || q.length > 100) throw new HttpError(400, BAD)
  if (loai !== undefined && !(typeof loai === 'string' && Object.hasOwn(NODE_TYPES, loai))) throw new HttpError(400, BAD)
  const items = await rpc(req, 'ekg_ban_sao_tim', loai ? { q, loai } : { q }) as unknown[] | null
  return { items: items ?? [] }
})

app.get('/api/ban-sao/nut', async (req: FastifyRequest): Promise<BanSaoNutResponse> => {
  guard(req)
  const { key } = req.query as { key?: unknown; ngay?: unknown }
  if (typeof key !== 'string' || key.length < 1 || key.length > 300) throw new HttpError(400, BAD)
  const ngay = dayOf((req.query as { ngay?: unknown }).ngay)
  const n = await rpc(req, 'ekg_ban_sao_nut', ngay ? { key, ngay } : { key }) as {
    key: string
    kind: NodeKind
    label: string
    props?: Record<string, unknown> | null
    source?: { kind?: string | null; ref?: string | null } | null
    tu?: string | null
    links?: unknown[] | null
    total?: number | null
  } | null
  if (!n) throw new HttpError(404, NOT_FOUND)
  const links = n.links ?? []
  const total = n.total ?? links.length
  return { node: { key: n.key, kind: n.kind, label: n.label, props: publicProps(n.kind, n.props), nguon: { kind: n.source?.kind ?? null, ref: n.source?.ref ?? null }, tu: n.tu },
    links, total, limited: total > links.length }
})

// Keyset pages of 500 up to the cap; true when rows were left behind.
async function pages<T>(req: FastifyRequest, phan: 'nut' | 'canh', ngay: string | null, cap: number): Promise<{ rows: T[]; limited: boolean }> {
  const rows: T[] = []
  let sau: unknown = null
  while (rows.length < cap) {
    const r = await rpc(req, 'ekg_ban_sao_xuat', { phan, ...(ngay && { ngay }), ...(sau !== null && { sau }), gioiHan: Math.min(PAGE, cap - rows.length) }) as { rows?: T[]; sau?: unknown } | null
    rows.push(...(r?.rows ?? []))
    sau = r?.sau ?? null
    if (sau === null || !r?.rows?.length) return { rows, limited: false }
  }
  // At the cap: one more row tells whether anything was really left behind.
  const more = await rpc(req, 'ekg_ban_sao_xuat', { phan, ...(ngay && { ngay }), sau, gioiHan: 1 }) as { rows?: T[] } | null
  return { rows, limited: Boolean(more?.rows?.length) }
}

// Per user, after authentication (as builder/suggest.ts): behind APISIX every caller shares one address, so a refused call of
// someone else must not use up a leader's exports.
app.get('/api/ban-sao/xuat', { config: { rateLimit: { max: 6, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req: FastifyRequest) => req.user.username } } }, async (req: FastifyRequest, reply: FastifyReply): Promise<string> => {
  guard(req)
  const { dang } = req.query as { dang?: unknown; ngay?: unknown }
  if (dang !== 'jsonld' && dang !== 'ngsi') throw new HttpError(400, BAD)
  const ngay = dayOf((req.query as { ngay?: unknown }).ngay)
  const nodes = await pages<BanSaoNode>(req, 'nut', ngay, MAX_NODES)
  const edges = await pages<BanSaoEdge>(req, 'canh', ngay, MAX_EDGES)
  const limited = nodes.limited || edges.limited
  if (limited) req.log.warn({ nodes: nodes.rows.length, edges: edges.rows.length }, 'digital twin export hit its cap')
  const doc = dang === 'jsonld'
    ? toJsonLd({ nodes: nodes.rows, edges: edges.rows, ngay, at: new Date().toISOString(), limited })
    : toNgsiLd({ nodes: nodes.rows, edges: edges.rows })
  reply.header('Content-Type', 'application/ld+json; charset=utf-8')
  reply.header('Content-Disposition', `attachment; filename="ban-sao-${ngay ?? vnToday()}${dang === 'ngsi' ? '.ngsi' : ''}.jsonld"`)
  return `${JSON.stringify(doc, null, 2)}\n`
})

// A process administrator hears of their own processes only (as the decision log); a leader of all: null.
const scopeOf = async (req: FastifyRequest, svc: string): Promise<Set<string> | null> => (req.user.roles.includes('ban-giam-doc') ? null
  : new Set(await managedKeys(await latestDefinitions(gw, svc), definitionXml, svc, req.user)))

// The live screen's figures: per application what runs and what ended today, today's counts and the latest events. No title and no
// person: the screen hangs on a wall.
app.get('/api/ban-sao/hom-nay', async (req: FastifyRequest): Promise<BanSaoHomNayResponse> => {
  guard(req)
  return orDown(DOWN, async () => {
    const svc = await bffToken()
    const [defs, scope] = await Promise.all([latestDefinitions(gw, svc), scopeOf(req, svc)])
    const names = new Map(defs.filter((d) => !scope || scope.has(d.key)).map((d) => [d.key, processName(d) as string]))
    const since = new Date(`${vnToday()}T00:00:00+07:00`).toISOString()
    type Case = { startTime: string; endActivityId?: string | null; deleteReason?: string | null }
    const cases = (body: Record<string, unknown>) => gw(svc, '/workflow/query/historic-process-instances', { method: 'POST', body }) as Promise<{ total?: number; data: Case[] }>
    // shortcut: at most 1000 cases per application and day are looked at.
    const perApp = await Promise.all([...names].map(async ([key, name]) => {
      const [open, ended, sent] = await Promise.all([cases({ processDefinitionKey: key, finished: false, size: 1 }),
        cases({ processDefinitionKey: key, finishedAfter: since, size: 1000 }), cases({ processDefinitionKey: key, startedAfter: since, size: 1000 })])
      return { key, name, dangChay: open.total ?? open.data.length,
        xong: ended.data.filter((c) => c.deleteReason !== UNDONE && outcomeOf(c.endActivityId, c.deleteReason) !== 'withdrawn').length,
        gui: sent.data.filter((c) => c.deleteReason !== UNDONE).map((c) => c.startTime) }
    }))
    const sealed = await gw(svc, `/data/hop_den?select=at,quy_trinh,quyet_dinh,step:noi_dung->>step&at=gte.${encodeURIComponent(since)}&order=seq.desc`) as Array<{ at: string; quy_trinh: string; quyet_dinh: string; step?: string | null }>
    const decided = sealed.filter((r) => names.has(r.quy_trinh))
    const count = (d: string): number => decided.filter((r) => r.quyet_dinh === d).length
    const suKien: BanSaoHomNaySuKien[] = [...perApp.flatMap((a) => a.gui.map((at) => ({ at, ungDung: a.name, buoc: null, ketQua: null }))),
      ...decided.map((r) => ({ at: r.at, ungDung: names.get(r.quy_trinh)!, buoc: r.step ?? null, ketQua: r.quyet_dinh }))]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 8)
    return { ungDung: perApp.map(({ gui: _, ...a }) => a), dem: { gui: perApp.reduce((n, a) => n + a.gui.length, 0), duyet: count('duyet'), tuChoi: count('tu-choi'), boSung: count('bo-sung') }, suKien }
  }) as Promise<BanSaoHomNayResponse>
})

app.get('/api/ban-sao/truc-tiep', async (req: FastifyRequest, reply: FastifyReply) => {
  guard(req)
  const { heartbeatMs, maxMs } = ctx.liveTiming as { heartbeatMs: number; maxMs: number } | undefined ?? TIMING
  const raw = reply.raw
  let write: (text: string) => void = () => {}
  let off: (() => void) | null = null
  let heartbeat: ReturnType<typeof setInterval> | null = null
  let ender: ReturnType<typeof setTimeout> | null = null
  let closed = false
  // Idempotent. Listening first, before any await: a client that leaves during the reads below must not keep a slot.
  const cleanup = (): void => {
    closed = true
    off?.()
    off = null
    clearInterval(heartbeat!)
    clearTimeout(ender!)
  }
  const end = (): void => {
    cleanup()
    try { raw.end() } catch { /* already closed */ }
  }
  req.raw.once('close', cleanup)
  raw.once('close', cleanup)
  const scope = req.user.roles.includes('ban-giam-doc') ? null : await orDown(DOWN, async () => scopeOf(req, await bffToken()))
  // The sync state is the only graph read with the service token; a failure still opens the stream (the client reloads on every connect).
  const state = await (async (): Promise<{ version?: unknown; syncedAt?: unknown } | null> => { try { return await gw(await bffToken(), '/data/rpc/ekg_state', { method: 'POST', body: {} }) as { version?: unknown; syncedAt?: unknown } | null } catch { return null } })()
  off = live.subscribe(req.user.username, (e: { loai: string; quyTrinh?: string }) => {
    if (scope && e.loai !== 'dong-bo' && !scope.has(e.quyTrinh!)) return
    write(`event: ${e.loai}\ndata: ${JSON.stringify(e)}\n\n`)
  })
  if (!off) throw new HttpError(503, FULL)
  if (closed) {
    cleanup()
    return reply.hijack()
  }
  write = (text) => {
    if (closed) return
    try { raw.write(text) } catch { cleanup() }
  }
  reply.hijack()
  try {
    raw.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' })
    raw.flushHeaders()
  } catch { cleanup(); return raw.destroy() }
  write(`event: chao\ndata: ${JSON.stringify({ version: state?.version ?? null, syncedAt: state?.syncedAt ?? null })}\n\n`)
  heartbeat = setInterval(() => write(': ping\n\n'), heartbeatMs)
  heartbeat.unref()
  const left = Number.isFinite(req.user.exp) ? req.user.exp! * 1000 - Date.now() : Infinity
  ender = setTimeout(end, Math.max(0, Math.min(maxMs, left)))
  ender.unref()
})
}
