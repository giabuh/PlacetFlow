// SPDX-License-Identifier: Apache-2.0
// Flowable external-worker loop shared by the BFF's background steps. A failing handler never leaves
// the job hanging: it is completed with workerError (or, for retry workers, handed back to Flowable for a retry)
// and the process moves on.
import { gw as platformGw, bffToken as platformBffToken } from '../infra/platform.ts'
import type { FlowableJob, FlowableVariable, GwCall, LogFn } from './types.ts'

// Fixed operational message for technical worker errors, with HTTP status code when available.
// Never exposes raw exception text, internal URLs, hostnames, SQL, HTML or secrets.
export const TECHNICAL_ERROR_MESSAGE = 'Lỗi kỹ thuật khi thực hiện bước tự động'

export function extractHttpStatus(text: unknown): number | null {
  if (text == null) return null
  const m = String(text).match(/(?:->\s*|HTTP\s+|status(?:Code)?\s*[:=]\s*)([45]\d{2})\b/i)
  return m ? Number(m[1]) : null
}

export function formatTechnicalError(raw: unknown, fallbackStatus: number | null = null): string {
  const status = extractHttpStatus(raw)
    ?? (Number.isInteger(fallbackStatus) && fallbackStatus! >= 400 && fallbackStatus! <= 599 ? fallbackStatus : null)
  return status ? `${TECHNICAL_ERROR_MESSAGE} (HTTP ${status})` : TECHNICAL_ERROR_MESSAGE
}

type ErrorLike = { detail?: unknown; message?: unknown; status?: number }

export function workerErrorMessage(e: unknown): string {
  const status = extractHttpStatus((e as ErrorLike | null | undefined)?.detail)
    ?? extractHttpStatus((e as ErrorLike | null | undefined)?.message)
    ?? (Number.isInteger((e as ErrorLike | null | undefined)?.status) && (e as ErrorLike).status! >= 400 && (e as ErrorLike).status! <= 599 ? (e as ErrorLike).status! : null)
  return status ? `${TECHNICAL_ERROR_MESSAGE} (HTTP ${status})` : TECHNICAL_ERROR_MESSAGE
}

export type WorkerHandler = (job: FlowableJob, vars: Record<string, unknown>) => Promise<FlowableVariable[]>

export type PollOnceOptions = {
  topic: string
  handler: WorkerHandler
  log: { error: LogFn }
  workerId?: string
  retry?: boolean
  untilDone?: boolean
  retryTimeout?: string
  gw?: GwCall
  bffToken?: () => Promise<string>
}

export async function pollOnce({
  topic,
  handler,
  log,
  workerId = `bff-${process.pid}`,
  retry = false,
  untilDone = false,
  retryTimeout = 'PT1M',
  gw = platformGw,
  bffToken = platformBffToken,
}: PollOnceOptions): Promise<number> {
  const svc = await bffToken()
  const jobs = await gw(svc, '/workflow-jobs/acquire/jobs', {
    method: 'POST',
    body: { topic, lockDuration: 'PT5M', numberOfTasks: 1, workerId },
  }) as FlowableJob[]
  for (const job of jobs) {
    let variables: FlowableVariable[]
    try {
      const list = await gw(svc, `/workflow/runtime/process-instances/${encodeURIComponent(job.processInstanceId)}/variables`) as FlowableVariable[]
      variables = await handler(job, Object.fromEntries(list.map((v) => [v.name, v.value])))
    } catch (e) {
      log.error({ err: e, detail: (e as ErrorLike).detail, job: job.id, topic }, 'worker failed')
      if (retry) {
        // Completing without the handler's variables would break the next step (e.g. DMN on missing lookups, or
        // gwIssued routing a technical outage into notIssued -> bgdReview): hand the job back; Flowable retries it a
        // minute later, then parks it as a dead-letter job. An untilDone handler is idempotent and never runs out of retries.
        const retries = untilDone ? Math.max(job.retries ?? 3, 1) : Math.max((job.retries ?? 3) - 1, 0)
        try {
          await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${job.id}/fail`, {
            method: 'POST',
            body: { workerId, errorMessage: workerErrorMessage(e), retries, ...(retryTimeout ? { retryTimeout } : {}) },
          })
        } catch (failErr) {
          // The lock expires on its own (lockDuration): the job comes back then, without a retry being spent.
          log.error({ err: failErr, detail: (failErr as ErrorLike).detail, job: job.id, topic }, 'worker fail report')
        }
        continue
      }
      variables = [{ name: 'workerError', type: 'string', value: workerErrorMessage(e) }]
    }
    await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${job.id}/complete`, {
      method: 'POST',
      body: { workerId, variables },
    })
  }
  return jobs.length
}

export function startWorker(topic: string, handler: WorkerHandler, log: { error: LogFn }, { retry = false, untilDone = false }: { retry?: boolean; untilDone?: boolean } = {}): void {
  const workerId = `bff-${process.pid}`
  const tick = async () => {
    let busy = false
    try {
      busy = (await pollOnce({ topic, handler, log, workerId, retry, untilDone })) > 0
    } catch (e) {
      busy = false
      log.error({ err: e, detail: (e as ErrorLike).detail, topic }, 'worker loop')
    }
    // A job just ran: ask again at once, so a queue drains at handler speed; sleep only when idle or failing.
    setTimeout(tick, busy ? 0 : 3000)
  }
  tick()
}
