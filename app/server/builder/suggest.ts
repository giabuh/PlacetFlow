// SPDX-License-Identifier: Apache-2.0
// POST /api/admin/builder/suggest: one call of the assistant (spec §5). The browser drives the three parts and the server keeps
// nothing, so a failed last call costs nothing already right. It only reads the catalog: no import of deploy.ts, build or
// routes.ts, which will hold them, and a test asserts it. Registered from index.ts for that reason.
import { HttpError } from '../errors.ts'
import { ADMIN_ROLE, NOT_ADMIN } from '../workflow/ownership.ts'
import { providerOf } from '../ai/llm.ts'
import { loadCatalog } from './catalog.ts'
import { readPendingRoles } from './pending-roles.ts'
import { proposePart } from './proposal.ts'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import type { ProposalPart, SuggestResponse } from './types.ts'

const BODY_LIMIT = 512 * 1024
const DESCRIPTION_MIN = 20
const DESCRIPTION_MAX = 4000
export const BUSY_MESSAGE = 'Trợ lý đang bận với một yêu cầu khác, đang chờ đến lượt.'
// Per user, after authentication, so a refused call of someone else cannot lock an administrator out.
const SUGGEST_LIMIT = { max: 12, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (req: FastifyRequest) => req.user.username }
const CHARS = (t: string): number => [...t].length
function readDescription(raw: unknown): string {
  const text = typeof raw === 'string' ? raw.normalize('NFC').replace(/[\r\n\t]+/g, ' ').replace(/\p{Cc}/gu, '').trim() : ''
  if (CHARS(text) < DESCRIPTION_MIN || CHARS(text) > DESCRIPTION_MAX) throw new HttpError(400, `Hãy mô tả trong khoảng ${DESCRIPTION_MIN} đến ${DESCRIPTION_MAX} ký tự`)
  return text
}
export function suggestRoutes(app: FastifyInstance, { gw, bffToken, deps: { chat, provider } = {} }: Pick<Ctx, 'gw' | 'bffToken' | 'deps'>): void {
  // One model and one app process on Ollama, shared with the screening worker. With Anthropic no model is shared.
  let inFlight = false
  // 12 is exactly four suggestions a minute. A resend while busy spends it too.
  app.post('/api/admin/builder/suggest', { bodyLimit: BODY_LIMIT, config: { rateLimit: SUGGEST_LIMIT } }, async (req, reply): Promise<SuggestResponse | void> => {
    if (!req.user.roles.includes(ADMIN_ROLE)) throw new HttpError(403, NOT_ADMIN)
    const { description: raw, part, partial, pendingRoles } = req.body as { description?: unknown; part?: unknown; partial?: unknown; pendingRoles?: unknown } ?? {}
    if (![1, 2, 3].includes(part as number)) throw new HttpError(400, 'Phần gợi ý không hợp lệ')
    const description = readDescription(raw)
    const pending = readPendingRoles(pendingRoles)
    const gated = (provider || providerOf)() === 'ollama'
    if (gated && inFlight) return reply.code(429).send({ code: 'busy', message: BUSY_MESSAGE })
    if (gated) inFlight = true
    const t0 = Date.now()
    try {
      const catalog = await loadCatalog(gw, await bffToken())
      catalog.roles.push(...pending.filter((p) => !catalog.roles.some((r) => r.ma === p.ma))) // catalog entries win on equal ma
      const { triedNeverSet, ...answer } = await proposePart({ description, part, partial, catalog } as Parameters<typeof proposePart>[0], { ...(chat && { chat }), log: req.log })
      // Never the description, tool arguments, spec, notes or unmatched: they may hold personal data.
      req.log.info({ by: req.user.username, part, status: answer.status, ms: Date.now() - t0, descriptionLength: CHARS(description),
        kept: { fields: answer.spec.fields.length, lookups: answer.spec.lookups.length, rules: answer.spec.rules.length, approvals: answer.spec.approvals.length },
        dropped: answer.notes.filter((n) => n.kind === 'dropped').length, triedNeverSet, openErrors: answer.openErrors }, 'process suggestion')
      return answer
    } finally {
      if (gated) inFlight = false
    }
  })
}
