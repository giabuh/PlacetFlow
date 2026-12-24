// SPDX-License-Identifier: Apache-2.0
// The impact panel's route and the administrator's "sync now" (spec B7). The panel is for whoever may handle the task at a
// review or staff step; the requester's own supplement step never shows a level.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import { fieldAccess } from '../workflow/task-fields.ts'
import { HttpError } from '../errors.ts'
import { isReview, varsOf } from '../requests/instances.ts'
import { isSystemAdmin } from '../system/status.ts'
import { expenseConfig } from './expense.ts'
import type { EkgSyncResponse, ErrorWithDetail, FlowableTask, ImpactSummaryResponse, TaskImpactResponse } from './types.ts'

const enc = encodeURIComponent

// The task of an expense request at a review or staff step, for whoever may handle it (the impact panel, similar requests).
export async function expenseTask(ctx: Ctx, req: FastifyRequest): Promise<{ svc: string; task: FlowableTask; vars: Record<string, unknown> }> {
  const { gw, bffToken, allowedTask, taskForm } = ctx
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, (req.params as { id: string }).id) as FlowableTask
  const form = await taskForm(svc, task.id)
  // An impact narrative can reveal a fee even if the record itself was redacted.
  const policy = (await ctx.deviceInfoOf(svc, task.processDefinitionId)).taskFields
  if (fieldAccess(policy, task.taskDefinitionKey, form).restricted || (!isReview(form) && task.assignee)) throw new HttpError(404, 'Bước này không có đánh giá tác động')
  const vars = varsOf(await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)) as Record<string, unknown>
  // The assistant's reading of a case never reaches its sender, who may belong to the group of a step.
  if (vars.initiator === req.user.username) throw new HttpError(404, 'Bước này không có đánh giá tác động')
  if (!expenseConfig(vars)) throw new HttpError(404, 'Quy trình này không có số tiền và đơn vị chịu chi')
  return { svc, task, vars }
}

export function ekgRoutes(app: FastifyInstance, ctx: Ctx): void {
const { ekg, ekgSync } = ctx

app.get('/api/tasks/:id/impact', async (req): Promise<TaskImpactResponse> => {
  const { task, vars } = await expenseTask(ctx, req)
  let impact: TaskImpactResponse | null
  try {
    impact = await ekg.impactFor(req.user, task, vars, { tomTat: (req.query as { gon?: string } | undefined)?.gon !== '1' })
  } catch (e) {
    req.log.error({ err: e, detail: (e as ErrorWithDetail).detail, task: task.id }, 'impact failed')
    throw new HttpError(503, 'Chưa tính được tác động, hãy thử lại sau')
  }
  if (!impact) throw new HttpError(422, 'Hồ sơ này chưa có số tiền hoặc đơn vị chịu chi hợp lệ')
  return impact
})

// The model's wording of the same figures, for a page that already shows them.
app.get('/api/tasks/:id/impact/tom-tat', async (req): Promise<ImpactSummaryResponse> => {
  const { task, vars } = await expenseTask(ctx, req)
  let found: ImpactSummaryResponse | null
  try {
    found = await ekg.summaryFor(req.user, task, vars)
  } catch (e) {
    req.log.error({ err: e, detail: (e as ErrorWithDetail).detail, task: task.id }, 'impact summary failed')
    throw new HttpError(503, 'Chưa viết được câu tóm tắt')
  }
  if (!found) throw new HttpError(422, 'Hồ sơ này chưa có số tiền hoặc đơn vị chịu chi hợp lệ')
  return found
})

// After a CSV import, without waiting for the next sync.
app.post('/api/admin/ekg/sync', async (req): Promise<EkgSyncResponse> => {
  if (!isSystemAdmin(req.user.roles)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
  try {
    return await ekgSync.run()
  } catch (e) {
    req.log.error({ err: e, detail: (e as ErrorWithDetail).detail }, 'ekg sync failed')
    throw new HttpError(502, 'Chưa cập nhật được dữ liệu tổ chức, hãy thử lại; nếu vẫn lỗi, xem nhật ký máy chủ')
  }
})
}
