// SPDX-License-Identifier: Apache-2.0
// Flowable external-worker loop shared by the BFF's background steps. A failing handler never leaves
// the job hanging: it is completed with workerError (or, for retry workers, handed back to Flowable for a retry)
// and the process moves on.
import { gw, bffToken } from '../infra/platform.js'

export function startWorker(topic, handler, log, { retry = false, untilDone = false } = {}) {
  const workerId = `bff-${process.pid}`
  const tick = async () => {
    let busy = false
    try {
      const svc = await bffToken()
      const jobs = await gw(svc, '/workflow-jobs/acquire/jobs', {
        method: 'POST',
        body: { topic, lockDuration: 'PT5M', numberOfTasks: 1, workerId },
      })
      busy = jobs.length > 0
      for (const job of jobs) {
        let variables
        try {
          const list = await gw(svc, `/workflow/runtime/process-instances/${encodeURIComponent(job.processInstanceId)}/variables`)
          variables = await handler(job, Object.fromEntries(list.map((v) => [v.name, v.value])))
        } catch (e) {
          log.error({ err: e, detail: e.detail, job: job.id, topic }, 'worker failed')
          if (retry) {
            // Completing without the handler's variables would break the next step (a DMN on missing lookups):
            // hand the job back; Flowable retries it a minute later, then parks it as a dead-letter job. An untilDone handler is
            // idempotent and its work must not be lost: its job never runs out of retries.
            const retries = untilDone ? Math.max(job.retries ?? 3, 1) : Math.max((job.retries ?? 3) - 1, 0)
            try {
              await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${job.id}/fail`, {
                method: 'POST',
                body: { workerId, errorMessage: String(e.message).slice(0, 500), retries, retryTimeout: 'PT1M' },
              })
            } catch (failErr) {
              // The lock expires on its own (lockDuration): the job comes back then, without a retry being spent.
              log.error({ err: failErr, detail: failErr.detail, job: job.id, topic }, 'worker fail report')
            }
            continue
          }
          variables = [{ name: 'workerError', type: 'string', value: String(e.message).slice(0, 500) }]
        }
        await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${job.id}/complete`, {
          method: 'POST',
          body: { workerId, variables },
        })
      }
    } catch (e) {
      busy = false
      log.error({ err: e, detail: e.detail, topic }, 'worker loop')
    }
    // A job just ran: ask again at once, so a queue drains at handler speed; sleep only when idle or failing.
    setTimeout(tick, busy ? 0 : 3000)
  }
  tick()
}
