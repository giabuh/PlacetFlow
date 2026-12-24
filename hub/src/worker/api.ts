// SPDX-License-Identifier: Apache-2.0
// All routes of the hub API, a small table of [method, pattern, handler]. Spec section 6.
import type { D1PreparedStatement, D1Result } from '@cloudflare/workers-types'
import { zipSync, strToU8 } from 'fflate'
import { HubError, json, readJson, guardWrite } from './http.ts'
import { requireUser, requireMaintainer, sessionOf, isMaintainer } from './auth.ts'
import * as q from './db.ts'
import { publishWith, bundleOf } from './catalog.ts'
import { loadKey, sha256Hex } from './sign.ts'
import { TAGS, fold, matches, cmpSemver, checkTags, checkVersionRules, checkPlugin, checkPack, applicationView, layoutView } from './rules.ts'
import { runnable } from '../resources.ts'
import type { ApprovedPluginRow, CatalogGuard, EntryKind, EntryListRow, EntryRow, HubEnv, InsertEntryInput, PackFile, PackGraph, PackNeed, PublishResult, ReviewAction, SessionUser, VersionRuleInput } from './types.ts'

type RouteParams = { url: URL; id: string; kind: EntryKind; slug: string; version: string }
type RouteHandler = (req: Request, env: HubEnv, p: RouteParams) => Promise<Response> | Response
type Route = [string, RegExp, RouteHandler]
type UploadBody = { kind?: unknown; manifest?: unknown; slug?: unknown; version?: unknown; files?: unknown; tags?: unknown }

const MAX_BODY = 1.5 * 1024 * 1024
const MAX_BUNDLE = 4 * 1024 * 1024 // core limit for the offline bundle
const DAY = 24 * 3600 * 1000
const KINDS: readonly string[] = ['plugin', 'pack']
const text = (body: BodyInit | Uint8Array | null, type: string, extra: Record<string, string> = {}): Response => new Response(body as BodyInit | null, { headers: { 'content-type': type, ...extra } })
const download = (name: string): Record<string, string> => ({ 'content-disposition': `attachment; filename="${name}"` })
const notFound = (): HubError => new HubError(404, 'Không tìm thấy')
const brief = <T extends { search: string; image?: unknown; repository?: unknown; processes?: unknown }>({ search, image, repository, processes, ...e }: T): Omit<T, 'search' | 'image' | 'repository' | 'processes'> => e

// Latest approved version per (kind, slug).
function latestApproved(rows: EntryListRow[]): EntryListRow[] {
  const best = new Map<string, EntryListRow>()
  for (const r of rows) {
    const k = r.kind + '/' + r.slug
    if (!best.has(k) || cmpSemver(r.version, best.get(k)!.version) > 0) best.set(k, r)
  }
  return [...best.values()]
}

// What the packs of the hub can rely on: the plugins it has, each with whether it can run.
const pluginsOf = (live: EntryListRow[]) => new Map(latestApproved(live.filter((r) => r.kind === 'plugin')).map((r) => [r.slug, { title: r.title, ready: runnable(r) }]))

// Shared by check and upload: every rule, plus the row to store.
async function analyse(env: HubEnv, user: SessionUser, body: UploadBody | null | undefined): Promise<{ problems: string[]; warnings: string[]; title: string; entry: InsertEntryInput | null }> {
  const kind = body?.kind as EntryKind
  if (!KINDS.includes(kind)) throw new HubError(400, 'Hãy chọn tiện ích hoặc gói mẫu')
  let problems: string[] = [], warnings: string[] = [], slug: string | undefined, version: string | undefined, title = '', description = '', content: string | undefined, needs: PackNeed[] | null = null, graphs: PackGraph[] | null = null
  if (kind === 'plugin') {
    if (typeof body!.manifest !== 'string') throw new HubError(400, 'Thiếu nội dung plugin.json')
    const c = checkPlugin(body!.manifest)
    ;({ problems, warnings } = c)
    if (c.manifest) {
      ;({ id: slug, version, title } = c.manifest); description = c.manifest.description ?? ''
      if ((body!.slug !== undefined && body!.slug !== slug) || (body!.version !== undefined && body!.version !== version)) problems.push('Mã và phiên bản phải trùng với id và version trong plugin.json')
    }
    content = body!.manifest
  } else {
    const c = checkPack(body!)
    ;({ problems, warnings, title, description, needs, graphs, content } = c); slug = body!.slug as string; version = body!.version as string
  }
  if (needs?.length) {
    const known = new Set((await q.listEntries(env.DB, { status: 'approved', kind: 'plugin' })).map((r) => r.slug))
    const unknown = needs.filter((n) => !known.has(n.id)).map((n) => n.id)
    if (unknown.length) warnings.push('Kho chưa có tiện ích: ' + unknown.join(', ') + '. Người cài phải tự tìm tiện ích này.')
  }
  problems.push(...checkTags(body!.tags))
  if (!problems.length) problems.push(...checkVersionRules({ uploaderId: user.id, owner: await q.ownerOf(env.DB, kind, slug!), versions: await q.versionsOf(env.DB, kind, slug!), version } as VersionRuleInput))
  const tags: string[] = Array.isArray(body!.tags) ? body!.tags : []
  const labels = TAGS.filter((t) => tags.includes(t.id)).map((t) => t.label)
  const entry: InsertEntryInput | null = problems.length ? null : {
    id: crypto.randomUUID(), kind, slug, version, title, description, tags, needs, graphs, content, uploader_id: user.id,
    search: fold(`${title} ${description} ${slug} ${labels.join(' ')}`), sha256: await sha256Hex(content!),
  } as InsertEntryInput
  return { problems, warnings, title, entry }
}

const check = async (req: Request, env: HubEnv): Promise<Response> => {
  const user = await requireUser(req, env)
  const { problems, warnings, title } = await analyse(env, user, await readJson(req, MAX_BODY) as UploadBody | null | undefined)
  return json({ ok: !problems.length, problems, warnings, title })
}

async function upload(req: Request, env: HubEnv): Promise<Response> {
  const user = await requireUser(req, env)
  const { problems, entry } = await analyse(env, user, await readJson(req, MAX_BODY) as UploadBody | null | undefined)
  if (problems.length) return json({ message: problems[0], problems }, 400)
  // Maintainers approve what is uploaded anyway, and filling a new hub takes more than a day's share.
  if (!isMaintainer(env, user.id) && await q.uploadsSince(env.DB, user.id, new Date(Date.now() - DAY).toISOString()) >= 20) throw new HubError(429, 'Bạn đã tải lên đủ 20 lần trong 24 giờ')
  let ins: D1Result<unknown>
  try { [, ins] = await q.insertEntry(env.DB, entry!) } catch (e) {
    if (/UNIQUE/i.test((e as Error).message)) throw new HubError(400, `Phiên bản ${entry!.version} đã có`) // a concurrent duplicate upload
    throw e
  }
  if (ins.meta.changes === 0) throw new HubError(403, 'Tên này thuộc về người khác')
  return json({ id: entry!.id }, 201)
}

// shortcut: search filters approved rows in JS; move to SQL LIKE when the hub passes a few thousand entries.
async function items(req: Request, env: HubEnv, { url }: RouteParams): Promise<Response> {
  const needle = fold(url.searchParams.get('q') ?? ''), kind = url.searchParams.get('kind'), tag = url.searchParams.get('tag')
  const resource = url.searchParams.get('resource')
  const live = await q.listEntries(env.DB, { status: 'approved' }), plugins = pluginsOf(live)
  const rows = latestApproved(live)
    .filter((r) => (!kind || kind === r.kind) && (!resource || resource === r.resource) && (!tag || r.tags.includes(tag)))
    .filter((r) => matches(r.search + ' ' + fold(r.processes), needle))
  const inside = (r: EntryListRow) => (r.processes ? `Gồm ${r.processes.split(' · ').length} quy trình: ${r.processes.replaceAll(' · ', ', ')}` : '')
  const out = rows.map((r) => ({ resource: r.resource, kind: r.kind, slug: r.slug, version: r.version, title: r.title, description: (r.description || inside(r)).slice(0, 200), tags: r.tags, author: r.author ?? '',
    ready: r.kind === 'plugin' ? runnable(r) : (r.needs ?? []).every((n) => plugins.get(n.id)?.ready) }))
  return json(out.sort((a, b) => Number(b.ready) - Number(a.ready) || a.title.localeCompare(b.title, 'vi')))
}

async function itemDetail(req: Request, env: HubEnv, { kind, slug }: RouteParams): Promise<Response> {
  const all = (await q.listEntries(env.DB, { status: 'approved', kind })).filter((r) => r.slug === slug).sort((a, b) => cmpSemver(b.version, a.version))
  if (!all.length) throw notFound()
  const e = await q.getEntry(env.DB, all[0].id) as EntryRow
  const out = { resource:all[0].resource, kind, slug, author: all[0].author ?? '', version: e.version, title: e.title, description: e.description, tags: e.tags, versions: all.map((r) => ({ version: r.version, decided_at: r.decided_at })) }
  const live = await q.listEntries(env.DB, { status: 'approved' })
  if (kind === 'plugin') {
    Object.assign(out, { manifest: JSON.parse(e.content),
      usedBy: latestApproved(live.filter((r) => r.kind === 'pack' && r.needs?.some((n) => n.id === slug))).map((r) => ({ slug: r.slug, title: r.title })) })
  } else {
    const plugins = pluginsOf(live)
    const files = JSON.parse(e.content) as PackFile[]
    Object.assign(out, { files: files.map((f) => f.name), graphs: e.graphs, application: applicationView(files), layout: layoutView(files),
      needs: (e.needs ?? []).map((n) => ({ ...n, onHub: plugins.has(n.id), ready: false, ...plugins.get(n.id) })) })
  }
  return json(out)
}

async function packDownload(req: Request, env: HubEnv, { slug, version }: RouteParams): Promise<Response> {
  const e = await q.entryByVersion(env.DB, 'pack', slug, version)
  if (e?.status === 'revoked') throw new HubError(410, `Gói đã bị thu hồi: ${e.reason}`)
  if (e?.status !== 'approved') throw notFound()
  const zip = zipSync(Object.fromEntries((JSON.parse(e.content) as PackFile[]).map((f) => [f.name, strToU8(f.content)])))
  return text(zip, 'application/zip', download(`${slug}-${version}.zip`))
}

async function indexJson(req: Request, env: HubEnv): Promise<Response> {
  const c = await q.readCatalog(env.DB)
  if (!c) throw notFound()
  const etag = `"${await sha256Hex(c.index_text)}"`
  const h = { 'cache-control': 'no-cache', etag }
  if (req.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: h })
  return text(c.index_text, 'application/json; charset=utf-8', h)
}

async function manifest(req: Request, env: HubEnv, { id, version }: RouteParams): Promise<Response> {
  const e = await q.entryByVersion(env.DB, 'plugin', id, version)
  if (!e || !['approved', 'revoked'].includes(e.status)) throw notFound()
  return text(e.content, 'application/json; charset=utf-8')
}

async function bundle(req: Request, env: HubEnv): Promise<Response> {
  const b = await bundleOf(env.DB)
  if (!b) throw notFound()
  const body = JSON.stringify(b)
  if (new TextEncoder().encode(body).length > MAX_BUNDLE) throw new HubError(500, 'Gói ngoại tuyến vượt quá 4 MB')
  return text(body, 'application/json; charset=utf-8', download('placetflow-hub-bundle.json'))
}

async function trust(req: Request, env: HubEnv, { url }: RouteParams): Promise<Response> {
  const k = await loadKey(env.HUB_SIGNING_KEY)
  return json({ url: url.origin + '/catalog/index.json', keyId: k.keyId, publicKey: k.publicKey, name: env.HUB_NAME })
}

async function me(req: Request, env: HubEnv): Promise<Response> {
  const s = await sessionOf(req, env)
  return json({ user: s && { id: s.id, login: s.login, maintainer: isMaintainer(env, s.id) } })
}

async function deleteMyEntry(req: Request, env: HubEnv, { id }: RouteParams): Promise<Response> {
  guardWrite(req)
  const user = await requireUser(req, env)
  const e = await q.getEntry(env.DB, id)
  if (!e) throw notFound()
  if (e.uploader_id !== user.id) throw new HubError(403, 'Bạn chỉ có thể xóa mục do mình đăng')
  if (!['pending', 'rejected'].includes(e.status)) throw new HubError(409, 'Mục đã được duyệt hoặc thu hồi không thể tự xóa')
  const [del] = await q.deleteOwnEntry(env.DB, { id, uploaderId: user.id, kind: e.kind, slug: e.slug, at: new Date().toISOString() })
  if (del.meta.changes === 0) throw new HubError(409, 'Mục đã được xử lý, không thể xóa')
  return json({ ok: true })
}

async function review(req: Request, env: HubEnv): Promise<Response> {
  await requireMaintainer(req, env)
  return json({ pending: (await q.listEntries(env.DB, { status: 'pending' })).map(brief), decided: (await q.latestDecided(env.DB, 50)).map(brief) })
}

async function reviewOne(req: Request, env: HubEnv, { id }: RouteParams): Promise<Response> {
  await requireMaintainer(req, env)
  const e = await q.getEntry(env.DB, id)
  if (!e) throw notFound()
  const c = e.kind === 'plugin' ? checkPlugin(e.content) : checkPack({ slug: e.slug, version: e.version, files: JSON.parse(e.content) })
  return json({ ...brief(e), problems: c.problems, warnings: c.warnings })
}

// Moves a pending (approve, reject) or approved (revoke) entry. Plugins commit with the re-signed catalog in one batch.
async function decide(req: Request, env: HubEnv, { id }: RouteParams, action: ReviewAction): Promise<Response> {
  guardWrite(req)
  const actor = await requireMaintainer(req, env)
  const e = await q.getEntry(env.DB, id)
  if (!e) throw notFound()
  const status = { approve: 'approved', reject: 'rejected', revoke: 'revoked' }[action] as 'approved' | 'rejected' | 'revoked'
  const busy = new HubError(409, 'Mục đã được xử lý')
  if (e.status !== (action === 'revoke' ? 'approved' : 'pending')) throw busy
  let reason: string | null = null
  if (action !== 'approve') {
    reason = String((await readJson(req, 4096) as { reason?: unknown } | null)?.reason ?? '').trim()
    if (reason.length < 5 || reason.length > 500) throw new HubError(400, 'Lý do cần từ 5 đến 500 ký tự')
  }
  const at = new Date().toISOString()
  const stmts = q.decideStatements(env.DB, { id, status, reason, actorId: actor.id, at, action })
  if (e.kind === 'pack' || action === 'reject') {
    if ((await env.DB.batch(stmts))[0].meta.changes === 0) throw busy
  } else {
    const { changed } = await publish(env, stmts, [{ slug: e.slug, version: e.version, content: e.content, sha256: e.sha256, decided_at: at, status, reason } as ApprovedPluginRow], { id, status, at })
    if (!changed) throw busy // lost a race: the guarded catalog write published nothing
  }
  return json({ ok: true })
}

async function publish(env: HubEnv, stmts: D1PreparedStatement[], rows: ApprovedPluginRow[], guard?: CatalogGuard | null): Promise<PublishResult> {
  try { return await publishWith(env.DB, env, stmts, rows, guard) } catch (e) {
    console.error((e as Error).message)
    throw new HubError(500, (e as { committed?: boolean }).committed ? (e as Error).message : `Không ký được danh mục: ${(e as Error).message}`)
  }
}

async function resign(req: Request, env: HubEnv): Promise<Response> {
  guardWrite(req)
  const actor = await requireMaintainer(req, env)
  await publish(env, [q.resignStatement(env.DB, actor.id, new Date().toISOString())], [])
  return json({ ok: true })
}

const post = (fn: RouteHandler): RouteHandler => async (req, env, p) => { guardWrite(req); return fn(req, env, p) }
const ROUTES: Route[] = [
  ['GET', /^\/catalog\/index\.json$/, indexJson],
  ['GET', /^\/catalog\/index\.json\.sig$/, async (req, env) => { const c = await q.readCatalog(env.DB); if (!c) throw notFound(); return text(c.sig + '\n', 'text/plain; charset=utf-8') }],
  ['GET', /^\/catalog\/plugins\/(?<id>[^/]+)\/(?<version>[^/]+)\/plugin\.json$/, manifest],
  ['GET', /^\/catalog\/bundle\.json$/, bundle],
  ['GET', /^\/api\/trust$/, trust],
  ['GET', /^\/api\/tags$/, () => json(TAGS)],
  ['GET', /^\/api\/items$/, items],
  ['GET', /^\/api\/items\/(?<kind>plugin|pack)\/(?<slug>[^/]+)$/, itemDetail],
  ['GET', /^\/api\/packs\/(?<slug>[^/]+)\/(?<version>[^/]+)\/download$/, packDownload],
  ['GET', /^\/api\/me$/, me],
  ['GET', /^\/api\/me\/entries$/, async (req, env) => json((await q.listEntries(env.DB, { uploaderId: (await requireUser(req, env)).id })).map(brief))],
  ['DELETE', /^\/api\/me\/entries\/(?<id>[^/]+)$/, deleteMyEntry],
  ['POST', /^\/api\/upload\/check$/, post(check)],
  ['POST', /^\/api\/upload$/, post(upload)],
  ['GET', /^\/api\/review$/, review],
  ['GET', /^\/api\/review\/(?<id>[^/]+)$/, reviewOne],
  ['POST', /^\/api\/review\/resign$/, resign],
  ...(['approve', 'reject', 'revoke'] as const).map((a): Route => ['POST', new RegExp(`^/api/review/(?<id>[^/]+)/${a}$`), (req, env, p) => decide(req, env, p, a)]),
]

export async function apiRoutes(req: Request, env: HubEnv): Promise<Response | null> {
  const url = new URL(req.url)
  for (const [method, re, handler] of ROUTES) {
    const m = req.method === method && re.exec(url.pathname)
    if (m) return handler(req, env, { ...m.groups, url } as RouteParams)
  }
  return null
}
