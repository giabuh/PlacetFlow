// SPDX-License-Identifier: Apache-2.0
// The BFF side of the web cards: the page reads a card, confirms it (the calls run as the person, with their own token) or drops it.
// Registered under /api, so the user-token hook applies and an MCP token is refused there with 403.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'
import { KINDS } from './the-loai.ts'
import { allowed } from './reach.ts'
import { isSystemProcess } from '../workflow/system.ts'
import type { NhatKyWriter, WebCardCallResult, WebCardConfirmResponse, WebCardResponse, WebCardStore } from './types.ts'

const NOT_FOUND = 'Không tìm thấy thẻ này hoặc thẻ đã hết hạn.'

export function theRoutes(app: FastifyInstance, { store, nhatKy }: { store: WebCardStore; nhatKy: NhatKyWriter }): void {
  const mine = (req: FastifyRequest): string => { if (!req.user?.id) throw new HttpError(401, 'Chưa đăng nhập'); return req.user.id }

  app.get('/api/the/:id', async (req): Promise<WebCardResponse> => {
    const c = store.get(mine(req), (req.params as { id: string }).id)
    if (!c) throw new HttpError(404, NOT_FOUND)
    return { id: c.id, kind: c.kind, title: c.title, lines: c.lines, calls: c.calls, expiresAt: c.expiresAt }
  })

  app.post('/api/the/:id/xac-nhan', async (req): Promise<WebCardConfirmResponse> => {
    const c = store.take(mine(req), (req.params as { id: string }).id)
    if (!c) throw new HttpError(404, NOT_FOUND)
    // Checked again at the door: the executor trusts nothing the store was told once.
    if (!c.calls.every((k) => !k.path.includes('?') && allowed(KINDS[c.kind] ?? [], k.method, k.path))) throw new HttpError(409, 'Thẻ này không còn hợp lệ, không có gì được thực hiện.')
    // Defence in depth: a data-linking card may only complete a task of the platform's own linking process, never an ordinary one.
    for (const k of c.calls) {
      if (c.kind !== 'lien-thong' || k.method !== 'POST' || !/^\/api\/tasks\/[^/]+$/.test(k.path)) continue
      const t = await app.inject({ method: 'GET', url: k.path, headers: { authorization: req.headers.authorization } })
      let key: string | null | undefined = null
      try { key = (t.json() as { processKey?: string } | null)?.processKey } catch { /* not JSON */ }
      if (t.statusCode !== 200 || !isSystemProcess(key)) throw new HttpError(409, 'Thẻ này không còn hợp lệ, không có gì được thực hiện.')
    }
    const results: WebCardCallResult[] = c.calls.map(({ method, path }) => ({ method, path, status: null, message: '' }))
    for (const [i, k] of c.calls.entries()) {
      try {
        const r = await app.inject({ method: k.method, url: k.path, payload: k.body, headers: { authorization: req.headers.authorization } })
        let message = ''
        try { const m = (r.json() as { message?: unknown } | null)?.message; if (typeof m === 'string') message = m } catch { /* not JSON */ }
        results[i].status = r.statusCode; results[i].message = message
        if (r.statusCode < 200 || r.statusCode >= 300) break
      } catch (err) {
        app.log.warn({ err: (err as Error).message }, 'mcp: web card call failed')
        results[i].status = 500
        break
      }
    }
    const ran = results.filter((r) => r.status !== null)
    const ok = ran.length === results.length && ran.every((r) => r.status! < 300)
    // Only the kind, the card id and counts: a path carries ids and a body carries values.
    await nhatKy.ghi({ username: req.user.username, ho_ten: req.user.name ?? '', roles: req.user.roles ?? [], kenh: 'mcp', kenh_ten: '', lenh: 'xac-nhan-web',
      cau_hoi: c.kind + ' ' + c.id, tra_loi: ok ? 'xong' : `dừng ở bước ${ran.length}/${results.length}`, cach: 'luat', ket_qua: ok ? 'tra-loi' : 'loi', so_can_cu: 0, ms: 0 }).catch((err: unknown) => app.log.warn({ err: (err as Error).message }, 'mcp: card log failed'))
    return { results }
  })

  app.post('/api/the/:id/bo', async (req, reply) => {
    if (!store.drop(mine(req), (req.params as { id: string }).id)) throw new HttpError(404, NOT_FOUND)
    return reply.code(204).send()
  })
}
