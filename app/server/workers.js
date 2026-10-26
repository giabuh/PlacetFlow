// SPDX-License-Identifier: Apache-2.0
// Flowable external-worker loop shared by the BFF's background steps. A failing handler never leaves
// the job hanging: it is completed with workerError and the process moves on to people.
import { gw, bffToken } from './platform.js'

export function startWorker(topic, handler, log) {
  const workerId = `bff-${process.pid}`
  const tick = async () => {
    try {
      const svc = await bffToken()
      const jobs = await gw(svc, '/workflow-jobs/acquire/jobs', {
        method: 'POST',
        body: { topic, lockDuration: 'PT5M', numberOfTasks: 1, workerId },
      })
      for (const job of jobs) {
        let variables
        try {
          const list = await gw(svc, `/workflow/runtime/process-instances/${encodeURIComponent(job.processInstanceId)}/variables`)
          variables = await handler(job, Object.fromEntries(list.map((v) => [v.name, v.value])))
        } catch (e) {
          log.error({ err: e, detail: e.detail, job: job.id, topic }, 'worker failed')
          variables = [{ name: 'workerError', type: 'string', value: String(e.message).slice(0, 500) }]
        }
        await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${job.id}/complete`, {
          method: 'POST',
          body: { workerId, variables },
        })
      }
    } catch (e) {
      log.error({ err: e, detail: e.detail, topic }, 'worker loop')
    }
    setTimeout(tick, 3000)
  }
  tick()
}
