// SPDX-License-Identifier: Apache-2.0
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { registers, type Store } from './service.ts'
import { automationRoutes } from './automation.ts'
import type { Book } from './model.ts'

export function registerRoutes(app: FastifyInstance, { gw, bffToken }: Pick<Ctx, 'gw' | 'bffToken'>) {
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
}
