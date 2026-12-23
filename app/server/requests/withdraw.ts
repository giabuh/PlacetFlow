// SPDX-License-Identifier: Apache-2.0
// The sender takes a request back while no person has completed a step of it (D56). It ends in the engine with a reason of its own
// (WITHDRAWN, workflow/progress.ts), so its open tasks and timers go with it, and a register row that only it added goes too.
// Between looking and ending, an approver may decide. So the case is suspended first: the engine lets a completion or the suspension
// through, never both, and completes nothing on a suspended case. What is seen then stays true, and the case ends or runs on.
import type { FastifyBaseLogger } from 'fastify'
import { HttpError } from '../errors.ts'
import type * as platform from '../infra/platform.ts'
import { t, T } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import { flowGraph, outcomeOf, WITHDRAWN } from '../workflow/progress.ts'
import { upstreamStatusOf } from './access.ts'
import { varsOf } from './instances.ts'
import type { FlowableHistoricInstance, FlowableHistoricVarItem, FlowableVariable } from './types.ts'

const enc = encodeURIComponent
// Who asked for the case back, written before it is suspended: a case an operator suspended by hand is never taken for one of these.
// Reserved for forms by workflow/reserved.ts (last + capital). It is never shown.
const WITHDRAWER_VAR = 'lastWithdrawer'
const TURNS = 3

type FinishedTask = { processInstanceId: string; taskDefinitionKey: string; endTime?: string | null; deleteReason?: string | null }
type Deps = {
  gw: typeof platform.gw
  words: () => Promise<Terms>
  log: FastifyBaseLogger
  definitionXml: (svc: string, definitionId: string) => Promise<Document>
  ekgSync?: { touch(): void } | null
}

export type Withdrawal = {
  untouched: (svc: string, pid: string, definitionId: string) => Promise<boolean>
  withdraw: (svc: string, username: string, pid: string) => Promise<void>
  resumeWithdrawal: (svc: string, pid: string, definitionId: string) => Promise<boolean>
}

export function withdrawal({ gw, words, log, definitionXml, ekgSync }: Deps): Withdrawal {
  const runtime = (pid: string) => `/workflow/runtime/process-instances/${enc(pid)}`

  // Whether nothing but the machine and the sender's own answers to a supplement happened to the case. A task ended by a timer has a
  // reason: nobody completed it. A process deployed before approval was demanded first may already have issued a paper or sent a change.
  async function untouched(svc: string, pid: string, definitionId: string): Promise<boolean> {
    const [doc, tasks, papers, tickets] = await Promise.all([
      definitionXml(svc, definitionId),
      gw<{ data: FinishedTask[] }>(svc, '/workflow/query/historic-task-instances', { method: 'POST', body: { processInstanceId: pid, finished: true, size: 1000 } }),
      gw<unknown[]>(svc, `/data/documents?process_instance_id=eq.${enc(pid)}&select=id&limit=1`),
      gw<unknown[]>(svc, `/data/phieu_du_lieu?ho_so=eq.${enc(pid)}&select=id&limit=1`),
    ])
    const { nodes } = flowGraph(doc)
    return !papers.length && !tickets.length
      && !tasks.data.some((x) => x.processInstanceId === pid && x.endTime && !x.deleteReason && !nodes.get(x.taskDefinitionKey)?.supplement)
  }

  // Ends a suspended case, or lets it run on when somebody was first (false). Every part may be done twice, so whoever finds a case
  // left halfway finishes it.
  async function settle(svc: string, pid: string, definitionId: string): Promise<boolean> {
    if (!await untouched(svc, pid, definitionId)) {
      await gw(svc, runtime(pid), { method: 'PUT', body: { action: 'activate' } }).catch((e) => { if (![404, 409].includes(upstreamStatusOf(e))) throw e })
      return false
    }
    // Before the case ends: afterwards nobody would come back for the row.
    await gw(svc, '/data/rpc/register_withdraw', { method: 'POST', body: { p_run: pid } })
    await gw(svc, `${runtime(pid)}?deleteReason=${WITHDRAWN}`, { method: 'DELETE' }).catch((e) => { if (upstreamStatusOf(e) !== 404) throw e })
    try { ekgSync?.touch() } catch (err) { log.error(err) }
    return true
  }

  async function withdraw(svc: string, username: string, pid: string): Promise<void> {
    const terms = await words(), hoSo = t(terms, 'hoSo')
    const history = () => gw<FlowableHistoricInstance>(svc, `/workflow/history/historic-process-instances/${enc(pid)}`)
    const [found, vars, rows] = await Promise.all([
      history().catch((e: { status?: number }) => { throw e.status === 404 ? new HttpError(404, `Không tìm thấy ${hoSo}`) : e }),
      gw<{ data: FlowableHistoricVarItem[] }>(svc, `/workflow/history/historic-variable-instances?processInstanceId=${enc(pid)}&size=1000`),
      // Only what stands in "Đề nghị của tôi": a case the platform or a public ticket started has no such line.
      gw<unknown[]>(svc, `/data/requests?process_instance_id=eq.${enc(pid)}&owner=eq.${enc(username)}&select=id&limit=1`),
    ])
    if (varsOf(vars.data.map((x) => x.variable)).initiator !== username || !rows.length) throw new HttpError(403, `Chỉ ${t(terms, 'nguoiGui')} được rút lại ${hoSo} này`)
    const late = () => new HttpError(409, `Đã có người xử lý ${hoSo} này nên không rút lại được nữa. ${T(terms, 'hoSo')} vẫn đi tiếp như bình thường.`, { code: 'withdraw-late' })
    const over = (h: FlowableHistoricInstance): boolean => {
      if (!h.endTime) return false
      if (outcomeOf(h.endActivityId, h.deleteReason) !== 'withdrawn') throw new HttpError(409, `${T(terms, 'hoSo')} này đã kết thúc nên không rút lại được nữa.`, { code: 'withdraw-late' })
      return true
    }
    if (over(found)) return
    const { processDefinitionId } = found
    try {
      for (let turn = 1; ; turn++) {
        try {
          // Already suspended: an earlier try stopped halfway.
          if (!(await gw<{ suspended?: boolean }>(svc, runtime(pid))).suspended) {
            if (!await untouched(svc, pid, processDefinitionId)) throw late()
            await gw(svc, `${runtime(pid)}/variables`, { method: 'PUT', body: [{ name: WITHDRAWER_VAR, type: 'string', value: username }] })
            await gw(svc, runtime(pid), { method: 'PUT', body: { action: 'suspend' } })
          }
          break
        } catch (err) {
          if (err instanceof HttpError && err.code === 'withdraw-late') throw err
          // Somebody acted in the same moment, the case ended, or the answer was lost: look again.
          if (over(await history())) return
          if (turn === TURNS) throw err
        }
      }
      if (!await settle(svc, pid, processDefinitionId)) throw late()
    } catch (err) {
      if (err instanceof HttpError && err.code === 'withdraw-late') throw err
      log.error({ err, detail: (err as { detail?: unknown }).detail, pid }, 'withdrawal not confirmed')
      throw new HttpError(502, `Chưa rõ ${hoSo} đã được rút lại hay chưa. Hãy bấm rút lại lần nữa để hoàn tất.`, { code: 'withdraw-uncertain' })
    }
  }

  // Someone acts on a suspended case: when its sender is taking it back, the withdrawal is finished here, in case the server that
  // began it is gone. True: the case no longer runs.
  async function resumeWithdrawal(svc: string, pid: string, definitionId: string): Promise<boolean> {
    const vars = await gw<FlowableVariable[]>(svc, `${runtime(pid)}/variables`).catch((e) => { if (upstreamStatusOf(e) === 404) return null; throw e })
    return !vars || (Boolean(varsOf(vars)[WITHDRAWER_VAR]) && settle(svc, pid, definitionId))
  }

  return { untouched, withdraw, resumeWithdrawal }
}
