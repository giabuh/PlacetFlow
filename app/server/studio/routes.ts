// SPDX-License-Identifier: Apache-2.0
import { createHash } from 'node:crypto'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { requireAdmin } from '../builder/routes.ts'
import { deploy, locate, prepare, verify, type Workspace, type Prepared, type Frozen } from './release.ts'
import { enrollmentRoutes } from './enrollment/routes.ts'
import { drafts, enc, input, notFound, param, stale, validId } from './http.ts'
import type { CanvasGraph } from '../canvas/types.ts'
import { same, sameGraph, type Env, type Scope } from './generic.ts'
import { platformOf } from './generic-platform.ts'
import { created, kindOf, type AnyDraft } from './kind.ts'
import { manages } from '../workflow/ownership.ts'
import { allowRecordLink } from '../registers/link.ts'
import { openAgain } from '../workflow/intake-stop.ts'
import { publishedInUse } from './generic-active.ts'
import { studioKey } from './workspace.ts'
import { wayOf } from '../canvas/sentences.ts'
import { sentenceWords } from '../canvas/words.ts'
import type { GwCall } from '../workflow/types.ts'

const owner = (req: FastifyRequest) => {
  requireAdmin(req.user)
  return enc(req.user.id)
}

// The draft, the active release it would replace, and what the checks need to know.
export type ReleaseContext = {
  row: Workspace; svc: string; match: string; gw: Ctx['gw']; base: AnyDraft | null; roles: string[]
  env: (source: AnyDraft) => Promise<Env>; kind: ReturnType<typeof kindOf>
}

// The id of an application whose first save carries an id of the draft: sent again by the same person, it is the same one. It is worked out
// and never taken as sent, because the process key is its first 16 characters, and a chosen one could publish over another application.
function idFor(owner: string, sent: string): string {
  const h = createHash('sha256').update(owner + '\n' + sent.toLowerCase()).digest('hex')
  return [h.slice(0, 8), h.slice(8, 12), '8' + h.slice(13, 16), '89ab'[parseInt(h[16], 16) % 4] + h.slice(17, 20), h.slice(20, 32)].join('-')
}

export function studioRoutes(app: FastifyInstance, ctx: Ctx) {
  const { gw, bffToken, idp, recordName } = ctx
  const guard = (row: Workspace) => `revision=eq.${row.revision}&pending=is.null&active=${row.active === null ? 'is.null' : 'eq.' + row.active}`
  async function load(req: FastifyRequest) {
    const match = `id=eq.${param(req)}&owner=eq.${owner(req)}`
    const svc = await bffToken()
    const [row] = await gw<Workspace[]>(svc, `${drafts}?${match}&select=id,revision,active,source,pending`)
    if (!row) throw notFound()
    return { row, svc, match }
  }
  app.get('/api/admin/studio', async (req) => {
    const user = owner(req), svc = await bffToken()
    const words = await sentenceWords(gw as GwCall, svc, req.log)
    const rows = await gw<{ id: string; active: number | null; revision: number; name: string | null; kind: string | null; pages: unknown[] | null; graph?: CanvasGraph; studio_release?: { graph: CanvasGraph }[] }[]>(svc,
      `${drafts}?owner=eq.${user}&select=id,active,revision,name:source->graph->process->>name,kind:source->>kind,pages:source->graph->process->workspace->pages,graph:source->graph,studio_release(graph:source->graph)&studio_release.order=revision.desc&studio_release.limit=1&order=id`)
    // edited: the draft holds something the newest release does not. The revision number also moves on a rollback, which edits nothing.
    return rows.map(({ graph, studio_release: newest, ...row }) => ({ ...row, kind: row.kind ?? 'enrollment', pages: row.pages?.length ?? 0, way: graph && words ? wayOf(graph, words) : null,
      edited: !!graph && !!newest?.length && !sameGraph(graph, newest[0].graph) }))
  })
  app.get('/api/admin/studio/:id', async (req) => {
    const { id, revision, active, source } = (await load(req)).row
    return { id, revision, active, source }
  })
  // A graph starts an application from any workflow. An enrollment manifest creates a fresh workspace: identity, role
  // bindings and the register never travel.
  app.post('/api/admin/studio', async (req) => {
    requireAdmin(req.user)
    const { id: sent } = input(req)
    if (sent !== undefined && !validId(sent)) throw new HttpError(400, 'Mã bản nháp không hợp lệ.')
    const source = created(input(req)), svc = await bffToken(), select = 'select=id,active,revision,source'
    const id = sent === undefined ? undefined : idFor(req.user.id, sent)
    const [row] = await gw<Workspace[]>(svc, drafts + '?' + select, { method: 'POST', body: { ...(id && { id }), owner: req.user.id, source },
      ...(id && { prefer: 'return=representation,resolution=ignore-duplicates' }) })
    if (row || !id) return row
    // Its first answer was lost. What is stored may be older than what was sent, so it is answered as it is.
    const [made] = await gw<Workspace[]>(svc, `${drafts}?id=eq.${id}&owner=eq.${enc(req.user.id)}&${select}`)
    if (!made) throw notFound()
    return made
  })
  app.post('/api/admin/studio/:id/save', async (req) => {
    const { svc, match, row } = await load(req)
    if (row.revision !== input(req).revision || ('base' in input(req) && input(req).base !== row.active)) throw stale()
    const source = kindOf(row.source).read(input(req).source)
    const [next] = await gw<Workspace[]>(svc, `${drafts}?${match}&${guard(row)}&select=id,active,revision,source`, {
      method: 'PATCH', prefer: 'return=representation', body: { source, revision: row.revision + 1 },
    })
    if (!next) throw stale()
    return next
  })
  // Only what nobody ever used: once there is a release, the process is stopped instead (workflow/routes.ts).
  app.delete('/api/admin/studio/:id', async (req) => {
    const { svc, row } = await load(req)
    if (row.active !== null) throw new HttpError(409, 'Bản này đã được đưa vào sử dụng nên không xóa được. Hãy chọn Ngừng nhận hồ sơ mới.')
    if (row.pending) throw new HttpError(409, 'Lần đưa vào sử dụng gần nhất chưa hoàn tất. Mở Phiên bản để hoàn tất hoặc hủy rồi xóa.')
    if (row.revision !== Number((req.query as { revision?: string }).revision)) throw stale()
    if (!await gw<boolean>(svc, '/data/rpc/studio_drop_draft', { method: 'POST', body: { p_app: row.id, p_owner: req.user.id, p_revision: row.revision } })) throw stale()
    // A first publication that was cancelled left its version in the engine, where it would show as a process of nobody.
    try {
      const { data } = await gw<{ data: { deploymentId: string }[] }>(svc, '/workflow/repository/process-definitions?key=' + enc(studioKey(row.id)) + '&size=1000')
      for (const id of new Set(data.map((d) => d.deploymentId))) await gw(svc, '/workflow/repository/deployments/' + enc(id), { method: 'DELETE' })
    } catch (err) { req.log.warn({ err, detail: (err as { detail?: unknown }).detail, app: row.id }, 'versions of a deleted draft not removed') }
    req.log.info({ app: row.id, by: req.user.username }, 'draft deleted')
    return { ok: true }
  })
  app.get('/api/admin/studio/:id/export', async (req) => {
    const { row } = await load(req)
    return kindOf(row.source).portable(row.source)
  })
  async function releaseContext(req: FastifyRequest): Promise<ReleaseContext> {
    const draft = await load(req)
    const { row, svc } = draft
    const body = input(req)
    if (req.method === 'POST' && (row.revision !== body.revision ||
        (body.base !== undefined || (body.scope ?? 'all') !== 'all') && body.base !== row.active)) throw stale()
    let base: AnyDraft | null = null
    if (row.active !== null) {
      const [prior] = await gw<{ source: AnyDraft }[]>(svc, `/data/studio_release?select=source&app_id=eq.${row.id}&revision=eq.${row.active}`)
      if (!prior || !manages(req.user.roles, prior.source.graph.process.managers)) throw notFound()
      base = prior.source
    }
    const local = await gw<{ ma: string; ten: string }[]>(svc, '/data/vai_tro?select=ma,ten')
    const roles = local.map((role) => role.ma)
    // What a check of this source needs to know. Read again for every request, so a removed group or plugin is noticed.
    const env = async (source: AnyDraft): Promise<Env> => ({ id: row.id, roles, actor: req.user.roles,
      ...(kindOf(source).wide && await platformOf(app, { gw, bffToken, idp }, req, svc, row.id, source.graph, local)) })
    return { ...draft, gw, base, roles, env, kind: kindOf(row.source) }
  }
  app.get('/api/admin/studio/:id/releases', async (req) => {
    const { svc, row, kind } = await releaseContext(req)
    const rows = await gw<{ revision: number; scope: Scope; source: AnyDraft; published_at: string | null; published_by: string | null }[]>(svc,
      `/data/studio_release?app_id=eq.${row.id}&select=revision,scope,source,published_at,published_by&order=revision.desc`)
    // Kept releases only ever get older ones before them, so their place in the list is their number.
    const releases = rows.map(({ published_at, published_by, ...release }, i) => ({ ...kind.describe(release), published_at, published_by,
      so: rows.length - i, khac: kind.differs(rows[i + 1]?.source ?? null, release.source) }))
    const pending = row.pending && { token: row.pending.token, scope: row.pending.scope }
    return { active: row.active, revision: row.revision, releases, pending }
  })
  app.post('/api/admin/studio/:id/impact', async (req) => {
    const ctx = await releaseContext(req), { row, base, env, kind } = ctx
    // The stored draft is what gets published. A report on anything else would have the administrator confirm something else.
    if (kind.name === 'app' && !same(kind.read(input(req).source), kind.read(row.source))) throw stale()
    const { source, scope } = kind.select(input(req).source, base, input(req).scope)
    const known = await env(source), report = kind.review(source, base, known)
    const stopped = base !== null && (await publishedInUse(gw as GwCall, ctx.svc, studioKey(row.id), req.log))?.suspended === true
    return { ...report, active: row.active, scope, groups: kind.groups(source), cau: base && kind.changes(base, source, known), ...(stopped && { stopped }) }
  })

  // Naming a register gives no right to it: its owner allows the application here, or already has.
  async function allowRegister(req: FastifyRequest, { svc, row }: ReleaseContext, { graph }: AnyDraft) {
    if (graph.process.workspace) await allowRecordLink(gw, svc, req.user, graph.process.workspace, studioKey(row.id))
  }
  async function activate(req: FastifyRequest, ctx: ReleaseContext, release: Prepared | Frozen, deployment: string, groups: string[]) {
    const { svc, row } = ctx
    const definition = await verify(ctx, row.id, deployment, release.artifact)
    if ('definition' in release && definition !== release.definition) throw stale()
    const active = 'revision' in release ? release.revision : row.revision
    const ok = await gw<boolean>(svc, '/data/rpc/studio_switch', { method: 'POST', body: {
      p_app: row.id, p_owner: req.user.id, p_revision: row.revision, p_base: row.active, p_target: active,
      p_token: 'token' in release ? release.token : null, p_definition: definition, p_deployment: deployment, p_groups: groups,
    } })
    if (!ok) throw stale()
    app.dichVu.reset()
    return { active, definition, revision: 'token' in release ? row.revision : row.revision + 1 }
  }
  app.post('/api/admin/studio/:id/publish', async (req) => {
    const ctx = await releaseContext(req)
    const { svc, row, match, base, kind } = ctx
    if (row.pending || row.active === row.revision) throw stale()
    if (input(req).scope === 'auto') throw stale()
    const { source, scope } = kind.select(row.source, base, input(req).scope)
    const env = await ctx.env(source)
    const release = prepare(source, env)
    const { groups, artifact } = release
    // Before the reservation, so a refusal leaves the draft as it was.
    await allowRegister(req, ctx, source)
    const token = crypto.randomUUID()
    const pending = { token, scope, base: row.active, source, artifact, by: await recordName(req.user.username) }
    const [locked] = await gw<{ id: string }[]>(svc, `${drafts}?${match}&${guard(row)}&select=id`, {
      method: 'PATCH', prefer: 'return=representation', body: { pending },
    })
    if (!locked) throw stale()
    const deployment = await deploy(ctx, row.id, token, release, env)
    return activate(req, ctx, pending, deployment, groups)
  })
  app.post('/api/admin/studio/:id/recover', async (req) => {
    const ctx = await releaseContext(req)
    const { row } = ctx
    const pending = row.pending
    if (!pending || pending.token !== input(req).token || pending.base !== row.active) throw stale()
    const { groups, artifact } = prepare(pending.source, await ctx.env(pending.source))
    if (artifact !== pending.artifact) throw stale()
    await allowRegister(req, ctx, pending.source)
    const deployment = await locate(ctx, row.id, pending.token)
    return activate(req, ctx, pending, deployment, groups)
  })
  app.post('/api/admin/studio/:id/cancel', async (req) => {
    const { svc, row, match } = await releaseContext(req)
    if (!row.pending || row.pending.token !== input(req).token) throw stale()
    const [next] = await gw<{ revision: number }[]>(svc, `${drafts}?${match}&revision=eq.${row.revision}&pending->>token=eq.${row.pending.token}&select=revision`, {
      method: 'PATCH', prefer: 'return=representation', body: { pending: null, revision: row.revision + 1 },
    })
    if (!next) throw stale()
    return { revision: next.revision, active: row.active }
  })
  app.post('/api/admin/studio/:id/migration-preview', async (req,reply) => {
    reply.header('Cache-Control','no-store')
    const {svc,row,base,env,kind} = await releaseContext(req)
    const {target} = input(req)
    if (!base || input(req).base !== row.active || row.pending || target === row.active || !Number.isSafeInteger(target)) throw stale()
    const [prior] = await gw<Frozen[]>(svc,`/data/studio_release?app_id=eq.${row.id}&revision=eq.${target}&select=source,definition,deployment,artifact,revision`)
    if (!prior || !manages(req.user.roles,prior.source.graph.process.managers)) throw notFound()
    prepare(base,await env(base))
    const [,...children] = kind.definitions(row.id,prior.source)
    const defs = await gw<{data:{id:string;deploymentId:string}[]}>(svc,
      '/workflow/repository/process-definitions?deploymentId='+enc(prior.deployment))
    const ids = defs.data.filter(d => d.deploymentId === prior.deployment && (d.id === prior.definition ||
      children.some(key => d.id.startsWith(key+':'))))
    if (!ids.some(d => d.id === prior.definition) || ids.length !== children.length+1) throw stale()
    const tasks:string[] = []
    for (const {id} of ids) {
      const page = await gw<{total:number;data:{processDefinitionId:string;taskDefinitionKey:string}[]}>(svc,
        '/workflow/runtime/tasks?processDefinitionId='+enc(id)+'&size=1000')
      if (page.total !== page.data.length || page.data.some(t => t.processDefinitionId !== id))
        throw new HttpError(409,'Không đọc được đầy đủ danh sách việc đang mở. Chưa thể so sánh.')
      tasks.push(...page.data.map(t => t.taskDefinitionKey))
    }
    return kind.compare(prior.source,base,tasks)
  })
  app.post('/api/admin/studio/:id/rollback', async (req) => {
    const ctx = await releaseContext(req)
    const { svc, row } = ctx
    const { target, base } = input(req)
    if (base !== row.active || row.pending || target === base || !Number.isSafeInteger(target)) throw stale()
    const [prior] = await gw<Frozen[]>(svc, `/data/studio_release?app_id=eq.${row.id}&revision=eq.${target}&select=source,definition,deployment,artifact,revision`)
    if (!prior) throw notFound()
    const env = await ctx.env(prior.source)
    const { groups } = ((): ReturnType<typeof prepare> => {
      try { return prepare(prior.source, env) } catch (err) {
        if (!(err instanceof HttpError && err.status === 400)) throw err
        throw new HttpError(400, `Bản này không dùng lại được vì không còn qua được kiểm tra hiện nay: ${err.message.replace(/\.$/, '')}. Hãy sửa trong bản nháp rồi đưa bản mới vào sử dụng.`)
      }
    })()
    await allowRegister(req, ctx, prior.source)
    // It may have been stopped while it was in use. Put back in use, it takes new cases.
    await openAgain(gw, svc, prior.definition)
    return activate(req, ctx, prior, prior.deployment, groups)
  })

  enrollmentRoutes(app, { ...ctx, releaseContext })
}
