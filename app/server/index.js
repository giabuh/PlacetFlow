// SPDX-License-Identifier: Apache-2.0
// BFF for the approvals app (Tier 2). Users read /data with their own token (row-level security);
// workflow calls use the platform service token, so every access check on tasks happens here.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import rateLimit from '@fastify/rate-limit'
import { HttpError, processName } from './forms.js'
import * as platform from './platform.js'
import * as agent from './agent.js'
import { startWorker } from './workers.js'
import { screenHandler, reviewContent as screenContent } from './screening.js'
import { issueHandler } from './documents/issuing.js'
import { DEMO_DATA, ORG_NAME } from './documents/documents.js'
import { documentLabels } from './documents/labels.js'
import { documentRoutes } from './documents/routes.js'
import { requestAccess } from './requests/access.js'
import { requestRoutes } from './requests/routes.js'
import { watching } from './insights/watch.js'
import { insightRoutes } from './insights/routes.js'
import { definitions, managersOf } from './workflow/definitions.js'
import { parseXml, byTag, NS } from './definition.js'
import { flowGraph, graphJson } from './progress.js'
import { userRoutes } from './users.js'
import { orgRoutes } from './org.js'
import { chatRoutes } from './chat.js'
import { appRoutes } from './apps.js'
import { startChatNotifier } from './chat-notify.js'
import { builderRoutes, checkUploadedSpec } from './builder-routes.js'
import { cleanupDraftsLater } from './builder-try.js'
import { loadSources, lookupHandler } from './lookup.js'
import { deployBundled, deployPackage, checkPackageFiles, uploadedFiles } from './deploy.js'
import { previewPackage } from './preview.js'
import { validatePackage } from './validate.js'
import { packageToGraph } from './canvas-codec.js'
import { canvasRoutes } from './canvas-routes.js'
import { clearOrgCache } from './canvas-org.js'
import { checkGraph, checkGraphShape } from './canvas-check.js'
import { availableTemplates } from './templates.js'
import { suggestRoutes } from './builder-suggest.js'
import { ADMIN_ROLE, NOT_ADMIN, manages, uploadRefusal } from './ownership.js'
import { t, T } from './org/terms.js'
import { loadConfig, clearConfigCache } from './org/config.js'
import { orgConfigRoutes } from './org/routes.js'
import { clearStatusCache, isSystemAdmin, measureStatus } from './status.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const MAX_UPLOAD = 10 * 1024 * 1024
const UPLOAD_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'text/plain'])
const enc = encodeURIComponent

export async function buildApp(deps = {}) {
const { verifyUser, bffToken, gw, idp, putFile, getFile } = { ...platform, ...deps }
// Seams so a test can make the canvas read or check fail.
// The packages deployBundled puts back at startup (only with DEMO_DATA): editing one is overwritten when the bundle changes.
const bundledStems = () => (DEMO_DATA ? readdirSync(join(ROOT, 'processes')).filter((f) => f.endsWith('.bpmn20.xml')).map((f) => f.slice(0, -'.bpmn20.xml'.length)) : [])
const { canvasRead = packageToGraph, canvasCheck = checkGraph, bundledKeys = new Set(bundledStems()) } = deps
// A test's fake gateway must not meet another test's value.
clearConfigCache()
clearStatusCache()
clearOrgCache()
// The organization's word at the moment a text is built. Cached, and never fails.
const words = async () => (await loadConfig(gw, await bffToken(), app.log)).terms
const w = async (key) => t(await words(), key)
const W = async (key) => T(await words(), key)
const { draftForm, suggestClarification, summarizeObstacles } = { ...agent, ...deps }
const reviewContent = deps.reviewContent ?? screenContent
// Trust one hop (APISIX, hop 0; port 8000 is not published to the host) so rate-limit reads the client IP APISIX
// appended at the end of X-Forwarded-For, not an entry the client forged. (In Fastify 5 a numeric `trustProxy: 1`
// returns `() => false` in lib/request.js, so the 1-hop predicate `(_ip, hop) => hop < 1` is required.)
const app = Fastify({ logger: deps.logger ?? true, trustProxy: (_ip, hop) => hop < 1 })
const aiLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }

// global: false, so only routes that opt in with config.rateLimit are limited.
await app.register(rateLimit, { global: false })

app.addContentTypeParser([...UPLOAD_TYPES], { parseAs: 'buffer', bodyLimit: MAX_UPLOAD }, (_req, body, done) => done(null, body))

app.setErrorHandler((err, req, reply) => {
  const status = err.status ?? err.statusCode ?? 500
  if (status >= 500) req.log.error({ err, detail: err.detail }, 'request failed')
  // HttpError messages are written for users; anything else may leak internals.
  const ours = err instanceof HttpError || status < 500
  reply.code(status).send({ message: ours ? err.message : 'Lỗi hệ thống, vui lòng thử lại' })
})

// The matched route decides, not the raw URL: '/%61pi/me' is routed to '/api/me'. The raw prefix
// still counts so unknown /api/ paths answer 401 rather than reaching the static files.
app.addHook('preHandler', async (req) => {
  if (req.routeOptions.url?.startsWith('/api/') || req.url.startsWith('/api/')) req.user = await verifyUser(req.headers.authorization)
})

app.get('/healthz', async () => ({ ok: true }))

// What the routes of each domain read: platform calls, the organization's words, and the shared readers built below.
const ctx = { gw, bffToken, idp, putFile, getFile, log: app.log, deps, aiLimit, words, w, W,
  draftForm, suggestClarification, summarizeObstacles, reviewContent, canvasRead, canvasCheck }
Object.assign(ctx, documentLabels(ctx), definitions(ctx))
Object.assign(ctx, requestAccess(ctx), watching(ctx))
const { definitionXml } = ctx
orgConfigRoutes(app, ctx)
documentRoutes(app, ctx)
requestRoutes(app, ctx)
insightRoutes(app, ctx)

// Process administration: list what is deployed, upload a BPMN with its DMN tables through the validator.
// Each administrator sees and changes only the processes their groups manage (quanLyNhom, spec §5.7).
const requireAdmin = (user) => { if (!user.roles.includes(ADMIN_ROLE)) throw new HttpError(403, NOT_ADMIN) }
suggestRoutes(app, { gw, bffToken, chat: deps.chat, ...(deps.provider && { provider: deps.provider }) })
const DAY_MS = 864e5

// Nothing else tells anyone that a process has left requests where nobody sees them. Dead letters count every version,
// since running instances stay on older ones. unassigned leaves out the requester's supplement tasks, so a slow requester
// does not mark a process stuck. A failed read says "not known" on its row, not a failed list.
async function processHealth(svc, log, key) {
  try {
    const definitions = await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&size=100`)
    const counts = await Promise.all(definitions.data.map((d) => gw(svc, `/workflow/management/deadletter-jobs?processDefinitionId=${enc(d.id)}&size=1`)))
    const oldest = await gw(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, unassigned: true, sort: 'createTime', order: 'asc', size: 1 } })
    const at = oldest.data?.[0]?.createTime
    // Rounded up, so a task older than 3 days reads as more than 3.
    return { deadLetters: counts.reduce((n, c) => n + c.total, 0), oldestReviewDays: at ? Math.ceil((Date.now() - Date.parse(at)) / DAY_MS) : null }
  } catch (err) {
    log.warn({ err, detail: err.detail, key }, 'process health unavailable')
    return null
  }
}

app.get('/api/admin/processes', async (req) => {
  requireAdmin(req.user)
  const svc = await bffToken()
  const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')
  const rows = await Promise.all(defs.data.map(async (d) => {
    const doc = await definitionXml(svc, d.id)
    const managers = managersOf(doc)
    if (!manages(req.user.roles, managers)) return null
    const [running, dep, health] = await Promise.all([
      gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(d.key)}&size=1`),
      gw(svc, `/workflow/repository/deployments/${enc(d.deploymentId)}`),
      processHealth(svc, req.log, d.key),
    ])
    return { key: d.key, name: processName(d), version: d.version, deployedAt: dep.deploymentTime, running: running.total, managers,
      hasSpec: byTag(doc, NS.spec, 'spec').length > 0, health }
  }))
  return rows.filter(Boolean)
})

// Who may upload this package: the managers of the version deployed under its key, or for a new key the managers the
// file declares. Read from the same <process> the validator takes the key from; a package without one fails validation.
async function ownershipRefusal(svc, user, files) {
  const bpmn = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  if (bpmn.length !== 1) return null
  const doc = parseXml(bpmn[0].content)
  const key = byTag(doc, NS.bpmn, 'process')[0]?.getAttribute('id')
  if (!key) return null
  const [deployed, roles] = await Promise.all([
    gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`),
    gw(svc, '/data/vai_tro?select=ma,ten,phong_ban&order=ma'),
  ])
  const current = deployed.data?.[0]
  const names = new Map(roles.map((r) => [r.ma, r.ten]))
  return uploadRefusal({ roles: user.roles, key, deployedManagers: current ? managersOf(await definitionXml(svc, current.id)) : null,
    uploadedManagers: managersOf(doc), label: (g) => names.get(g) ?? g })
}

// Text bodies, not multipart: the files are small XML and this avoids another dependency.
app.post('/api/admin/processes', { bodyLimit: 3 * 1024 * 1024 }, async (req) => {
  requireAdmin(req.user)
  const files = uploadedFiles(req.body)
  const svc = await bffToken()
  const sources = await loadSources(gw, svc)
  const checked = checkUploadedSpec(files.map((f) => ({ name: f.name, xml: f.content })), sources)
  // After the check: ownership must read the file that is deployed, not the one that was sent.
  const refusal = await ownershipRefusal(svc, req.user, checked.files.map((f) => ({ name: f.name, content: f.xml })))
  if (refusal) throw new HttpError(403, refusal)
  const result = await deployPackage(gw, svc, checked.files, sources)
  req.log.info({ key: result.key, by: req.user.username, specStripped: checked.specStripped }, 'process uploaded')
  return { ...result, specStripped: checked.specStripped }
})

// Read-only: runs what the upload runs before it touches the platform and describes the package, writing nothing.
app.post('/api/admin/processes/preview', { bodyLimit: 3 * 1024 * 1024 }, async (req) => {
  requireAdmin(req.user)
  const files = uploadedFiles(req.body)
  const svc = await bffToken()
  const sources = await loadSources(gw, svc)
  const checked = checkUploadedSpec(files.map((f) => ({ name: f.name, xml: f.content })), sources)
  const rawBpmn = checked.files.find((f) => f.name.endsWith('.bpmn20.xml'))?.xml
  let pack, key
  try {
    const refusal = await ownershipRefusal(svc, req.user, checked.files.map((f) => ({ name: f.name, content: f.xml })))
    if (refusal) throw new HttpError(403, refusal)
    pack = checkPackageFiles(checked.files)
    ;({ key } = validatePackage({ bpmn: pack.bpmn.xml, dmns: pack.dmns.map((f) => f.xml) }, sources))
  } catch (err) {
    if (!(err instanceof HttpError && err.status === 400)) throw err
    let graph = null
    try { graph = graphJson(flowGraph(parseXml(rawBpmn))) } catch { /* unreadable XML: no diagram */ }
    return { ok: false, problems: err.message.split('; '), graph }
  }
  const doc = parseXml(pack.bpmn.xml)
  const [{ terms }, deployed, roles] = await Promise.all([
    loadConfig(gw, svc, req.log),
    gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`),
    gw(svc, '/data/vai_tro?select=ma,ten&order=ma'),
  ])
  const current = deployed.data?.[0]
  const running = current ? (await gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(key)}&size=1`)).total : 0
  const { name, steps } = previewPackage({ bpmn: pack.bpmn.xml, dmns: pack.dmns.map((f) => f.xml) },
    { sources, roles, terms })
  let opensInCanvas = false, warnings = []
  try {
    const templates = availableTemplates()
    const { graph } = canvasRead({ bpmn: pack.bpmn.xml, dmns: pack.dmns.map((f) => ({ name: f.name, xml: f.xml })) }, { sources, templates })
    opensInCanvas = graph.viewOnly === null && checkGraphShape(graph).ok
    if (opensInCanvas) {
      const ctx = { sources, templates, roles: roles.map((r) => r.ma), callerGroups: req.user.roles, isNewKey: !current }
      warnings = [...new Set(canvasCheck(graph, ctx).findings.map((f) => f.message))]
    }
  } catch (err) {
    opensInCanvas = false
    req.log.warn({ err }, 'canvas could not read an uploaded package')
  }
  return { ok: true, key, name, replaces: current ? { version: current.version, running } : null, specStripped: checked.specStripped,
    opensInCanvas, warnings, steps, graph: graphJson(flowGraph(doc)) }
})

userRoutes(app, { idp, gw, bffToken, onOrgChange: clearOrgCache })
orgRoutes(app, { idp, gw, bffToken, w, W, onOrgChange: clearOrgCache })
chatRoutes(app)
appRoutes(app, deps)
builderRoutes(app, { gw, bffToken })
canvasRoutes(app, { gw, bffToken, idp, definitionXml, managersOf, ownershipRefusal, bundledKeys })
app.get('/api/admin/status', async (req) => {
  if (!isSystemAdmin(req.user.roles)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
  return measureStatus({ gw, bffToken, fetch: deps.fetch, env: deps.env })
})

app.register(fastifyStatic, { root: join(ROOT, 'dist') })
return app
}

async function waitForPlatform(app) {
  for (let attempt = 1; ; attempt++) {
    try {
      const svc = await platform.bffToken()
      // The bundled demo processes are school content; a clean deployment starts with none.
      if (DEMO_DATA) await deployBundled(platform.gw, svc, join(ROOT, 'processes'), await loadSources(platform.gw, svc), app.log)
      await platform.ensureBucket()
      return
    } catch (e) {
      if (attempt >= 60) throw e
      app.log.warn({ err: e.message, detail: e.detail }, 'platform not ready, retrying')
      await new Promise((r) => setTimeout(r, 5000))
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!ORG_NAME) {
    console.error('ORG_NAME must be set in .env: a deployment without demo data must name the organization printed on its papers.')
    process.exit(1)
  }
  const app = await buildApp()
  await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 8000) })
  await waitForPlatform(app)
  // On every deployment: a draft left by a crash is never used again. In the background, so it delays nothing.
  cleanupDraftsLater(platform.gw, platform.bffToken, app.log)
  startWorker('lookup', lookupHandler(app.log, platform), app.log, { retry: true })
  startWorker('ai-screen', screenHandler(app.log), app.log)
  startWorker('issue-document', issueHandler(app.log), app.log)
  startChatNotifier({ gw: platform.gw, bffToken: platform.bffToken, idp: platform.idp, log: app.log })
}
