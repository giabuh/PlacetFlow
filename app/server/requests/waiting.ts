// SPDX-License-Identifier: Apache-2.0
// Of cases that wait beside the one somebody judges (ekg/impact.ts): who has each now, and whether this person may open it. It gives no
// right to read (D69): a head learns which group holds a request on their budget, never which person, and that it does not open for them.
import type { Ctx } from '../index.ts'
import type { Held } from '../ekg/impact.ts'
import type { AuthUser } from '../infra/platform.ts'
import { manages } from '../workflow/ownership.ts'
import { upstreamStatusOf } from './access.ts'
import { holderText } from './holder.ts'
import { readHolders, stepIn } from './holders.ts'
import { hasApprover, keyOf, varsOf } from './instances.ts'
import type { FlowableHistoricInstance, FlowableTask } from './types.ts'

const FEW = 10 // the sentence names two; a budget with more waiting is told by their number

export async function heldBy({ gw, definitionXml, allowedTask, watchable, shown, log }: Pick<Ctx, 'gw' | 'definitionXml' | 'allowedTask' | 'watchable' | 'shown' | 'log'>, svc: string, user: AuthUser, cases: string[]): Promise<Held> {
  const ids = cases.slice(0, FEW)
  const [{ data }, watched] = await Promise.all([
    gw<{ data: FlowableHistoricInstance[] }>(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processInstanceIds: ids, finished: false, includeProcessVariables: true, size: ids.length } }),
    watchable(svc, user.roles),
  ])
  const open = await Promise.all(data.map(async (h) => ({ h, v: varsOf(h.variables), task: (await gw<{ data: FlowableTask[] }>(svc, `/workflow/runtime/tasks?processInstanceId=${encodeURIComponent(h.id!)}`)).data[0] })))
  const holderOf = await readHolders(gw, svc, open.flatMap((x) => x.task ?? []), log)
  // Whoever sent it, did a step of it, may do the open one or manages its process has a page of it.
  const opens = async (h: FlowableHistoricInstance, v: Record<string, unknown>, task?: FlowableTask) => v.initiator === user.username || hasApprover(v.approvers, user.username)
    || Object.entries(v).some(([name, by]) => name.endsWith('_by') && by === user.username)
    || manages(user.roles, watched.find((w) => w.key === keyOf(h.processDefinitionId))?.managers ?? [])
    || !!task && await allowedTask(svc, user, task.id).then(() => true, (err) => { if ([403, 404].includes(upstreamStatusOf(err)!)) return false; throw err })
  return new Map(await Promise.all(open.map(async ({ h, v, task }): Promise<[string, { who: string | null; opens: boolean }]> => {
    const holder = task && await Promise.all([definitionXml(svc, h.processDefinitionId), shown.atEveryStep(h.processDefinitionId)])
      .then(([doc, { canRead }]) => holderOf({ task, vars: v, named: false, canRead, ...stepIn(doc, task.taskDefinitionKey) }))
    return ['Request:pi:' + h.id, { who: holder ? holderText(holder) : null, opens: await opens(h, v, task) }]
  })))
}
