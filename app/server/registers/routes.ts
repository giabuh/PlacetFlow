// SPDX-License-Identifier: Apache-2.0
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { asReader, registers, staffList, type Sees, type Store } from './service.ts'
import { automationRoutes } from './automation.ts'
import { access, fail, teamsOf, UNIT, type Book, type Entry } from './model.ts'
import { t } from '../org/terms.ts'
import { HttpError } from '../errors.ts'
import { isDay, showDay, today } from '../workflow/day.ts'
import { workspaceOf } from '../studio/workspace.ts'
import { definitionConfig } from '../workflow/bpmn.ts'
import { linkedCases } from './cases.ts'
import { covers, nearMatches, type Grant } from './link.ts'

type RegisterCtx = Pick<Ctx, 'gw' | 'bffToken' | 'startableDefinition' | 'requireLatest' | 'watchable' | 'allowedTask' | 'shown' | 'words' | 'idp' | 'recordName'>
// One line of the history. by: the name in the staff list, or the login; null when the account is gone. me: the reader did it.
export type Change = { at: string; by: string | null; me: boolean; action: string; details: Record<string, unknown> }
// The registers of the sender's unit that whoever judges their request may open. unit: its name, null when there is none.
export type UnitRegisters = { unit: string | null; registers: { id: string; name: string }[] }
export type OpenWorkflow = { key: string; name: string; columns: string[]; allowedAt: string }
const UUID = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const absent = () => new HttpError(404, 'Không tìm thấy sổ hoặc bạn không có quyền xem.')
// Per person, like the other lookups of data the asker cannot browse.
const matchLimit = { bodyLimit: 32 * 1024, config: { rateLimit: { max: 30, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (req: FastifyRequest) => req.user?.username ?? req.ip } } }

export function registerRoutes(app: FastifyInstance, ctx: RegisterCtx) {
  const { gw, bffToken, startableDefinition, requireLatest, idp, recordName } = ctx
  automationRoutes(app, { gw, bffToken })
  const reader = (svc: string, book: Book, req: FastifyRequest) => asReader(req.user, [book], staffList(gw, svc))
  // Who holds a group now, without locked and service accounts. null: it cannot be read.
  const holders = async (role: string): Promise<{ id: string }[] | null> => {
    const { status, body } = await idp<{ id: string; username: string; enabled?: boolean }[]>('/roles/' + encodeURIComponent(role) + '/users?briefRepresentation=true&first=0&max=1000').catch(() => ({ status: 0, body: null }))
    return status === 404 ? [] : status === 200 && Array.isArray(body) ? body.filter(u => u.enabled !== false && !u.username.startsWith('service-account-')) : null
  }
  async function sees(svc: string, req: FastifyRequest, { readers, editor, unit }: Pick<Book, 'readers' | 'editor' | 'unit'>): Promise<Sees[]> {
    const groups = [...new Set([editor, ...readers])].filter(g => g !== null)
    const count = (group: string, people: string[] | null, own: string, me: boolean): Sees => ({ group, others: people && people.filter(x => x !== own).length, me })
    return Promise.all([
      ...(unit ? [gw<{ ma_cb: string }[]>(svc, '/data/ns_can_bo?select=ma_cb&don_vi=eq.' + encodeURIComponent(unit)).catch(() => null).then(all => count(UNIT + unit, all && all.map(x => x.ma_cb), req.user.username, true))] : []),
      ...groups.map(async g => count(g, (await holders(g))?.map(x => x.id) ?? null, req.user.id, req.user.roles.includes(g))),
    ])
  }
  async function handle(req: FastifyRequest) {
    const svc = await bffToken()
    const store: Store = {
      books: () => gw(svc, '/data/register_book?order=name,id'),
      rows: id => gw(svc, '/data/register_row?select=id,code,fields,linked,retirement_reason&book=eq.' + encodeURIComponent(id) + '&order=code'),
      teams: async () => teamsOf(await gw<{ ma: string; ten: string | null }[]>(svc, '/data/vai_tro?select=ma,ten&order=ten')),
      ...staffList(gw, svc),
      sees: to => sees(svc, req, to),
      sizes: ids => gw(svc, '/data/rpc/register_sizes', { method: 'POST', body: { p_books: ids } }),
      care: (book, actor, { action, data }) => gw(svc, '/data/rpc/register_care', { method: 'POST', body: { p_book: book.id, p_owner: actor, p_revision: book.revision, p_action: action, p_data: data } }),
      usedBy: async (book, row) => {
        const { cases, more } = await linkedCases(ctx, svc, req.user, book, row)
        const names = cases.flatMap(c => c.title ? ['“' + c.title + '”'] : []).slice(0, 5), rest = cases.length - names.length
        const hoSo = t(await ctx.words(), 'hoSo')
        return names.length ? hoSo + ' ' + names.join(', ') + (rest || more ? ' và ' + (more ? 'nhiều' : rest) + ' ' + hoSo + ' khác' : '') : (cases.length || 'có') + ' ' + hoSo
      },
      create: async body => (await gw<Book[]>(svc, '/data/register_book', { method: 'POST', prefer: 'return=representation', body }))[0],
      apply: (book, actor, { action, data }) => gw(svc, ['upgrade','detach','restore-template'].includes(action)
        ? '/data/rpc/register_template' : '/data/rpc/register_apply', { method: 'POST',
        body: { p_book: book.id, p_revision: book.revision, ...(['upgrade','detach','restore-template'].includes(action) ? {p_owner:actor} : {p_actor:actor,p_login:req.user.username,p_roles:req.user.roles}), p_action: action, p_data: data } }),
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
        || Object.values(fields).some((v) => !(typeof v === 'number' || (typeof v === 'string' && v.length <= 500)))) return fail('Kiểm tra lại mã và các cột cần đối chiếu.')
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
    const rights = book && access(book, await reader(svc, book, req))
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

  app.get('/api/registers/:id/history', async (req): Promise<Change[]> => {
    const { svc, book } = await managed(req)
    const { row } = req.query as { row?: string }
    if (row !== undefined && !UUID.test(row)) throw absent()
    const found = await gw<{ changed_at: string; actor: string; action: string; details: Record<string, unknown> }[]>(svc, '/data/rpc/register_changes', { method: 'POST', body: { p_book: book.id, p_owner: req.user.id, p_item: row ?? null } })
    // The history keeps the id of the account, which outlives a change of login. Who cannot be named does not take the history away.
    const names = new Map(await Promise.all([...new Set(found.map(c => c.actor))].map(async (id): Promise<[string, string | null]> => {
      const account = await idp<{ username?: string }>('/users/' + encodeURIComponent(id)).catch(() => undefined)
      return [id, account?.status === 200 && account.body?.username ? await recordName(account.body.username) : null]
    })))
    return found.map(c => ({ at: c.changed_at, by: names.get(c.actor)!, me: c.actor === req.user.id, action: c.action, details: c.details }))
  })
  // Beside a request that waits for this person. It opens nothing: what they may not read is not named, nor counted.
  app.get('/api/tasks/:id/registers', async (req): Promise<UnitRegisters> => {
    const svc = await bffToken(), staff = staffList(gw, svc), none = { unit: null, registers: [] }
    const task = await ctx.allowedTask(svc, req.user, (req.params as { id: string }).id)
    const vars = await gw<{ name: string; value?: unknown }[]>(svc, '/workflow/runtime/process-instances/' + encodeURIComponent(task.processInstanceId) + '/variables')
    const sender = vars.find(v => v.name === 'initiator')?.value
    const [books, own] = await Promise.all([gw<Book[]>(svc, '/data/register_book?order=name,id'), typeof sender === 'string' && sender ? staff.unit(sender) : null])
    if (!own) return none
    const who = await asReader(req.user, books, staff)
    const open = books.filter(b => !b.retired_at && access(b, who))
    const unit = open.length ? (await staff.units()).find(u => u.id === own) : undefined
    if (!unit) return none
    // A register is the unit's when it is open to the unit, or when whoever heads the unit keeps it.
    const heads = unit.head && open.some(b => b.unit !== unit.id) ? await holders(unit.head) ?? [] : []
    const registers = open.filter(b => b.unit === unit.id || heads.some(h => h.id === b.owner)).map(({ id, name }) => ({ id, name }))
    return registers.length ? { unit: unit.name, registers } : none
  })
  // Not only for editors: whoever is responsible for the row writes its next day (SQL 050 checks that it waits for them).
  app.post('/api/registers/:id/rows/:row/checked', async (req) => {
    const { id, row } = req.params as { id: string; row: string }
    const { due, next } = (req.body ?? {}) as { due?: unknown; next?: unknown }
    if (!UUID.test(id) || !UUID.test(row)) throw absent()
    if (!isDay(due) || !isDay(next)) return fail('Chọn ngày kiểm tra tiếp theo.')
    const state = await gw<string>(await bffToken(), '/data/rpc/register_checked', { method: 'POST', body: { p_book: id, p_item: row, p_due: due, p_next: next, p_user: req.user.id, p_roles: req.user.roles, p_login: req.user.username } })
    if (state === 'early') return fail(due >= today() && next <= due ? 'Lần kiểm tra tới phải sau ngày ' + showDay(due) + '.' : 'Ngày kiểm tra tiếp theo phải sau hôm nay.')
    if (state !== 'ok') throw new HttpError(409, 'Dòng này không còn chờ bạn kiểm tra. Có thể người khác vừa làm xong.')
    return { checked: true }
  })

  app.get('/api/registers/:id/rows/:row/cases', async (req) => {
    const { id, row } = req.params as { id: string; row: string }
    if (!UUID.test(id) || !UUID.test(row)) throw absent()
    const svc = await bffToken()
    const [book] = await gw<Book[]>(svc, '/data/register_book?id=eq.' + id)
    if (!book || !access(book, await reader(svc, book, req))) throw absent()
    const [found] = await gw<{ id: string }[]>(svc, '/data/register_row?select=id&book=eq.' + id + '&id=eq.' + row)
    if (found?.id !== row) throw new HttpError(404, 'Dòng này không còn trong sổ.')
    return linkedCases(ctx, svc, req.user, id, row)
  })
}
