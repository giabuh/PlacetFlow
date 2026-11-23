// SPDX-License-Identifier: Apache-2.0
// The only door a plugin has to Flowable. A plugin calls /api/plugin/jobs/* with its own token; the BFF takes the external-worker
// job on its behalf, hands over only the inputs and config the block declares, checks the answer against the manifest and
// completes (or fails) the job. The plugin never sees a process id, an initiator or any other variable.
import { HttpError } from '../errors.js'
import { definitionConfig, parsePlugins } from '../workflow/bpmn.js'
import { topicOf, majorOf } from './manifest.js'
import { getPlugin, logRun } from './registry.js'

const enc = encodeURIComponent
const BODY = { bodyLimit: 128 * 1024 }
const LOCK_MS = 5 * 60 * 1000
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const reject = (why) => { throw new HttpError(400, why) }

// readId -> value of the form field it is bound to; a field the instance does not hold is null.
export const inputsFor = (decl, variables) =>
  Object.fromEntries(Object.entries(decl.inputs).map(([readId, fieldId]) => [readId, Object.hasOwn(variables, fieldId) ? variables[fieldId] : null]))

// The answer must be exactly { port, writes } with a declared port and exactly the declared write ids, of their declared types.
export function checkResult(manifest, body) {
  if (!isObj(body) || Object.keys(body).some((k) => k !== 'port' && k !== 'writes') || !('port' in body) || !('writes' in body)) reject('Kết quả cần đúng hai mục port và writes')
  const { port, writes } = body
  if (typeof port !== 'string' || !manifest.ports.some((p) => p.id === port)) reject('port không nằm trong danh sách ports của plugin')
  if (!isObj(writes)) reject('writes phải là một đối tượng')
  const declared = new Map(manifest.writes.map((w) => [w.id, w.type]))
  for (const k of Object.keys(writes)) if (!declared.has(k)) reject(`writes có khóa không khai báo: ${k}`)
  for (const [id, type] of declared) {
    if (!Object.hasOwn(writes, id)) reject(`writes thiếu ${id}`)
    const v = writes[id]
    if (type === 'long' ? !Number.isSafeInteger(v) : !(typeof v === 'string' && v.length <= 2000)) reject(`writes.${id} sai kiểu hoặc quá dài (${type})`)
  }
  return { port, writes: { ...writes } }
}

// Flowable REST variable types: string and long.
export const resultVariables = (elementId, manifest, { port, writes }) => [
  { name: `pl_${elementId}_port`, type: 'string', value: port },
  ...manifest.writes.map((w) => ({ name: `pl_${elementId}_${w.id}`, type: w.type, value: writes[w.id] })),
]

// The XML of a definition never changes, so what is read from it is cached by definition id.
function defaultDeclOf(gw) {
  const cache = new Map()
  return async (svc, definitionId, elementId) => {
    if (!cache.has(definitionId)) cache.set(definitionId, parsePlugins(await definitionConfig(gw, svc, definitionId)))
    return cache.get(definitionId).find((d) => d.task === elementId) ?? null
  }
}

export function pluginBroker(app, { gw, bffToken, deps = {} }) {
  const db = { gw, bffToken }
  const declOf = deps.declOf ?? defaultDeclOf(gw)
  // The jobs this BFF handed out, by job id: which plugin holds each and what it needs to finish. Flowable's external-job API has no
  // way to read a job back, and the job response carries everything we need. After a restart an entry is gone: the plugin gets 404,
  // its lock runs out (PT5M) and the job is offered again. shortcut: one BFF instance; with several, move this table to the database.
  const held = new Map()
  const limit = { config: { rateLimit: { max: 120, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req) => req.plugin.pluginId } } }

  const enabled = async (req) => {
    const pluginId = req.plugin?.pluginId
    const plugin = pluginId ? await getPlugin(db, pluginId) : null
    if (!plugin?.enabled) throw new HttpError(403, 'Plugin chưa được cài hoặc đang tắt')
    return plugin
  }
  const workerOf = (plugin) => `plugin-${plugin.id}`
  // retries - 1, as the BFF's own retry workers do; out of retries Flowable parks the job as a dead letter.
  const failJob = async (plugin, jobId, entry, message) => {
    await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${enc(jobId)}/fail`, {
      method: 'POST',
      body: { workerId: workerOf(plugin), errorMessage: String(message).slice(0, 500), retries: Math.max((entry.retries ?? 3) - 1, 0), retryTimeout: 'PT1M' },
    })
  }
  const record = (plugin, jobId, entry, run) => logRun(db, {
    log: app.log, plugin_id: plugin.id, version: plugin.version, job_id: jobId,
    process_instance_id: entry.processInstanceId, element_id: entry.elementId, inputs: entry.inputs, ...run,
  })
  // A job this plugin holds: another plugin's job is 403, an unknown one 404, and a plugin upgraded to a new major since acquiring may not finish it.
  const own = (plugin, jobId) => {
    const entry = held.get(jobId)
    if (!entry) throw new HttpError(404, 'Không tìm thấy việc đang giữ')
    if (entry.pluginId !== plugin.id || entry.topic !== topicOf(plugin.manifest)) throw new HttpError(403, 'Việc này không thuộc plugin')
    return entry
  }

  app.post('/api/plugin/jobs/acquire', { ...BODY, ...limit }, async (req) => {
    const plugin = await enabled(req)
    const topic = topicOf(plugin.manifest)
    const svc = await bffToken()
    const now = Date.now()
    for (const [id, e] of held) if (e.until < now) held.delete(id)
    const [job] = await gw(svc, '/workflow-jobs/acquire/jobs', {
      method: 'POST', body: { topic, workerId: workerOf(plugin), lockDuration: 'PT5M', numberOfTasks: 1 },
    })
    if (!job) return { jobs: [] }
    const entry = { pluginId: plugin.id, topic, processInstanceId: job.processInstanceId, elementId: job.elementId, retries: job.retries, until: now + LOCK_MS, inputs: {} }
    try {
      const decl = await declOf(svc, job.processDefinitionId, job.elementId)
      if (!decl || decl.plugin !== plugin.id || decl.major !== majorOf(plugin.manifest.version)) throw new Error('Khai báo khối plugin không khớp với plugin đã cài')
      const list = await gw(svc, `/workflow/runtime/process-instances/${enc(job.processInstanceId)}/variables`)
      const variables = Object.fromEntries(list.map((v) => [v.name, v.value]))
      // Only what the manifest declares: a read id or config id it does not list is never sent.
      const reads = new Set(plugin.manifest.reads.map((r) => r.id))
      const keys = new Set(plugin.manifest.config.map((c) => c.id))
      entry.inputs = Object.fromEntries(Object.entries(inputsFor(decl, variables)).filter(([k]) => reads.has(k)))
      const config = Object.fromEntries(Object.entries(decl.config).filter(([k]) => keys.has(k)))
      held.set(job.id, entry)
      return { jobs: [{ jobId: job.id, config, inputs: entry.inputs }] }
    } catch (err) {
      // Never leave the job locked for five minutes because the BFF could not prepare it.
      app.log.error({ err, detail: err.detail, job: job.id, plugin: plugin.id }, 'plugin job not prepared')
      await failJob(plugin, job.id, entry, 'Không chuẩn bị được dữ liệu cho plugin').catch((e) => app.log.error({ err: e, job: job.id }, 'plugin job fail report'))
      await record(plugin, job.id, entry, { outcome: 'failed', message: 'Không chuẩn bị được dữ liệu cho plugin' })
      return { jobs: [] }
    }
  })

  app.post('/api/plugin/jobs/:jobId/complete', { ...BODY, ...limit }, async (req) => {
    const plugin = await enabled(req)
    const { jobId } = req.params
    const entry = own(plugin, jobId)
    let result
    try { result = checkResult(plugin.manifest, req.body) } catch (err) {
      await failJob(plugin, jobId, entry, err.message).catch((e) => app.log.error({ err: e, job: jobId }, 'plugin job fail report'))
      held.delete(jobId)
      await record(plugin, jobId, entry, { outcome: 'rejected', message: err.message.slice(0, 500) })
      throw err
    }
    // A Flowable error here propagates as a failure: the job stays held so the plugin may try again.
    await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${enc(jobId)}/complete`, {
      method: 'POST', body: { workerId: workerOf(plugin), variables: resultVariables(entry.elementId, plugin.manifest, result) },
    })
    held.delete(jobId)
    await record(plugin, jobId, entry, { outcome: 'done', port: result.port, writes: result.writes })
    return { ok: true }
  })

  app.post('/api/plugin/jobs/:jobId/fail', { ...BODY, ...limit }, async (req) => {
    const plugin = await enabled(req)
    const { jobId } = req.params
    const entry = own(plugin, jobId)
    const message = req.body?.message
    if (typeof message !== 'string' || message.trim() === '' || message.length > 500) throw new HttpError(400, 'message là chuỗi không rỗng, tối đa 500 ký tự')
    await failJob(plugin, jobId, entry, message)
    held.delete(jobId)
    await record(plugin, jobId, entry, { outcome: 'failed', message })
    return { ok: true }
  })
}
