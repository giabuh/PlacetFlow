// SPDX-License-Identifier: Apache-2.0
import { observed } from './readiness.ts'
import { resolveOperation } from './operations.ts'
// The only door a plugin has to Flowable. A plugin calls /api/plugin/jobs/* with its own token; the BFF takes the external-worker
// job on its behalf, hands over only the inputs and config the block declares, checks the answer against the manifest and
// completes (or fails) the job. The plugin never sees a process id, an initiator or any other variable.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'
import type { Ctx } from '../index.ts'
import { definitionConfig, parsePlugins } from '../workflow/bpmn.ts'
import { topicOf, majorOf } from './manifest.ts'
import { getPlugin, logRun } from './registry.ts'
import type { PluginAcquireResponse, PluginCompletion, PluginContract, PluginDecl, PluginGw, PluginJobOkResponse, PluginManifest, PluginRow, PluginRunRow, PluginValueType } from './types.ts'

const enc = encodeURIComponent
// A maximal valid result (20 writes x 2000 chars) is ~240 KB when the plugin's JSON escapes non-ASCII text (Python's default).
const BODY = { bodyLimit: 256 * 1024 }
const isObj = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const reject: (why: string) => never = (why) => { throw new HttpError(400, why) }

// readId -> value of the form field it is bound to; a field the instance does not hold is null.
export const inputsFor = (decl: { inputs: Record<string, string> }, variables: Record<string, unknown>): Record<string, unknown> =>
  Object.fromEntries(Object.entries(decl.inputs).map(([readId, fieldId]) => [readId, Object.hasOwn(variables, fieldId) ? variables[fieldId] : null]))

// The answer must be exactly { port, writes } with a declared port and exactly the declared write ids, of their declared types.
export function checkResult(manifest: { ports: Array<{ id: string }>; writes: Array<{ id: string; type: PluginValueType }> }, body: unknown): PluginCompletion {
  if (!isObj(body) || Object.keys(body).some((k) => k !== 'port' && k !== 'writes') || !('port' in body) || !('writes' in body)) reject('Kết quả cần đúng hai mục port và writes')
  const { port, writes } = body
  if (typeof port !== 'string' || !manifest.ports.some((p) => p.id === port)) reject('port không nằm trong danh sách ports của tiện ích')
  if (!isObj(writes)) reject('writes phải là một đối tượng')
  const declared = new Map(manifest.writes.map((w) => [w.id, w.type]))
  for (const k of Object.keys(writes)) if (!declared.has(k)) reject(`writes có khóa không khai báo: ${k}`)
  for (const [id, type] of declared) {
    if (!Object.hasOwn(writes, id)) reject(`writes thiếu ${id}`)
    const v = writes[id]
    if (type === 'long' ? !Number.isSafeInteger(v) : !(typeof v === 'string' && v.length <= 2000)) reject(`writes.${id} sai kiểu hoặc quá dài (${type})`)
  }
  return { port, writes: { ...writes } as Record<string, string | number> }
}

// Same checks as checkResult, as data for tools that run without the BFF (scripts/plugin-thu.mts).
export function checkCompletion(manifest: { ports: Array<{ id: string }>; writes: Array<{ id: string; type: PluginValueType }> }, body: unknown): { ok: boolean; problems: string[] } {
  try { checkResult(manifest, body); return { ok: true, problems: [] } } catch (err) {
    if (err instanceof HttpError) return { ok: false, problems: [err.message] }
    throw err
  }
}

// Flowable REST variable types: string and long.
export const resultVariables = (elementId: string, manifest: { writes: Array<{ id: string; type: PluginValueType }> }, { port, writes }: PluginCompletion): Array<{ name: string; type: PluginValueType; value: string | number }> => [
  { name: `pl_${elementId}_port`, type: 'string', value: port },
  ...manifest.writes.map((w) => ({ name: `pl_${elementId}_${w.id}`, type: w.type, value: writes[w.id] })),
]

type DeclOfFn = (svc: string, definitionId: string, elementId: string) => Promise<PluginDecl | null>

// The XML of a definition never changes, so what is read from it is cached by definition id.
function defaultDeclOf(gw: PluginGw): DeclOfFn {
  const cache = new Map<string, PluginDecl[]>()
  return async (svc, definitionId, elementId) => {
    if (!cache.has(definitionId)) cache.set(definitionId, parsePlugins(await definitionConfig(gw, svc, definitionId)))
    return cache.get(definitionId)!.find((d) => d.task === elementId) ?? null
  }
}

// Only what the manifest declares: a read id it does not list is never sent.
const sentInputs = (op: PluginContract, decl: PluginDecl, variables: Record<string, unknown>): Record<string, string | number | boolean | null> => {
  const reads = new Set(op.reads.map((r) => r.id))
  return Object.fromEntries(Object.entries(inputsFor(decl, variables)).filter(([k]) => reads.has(k))) as Record<string, string | number | boolean | null>
}

type BrokerJob = {
  id: string
  processInstanceId: string
  processDefinitionId: string
  elementId: string
  retries?: number
  lockOwner?: string
}

type JobEntry = {
  processInstanceId: string
  elementId: string
  retries?: number
  inputs: Record<string, string | number | boolean | null>
}

export function pluginBroker(app: FastifyInstance, { gw, bffToken, deps = {} }: Pick<Ctx, 'gw' | 'bffToken' | 'deps'>): void {
  const db = { gw, bffToken }
  const declOf = deps.declOf as DeclOfFn | undefined ?? defaultDeclOf(gw)
  const variablesOf = async (svc: string, pid: string): Promise<Record<string, unknown>> =>
    Object.fromEntries((await gw<Array<{ name: string; value: unknown }>>(svc, `/workflow/runtime/process-instances/${enc(pid)}/variables`)).map((v) => [v.name, v.value]))
  const limit = { config: { rateLimit: { max: 120, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (req: FastifyRequest) => req.plugin.pluginId } } }

  const enabled = async (req: FastifyRequest): Promise<PluginRow> => {
    const pluginId = req.plugin?.pluginId
    const plugin = pluginId ? await getPlugin(db, pluginId) : null
    if (!plugin?.enabled) throw new HttpError(403, 'Tiện ích chưa được cài hoặc đang tắt')
    return plugin
  }
  const workerOf = (plugin: PluginRow): string => `plugin-${plugin.id}`
  // retries - 1, as the BFF's own retry workers do; out of retries Flowable parks the job as a dead letter.
  const failJob = async (plugin: PluginRow, jobId: string, entry: JobEntry, message: string): Promise<void> => {
    await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${enc(jobId)}/fail`, {
      method: 'POST',
      body: { workerId: workerOf(plugin), errorMessage: String(message).slice(0, 500), retries: Math.max((entry.retries ?? 3) - 1, 0), retryTimeout: 'PT1M' },
    })
  }
  const record = (plugin: PluginRow, jobId: string, entry: JobEntry, run: Pick<PluginRunRow, 'outcome' | 'port' | 'writes' | 'message'>): Promise<void> => logRun(db, {
    log: app.log, plugin_id: plugin.id, version: plugin.version, job_id: jobId,
    process_instance_id: entry.processInstanceId, element_id: entry.elementId, inputs: entry.inputs, ...run,
  })
  // The job as Flowable holds it: it must be locked by this plugin (Flowable answers 404 for an unknown job) and its element's declaration
  // must be this plugin at the installed major, so a plugin upgraded since acquiring cannot finish an old-major job.
  const own = async (plugin: PluginRow, jobId: string): Promise<JobEntry & { op: PluginContract }> => {
    const svc = await bffToken()
    const job = await gw<BrokerJob | null>(svc, `/workflow-jobs/jobs/${enc(jobId)}`)
    if (job?.lockOwner !== workerOf(plugin)) throw new HttpError(403, 'Việc này không thuộc tiện ích')
    const decl = await declOf(svc, job.processDefinitionId, job.elementId)
    if (!decl || decl.plugin !== plugin.id || decl.major !== majorOf(plugin.manifest.version)) throw new HttpError(403, 'Việc này không thuộc tiện ích')
    const op = resolveOperation(plugin.manifest, decl)
    if (!op) throw new HttpError(403, 'Thao tác hoặc phiên bản tiện ích không khớp')
    // For the run log only, so a failed read never blocks the job ({} since plugin_run.inputs is NOT NULL).
    // shortcut: recomputed now, so a parallel branch that changed a bound field since acquire shows its new value; store inputs at acquire if that matters.
    const inputs = await variablesOf(svc, job.processInstanceId).then((v) => sentInputs(op, decl, v), () => ({}))
    return { processInstanceId: job.processInstanceId, elementId: job.elementId, retries: job.retries, inputs, op }
  }

  app.post('/api/plugin/jobs/acquire', { ...BODY, ...limit }, async (req): Promise<PluginAcquireResponse> => {
    const plugin = await enabled(req)
    const reported = req.headers['x-placetflow-version']
    if (reported !== undefined && reported !== plugin.version) throw new HttpError(409,'Phiên bản tiến trình không khớp tiện ích đã cài.')
    const topic = topicOf(plugin.manifest)
    const svc = await bffToken()
    const [job] = await gw<BrokerJob[]>(svc, '/workflow-jobs/acquire/jobs', {
      method: 'POST', body: { topic, workerId: workerOf(plugin), lockDuration: 'PT5M', numberOfTasks: 1 },
    })
    observed(app,plugin,reported)
    if (!job) return { jobs: [] }
    const entry: JobEntry & { pluginId: string; topic: string } = { pluginId: plugin.id, topic, processInstanceId: job.processInstanceId, elementId: job.elementId, retries: job.retries, inputs: {} }
    try {
      const decl = await declOf(svc, job.processDefinitionId, job.elementId)
      if (!decl || decl.plugin !== plugin.id || decl.major !== majorOf(plugin.manifest.version)) throw new Error('Khai báo bước tiện ích không khớp với tiện ích đã cài')
      const op = resolveOperation(plugin.manifest, decl)
      if (!op) throw new Error('Thao tác hoặc phiên bản tiện ích không khớp')
      entry.inputs = sentInputs(op, decl, await variablesOf(svc, job.processInstanceId))
      // Only what the manifest declares: a config id it does not list is never sent.
      const keys = new Set(op.config.map((c) => c.id))
      const config = Object.fromEntries(Object.entries(decl.config).filter(([k]) => keys.has(k)))
      return { jobs: [{ jobId: job.id, ...(decl.operation ? { operation: decl.operation, version: decl.version } : {}), config, inputs: entry.inputs }] }
    } catch (err) {
      // Never leave the job locked for five minutes because the BFF could not prepare it.
      app.log.error({ err, detail: (err as { detail?: unknown }).detail, job: job.id, plugin: plugin.id }, 'plugin job not prepared')
      await failJob(plugin, job.id, entry, 'Không chuẩn bị được dữ liệu cho tiện ích').catch((e) => app.log.error({ err: e, job: job.id }, 'plugin job fail report'))
      await record(plugin, job.id, entry, { outcome: 'failed', message: 'Không chuẩn bị được dữ liệu cho tiện ích' })
      return { jobs: [] }
    }
  })

  app.post('/api/plugin/jobs/:jobId/complete', { ...BODY, ...limit }, async (req): Promise<PluginJobOkResponse> => {
    const plugin = await enabled(req)
    const { jobId } = req.params as { jobId: string }
    const entry = await own(plugin, jobId)
    let result: PluginCompletion
    try { result = checkResult(entry.op, req.body) } catch (err) {
      await failJob(plugin, jobId, entry, (err as Error).message).catch((e) => app.log.error({ err: e, job: jobId }, 'plugin job fail report'))
      await record(plugin, jobId, entry, { outcome: 'rejected', message: (err as Error).message.slice(0, 500) })
      throw err
    }
    // A Flowable error here propagates as a failure: the job stays locked so the plugin may try again.
    await gw(await bffToken(), `/workflow-jobs/acquire/jobs/${enc(jobId)}/complete`, {
      method: 'POST', body: { workerId: workerOf(plugin), variables: resultVariables(entry.elementId, entry.op, result) },
    })
    await record(plugin, jobId, entry, { outcome: 'done', port: result.port, writes: result.writes })
    return { ok: true }
  })

  app.post('/api/plugin/jobs/:jobId/fail', { ...BODY, ...limit }, async (req): Promise<PluginJobOkResponse> => {
    const plugin = await enabled(req)
    const { jobId } = req.params as { jobId: string }
    const entry = await own(plugin, jobId)
    const message = (req.body as { message?: unknown } | null)?.message
    if (typeof message !== 'string' || message.trim() === '' || message.length > 500) throw new HttpError(400, 'message là chuỗi không rỗng, tối đa 500 ký tự')
    await failJob(plugin, jobId, entry, message)
    await record(plugin, jobId, entry, { outcome: 'failed', message })
    return { ok: true }
  })
}
