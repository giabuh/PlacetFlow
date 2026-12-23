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

  async function suspend(svc: string, pid: string): Promise<void> {
    if (!(await gw<{ suspended?: boolean }>(svc, runtime(pid))).suspended) await gw(svc, runtime(pid), { method: 'PUT', body: { action: 'suspend' } })
  }

  // A withdrawal given up takes its mark along, else a suspension by an operator later on would pass for one. The engine changes no variable
  // while the case is suspended: a mark that is still needed stays.
  async function unmark(svc: string, pid: string): Promise<void> {
    for (let turn = 1; turn <= TURNS; turn++) {
      const left = await gw(svc, `${runtime(pid)}/variables/${WITHDRAWER_VAR}`, { method: 'DELETE' }).then(() => null, (err) => upstreamStatusOf(err) === 404 ? null : err)
      if (!left) return
      if (turn === TURNS) log.warn({ err: left, pid }, 'mark of a withdrawal not removed')
    }
  }

  // The sender and whoever acts on the step may both be here. The engine refuses the second of two, in more ways than one: what counts is
  // where the case stands then (null: it is over).
  async function change(svc: string, pid: string, call: () => Promise<unknown>, done: (now: { suspended?: boolean } | null) => boolean): Promise<void> {
    await call().catch(async (e) => {
      const now = await gw<{ suspended?: boolean }>(svc, runtime(pid)).catch((err) => { if (upstreamStatusOf(err) === 404) return null; throw e })
      if (!done(now)) throw e
    })
  }

  // Ends a suspended case, or lets it run on when somebody was first (false). Every part may be done twice, so whoever finds a case
  // left halfway finishes it.
  async function settle(svc: string, pid: string, definitionId: string): Promise<boolean> {
    if (!await untouched(svc, pid, definitionId)) {
      await change(svc, pid, () => gw(svc, runtime(pid), { method: 'PUT', body: { action: 'activate' } }), (now) => !now?.suspended)
      await unmark(svc, pid)
      return false
    }
    // Before the case ends: afterwards nobody would come back for the row.
    await gw(svc, '/data/rpc/register_withdraw', { method: 'POST', body: { p_run: pid } })
    await change(svc, pid, () => gw(svc, `${runtime(pid)}?deleteReason=${WITHDRAWN}`, { method: 'DELETE' }), (now) => !now)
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
    const held = varsOf(vars.data.map((x) => x.variable))
    if (held.initiator !== username || !rows.length) throw new HttpError(403, `Chỉ ${t(terms, 'nguoiGui')} được rút lại ${hoSo} này`)
    const late = () => new HttpError(409, `Đã có người xử lý ${hoSo} này nên không rút lại được nữa. ${T(terms, 'hoSo')} vẫn đi tiếp như bình thường.`, { code: 'withdraw-late' })
    const paused = () => new HttpError(409, `${T(terms, 'hoSo')} này đang được tạm dừng nên chưa rút lại được. Hãy hỏi người quản trị ${t(terms, 'quyTrinh')}.`, { code: 'withdraw-paused' })
    const refused = (err: unknown): boolean => err instanceof HttpError && ['withdraw-late', 'withdraw-paused'].includes(err.code ?? '')
    const over = (h: FlowableHistoricInstance): boolean => {
      if (!h.endTime) return false
      if (outcomeOf(h.endActivityId, h.deleteReason) !== 'withdrawn') throw new HttpError(409, `${T(terms, 'hoSo')} này đã kết thúc nên không rút lại được nữa.`, { code: 'withdraw-late' })
      return true
    }
    if (over(found)) return
    const { processDefinitionId } = found
    let marked = Boolean(held[WITHDRAWER_VAR])
    try {
      for (let turn = 1; ; turn++) {
        try {
          if ((await gw<{ suspended?: boolean }>(svc, runtime(pid))).suspended) {
            // With their mark an earlier try stopped halfway. Without it an operator suspended the case, and that stands.
            if (varsOf(await gw<FlowableVariable[]>(svc, `${runtime(pid)}/variables`))[WITHDRAWER_VAR] !== username) throw paused()
          } else {
            if (!await untouched(svc, pid, processDefinitionId)) {
              if (marked) await unmark(svc, pid)
              throw late()
            }
            marked = true
            await gw(svc, `${runtime(pid)}/variables`, { method: 'PUT', body: [{ name: WITHDRAWER_VAR, type: 'string', value: username }] })
            await suspend(svc, pid)
          }
          break
        } catch (err) {
          if (refused(err)) throw err
          // Somebody acted in the same moment, the case ended, or the answer was lost: look again.
          if (over(await history())) return
          if (turn === TURNS) throw err
        }
      }
      if (!await settle(svc, pid, processDefinitionId)) throw late()
    } catch (err) {
      if (refused(err)) throw err
      // Never suspended: nothing is left for anyone to finish.
      if (marked && await gw<{ suspended?: boolean }>(svc, runtime(pid)).then((now) => !now.suspended, () => false)) await unmark(svc, pid)
      log.error({ err, detail: (err as { detail?: unknown }).detail, pid }, 'withdrawal not confirmed')
      throw new HttpError(502, `Chưa rõ ${hoSo} đã được rút lại hay chưa. Hãy bấm rút lại lần nữa để hoàn tất.`, { code: 'withdraw-uncertain' })
    }
  }

  // The engine refused someone's completion. When the sender is taking the case back, the withdrawal is finished here, in case the server
  // that began it is gone. True: the case no longer runs.
  async function resumeWithdrawal(svc: string, pid: string, definitionId: string): Promise<boolean> {
    for (let turn = 1; ; turn++) {
      try {
        const vars = await gw<FlowableVariable[]>(svc, `${runtime(pid)}/variables`)
        if (!varsOf(vars)[WITHDRAWER_VAR]) return false
        await suspend(svc, pid)
        break
      } catch (e) {
        if (upstreamStatusOf(e) === 404) return true
        if (turn === TURNS) throw e
      }
    }
    return settle(svc, pid, definitionId)
  }

  return { untouched, withdraw, resumeWithdrawal }
}
