// SPDX-License-Identifier: Apache-2.0
// Spec 10 (C3): the digital twin. Every graph read runs with the user's own token, so row-level security decides what each leader
// sees; only the first live event reads the sync state with the service token.
import { HttpError } from '../errors.js'
import { vnToday } from './dates.js'
import { realDate, latestDefinitions, managedKeys } from './hop-den-routes.js'
import { NODE_TYPES, publicProps, toJsonLd, toNgsiLd } from './ban-sao.js'

const ROLES = ['ban-giam-doc', 'quan-tri-quy-trinh']
const FORBIDDEN = 'Chỉ ban giám đốc và quản trị quy trình được dùng chức năng này'
const BAD = 'Thiếu hoặc sai thông tin'
const NOT_FOUND = 'Không tìm thấy mục này trong bản sao số'
const DOWN = 'Chưa đọc được bản sao số, hãy thử lại sau'
const FULL = 'Màn hình trực tiếp đang có quá nhiều người xem, hãy thử lại sau'
const PAGE = 5000
const MAX_NODES = 5000
const MAX_EDGES = 20000
const TIMING = { heartbeatMs: 15_000, maxMs: 900_000 }

function guard(req) {
  if (!ROLES.some((r) => req.user.roles.includes(r))) throw new HttpError(403, FORBIDDEN)
}

// An optional date: a real day from 2000-01-01 to today (Vietnam), like /api/theo-ngay.
function dayOf(v) {
  if (v === undefined || v === '') return null
  if (typeof v !== 'string' || !realDate(v) || v < '2000-01-01' || v > vnToday()) throw new HttpError(400, BAD)
  return v
}

// 22023 is the SQL's own "bad input"; any other failure of the platform is a 502 that says so.
async function read(gw, token, fn, p) {
  try {
    return await gw(token, `/data/rpc/${fn}`, { method: 'POST', body: { p } })
  } catch (e) {
    if (/"code":\s*"22023"/.test(String(e.detail ?? ''))) throw new HttpError(400, BAD)
    throw Object.assign(new HttpError(502, DOWN), { detail: e.detail ?? e.message })
  }
}

export function banSaoRoutes(app, ctx) {
const { gw, bffToken, live, definitionXml } = ctx
const rpc = (req, fn, p) => read(gw, req.user.token, fn, p)

app.get('/api/ban-sao/khung', async (req) => {
  guard(req)
  const ngay = dayOf(req.query.ngay)
  const r = await rpc(req, 'ekg_ban_sao_khung', ngay ? { ngay } : {})
  return { ngay, nodes: r?.nodes ?? [], edges: r?.edges ?? [], limited: Boolean(r?.limited) }
})

app.get('/api/ban-sao/tim', async (req) => {
  guard(req)
  const { loai } = req.query
  // ekg.bo_dau folds NFC text only; a browser may send decomposed letters.
  const q = typeof req.query.q === 'string' ? req.query.q.trim().normalize('NFC') : ''
  if (q.length < 2 || q.length > 100) throw new HttpError(400, BAD)
  if (loai !== undefined && !(typeof loai === 'string' && Object.hasOwn(NODE_TYPES, loai))) throw new HttpError(400, BAD)
  const items = await rpc(req, 'ekg_ban_sao_tim', loai ? { q, loai } : { q })
  return { items: items ?? [] }
})

app.get('/api/ban-sao/nut', async (req) => {
  guard(req)
  const { key } = req.query
  if (typeof key !== 'string' || key.length < 1 || key.length > 300) throw new HttpError(400, BAD)
  const ngay = dayOf(req.query.ngay)
  const n = await rpc(req, 'ekg_ban_sao_nut', ngay ? { key, ngay } : { key })
  if (!n) throw new HttpError(404, NOT_FOUND)
  const links = n.links ?? []
  const total = n.total ?? links.length
  return { node: { key: n.key, kind: n.kind, label: n.label, props: publicProps(n.kind, n.props), nguon: { kind: n.source?.kind ?? null, ref: n.source?.ref ?? null }, tu: n.tu },
    links, total, limited: total > links.length }
})

// Keyset pages of 500 up to the cap; true when rows were left behind.
async function pages(req, phan, ngay, cap) {
  const rows = []
  let sau = null
  while (rows.length < cap) {
    const r = await rpc(req, 'ekg_ban_sao_xuat', { phan, ...(ngay && { ngay }), ...(sau !== null && { sau }), gioiHan: Math.min(PAGE, cap - rows.length) })
    rows.push(...(r?.rows ?? []))
    sau = r?.sau ?? null
    if (sau === null || !r?.rows?.length) return { rows, limited: false }
  }
  // At the cap: one more row tells whether anything was really left behind.
  const more = await rpc(req, 'ekg_ban_sao_xuat', { phan, ...(ngay && { ngay }), sau, gioiHan: 1 })
  return { rows, limited: Boolean(more?.rows?.length) }
}

// Per user, after authentication (as builder/suggest.js): behind APISIX every caller shares one address, so a refused call of
// someone else must not use up a leader's exports.
app.get('/api/ban-sao/xuat', { config: { rateLimit: { max: 6, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req) => req.user.username } } }, async (req, reply) => {
  guard(req)
  const { dang } = req.query
  if (dang !== 'jsonld' && dang !== 'ngsi') throw new HttpError(400, BAD)
  const ngay = dayOf(req.query.ngay)
  const nodes = await pages(req, 'nut', ngay, MAX_NODES)
  const edges = await pages(req, 'canh', ngay, MAX_EDGES)
  const limited = nodes.limited || edges.limited
  if (limited) req.log.warn({ nodes: nodes.rows.length, edges: edges.rows.length }, 'digital twin export hit its cap')
  const doc = dang === 'jsonld'
    ? toJsonLd({ nodes: nodes.rows, edges: edges.rows, ngay, at: new Date().toISOString(), limited })
    : toNgsiLd({ nodes: nodes.rows, edges: edges.rows })
  reply.header('Content-Type', 'application/ld+json; charset=utf-8')
  reply.header('Content-Disposition', `attachment; filename="ban-sao-${ngay ?? vnToday()}${dang === 'ngsi' ? '.ngsi' : ''}.jsonld"`)
  return JSON.stringify(doc)
})

app.get('/api/ban-sao/truc-tiep', async (req, reply) => {
  guard(req)
  const { heartbeatMs, maxMs } = ctx.liveTiming ?? TIMING
  const raw = reply.raw
  let write = () => {}
  let off = null
  let heartbeat = null
  let ender = null
  let closed = false
  // Idempotent. Listening first, before any await: a client that leaves during the reads below must not keep a slot.
  const cleanup = () => {
    closed = true
    off?.()
    off = null
    clearInterval(heartbeat)
    clearTimeout(ender)
  }
  const end = () => {
    cleanup()
    try { raw.end() } catch { /* already closed */ }
  }
  req.raw.once('close', cleanup)
  raw.once('close', cleanup)
  // A process administrator hears of their own processes only (as the black box page); a leader hears of all.
  let scope = null
  if (!req.user.roles.includes('ban-giam-doc')) {
    const svc = await bffToken()
    try {
      scope = new Set(await managedKeys(await latestDefinitions(gw, svc), definitionXml, svc, req.user))
    } catch (e) {
      throw Object.assign(new HttpError(502, DOWN), { detail: e.detail ?? e.message })
    }
  }
  // The sync state is the only graph read with the service token; a failure still opens the stream (the client reloads on every connect).
  const state = await (async () => { try { return await gw(await bffToken(), '/data/rpc/ekg_state', { method: 'POST', body: {} }) } catch { return null } })()
  off = live.subscribe(req.user.username, (e) => {
    if (scope && e.loai !== 'dong-bo' && !scope.has(e.quyTrinh)) return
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
  const left = Number.isFinite(req.user.exp) ? req.user.exp * 1000 - Date.now() : Infinity
  ender = setTimeout(end, Math.max(0, Math.min(maxMs, left)))
  ender.unref()
})
}
