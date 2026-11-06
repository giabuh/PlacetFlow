// SPDX-License-Identifier: Apache-2.0
// The routes of spec 9 (D4): questions about the graph, the node card behind a citation, and the requests close to the one
// under review. Every graph read runs with the caller's own token (hoi-dap.js); a platform failure reads as the house 502.
import { HttpError } from '../errors.js'
import { createHoiDap, GRAPH_DOWN, NOT_FOUND } from './hoi-dap.js'
import { expenseTask } from './routes.js'

// Our own 4xx pass; a gateway error (gw always sets `detail`) or anything unexpected is a graph failure.
async function graph(fn) {
  try {
    return await fn()
  } catch (e) {
    if (e instanceof HttpError && e.status < 500 && !e.detail) throw e
    throw Object.assign(new HttpError(502, GRAPH_DOWN), { detail: e.detail ?? e.message })
  }
}

export function hoiDapRoutes(app, ctx) {
const hoiDap = ctx.deps?.hoiDap ?? createHoiDap({ gw: ctx.gw, embedder: ctx.embedder, log: ctx.log })

app.get('/api/hoi-dap/quyen', async (req) => {
  try {
    return { xem: (await hoiDap.catalog(req.user))?.expense === true }
  } catch (err) {
    req.log.warn({ err, detail: err.detail }, 'hoi dap catalog failed')
    return { xem: false }
  }
})

app.post('/api/hoi-dap', ctx.aiLimit, async (req) => {
  const q = req.body?.cauHoi
  if (typeof q !== 'string' || q.trim().length < 3 || q.trim().length > 500) throw new HttpError(400, 'Hãy nhập câu hỏi từ 3 đến 500 ký tự')
  return graph(() => hoiDap.ask(req.user, q.trim()))
})

app.get('/api/hoi-dap/nut/:key', async (req) => {
  if (req.params.key.length > 300) throw new HttpError(404, NOT_FOUND)
  return graph(() => hoiDap.node(req.user, req.params.key))
})

// The same checks as the impact panel, so its errors read the same.
app.get('/api/tasks/:id/tuong-tu', async (req) => {
  const { task } = await expenseTask(ctx, req)
  return graph(() => hoiDap.similar(req.user, `Request:pi:${task.processInstanceId}`))
})
}
