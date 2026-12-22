// SPDX-License-Identifier: Apache-2.0
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { registers, type Store } from './service.ts'
import { automationRoutes } from './automation.ts'
import { access, fail, type Book, type Entry } from './model.ts'
import { HttpError } from '../errors.ts'
import { workspaceOf } from '../studio/workspace.ts'
import { definitionConfig } from '../workflow/bpmn.ts'
import { linkedCases } from './cases.ts'
import { covers, nearMatches, type Grant } from './link.ts'

type RegisterCtx = Pick<Ctx, 'gw' | 'bffToken' | 'startableDefinition' | 'requireLatest' | 'watchable' | 'allowedTask' | 'shown'>
export type OpenWorkflow = { key: string; name: string; columns: string[]; allowedAt: string }
const UUID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const absent = () => new HttpError(404, 'Không tìm thấy sổ hoặc bạn không có quyền xem.')
// Per person, like the other lookups of data the asker cannot browse.
const matchLimit = { bodyLimit: 32 * 1024, config: { rateLimit: { max: 30, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (req: FastifyRequest) => req.user?.username ?? req.ip } } }

export function registerRoutes(app: FastifyInstance, ctx: RegisterCtx) {
  const { gw, bffToken, startableDefinition, requireLatest } = ctx
  automationRoutes(app, { gw, bffToken })
  async function handle(req: FastifyRequest) {
    const svc = await bffToken()
    const store: Store = {
      books: () => gw(svc, '/data/register_book?order=name,id'),
      rows: id => gw(svc, '/data/register_row?select=id,code,fields,linked,retirement_reason&book=eq.' + encodeURIComponent(id) + '&order=code'),
      roles: async () => (await gw<{ma: string}[]>(svc, '/data/vai_tro?select=ma')).map(r => r.ma),
      create: async body => (await gw<Book[]>(svc, '/data/register_book', { method: 'POST', prefer: 'return=representation', body }))[0],
      apply: (book, actor, { action, data }) => gw(svc, ['upgrade','detach','restore-template'].includes(action)
        ? '/data/rpc/register_template' : '/data/rpc/register_apply', { method: 'POST',
        body: { p_book: book.id, p_revision: book.revision, ...(['upgrade','detach','restore-template'].includes(action) ? {p_owner:actor} : {p_actor:actor}), p_action: action, p_data: data } }),
    }
    return registers(store, req.user, (req.params as { id?: string }).id, req.method === 'GET' ? undefined : req.body ?? {})
  }
  app.get('/api/registers', handle)
  app.post('/api/registers', handle)
  app.get('/api/registers/:id', handle)
  app.post('/api/registers/:id', handle)

  // For someone about to start a case kept in this register: the rows it may already be about. The process proves the right to
  // ask; the answer holds nothing but the code and the values the asker gave that the row has too. fields: values by start field.
  app.post('/api/registers/:id/match', matchLimit, async (req) => {
    const { id } = req.params as { id: string }
    const { processId, code, fields = {} } = (req.body ?? {}) as { processId?: unknown; code?: unknown; fields?: unknown }
    if (typeof processId !== 'string' || typeof code !== 'string' || !code.trim() || code.length > 80 || !fields || typeof fields !== 'object' || Array.isArray(fields) || Object.keys(fields).length > 20
        || Object.values(fields).some((v) => !(typeof v === 'number' || (typeof v === 'string' && v.length <= 500)))) return fail('Kiểm tra lại mã và các trường cần đối chiếu.')
    const svc = await bffToken()
    const def = await startableDefinition(svc, req.user, processId)
    await requireLatest(svc, def)
    const link = workspaceOf(await definitionConfig(gw, svc, def.id))?.record
    if (!UUID.test(id) || link?.register !== id) throw absent()
    const [[book], grants] = await Promise.all([
      gw<Book[]>(svc, '/data/register_book?id=eq.' + id),
      gw<Grant[]>(svc, '/data/register_workflow?select=owner,columns&book=eq.' + id + '&process_key=eq.' + encodeURIComponent(def.key)),
    ])
    if (!book || !covers(book, grants, link)) throw absent()
    return nearMatches(book, await gw<Entry[]>(svc, '/data/register_row?select=id,code,fields,linked&book=eq.' + id + '&order=code'), link, code, fields as Record<string, unknown>)
  })

  async function managed(req: FastifyRequest) {
    const { id } = req.params as { id: string }
    if (!UUID.test(id)) throw absent()
    const svc = await bffToken()
    const [book] = await gw<Book[]>(svc, '/data/register_book?id=eq.' + id)
    const rights = book && access(book, req.user)
    if (!rights) throw absent()
    if (!rights.manage) throw new HttpError(403, 'Bạn không có quyền thực hiện thao tác này.')
    return { svc, book }
  }
  // The processes the owner opened this register to by publishing them.
  app.get('/api/registers/:id/workflows', async (req): Promise<OpenWorkflow[]> => {
    const { svc, book } = await managed(req)
    const grants = await gw<(Grant & { process_key: string; allowed_at: string })[]>(svc, '/data/register_workflow?select=process_key,owner,columns,allowed_at&book=eq.' + book.id + '&order=allowed_at.desc')
    return Promise.all(grants.filter((g) => g.owner === book.owner).map(async (g) => {
      const { data } = await gw<{ data: { name?: string | null }[] }>(svc, '/workflow/repository/process-definitions?key=' + encodeURIComponent(g.process_key) + '&latest=true')
      return { key: g.process_key, name: data[0]?.name || g.process_key, columns: g.columns.flatMap((c) => book.fields[c]?.name ?? []), allowedAt: g.allowed_at }
    }))
  })
  // New cases stop at once; cases already started keep going. The owner opens it again by publishing.
  app.delete('/api/registers/:id/workflows/:key', async (req) => {
    const { svc, book } = await managed(req)
    const done = await gw<boolean>(svc, '/data/rpc/register_allow', { method: 'POST', body: { p_book: book.id, p_actor: req.user.id, p_process: (req.params as { key: string }).key, p_columns: null } })
    if (!done) throw new HttpError(409, 'Sổ vừa đổi chủ. Tải lại sổ.')
    return { withdrawn: true }
  })

  app.get('/api/registers/:id/rows/:row/cases', async (req) => {
    const { id, row } = req.params as { id: string; row: string }
    if (!UUID.test(id) || !UUID.test(row)) throw absent()
    const svc = await bffToken()
    const [book] = await gw<Book[]>(svc, '/data/register_book?id=eq.' + id)
    if (!book || !access(book, req.user)) throw absent()
    const [found] = await gw<{ id: string }[]>(svc, '/data/register_row?select=id&book=eq.' + id + '&id=eq.' + row)
    if (found?.id !== row) throw new HttpError(404, 'Dòng này không còn trong sổ.')
    return linkedCases(ctx, svc, req.user, id, row)
  })
}
