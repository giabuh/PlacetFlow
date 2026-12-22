// SPDX-License-Identifier: Apache-2.0
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { requireAdmin } from '../builder/routes.ts'
import { deploy, locate, prepare, verify, type Workspace, type Prepared, type Frozen } from './release.ts'
import { platformOf } from './generic-platform.ts'
import type { Env } from './generic.ts'
import { created, enrollmentOnly, isApp, kindOf, type AnyDraft } from './kind.ts'
import type { Scope } from './selection.ts'
import { manages } from '../workflow/ownership.ts'
import { allowRecordLink } from '../registers/link.ts'
import { studioKey } from './workspace.ts'
import { imported, portable, readDraft, type Draft } from './application.ts'
import { chat } from '../ai/agent.ts'
import { suggest } from './suggest.ts'
import { trackingRoutes } from './tracking.ts'
import { guestRoutes } from './guest-routes.ts'
import { makeVerifier } from './guest-secrets.ts'
import { shareOptions, guestForm, validId, type GuestPage, type Interest } from './guest.ts'
import { isCheck, checkName } from './parallel.ts'
import { example, pageProblem, STEP, validPayment, type TaskPage } from './manifest.ts'

const enc = encodeURIComponent
const notFound = () => new HttpError(404, 'Không tìm thấy ứng dụng hoặc bạn không có quyền mở.')
const stale = () => new HttpError(409, 'Bản nháp đã thay đổi. Mở lại bản trên máy chủ trước khi lưu hoặc xuất bản.')
const param = (req: FastifyRequest) => {
  const { id } = req.params as { id: string }
  if (!validId(id)) throw notFound()
  return id
}
const input = (req: FastifyRequest) => (req.body ?? {}) as Record<string, unknown>
const owner = (req: FastifyRequest) => {
  requireAdmin(req.user)
  return enc(req.user.id)
}

type Release<S = AnyDraft> = { source: S; definition: string; revision: number }
// The page of an enrollment step. Undefined for any other application: its steps complete like those of an ordinary workflow.
export async function releasedPage(gw: Ctx['gw'], svc: string, definition: string, step: string, roles:readonly string[] = []): Promise<TaskPage | undefined> {
  const child = definition.startsWith('pfsub-')
  let query = 'definition=eq.' + enc(definition)
  if (child) {
    const def = await gw<{deploymentId:string;id:string}>(svc,'/workflow/repository/process-definitions/'+enc(definition))
    if (!def.deploymentId || def.id !== definition) throw notFound()
    query = 'deployment=eq.'+enc(def.deploymentId)
  }
  const [found] = await gw<Release[]>(svc, '/data/studio_release?select=source,definition&' + query)
  if (found?.source && isApp(found.source)) {
    if (child) throw notFound()
    return
  }
  const row = found as Release<Draft>
  if (child && (!row?.source.payment?.child || row.definition.split(':')[0] !== definition.split(':')[0].replace('pfsub-','pfapp-')))
    throw notFound()
  const payment = row?.source?.payment
  if (!child && payment?.parallel && isCheck(step)) {
    const pair = row.source.reviewers
    // A member of both groups may only act on the first branch.
    if (!pair || !roles.includes(pair[step === 'reviewOne' ? 0 : 1]) || (step === 'reviewTwo' && roles.includes(pair[0])))
      throw new HttpError(403,'Hai nhóm cần hai người xét duyệt độc lập.')
    return {step,context:'Thông tin học viên',heading:checkName(step),action:'task.complete',button:'Gửi kết quả'}
  }
  if (!child && payment?.child) throw notFound()
  if (step === 'payment' && validPayment(payment)) return { ...payment, context: 'Thông tin thu học phí' }
  const page = row?.source?.page
  if (!page || step !== STEP || pageProblem(page)) throw new HttpError(409, pageProblem(page) || 'Không mở được trang của phiên bản này.')
  return page
}

export function studioRoutes(app: FastifyInstance, { gw, bffToken, idp, deps, aiLimit }: Ctx) {
  trackingRoutes(app, { gw, bffToken })
  guestRoutes(app, { gw, bffToken })
  const drafts = '/data/studio_app'
  const guard = (row: Workspace) => `revision=eq.${row.revision}&pending=is.null&active=${row.active === null ? 'is.null' : 'eq.' + row.active}`
  async function load(req: FastifyRequest) {
    const match = `id=eq.${param(req)}&owner=eq.${owner(req)}`
    const svc = await bffToken()
    const [row] = await gw<Workspace[]>(svc, `${drafts}?${match}&select=id,revision,active,source,pending`)
    if (!row) throw notFound()
    return { row, svc, match }
  }
  app.get('/api/admin/studio', async (req) => {
    const user = owner(req)
    const rows = await gw<{ kind: string | null }[]>(await bffToken(), `${drafts}?owner=eq.${user}&select=id,active,revision,name:source->graph->process->>name,kind:source->>kind&order=id`)
    return rows.map((row) => ({ ...row, kind: row.kind ?? 'enrollment' }))
  })
  app.get('/api/admin/studio/:id', async (req) => {
    const { id, revision, active, source } = (await load(req)).row
    return { id, revision, active, source }
  })
  app.post('/api/admin/studio/preview', async (req) => {
    requireAdmin(req.user)
    return portable(imported(input(req).manifest))
  })
  // A graph starts an application from any workflow. An enrollment manifest creates a fresh workspace: identity, role
  // bindings and the register never travel.
  app.post('/api/admin/studio', async (req) => {
    requireAdmin(req.user)
    const source = created(input(req))
    const [row] = await gw<Workspace[]>(await bffToken(), drafts + '?select=id,active,revision,source', {
      method: 'POST', body: { owner: req.user.id, source },
    })
    return row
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
  app.get('/api/admin/studio/:id/export', async (req) => {
    const { row } = await load(req)
    return kindOf(row.source).portable(row.source)
  })
  async function releaseContext(req: FastifyRequest) {
    const ctx = await load(req)
    const { row, svc } = ctx
    const body = input(req)
    if (req.method === 'POST' && (row.revision !== body.revision ||
        (body.base !== undefined || (body.scope ?? 'all') !== 'all') && body.base !== row.active)) throw stale()
    let base: AnyDraft | null = null
    if (row.active !== null) {
      const [prior] = await gw<Release[]>(svc, `/data/studio_release?select=source&app_id=eq.${row.id}&revision=eq.${row.active}`)
      if (!prior || !manages(req.user.roles, prior.source.graph.process.managers)) throw notFound()
      base = prior.source
    }
    const local = await gw<{ ma: string; ten: string }[]>(svc, '/data/vai_tro?select=ma,ten')
    const roles = local.map((role) => role.ma)
    // What a check of this source needs to know. Read again for every request, so a removed group or plugin is noticed.
    const env = async (source: AnyDraft): Promise<Env> => ({ id: row.id, roles, actor: req.user.roles,
      ...(kindOf(source).wide && await platformOf(app, { gw, bffToken, idp }, req, svc, row.id, source.graph, local)) })
    return { ...ctx, gw, base, roles, env, kind: kindOf(row.source) }
  }
  app.get('/api/admin/studio/:id/guest', async (req, reply) => {
    reply.header('Cache-Control', 'no-store')
    const { svc, row, base } = await releaseContext(req)
    enrollmentOnly(base)
    const [page] = await gw<GuestPage[]>(svc, '/data/studio_guest_page?select=id,heading,courses,mode,expires,recipient,used:used_at&app_id=eq.' + row.id + '&revision=eq.' + row.active)
    const [preset] = page ? [] : await gw<{ guest_preset: unknown }[]>(svc, drafts + '?select=guest_preset&id=eq.' + row.id + '&active=eq.' + row.active)
    if (!page && !preset) throw stale()
    return { active: row.active, page: page ?? null, preset: guestForm(preset?.guest_preset) }
  })
  app.post('/api/admin/studio/:id/guest', async (req,reply) => {
    reply.header('Cache-Control', 'no-store')
    const { svc, row, base } = await releaseContext(req)
    enrollmentOnly(row.source)
    const { previous, page, base: expected } = input(req)
    if (!base || expected !== row.active || row.pending || (previous !== null && !validId(previous))) throw stale()
    const form = guestForm(page)
    if (page !== null && !form) throw new HttpError(400, 'Nhập tiêu đề và từ 1 đến 10 khóa học khác nhau.')
    const options = shareOptions(page === null ? undefined : input(req).access)
    if (!options) throw new HttpError(400, 'Kiểm tra cách chia sẻ, người nhận và thời hạn.')
    const { secret, verifier } = await makeVerifier(options)
    const result = await gw<GuestPage | { closed: true } | null>(svc, '/data/rpc/studio_share', {
      method: 'POST', body: { p_app: row.id, p_revision: row.active, p_owner: req.user.id, p_previous: previous,
        p_mode: options.mode, p_recipient: options.recipient ?? null, p_minutes: options.minutes, p_verifier: verifier,
        p_heading: form?.heading ?? null, p_courses: form?.courses ?? null },
    })
    if (!result) throw stale()
    return { active: row.active, page: 'closed' in result ? null : result, secret }
  })
  app.get('/api/admin/studio/:id/releases', async (req) => {
    const { svc, row, kind } = await releaseContext(req)
    const rows = await gw<{ revision: number; scope: Scope; source: AnyDraft }[]>(svc,
      `/data/studio_release?app_id=eq.${row.id}&select=revision,scope,source&order=revision.desc`)
    const releases = rows.map(kind.describe)
    const pending = row.pending && { token: row.pending.token, scope: row.pending.scope }
    return { active: row.active, revision: row.revision, releases, pending }
  })
  app.post('/api/admin/studio/:id/suggest',aiLimit,async (req,reply) => {
    reply.header('Cache-Control','no-store')
    const {row,base,roles} = await releaseContext(req)
    enrollmentOnly(row.source)
    if (row.pending || row.active !== input(req).base) throw stale()
    const source = readDraft(input(req).source)
    return suggest(deps.chat ?? chat,source,base ? enrollmentOnly(base) : imported(example()),roles,req.user.roles,input(req).goal)
  })
  app.post('/api/admin/studio/:id/impact', async (req) => {
    const { row, base, env, kind } = await releaseContext(req)
    const { source, scope } = kind.select(input(req).source, base, input(req).scope)
    const report = kind.review(source, base, await env(source))
    return { ...report, active: row.active, scope, groups: kind.groups(source) }
  })

  type Context = Awaited<ReturnType<typeof releaseContext>>
  // Naming a register gives no right to it: its owner allows the application here, or already has.
  async function allowRegister(req: FastifyRequest, { svc, row }: Context, { graph }: AnyDraft) {
    if (graph.process.workspace) await allowRecordLink(gw, svc, req.user, graph.process.workspace, studioKey(row.id))
  }
  async function activate(req: FastifyRequest, ctx: Context, release: Prepared | Frozen, deployment: string, groups: string[]) {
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
    const pending = { token, scope, base: row.active, source, artifact }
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
    const { groups } = prepare(prior.source, await ctx.env(prior.source))
    await allowRegister(req, ctx, prior.source)
    return activate(req, ctx, prior, prior.deployment, groups)
  })

  app.get('/api/studio', async (req) =>
    gw(await bffToken(), '/data/rpc/studio_forms', { method: 'POST', body: { p_roles: req.user.roles } }))

  async function activeRevision(svc: string, id: string) {
    const [app] = await gw<{ active: number | null }[]>(svc, `${drafts}?select=active&id=eq.${id}`)
    if (!app?.active) throw notFound()
    return app.active
  }
  async function reception(req: FastifyRequest) {
    const id = param(req)
    const svc = await bffToken()
    const body = input(req)
    const revision = await activeRevision(svc, id)
    const [release] = await gw<Release[]>(svc, `/data/studio_release?app_id=eq.${id}&revision=eq.${revision}&select=source,definition,revision`)
    if (!release || !enrollmentOnly(release.source).graph.process.starters?.some((role) => req.user.roles.includes(role))) throw notFound()
    if (revision !== body.revision) throw new HttpError(409, 'Phiên bản đã thay đổi. Mở lại biểu mẫu trước khi ghi danh.', { code: 'intake-changed' })
    return { id, svc, body, release }
  }
  app.post('/api/studio/:id/interests', async (req, reply) => {
    reply.header('Cache-Control','no-store')
    const { id, svc, release } = await reception(req)
    const rows = await gw<Interest[]>(svc, '/data/studio_interest?select=id,name,phone,course,received&phone=not.is.null&app_id=eq.' + id + '&order=received,id&limit=50')
    if (await activeRevision(svc,id) !== release.revision) throw notFound()
    return rows
  })
  app.post('/api/studio/:id/dismiss', async (req) => {
    const { id, svc, body, release } = await reception(req)
    if (!validId(body.interest)) throw notFound()
    const ok = await gw<boolean>(svc, '/data/rpc/studio_interest_dismiss', { method: 'POST',
      body: { p_app: id, p_revision: release.revision, p_interest: body.interest } })
    if (!ok) throw new HttpError(409, 'Yêu cầu đã thay đổi. Mở lại biểu mẫu.')
    return { dismissed: true }
  })
  async function intake(req: FastifyRequest) {
    const { id, svc, body, release } = await reception(req)
    const phone = typeof body.phone === 'string' ? body.phone.replace(/[ .-]/g, '') : ''
    if (!/^\+?[0-9]{8,15}$/.test(phone)) throw new HttpError(400, 'Kiểm tra lại số điện thoại.')
    return { id, svc, body, phone, release }
  }
  app.post('/api/studio/:id/students', async (req) => {
    const { svc, id, phone, release } = await intake(req)
    const matches = await gw(svc, `/data/studio_student?select=id,name&app_id=eq.${id}&phone=eq.${enc(phone)}&order=name,id`)
    // A release can withdraw reception access while the directory lookup is in flight.
    if (await activeRevision(svc, id) !== release.revision) throw notFound()
    return matches
  })
  app.post('/api/studio/:id/enroll', async (req) => {
    const { svc, id, phone, body, release } = await intake(req)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    const fee = body.fee
    if (!validId(body.request) || (body.student != null && !validId(body.student)) || (body.student && body.create === true)
        || !name || name.length > 120 || !Number.isSafeInteger(fee) || Number(fee) < 0) throw new HttpError(400, 'Kiểm tra học viên, mã lần gửi và học phí.')
    const interest = body.interest
    if (interest !== undefined && !validId(interest)) throw notFound()
    const reserve = interest ? 'studio_interest_reserve' : 'studio_reserve'
    const result = await gw<{ state: string; id: string; student: string; run?: string; course?: string }>(svc, '/data/rpc/' + reserve, {
      method: 'POST', body: { p_app: id, p_revision: release.revision, p_actor: req.user.id, p_request: body.request,
        ...(interest && { p_interest: interest }), p_student: body.student ?? null, p_new: body.create === true, p_name: name, p_phone: phone, p_fee: fee },
    })
    if (result.state === 'repeat' && result.run) return result
    if (result.state !== 'created') throw new HttpError(409, result.state === 'repeat'
      ? 'Đã nhận yêu cầu. Cần kiểm tra lần chạy trước khi gửi lại.' : 'Kiểm tra lại phiên bản và chọn đúng học viên hoặc tạo người mới.')
    const variables = [
      { name: 'title', value: [name, result.course, result.id.slice(0, 8)].filter(Boolean).join(' · '), type: 'string' },
      { name: 'phone', value: phone, type: 'string' },
      { name: 'fee', value: fee, type: 'long' },
      { name: 'initiator', value: req.user.username, type: 'string' },
    ]
    const pi = await gw<{ id: string }>(svc, '/workflow/runtime/process-instances', {
      method: 'POST', body: { processDefinitionId: release.definition, businessKey: result.id, variables },
    })
    const [saved] = await gw<{ run: string }[]>(svc, `/data/studio_enrollment?app_id=eq.${id}&id=eq.${result.id}&run=is.null&select=run`,
      { method: 'PATCH', prefer: 'return=representation', body: { run: pi.id } })
    if (!saved) throw new HttpError(409, 'Cần kiểm tra lại lần ghi danh đã nhận.')
    return { ...result, run: pi.id }
  })
}
