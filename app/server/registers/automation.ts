// SPDX-License-Identifier: Apache-2.0
import type { FastifyInstance } from 'fastify'
import type { Ctx } from '../index.ts'
import type { AuthPlugin, AuthUser } from '../infra/platform.ts'
import { HttpError } from '../errors.ts'
import { columns, LEADS } from './inspection-list.ts'
import { access, cell, fail, type Book } from './model.ts'
import { asReader, staffList } from './service.ts'

export type Rule = {
  due: number
  before?: number // days before that day; none: on the day
  team: number
  api: string | null
  webhook: string | null
  plugin: { id: string; version: string } | null
  data: boolean
  workflow: boolean
  schedule: { zone: string; time: string } | null
}
type Origin = 'recovery' | 'manual' | 'api' | 'webhook' | 'plugin' | 'data' | 'workflow' | 'schedule'
// A row that waits for a group of the person who asks. label: what the row says in words, when it does.
export type Notice = { book: string; name: string; item: string; code: string; label: string | null; due: string; recipient: string }
type Binding = { book: string; version: number; config: Rule | null }
type Context = Pick<Ctx, 'gw' | 'bffToken'>
type Result = { created: number; due: number; unmatched: number; duplicate: boolean }
const denied = () => new HttpError(403, 'Kết nối này không được phép chạy kiểm tra.')
const stale = () => new HttpError(409, 'Cấu hình hoặc dữ liệu đã thay đổi. Tải lại sổ trước khi chạy.')
const identifier = (v: unknown): v is string => typeof v === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/.test(v)
const exact = (v: unknown, keys: string): v is Record<string,unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(',') === keys

export function rule(book: Book, value: unknown): Rule {
  const keys = 'api,data,due,plugin,schedule,team,webhook,workflow'
  if (!exact(value,keys) && !exact(value,keys.replace(',data',',before,data'))) return fail('Kiểm tra cấu hình tự động.')
  const { before = 0, due, team, api, webhook, plugin, data, workflow, schedule } = value
  if (typeof due !== 'number' || typeof team !== 'number' || typeof data !== 'boolean' || typeof workflow !== 'boolean')
    return fail('Kiểm tra cấu hình tự động.')
  if (!LEADS.includes(before as number)) return fail('Chọn nhắc đúng ngày, hoặc trước 7, 14 hay 30 ngày.')
  columns(book.fields,{due,team})
  if ((api !== null && !identifier(api)) || (webhook !== null && !identifier(webhook)) ||
      (plugin !== null && (!exact(plugin,'id,version') || !identifier(plugin.id) || !identifier(plugin.version))))
    return fail('Kiểm tra mã kết nối và phiên bản tiện ích.')
  if (schedule !== null) {
    if (!exact(schedule,'time,zone') || typeof schedule.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.time) ||
        typeof schedule.zone !== 'string' || !/^(UTC|[A-Za-z_]+(\/[a-zA-Z_0-9+-]+)+)$/.test(schedule.zone))
      return fail('Chọn giờ và múi giờ hợp lệ.')
    try { new Intl.DateTimeFormat('en',{timeZone:schedule.zone}) } catch { return fail('Múi giờ không hợp lệ.') }
  }
  return value as Rule
}

export function inspectionInput(value: unknown) {
  if (!exact(value,'day,occurrence') || !identifier(value.occurrence) || typeof value.day !== 'string')
    return fail('Cần ngày kiểm tra và mã lần chạy.')
  const day = cell({ name:'Ngày kiểm tra', type:'date', required:true },value.day)
  if (day !== value.day) return fail('Ngày kiểm tra không hợp lệ.')
  return { day, occurrence:value.occurrence }
}

// An external request cannot select an internal origin, principal, field mapping or output channel.
export function principal(book: Book, config: Rule, origin: string, user?: AuthUser, plugin?: AuthPlugin) {
  if (origin === 'plugin') {
    if (!plugin?.pluginId || plugin.clientId !== 'plugin-' + plugin.pluginId || plugin.pluginId !== config.plugin?.id) throw denied()
    return plugin.clientId
  }
  if (!user?.id || !access(book,user)?.edit) throw denied()
  if (origin === 'manual') return user.id
  if ((origin === 'api' || origin === 'webhook') && config[origin] && config[origin] === user.azp) return user.id
  throw denied()
}

type Event = { item?:string; book: string; version: number; origin: Origin; actor: string; occurrence: string; day: string }
async function execute(ctx: Context, event: Event, revision: number | null) {
  const result = await ctx.gw<Result | null>(await ctx.bffToken(), '/data/rpc/register_execute', {
    method:'POST', body:{ p_event:event, p_revision:revision },
  })
  if (!result) throw stale()
  return result
}

// The queue supplies both the recorded actor and the original occurrence. SQL rechecks the event under lock.
export async function drainInspections(ctx: Context) {
  const events = await ctx.gw<Event[]>(await ctx.bffToken(),'/data/rpc/register_pending',{ method:'POST',body:{} })
  const results = []
  for (const e of events) {
    if (!['schedule','data','workflow'].includes(e.origin) || !e.actor) throw denied()
    try { results.push(await execute(ctx, { ...e, ...inspectionInput({ day:e.day,occurrence:e.occurrence }) },null)) }
    catch (err) { if (!(err instanceof HttpError && err.status === 409)) throw err }
  }
  return results
}

// What waits for this person in the registers: the home page, the inbox, the menu and the overview count these same rows.
export const noticesFor = (gw: Context['gw'], svc: string, user: Pick<AuthUser, 'id' | 'roles' | 'username'>): Promise<Notice[]> => gw<Notice[]>(svc, '/data/rpc/register_notices', { method: 'POST', body: { p_roles: user.roles, p_user: user.id, p_login: user.username } })

export function automationRoutes(app: FastifyInstance, ctx: Context) {
  const reader = (svc:string,book:Book,user:AuthUser) => asReader(user,[book],staffList(ctx.gw,svc))
  async function load(id: string) {
    if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id)) throw denied()
    const svc = await ctx.bffToken()
    const [book] = await ctx.gw<Book[]>(svc, '/data/register_book?id=eq.' + id)
    if (!book) throw denied()
    const [binding] = await ctx.gw<Binding[]>(svc, '/data/register_rule?book=eq.' + id)
    return { book, binding, svc }
  }
  app.get('/api/registers/notices', async (req): Promise<Notice[]> => noticesFor(ctx.gw, await ctx.bffToken(), req.user))
  const key = (params:unknown) => (params as {id:string; origin:string})
  app.get('/api/registers/:id/inspection', async req => {
    const {book,binding,svc} = await load(key(req.params).id)
    if (!access(book,await reader(svc,book,req.user))?.manage) throw denied()
    const history = await ctx.gw(svc,'/data/rpc/register_history',{method:'POST',body:{p_book:book.id,p_owner:req.user.id}})
    const exceptions = await ctx.gw(svc,'/data/rpc/register_exceptions',{method:'POST',body:{p_book:book.id,p_owner:req.user.id}})
    return { exceptions, history, version:binding?.version ?? 0, config:binding?.config ?? null }
  })
  app.post('/api/registers/:id/inspection', async req => {
    const {book,svc} = await load(key(req.params).id)
    if (!access(book,await reader(svc,book,req.user))?.manage) throw denied()
    if (!exact(req.body,'config,version') || !Number.isSafeInteger(req.body.version)) throw stale()
    const config = req.body.config === null ? null : rule(book,req.body.config)
    const version = await ctx.gw<number | null>(svc,'/data/rpc/register_configure',{method:'POST',
      body:{ p_book:book.id,p_actor:req.user.id,p_version:req.body.version,p_config:config }})
    if (!version) throw stale()
    return { version, config }
  })
  app.post('/api/registers/:id/inspection/resolve', async req => {
    const {book,binding,svc} = await load(key(req.params).id)
    if (!access(book,await reader(svc,book,req.user))?.manage) throw denied()
    if (!binding?.config || !exact(req.body,'action,day,item,revision,version') ||
        req.body.version !== binding.version || req.body.revision !== book.revision) throw stale()
    const {item,action} = req.body
    if (typeof item !== 'string' || !/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(item) ||
        (action !== 'retry' && action !== 'skip')) return fail('Chọn lại dòng cần xử lý.')
    const input = inspectionInput({day:req.body.day,occurrence:item+':'+book.revision+':'+String(req.body.day)})
    if (action === 'retry') return execute(ctx,{...input,origin:'recovery',actor:req.user.id,
      book:book.id,version:binding.version,item},book.revision)
    const ok = await ctx.gw(svc,'/data/rpc/register_skip',{method:'POST',body:{
      p_book:book.id,p_owner:req.user.id,p_version:binding.version,p_revision:book.revision,p_item:item,p_day:input.day,
    }})
    if (!ok) throw stale()
    return { skipped:true }
  })
  async function run(id:string,origin:string,body:unknown,user?:AuthUser,plugin?:AuthPlugin) {
    const {book,binding,svc} = await load(id)
    if (!binding?.config) throw denied()
    const actor = principal(book,binding.config,origin,user && await reader(svc,book,user),plugin)
    const input = inspectionInput(body)
    return execute(ctx,{book:id,version:binding.version,origin:origin as Origin,actor,...input},book.revision)
  }
  app.post('/api/registers/:id/inspection/:origin', req =>
    run(key(req.params).id,key(req.params).origin,req.body,req.user))
  app.post('/api/plugin/registers/:id/inspection',req =>
    run(key(req.params).id,'plugin',req.body,undefined,req.plugin))
}

export function startInspections(ctx: Context, report: (err:unknown) => void) {
  let closed = false
  let timer: ReturnType<typeof setTimeout> | undefined
  async function tick() {
    try { await drainInspections(ctx) }
    catch (err) { report(err) }
    if (!closed) timer = setTimeout(tick, 30000).unref()
  }
  void tick()
  return () => { closed = true; clearTimeout(timer) }
}
