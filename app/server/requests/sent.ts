// SPDX-License-Identifier: Apache-2.0
// What became of a submission whose answer was lost, by the id the form gave it. Asking never starts a case: sending again could,
// with values the person has changed since. A case found here joins the sender's list, as sending again would do (once.ts, registers/cases.ts).
import type { Ctx } from '../index.ts'
import { HttpError } from '../errors.ts'
import { t } from '../org/terms.ts'
import { startedAs } from '../registers/cases.ts'
import { instanceProcess, varsOf } from './instances.ts'
import type { RequestRow, SentResponse } from './types.ts'

type Line = { id: string; run: string | null; process_key: string }
// SQL 049 holds the submissions that keep no register row, SQL 048 the others.
const STORES = [['request', 'request_start', 'person'], ['register', 'register_case', 'actor']] as const

export async function whatBecame({ gw, words, log }: Pick<Ctx, 'gw' | 'words' | 'log'>, svc: string, username: string, requestId: string): Promise<SentResponse> {
  async function ofLine(kind: string, line: Line): Promise<SentResponse> {
    const rpc = <T>(name: string, body: Record<string, unknown>) => gw<T>(svc, `/data/rpc/${kind}_${name}`, { method: 'POST', body: { p_id: line.id, ...body } })
    const first = line.run ? undefined : await startedAs(gw, svc, line.id)
    const run = line.run ?? first?.id
    if (run) {
      const row = await rpc<RequestRow | null>('attach', { p_run: run, p_title: String(varsOf(first?.variables).title ?? instanceProcess(first) ?? line.process_key) })
      return row ? { state: 'received', process_instance_id: row.process_instance_id } : { state: 'gone' }
    }
    // Ten minutes without a trace: it never reached the engine. Claimed first, so no press that is sending it now loses its line.
    const turn = await rpc<boolean | string>('retry', {})
    if (turn === false || turn === 'wait') return { state: 'waiting' }
    // Any other word: the register no longer takes it and has let it go by itself.
    // Not released: another press found its case meanwhile, and the next question names it.
    if ((turn === true || turn === 'retry') && !await rpc<boolean>('release', {})) return { state: 'waiting' }
    return { state: 'none' }
  }
  try {
    // Both can hold the id, when the application got or lost its register between two tries.
    const found = await Promise.all(STORES.map(async ([kind, table, who]) => {
      const lines = await gw<Line[]>(svc, `/data/${table}?select=id,run,process_key&${who}=eq.${encodeURIComponent(username)}&request=eq.${requestId}`)
      return Promise.all(lines.map((line) => ofLine(kind, line)))
    }))
    const states = found.flat()
    // No line: let go since, because the engine refused it or it never arrived.
    for (const state of ['received', 'waiting', 'gone']) { const s = states.find((x) => x.state === state); if (s) return s }
    return { state: 'none' }
  } catch (err) {
    log.warn({ err, requestId }, 'earlier start not verified')
    throw new HttpError(502, 'Chưa kiểm tra được lần gửi trước của ' + t(await words(), 'deNghi') + ' này. Thử lại sau ít phút.', { code: 'start-uncertain' })
  }
}
