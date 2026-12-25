// SPDX-License-Identifier: Apache-2.0
// The routes of spec 9 (D4): the node card behind a citation, and the requests close to the one under review. Questions go
// through the assistant (server/tro-ly/routes.ts). Every graph read runs with the caller's own token (hoi-dap.ts); a platform
// failure reads as the house 502.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { orDown } from './gateway-errors.ts'
import { readsBudget } from './concepts.ts'
import { GRAPH_DOWN, NOT_FOUND } from './hoi-dap.ts'
import { expenseTask } from './routes.ts'
import type { HoiDapNodeResponse, HoiDapQuyenResponse, HoiDapSimilarResponse } from './types.ts'

export function hoiDapRoutes(app: FastifyInstance, ctx: Ctx): void {
const hoiDap = ctx.hoiDap

app.get('/api/hoi-dap/quyen', async (req: FastifyRequest): Promise<HoiDapQuyenResponse> => {
  try {
    const cat = await hoiDap.catalog(req.user) as { expense?: unknown; units?: Array<{ head?: string | null }> } | null
    return { xem: cat?.expense === true, nganSach: readsBudget(req.user.roles ?? [], (cat?.units ?? []).map((u) => u.head)) }
  } catch (err) {
    req.log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'hoi dap catalog failed')
    return { xem: false, nganSach: false }
  }
})

app.get('/api/hoi-dap/nut/:key', async (req: FastifyRequest): Promise<HoiDapNodeResponse> => {
  if ((req.params as { key: string }).key.length > 300) throw new HttpError(404, NOT_FOUND)
  return orDown(GRAPH_DOWN, () => hoiDap.node(req.user, (req.params as { key: string }).key))
})

// The same checks as the impact panel, so its errors read the same.
app.get('/api/tasks/:id/tuong-tu', async (req: FastifyRequest): Promise<HoiDapSimilarResponse> => {
  const { task } = await expenseTask(ctx, req)
  return orDown(GRAPH_DOWN, () => hoiDap.similar(req.user, `Request:pi:${task.processInstanceId}`))
})
}
