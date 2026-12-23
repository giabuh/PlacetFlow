// SPDX-License-Identifier: Apache-2.0
// Starts a case that keeps no register row, and writes its line in api.requests. With a request id the submission is reserved in
// SQL 049 first and the engine gets the reservation as its business key, so sending again finds the first case, on any server and
// after a restart (registers/cases.ts does the same with SQL 048 for a case that keeps a register row).
import { setTimeout as sleep } from 'node:timers/promises'
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { t } from '../org/terms.ts'
import { digestOf, gone, otherValues, startedAs, type Instance } from '../registers/cases.ts'
import { UNDONE, upstreamStatusOf } from './access.ts'
import { varsOf } from './instances.ts'
import type { FlowableProcessInstance, RequestRow } from './types.ts'

// A second press while the first is still being answered waits this long for the case.
const LOOKS = 4, LOOK_MS = 500

type Sent = { username: string; processKey: string; title: unknown; values: Record<string, unknown>; requestId?: string; sameById?: boolean }
type Start = (businessKey?: string) => Promise<FlowableProcessInstance>
type Held = { state: 'reserved' | 'repeat' | 'conflict' | 'busy'; id: string; run?: string | null }

export const startOnce = (ctx: Pick<Ctx, 'gw' | 'words' | 'log'>, svc: string, sent: Sent, start: Start): Promise<RequestRow> =>
  sent.requestId ? startReserved(ctx, svc, { ...sent, requestId: sent.requestId }, start) : startPlain(ctx, svc, sent, start)

async function startPlain({ gw, log }: Pick<Ctx, 'gw' | 'log'>, svc: string, { username, processKey, title }: Sent, start: Start): Promise<RequestRow> {
  const pi = await start()
  try {
    // Through the service token: only the BFF may write these rows (app/sql/001_app.sql), and the split check reads them.
    const [row] = await gw<RequestRow[]>(svc, '/data/requests', { method: 'POST',
      body: { owner: username, process_instance_id: pi.id, process_key: pi.processDefinitionKey ?? processKey, title: title ?? pi.processDefinitionName ?? pi.processDefinitionId } })
    return row
  } catch (err) {
    // Without its row nobody could see the process, so undo it.
    await gw(svc, `/workflow/runtime/process-instances/${encodeURIComponent(pi.id)}?deleteReason=${UNDONE}`, { method: 'DELETE' }).catch((e) => log.error(e))
    throw err
  }
}

async function startReserved({ gw, words, log }: Pick<Ctx, 'gw' | 'words' | 'log'>, svc: string, s: Sent & { requestId: string }, start: Start): Promise<RequestRow> {
  const rpc = <T>(name: string, body: Record<string, unknown>) => gw<T>(svc, '/data/rpc/' + name, { method: 'POST', body })
  const terms = await words()
  const uncertain = () => new HttpError(502, 'Chưa xác nhận được ' + t(terms, 'deNghi') + ' đã gửi hay chưa. Gửi lại để kiểm tra, hệ thống không tạo trùng.', { code: 'start-uncertain' })
  const reserve = () => rpc<Held>('request_reserve', { p_person: s.username, p_request: s.requestId, p_process: s.processKey, p_digest: digestOf(s) })
  let held = await reserve()

  const known = async (): Promise<Instance | undefined> => startedAs(gw, svc, held.id).catch((err) => { log.warn({ err, held: held.id }, 'start not verified'); throw uncertain() })
  const attach = (run: string, title?: unknown) => rpc<RequestRow | null>('request_attach', { p_id: held.id, p_run: run, p_title: String(title ?? s.processKey) })
  async function begin(): Promise<FlowableProcessInstance | Instance> {
    try { return await start(held.id) } catch (err) {
      const status = upstreamStatusOf(err)
      const refused = [400, 401, 403, 404, 409, 429].includes(status)
      const found = refused ? undefined : await known()
      if (found) return found
      // An answered error with no instance behind it did not start. Anything else may still arrive.
      if (!refused && status !== 500) { log.warn({ err, held: held.id }, 'start uncertain'); throw uncertain() }
      await rpc('request_release', { p_id: held.id }).catch((e) => log.error(e))
      throw err
    }
  }
  async function earlier(): Promise<FlowableProcessInstance | Instance | { id: string }> {
    for (let look = 1; ; look++) {
      if (held.state === 'reserved') return begin() // the first press was refused and let go
      if (held.state === 'conflict') throw await otherValues(terms, held.run ?? await known(), (run, title) => attach(run, title)
        .catch((err) => { log.error({ err, held: held.id, run }, 'case not recorded'); throw uncertain() }))
      if (held.run) return { id: held.run }
      if (held.state === 'repeat') {
        const found = await known()
        if (found) return found
        if (await rpc<boolean>('request_retry', { p_id: held.id })) return begin()
      }
      if (look === LOOKS) throw new HttpError(409, 'Hệ thống đang nhận ' + t(terms, 'deNghi') + ' này. Đợi ít phút rồi gửi lại để kiểm tra.', { code: 'start-pending' })
      await sleep(LOOK_MS)
      held = await reserve()
    }
  }
  const instance: Pick<Instance, 'id' | 'processDefinitionName' | 'variables'> = held.state === 'reserved' ? await begin() : await earlier()
  const record = () => attach(instance.id, varsOf(instance.variables).title ?? s.title ?? instance.processDefinitionName)
  // Safe to call twice. If both answers are lost, the sender's next try completes it.
  const row = await record().catch(record).catch((err) => { log.error({ err, held: held.id, run: instance.id }, 'case not recorded'); throw uncertain() })
  if (!row) throw gone()
  return row
}
