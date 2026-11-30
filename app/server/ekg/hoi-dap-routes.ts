// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// The routes of spec 9 (D4): the node card behind a citation, and the requests close to the one under review. Questions go
// through the assistant (server/tro-ly/routes.ts). Every graph read runs with the caller's own token (hoi-dap.ts); a platform
// failure reads as the house 502.
import { HttpError } from '../errors.ts'
import { orDown } from './gateway-errors.ts'
import { GRAPH_DOWN, NOT_FOUND } from './hoi-dap.ts'
import { expenseTask } from './routes.ts'

export function hoiDapRoutes(app, ctx) {
const hoiDap = ctx.hoiDap

app.get('/api/hoi-dap/quyen', async (req) => {
  try {
    return { xem: (await hoiDap.catalog(req.user))?.expense === true }
  } catch (err) {
    req.log.warn({ err, detail: err.detail }, 'hoi dap catalog failed')
    return { xem: false }
  }
})

app.get('/api/hoi-dap/nut/:key', async (req) => {
  if (req.params.key.length > 300) throw new HttpError(404, NOT_FOUND)
  return orDown(GRAPH_DOWN, () => hoiDap.node(req.user, req.params.key))
})

// The same checks as the impact panel, so its errors read the same.
app.get('/api/tasks/:id/tuong-tu', async (req) => {
  const { task } = await expenseTask(ctx, req)
  return orDown(GRAPH_DOWN, () => hoiDap.similar(req.user, `Request:pi:${task.processInstanceId}`))
})
}
