// SPDX-License-Identifier: Apache-2.0
import type { FastifyInstance } from 'fastify'
import type { Ctx } from '../../index.ts'
import type { FlowableHistoricInstance } from '../../requests/types.ts'
import { HttpError } from '../../errors.ts'
import { APPROVED_END_ID } from '../../workflow/progress.ts'
import { isCheck } from './parallel.ts'
import { drafts, validId } from '../http.ts'

export type CustomerEntry = {
  id: string
  course: string
  received: string
  heading: string
  revision: number
  state: 'checking' | 'received' | 'processing' | 'placement' | 'closed' | 'placed'
}
type RecordRow = CustomerEntry & { run: string | null; definition: string | null }
const visible = ({ id, course, received, heading, revision, state }: CustomerEntry) =>
  ({ id, course, received, heading, revision, state })

export function trackingRoutes(app: FastifyInstance, { gw,bffToken }: Pick<Ctx, 'gw' | 'bffToken'>) {
  const read = (svc: string, customer: string, id: string | null) =>
    gw<RecordRow[]>(svc, '/data/rpc/studio_customer_history', { method:'POST', body:{ p_customer: customer,p_id: id } })
  app.get('/api/studio/mine', async (req,reply) => {
    reply.header('Cache-Control','no-store')
    const svc = await bffToken()
    // The code is what an enrollment application needs to send this account a link. With none in use (a source without a
    // kind is an enrollment one) it has no purpose, and entries sent earlier still read.
    const [rows, inUse] = await Promise.all([read(svc,req.user.id,null),
      gw<{ kind: string | null }[]>(svc, `${drafts}?active=not.is.null&select=kind:source->>kind`)])
    return { account: inUse.some((a) => !a.kind) ? req.user.id : null, items: rows.map(visible) }
  })
  app.get('/api/studio/mine/:id', async (req,reply) => {
    reply.header('Cache-Control','no-store')
    const { id } = req.params as { id: string }
    const missing = () => new HttpError(404,'Không tìm thấy yêu cầu đăng ký.')
    if (!validId(id)) throw missing()
    const svc = await bffToken()
    const [row] = await read(svc,req.user.id,id)
    if (!row) throw missing()
    if (!row.run) return visible(row)
    const instance = await gw<FlowableHistoricInstance>(svc, '/workflow/history/historic-process-instances/' + encodeURIComponent(row.run))
    if (instance.processDefinitionId !== row.definition || instance.id !== row.run) throw missing()
    if (instance.endTime) row.state = instance.endActivityId === APPROVED_END_ID ? 'placed' : 'closed'
    else if (row.state === 'processing') {
      const tasks = (run:string) => gw<{ data: { taskDefinitionKey:string }[] }>(svc,
        '/workflow/runtime/tasks?processInstanceId=' + encodeURIComponent(run))
      let active = await tasks(row.run)
      if (!active.data.length) {
        const children = await gw<{ data:{id:string;superProcessInstanceId:string;processDefinitionId:string}[] }>(svc,
          '/workflow/history/historic-process-instances?superProcessInstanceId=' + encodeURIComponent(row.run))
        const childKey = instance.processDefinitionId.split(':')[0].replace('pfapp-','pfsub-')
        const child = children.data.find(i => i.superProcessInstanceId === row.run && i.processDefinitionId.startsWith(childKey + ':'))
        if (child) active = await tasks(child.id)
      }
      if (active.data.some(t => isCheck(t.taskDefinitionKey))) row.state = 'checking'
      if (active.data.some(t => t.taskDefinitionKey === 'placement')) row.state = 'placement'
    }
    return visible(row)
  })
}
