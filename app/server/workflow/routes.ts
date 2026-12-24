// SPDX-License-Identifier: Apache-2.0
// Process administration: list what is deployed, upload a BPMN with its DMN tables through the validator, and preview
// a package before it replaces a version.
import type { FastifyBaseLogger, FastifyInstance } from 'fastify'
import type { Ctx } from '../index.ts'
import type { AuthUser } from '../infra/platform.ts'
import type { AdminProcessRow, AdminProcessesResponse, DeadLettersResponse, DeployProcessResponse, FlowGraphJson, FlowableJob, FlowablePage, FlowableProcessDefinition, PackageXmlFile, PreviewProcessResponse, RetryDeadLetterResponse, RoleRow, SourceRegistry } from './types.ts'
import { HttpError } from '../errors.ts'
import { newestDefinitions } from './newest.ts'
import { isStudioKey, isSystemProcess } from './system.ts'
import { processName } from './forms.ts'
import { parseXml, serializeXml, byTag, dataObjects, NS } from './bpmn.ts'
import { endWarnings, flowGraph, graphJson } from './progress.ts'
import { manages } from './ownership.ts'
import { loadSources } from '../sources/lookup.ts'
import { deployPackage, pluginsFor, checkPackageFiles, uploadedFiles, latestIsSame, unpinDecisions } from './deploy.ts'
import { placeProblems, placeWarnings, validatePackage } from './validate.ts'
import { checkUploadedSpec } from '../builder/routes.ts'
import { deployedTables } from '../canvas/deployed.ts'
import { zipStore } from '../canvas/zip.ts'
import { sendStored } from '../infra/stored-file.ts'
import { checkGraphShape } from '../canvas/check.ts'
import { availableTemplates } from './templates.ts'
import { loadConfig } from '../org/config.ts'
import { managersOf } from './definitions.ts'
import { workspaceOf } from '../studio/workspace.ts'
import { previewPackage } from './preview.ts'
import { requireAdmin } from './admin.ts'
import { definitionsInUse, managersFrom, publishedInUse, releaseOf } from '../studio/generic-active.ts'
import { openAgain, setVersions, stopTaking } from './intake-stop.ts'
import { wayOf } from '../canvas/sentences.ts'
import { sentenceWords } from '../canvas/words.ts'
import type { CanvasGraph } from '../canvas/types.ts'
import { allowPackageLink, checkPackageLink } from '../registers/publish.ts'

const enc = encodeURIComponent
// When the tables cannot be read now nobody knows, and the canvas says that itself.
const drawable = (graph: CanvasGraph | null | undefined): boolean => graph === undefined || graph?.viewOnly === null

export function processRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, definitionXml, processHealth, ownershipRefusal, listDeadLetters, canvasRead, canvasCheck } = ctx

// A step handed to a role that does not exist waits forever, so it stops at the upload. Groups computed at run time
// (${...}) are known only then.
async function refuseUnknownGroups(svc: string, bpmn: string): Promise<void> {
  const groups = byTag(parseXml(bpmn), NS.bpmn, 'userTask').flatMap((t) => (t.getAttributeNS(NS.flowable, 'candidateGroups') ?? '').split(','))
    .map((g) => g.trim()).filter((g) => g && !g.includes('${'))
  if (!groups.length) return
  const roles = (await gw(svc, '/data/vai_tro?select=ma') as RoleRow[]).map((r) => r.ma)
  const unknown = [...new Set(groups)].filter((g) => !roles.includes(g))
  if (unknown.length) throw new HttpError(400, `Nhóm duyệt chưa có trong hệ thống: ${unknown.join(', ')}. Hãy tạo vai trò hoặc đơn vị trước khi tải lên`)
}

// A deployed process as the canvas reads it; null when it cannot, undefined when its tables cannot be read now.
async function graphOf(svc: string, doc: Document, log: FastifyBaseLogger): Promise<CanvasGraph | null | undefined> {
  const { dmns, missing } = await deployedTables(gw, svc, doc, log)
  if (missing.length) return undefined
  try { return canvasRead({ bpmn: serializeXml(doc), dmns }, { sources: await loadSources(gw, svc), templates: availableTemplates() }).graph } catch (err) {
    log.warn({ err }, 'the canvas cannot read a deployed process')
    return null
  }
}
// The XML of a definition never changes, so it is read into a graph once per id.
const graphs = new Map<string, CanvasGraph | null>()
async function drawn(svc: string, id: string, doc: Document, log: FastifyBaseLogger): Promise<CanvasGraph | null | undefined> {
  if (!graphs.has(id)) { const graph = await graphOf(svc, doc, log); if (graph === undefined) return undefined; graphs.set(id, graph) }
  return graphs.get(id)
}

app.get('/api/admin/processes', async (req): Promise<AdminProcessesResponse> => {
  requireAdmin(req.user)
  const svc = await bffToken()
  const defs = await newestDefinitions(gw, svc)
  const words = await sentenceWords(gw, svc, req.log)
  const rows = await Promise.all((await definitionsInUse(gw, svc, defs, req.log)).filter((d) => !isSystemProcess(d.key)).map(async (d): Promise<AdminProcessRow | null> => {
    const doc = await definitionXml(svc, d.id)
    const managers = managersOf(await definitionXml(svc, managersFrom(d)))
    if (!manages(req.user.roles, managers)) return null
    const [running, dep, health] = await Promise.all([
      gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(d.key)}&size=1`) as Promise<{ total: number }>,
      gw(svc, `/workflow/repository/deployments/${enc(d.deploymentId)}`) as Promise<{ deploymentTime: string }>,
      processHealth(svc, req.log, d.key),
    ])
    const workspace = workspaceOf(dataObjects(doc))
    let refusals: string[] = []
    try { refusals = [...new Set(placeProblems(doc))] } catch (err) { req.log.warn({ err, key: d.key }, 'the way to a write or an issue could not be read') }
    // An application is corrected in its draft: no upload may carry its key (deploy.ts).
    const fixIn = refusals.length && !isStudioKey(d.key) && !drawable(await drawn(svc, d.id, doc, req.log)) && 'file' as const
    // A line of help: without it the list still stands.
    const graph = words && await drawn(svc, d.id, doc, req.log).catch(() => null)
    const way = graph && !graph.viewOnly ? wayOf(graph, words) : null
    return { key: d.key, name: processName(d), version: d.version, deployedAt: dep.deploymentTime, running: running.total, managers, way, stopped: d.suspended === true,
      hasSpec: byTag(doc, NS.spec, 'spec').length > 0, health, ...(workspace && { app: { pages: workspace.pages.length } }), ...(refusals.length && { refusals }), ...(fixIn && { fixIn }) }
  }))
  return rows.filter(Boolean) as AdminProcessRow[]
})

// Stops taking new cases, or takes them again. The same right as putting a version into use: whoever manages the process, and for an
// application its owner, who alone can publish it. The open cases are not touched.
app.post('/api/admin/processes/:key/intake', async (req): Promise<{ open: boolean }> => {
  const { key } = req.params as { key: string }, { open } = (req.body ?? {}) as { open?: unknown }
  requireAdmin(req.user)
  if (typeof open !== 'boolean') throw new HttpError(400, 'Yêu cầu không hợp lệ')
  const svc = await bffToken()
  const current = isSystemProcess(key) ? null : await publishedInUse<FlowableProcessDefinition & { managedBy?: string }>(gw, svc, key, req.log)
  if (!current) throw new HttpError(404, 'Không tìm thấy quy trình')
  if (!manages(req.user.roles, managersOf(await definitionXml(svc, managersFrom(current))))) throw new HttpError(403, 'Bạn không quản lý quy trình này')
  if (isStudioKey(key)) {
    const release = await releaseOf(gw, svc, key)
    // The earlier enrollment applications keep a place for each start before they ask the engine.
    if (!release) throw new HttpError(409, 'Ứng dụng này chưa ngừng nhận hồ sơ mới được')
    if (!(await gw(svc, `/data/studio_app?id=eq.${release.app}&owner=eq.${enc(req.user.id)}&select=id`) as unknown[]).length) throw new HttpError(403, 'Chỉ người tạo quy trình này được ngừng hoặc mở lại')
    await (open ? openAgain : stopTaking)(gw, svc, release.definition)
  } else await setVersions(gw, svc, key, open)
  app.dichVu.reset()
  req.log.info({ key, open, by: req.user.username }, 'process intake changed')
  return { open }
})

// The files of the release in use, as the upload below takes them. Whoever does not manage the process is not told that it exists.
app.get('/api/admin/processes/:key/file', async (req, reply) => {
  const { key } = req.params as { key: string }
  const unknown = () => new HttpError(404, 'Không tìm thấy quy trình')
  if (!manages(req.user.roles, []) || isSystemProcess(key)) throw unknown()
  const svc = await bffToken()
  const current = await publishedInUse<FlowableProcessDefinition & { managedBy?: string }>(gw, svc, key, req.log)
  if (!current || !manages(req.user.roles, managersOf(await definitionXml(svc, managersFrom(current))))) throw unknown()
  const doc = await definitionXml(svc, current.id)
  const { dmns, missing } = await deployedTables(gw, svc, doc, req.log)
  if (missing.length) throw new HttpError(503, 'Chưa đọc được đủ bảng quyết định của quy trình, thử lại sau.')
  const files = unpinDecisions(doc, dmns)
  // Tables uploaded at different times may share a file name, which no archive reader takes.
  const names = new Set<string>()
  const named = files.dmns.map((f) => {
    let name = f.name
    for (let i = 2; names.has(name.toLowerCase()); i++) name = f.name.replace(/\.dmn$/, `-${i}.dmn`)
    names.add(name.toLowerCase())
    return { name, data: f.xml }
  })
  const zip = zipStore([{ name: `${key}.bpmn20.xml`, data: files.bpmn }, ...named])
  req.log.info({ key, version: current.version, by: req.user.username }, 'process file downloaded')
  return sendStored(reply, new Response(zip as Uint8Array<ArrayBuffer>, { headers: { 'Content-Type': 'application/zip' } }), `${key}.zip`)
})

// Text bodies, not multipart: the files are small XML and this avoids another dependency.
app.post('/api/admin/processes', { bodyLimit: 3 * 1024 * 1024 }, async (req): Promise<DeployProcessResponse> => {
  requireAdmin(req.user)
  const files = uploadedFiles(req.body)
  const svc = await bffToken()
  const sources = await loadSources(gw, svc) as SourceRegistry
  const checked = checkUploadedSpec(files.map((f) => ({ name: f.name, xml: f.content })), sources as Parameters<typeof checkUploadedSpec>[1]) as { files: PackageXmlFile[]; specStripped: string | null }
  // After the check: ownership must read the file that is deployed, not the one that was sent.
  const refusal = await ownershipRefusal(svc, req.user, checked.files.map((f) => ({ name: f.name, content: f.xml })))
  if (refusal) throw new HttpError(403, refusal)
  const bpmn = checked.files.find((f) => f.name.endsWith('.bpmn20.xml'))?.xml
  if (bpmn) await refuseUnknownGroups(svc, bpmn)
  // Also for a file already live: sending it again is how an owner reopens a register they had closed to it.
  if (bpmn) await allowPackageLink(gw, svc, req.user, bpmn)
  const same = bpmn && await latestIsSame(gw, svc, checked.files.map((f) => ({ name: f.name, xml: f.xml })))
  const uploaded = bpmn ? parseXml(bpmn) : null
  const warnings = uploaded ? [...placeWarnings(uploaded), ...endWarnings(flowGraph(uploaded))] : []
  // Already live, so nothing refuses it here: say what the next change of it will be refused for.
  if (same) return { ...same, specStripped: checked.specStripped, warnings: [...new Set(placeProblems(uploaded!))].map((p) => `Lần đưa vào sử dụng sau sẽ bị từ chối: ${p}`).concat(warnings) }
  const result = await deployPackage(gw, svc, checked.files, sources)
  req.log.info({ key: result.key, by: req.user.username, specStripped: checked.specStripped }, 'process uploaded')
  return { ...result, specStripped: checked.specStripped, warnings }
})

// Read-only: runs what the upload runs before it touches the platform and describes the package, writing nothing.
app.post('/api/admin/processes/preview', { bodyLimit: 3 * 1024 * 1024 }, async (req): Promise<PreviewProcessResponse> => {
  requireAdmin(req.user)
  const files = uploadedFiles(req.body)
  const svc = await bffToken()
  const sources = await loadSources(gw, svc) as SourceRegistry
  const checked = checkUploadedSpec(files.map((f) => ({ name: f.name, xml: f.content })), sources as Parameters<typeof checkUploadedSpec>[1]) as { files: PackageXmlFile[]; specStripped: string | null }
  const rawBpmn = checked.files.find((f) => f.name.endsWith('.bpmn20.xml'))?.xml
  let pack: { bpmn: PackageXmlFile; dmns: PackageXmlFile[] }, key: string
  try {
    const refusal = await ownershipRefusal(svc, req.user, checked.files.map((f) => ({ name: f.name, content: f.xml })))
    if (refusal) throw new HttpError(403, refusal)
    pack = checkPackageFiles(checked.files)
    ;({ key } = validatePackage({ bpmn: pack.bpmn.xml, dmns: pack.dmns.map((f) => f.xml) }, sources, undefined, await pluginsFor(gw, svc, pack.bpmn.xml)))
    await refuseUnknownGroups(svc, pack.bpmn.xml)
    await checkPackageLink(gw, svc, req.user, pack.bpmn.xml)
  } catch (err) {
    if (!(err instanceof HttpError && err.status === 400)) throw err
    let graph: FlowGraphJson | null = null
    try { graph = graphJson(flowGraph(parseXml(rawBpmn))) } catch { /* unreadable XML: no diagram */ }
    return { ok: false, problems: err.message.split('; '), graph }
  }
  const doc = parseXml(pack.bpmn.xml)
  const [{ terms }, deployed, roles] = await Promise.all([
    loadConfig(gw, svc, req.log as unknown as Parameters<typeof loadConfig>[2]),
    gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`) as Promise<FlowablePage<FlowableProcessDefinition>>,
    gw(svc, '/data/vai_tro?select=ma,ten&order=ma') as Promise<RoleRow[]>,
  ])
  const [current] = await definitionsInUse(gw, svc, deployed.data ?? [], req.log)
  const running = current ? (await gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(key)}&size=1`) as { total: number }).total : 0
  const { name, steps } = previewPackage({ bpmn: pack.bpmn.xml, dmns: pack.dmns.map((f) => f.xml) },
    { sources, roles, terms })
  let opensInCanvas = false, warnings: string[] = []
  try {
    const templates = availableTemplates()
    const { graph } = canvasRead({ bpmn: pack.bpmn.xml, dmns: pack.dmns.map((f) => ({ name: f.name, xml: f.xml })) }, { sources, templates })
    opensInCanvas = graph.viewOnly === null && checkGraphShape(graph).ok
    if (opensInCanvas) {
      const ctx = { sources, templates, roles: roles.map((r) => r.ma), callerGroups: req.user.roles, isNewKey: !current }
      warnings = [...new Set(canvasCheck(graph, ctx).findings.map((f: { message: string }) => f.message))] as string[]
    }
  } catch (err) {
    opensInCanvas = false
    req.log.warn({ err }, 'canvas could not read an uploaded package')
  }
  return { ok: true, key, name, replaces: current ? { version: current.version, running } : null, specStripped: checked.specStripped,
    opensInCanvas, warnings: [...new Set([...warnings, ...placeWarnings(doc)]), ...endWarnings(flowGraph(doc))], steps, graph: graphJson(flowGraph(doc)) }
})

async function requireDeadLetterAccess(svc: string, user: AuthUser, key: unknown, { denyUnknown = false }: { denyUnknown?: boolean } = {}): Promise<FlowableProcessDefinition> {
  requireAdmin(user)
  const processKey = String(key ?? '').trim()
  if (!processKey) throw new HttpError(403, 'Không xác định được quy trình sở hữu việc tự động bị kẹt này')
  if (isSystemProcess(processKey)) throw new HttpError(403, 'Không thể thao tác việc tự động của quy trình hệ thống')
  const found = await gw(svc, `/workflow/repository/process-definitions?key=${enc(processKey)}&latest=true`) as FlowablePage<FlowableProcessDefinition>
  const [latest] = await definitionsInUse(gw, svc, found.data ?? [])
  if (!latest) {
    if (denyUnknown) throw new HttpError(403, 'Không xác định được quy trình sở hữu việc tự động bị kẹt này')
    throw new HttpError(404, 'Không tìm thấy quy trình này')
  }
  const managers = managersOf(await definitionXml(svc, managersFrom(latest)))
  if (!manages(user.roles, managers)) throw new HttpError(403, 'Bạn không quản lý quy trình này')
  return latest
}

// Stuck automated steps (Flowable dead-letter jobs) for one process: restricted to process admins who manage that
// process, matching GET /api/admin/processes and #/quan-ly.
app.get('/api/admin/processes/:key/deadletters', async (req): Promise<DeadLettersResponse> => {
  requireAdmin(req.user)
  const svc = await bffToken()
  await requireDeadLetterAccess(svc, req.user, (req.params as { key: string }).key)
  return listDeadLetters(svc, (req.params as { key: string }).key)
})

// Moves a dead-lettered job back into Flowable's active external-worker queue (restoring retries=3) without altering
// the request's approval authority or re-creating review tasks. Fails closed when the owning process cannot be verified.
app.post('/api/admin/deadletters/:jobId/retry', async (req): Promise<RetryDeadLetterResponse> => {
  requireAdmin(req.user)
  const svc = await bffToken()
  const job = await gw(svc, `/workflow/management/deadletter-jobs/${enc((req.params as { jobId: string }).jobId)}`).catch((e: unknown) => {
    if (e instanceof HttpError && e.status === 404) throw new HttpError(404, 'Không tìm thấy việc tự động bị kẹt này')
    throw e
  }) as FlowableJob
  const key = typeof job.processDefinitionId === 'string' ? (job.processDefinitionId.match(/^([^:\s]+):/)?.[1] ?? '') : ''
  if (!key) throw new HttpError(403, 'Không xác định được quy trình sở hữu việc tự động bị kẹt này')
  await requireDeadLetterAccess(svc, req.user, key, { denyUnknown: true })
  await gw(svc, `/workflow/management/deadletter-jobs/${enc((req.params as { jobId: string }).jobId)}`, { method: 'POST', body: { action: 'move' } })
  req.log.info({ job: (req.params as { jobId: string }).jobId, processKey: key, processInstanceId: job.processInstanceId ?? null, elementId: job.elementId ?? null, by: req.user.username }, 'deadletter job retried')
  return { ok: true, id: (req.params as { jobId: string }).jobId, processInstanceId: job.processInstanceId ?? null, elementId: job.elementId ?? null }
})
}
