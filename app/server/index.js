// SPDX-License-Identifier: Apache-2.0
// BFF for the approvals app (Tier 2). Users read /data with their own token (row-level security);
// workflow calls use the platform service token, so every access check on tasks happens here.
import { randomBytes } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import rateLimit from '@fastify/rate-limit'
import { HttpError } from './errors.js'
import { MCP_CLIENT } from './mcp/auth.js'
import { mcpRoutes } from './mcp/routes.js'
import * as platform from './infra/platform.js'
import { authKind } from './infra/platform.js'
import * as agent from './ai/agent.js'
import { startWorker } from './workflow/workers.js'
import { screenHandler, reviewContent as screenContent } from './requests/screening.js'
import { issueHandler, reissue, reissueFields } from './documents/issuing.js'
import { DEMO_DATA } from './workflow/templates.js'
import { ORG_NAME } from './org/config.js'
import { servesSample } from './org/public.js'
import { bundledDir, DEMO_ORG } from './org/demo.js'
import { seedMuaHang } from './ekg/demo-mua-hang.js'
import { documentLabels } from './documents/labels.js'
import { documentRoutes } from './documents/routes.js'
import { requestAccess } from './requests/access.js'
import { requestRoutes } from './requests/routes.js'
import { watching } from './insights/watch.js'
import { insightRoutes } from './insights/routes.js'
import { processAdmin } from './workflow/admin.js'
import { processRoutes } from './workflow/routes.js'
import { definitions, managersOf } from './workflow/definitions.js'
import { userRoutes } from './org/users.js'
import { unitRoutes } from './org/units.js'
import { chatRoutes } from './integrations/chat.js'
import { appRoutes } from './integrations/apps.js'
import { startChatNotifier, mattermost } from './integrations/chat-notify.js'
import { startWebhook } from './integrations/webhook.js'
import { builderRoutes } from './builder/routes.js'
import { cleanupDraftsLater } from './builder/try.js'
import { loadSources, lookupHandler } from './sources/lookup.js'
import { deployBundled, deploySystem } from './workflow/deploy.js'
import { packageToGraph } from './canvas/codec.js'
import { canvasRoutes } from './canvas/routes.js'
import { nhapRoutes } from './canvas/nhap.js'
import { clearOrgCache } from './canvas/org.js'
import { checkGraph } from './canvas/check.js'
import { suggestRoutes } from './builder/suggest.js'
import { t, T } from './org/terms.js'
import { loadConfig, clearConfigCache } from './org/config.js'
import { orgConfigRoutes } from './org/routes.js'
import { goiRoutes } from './goi/routes.js'
import { pluginRoutes } from './plugins/routes.js'
import { pluginBroker } from './plugins/broker.js'
import { clearStatusCache } from './system/status.js'
import { systemRoutes } from './system/routes.js'
import { createNarrator } from './ekg/narrate.js'
import { createSync } from './ekg/sync.js'
import { createLive, publishSynced } from './ekg/live.js'
import { banSaoRoutes } from './ekg/ban-sao-routes.js'
import { createImpactService } from './ekg/service.js'
import { createEmbedder, indexRequests } from './ekg/embed.js'
import { ekgRoutes } from './ekg/routes.js'
import { createLienThong } from './ekg/lien-thong.js'
import { createPhieu } from './ekg/phieu.js'
import { startPhieuGui } from './ekg/phieu-gui.js'
import { createNguonNgoai } from './ekg/nguon-ngoai.js'
import { createMapper } from './ekg/mapping.js'
import { lienThongRoutes } from './ekg/lien-thong-routes.js'
import { hoiDapRoutes } from './ekg/hoi-dap-routes.js'
import { createHoiDap } from './ekg/hoi-dap.js'
import { createTroLy } from './tro-ly/tro-ly.js'
import { createQueue } from './tro-ly/hang-doi.js'
import { createNhatKy } from './tro-ly/nhat-ky.js'
import { troLyRoutes, nguonAs } from './tro-ly/routes.js'
import { createDeNghi } from './tro-ly/de-nghi.js'
import { createDeXuat } from './ekg/bai-hoc-de-xuat.js'
import { createDanhTinh } from './tro-ly/danh-tinh.js'
import { createTroLyChat } from './tro-ly/chat.js'
import { createLamGiup } from './tro-ly/lam-giup.js'
import { claudeChat, effortOf, providerOf, webConfigOf } from './ai/llm.js'
import { createCanCu } from './ekg/can-cu.js'
import { quyCheRoutes } from './ekg/quy-che-routes.js'
import { hopDenRoutes } from './ekg/hop-den-routes.js'
import { createHopDenOutbox } from './ekg/hop-den-outbox.js'
import { thayDoiRoutes } from './ekg/thay-doi-routes.js'
import { baiHocRoutes } from './ekg/bai-hoc-routes.js'
import { banTinRoutes } from './ekg/ban-tin-routes.js'
import { BULLETIN_SYSTEM } from './ekg/ban-tin.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const MAX_UPLOAD = 10 * 1024 * 1024
const UPLOAD_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'text/plain'])

export async function buildApp(deps = {}) {
const { verifyUser, verifyPlugin, bffToken, gw, idp, putFile, getFile, tokenFor } = { ...platform, ...deps }
// Seams so a test can make the canvas read or check fail.
// The packages deployBundled puts back at startup (only with DEMO_DATA): editing one is overwritten when the bundle changes.
const bundledStems = () => (DEMO_DATA ? readdirSync(bundledDir(ROOT)).filter((f) => f.endsWith('.bpmn20.xml')).map((f) => f.slice(0, -'.bpmn20.xml'.length)) : [])
const { canvasRead = packageToGraph, canvasCheck = checkGraph, bundledKeys = new Set(bundledStems()) } = deps
// A test's fake gateway must not meet another test's value.
clearConfigCache()
clearStatusCache()
clearOrgCache()
// The organization's word at the moment a text is built. Cached, and never fails.
const words = async () => (await loadConfig(gw, await bffToken(), app.log)).terms
const w = async (key) => t(await words(), key)
const W = async (key) => T(await words(), key)
const env = deps.env ?? process.env
const isolatedAi = Boolean(deps.env || deps.llm || deps.systemAgent)
const systemAgent = deps.systemAgent ?? (isolatedAi ? agent.createAgent({ env, ...(deps.llm ?? {}) }) : agent)
const webCfg = webConfigOf(env)
const webAgent = deps.webAgent ?? (webCfg.inherited && !isolatedAi ? systemAgent : agent.createWebAgent({ env, ...(deps.llm ?? {}) }))
const internalWebSurfaceToken = randomBytes(16).toString('hex')
const { draftForm, suggestClarification } = { draftForm: systemAgent.draftForm, suggestClarification: systemAgent.suggestClarification, ...deps }
const reviewContent = deps.reviewContent ?? (isolatedAi ? (input, opts) => screenContent(input, { ...opts, chat: systemAgent.chat }) : screenContent)
// Trust one hop (APISIX, hop 0; port 8000 is not published to the host) so rate-limit reads the client IP APISIX
// appended at the end of X-Forwarded-For, not an entry the client forged. (In Fastify 5 a numeric `trustProxy: 1`
// returns `() => false` in lib/request.js, so the 1-hop predicate `(_ip, hop) => hop < 1` is required.)
const app = Fastify({ logger: deps.logger ?? true, trustProxy: (_ip, hop) => hop < 1 })
// Per person (hook preHandler: after the one below sets req.user), so a shared address or a second door cannot pool or dodge it.
const aiLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req) => req.user?.username ?? req.ip } } }

// global: false, so only routes that opt in with config.rateLimit are limited.
await app.register(rateLimit, { global: false })

// An image body must start with its type's magic bytes (a device photo or signature is checked again by the browser's decoder, not by us).
const MAGIC = { 'image/jpeg': [0xff, 0xd8, 0xff], 'image/png': [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }
app.addContentTypeParser([...UPLOAD_TYPES], { parseAs: 'buffer', bodyLimit: MAX_UPLOAD }, (req, body, done) => {
  const magic = MAGIC[String(req.headers['content-type']).split(';')[0].trim().toLowerCase()]
  done(magic && !magic.every((b, i) => body[i] === b) ? new HttpError(400, 'Tệp không đúng định dạng ảnh') : null, body)
})
app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => {
  done(null, Object.fromEntries(new URLSearchParams(String(body ?? ''))))
})

app.setErrorHandler((err, req, reply) => {
  const status = err.status ?? err.statusCode ?? 500
  if (status >= 500) req.log.error({ err, detail: err.detail }, 'request failed')
  // HttpError messages are written for users; anything else may leak internals.
  const ours = err instanceof HttpError || status < 500
  reply.code(status).send({ message: ours ? err.message : 'Lỗi hệ thống, vui lòng thử lại', ...(err instanceof HttpError && err.code && { code: err.code }) })
})

// The matched route decides, not the raw URL: '/%61pi/me' is routed to '/api/me'. The raw prefix
// still counts so unknown /api/ paths answer 401 rather than reaching the static files.
app.addHook('preHandler', async (req) => {
  const kind = authKind(req.routeOptions.url ?? '') ?? authKind(req.url)
  if (kind === 'plugin') req.plugin = await verifyPlugin(req.headers.authorization)
  else if (kind === 'user') {
    req.user = await verifyUser(req.headers.authorization)
    // Whether or not the /mcp door is on: a token made for it must never open /api.
    if (req.user.azp === MCP_CLIENT) throw new HttpError(403, 'Token của cửa MCP không dùng được ở đây')
  }
})

app.get('/healthz', async () => ({ ok: true }))

// The knowledge graph: one sync per app (its timers start in the main block) and the impact service the routes share.
// Spec 2: confirmations of the graph. The sync reconciles them after each write; their worker wakes the sync after a decision.
// Liên thông, luồng ghi: data change tickets, made by decisions and write blocks, checked after every sync.
const phieu = deps.phieu ?? createPhieu({ gw, bffToken, log: app.log })
const lienThong = deps.lienThong ?? createLienThong({ gw, bffToken, log: app.log, touch: () => ekgSync.touch(), phieu })
const nguonNgoai = deps.nguonNgoai ?? createNguonNgoai({ gw, bffToken, log: app.log, touch: () => ekgSync.touch() })
const embedder = deps.embedder ?? createEmbedder({ log: app.log })
const live = deps.live ?? createLive()
const ekgSync = deps.ekgSync ?? createSync({ gw, bffToken, idp, log: app.log, reconcile: lienThong.reconcile, verify: (svc) => phieu.verify(svc),
  onSynced: publishSynced(live),
  index: (svc) => indexRequests({ gw, svc, embedder, log: app.log }) })
const mapper = deps.mapper ?? createMapper({ ...(isolatedAi && { chat: systemAgent.chat }), log: app.log })
// ctx.rawXml exists once the definitions are built below; it is only called at decision time.
const ekg = deps.ekg ?? createImpactService({ gw, bffToken, narrate: deps.narrateImpact ?? createNarrator({ ...(isolatedAi && { chat: systemAgent.chat }), log: app.log }), log: app.log,
  canCu: createCanCu({ gw, rawXml: (...a) => ctx.rawXml(...a), log: app.log }) })
const hopDenOutbox = deps.hopDenOutbox ?? createHopDenOutbox({ gw, bffToken, log: deps.hopDenLog ?? app.log,
  dir: deps.hopDenSpoolDir ?? process.env.HOP_DEN_SPOOL_DIR, store: deps.hopDenStore, now: deps.hopDenNow })
const narrateBulletin = deps.narrateBulletin ?? createNarrator({ ...(isolatedAi && { chat: systemAgent.chat }), log: app.log, system: BULLETIN_SYSTEM })
// System Hỏi đáp + Trợ lý (used by Mattermost and /api/hoi-dap/* metadata endpoints): follows LLM_PROVIDER.
const hoiDap = deps.hoiDap ?? createHoiDap({ gw, chat: systemAgent.chat, embedder, log: app.log, duongTat: providerOf(env) === 'ollama' })
const nhatKy = createNhatKy({ gw, bffToken, log: app.log })
const aiQueue = createQueue()
const troLy = createTroLy({ hoiDap, queue: aiQueue, nhatKy })
// Dedicated Web Assistant stack: inherits system config when WEB_ASSISTANT_LLM_* is unset, or runs on its own provider/model (e.g. Haiku) without affecting Mattermost, screening, builder or page narrators.
const hoiDapWeb = deps.hoiDapWeb ?? deps.hoiDap ?? (webCfg.inherited && !isolatedAi && !deps.webAgent ? hoiDap
  : createHoiDap({ gw, chat: webAgent.chat, embedder, log: app.log, duongTat: webCfg.provider === 'ollama' }))
const troLyWeb = deps.troLyWeb ?? (hoiDapWeb === hoiDap ? troLy : createTroLy({ hoiDap: hoiDapWeb, queue: aiQueue, nhatKy }))
const webFallbackChat = webCfg.fallback === 'anthropic'
  ? (deps.llm?.claude
    ? (m, t, o) => deps.llm.claude(m, t, { ...o, env, ...(deps.llm.client && { client: deps.llm.client }), model: env.ANTHROPIC_MODEL || 'claude-haiku-5-5', effort: effortOf(env) })
    : (m, t, o) => claudeChat(m, t, { ...o, env }))
  : null
// The web assistant's prepared actions: uses webAgent; Claude fallback only when web runs on Ollama with LLM_FALLBACK=anthropic.
const lamGiup = deps.lamGiup ?? createLamGiup({ chat: webAgent.chat, claude: webFallbackChat, log: app.log, queue: aiQueue })
// A lesson's change of the start form (K5), proposed by the system model, kept to what the form allows.
const deXuatBaiHoc = deps.deXuatBaiHoc ?? createDeXuat({ ...(isolatedAi && { chat: systemAgent.chat }), log: app.log })
// The request a spending question asks for in the web assistant, drafted through webAgent from the catalog the person may start.
const deNghi = deps.deNghi ?? createDeNghi({ gw, bffToken, draftForm: deps.draftForm ?? webAgent.draftForm, chat: webAgent.chat, log: app.log, catalog: (user, log) => app.processCatalog(user, log) })
const webSuggestClarification = deps.webSuggestClarification ?? deps.suggestClarification ?? webAgent.suggestClarification
// The assistant in the team chat, when the chat is on (scripts/setup-chat.sh wrote the bot token). Its socket opens in the main block.
const chatOn = Boolean(process.env.MATTERMOST_BOT_TOKEN && process.env.MATTERMOST_URL)
const mmChat = chatOn ? mattermost({ url: process.env.MATTERMOST_URL, token: process.env.MATTERMOST_BOT_TOKEN }) : null
const troLyChat = deps.troLyChat ?? createTroLyChat({ mm: mmChat, troLy, nhatKy, log: app.log, nguonOf: (user) => nguonAs(app, `Bearer ${user.token}`),
  danhTinh: mmChat && createDanhTinh({ mm: mmChat, idp, exchange: tokenFor, verifyUser }) })
const routeDeps = isolatedAi ? { ...deps, chat: deps.chat ?? systemAgent.chat, provider: deps.provider ?? (() => providerOf(env)) } : deps

// What the routes of each domain read: platform calls, the organization's words, and the shared readers built below.
const ctx = { gw, bffToken, idp, putFile, getFile, log: app.log, deps: routeDeps, aiLimit, words, w, W,
  draftForm, suggestClarification, webSuggestClarification, internalWebSurfaceToken, reviewContent, canvasRead, canvasCheck,
  onOrgChange: clearOrgCache, managersOf, bundledKeys, templatesDir: deps.templatesDir ?? bundledDir(ROOT), ekg, ekgSync, hopDenOutbox, live, liveTiming: deps.liveTiming, lienThong, phieu, nguonNgoai, mapper, embedder, narrateBulletin, hoiDap, troLy, troLyWeb, troLyChat, lamGiup, nhatKy, deNghi, deXuatBaiHoc,
  reissue: deps.reissue ?? reissue, reissueFields: deps.reissueFields ?? reissueFields, tokenFor, verifyUser }
Object.assign(ctx, documentLabels(ctx), definitions(ctx))
Object.assign(ctx, requestAccess(ctx), watching(ctx), processAdmin(ctx))
orgConfigRoutes(app, ctx)
unitRoutes(app, ctx)
userRoutes(app, ctx)
documentRoutes(app, ctx)
requestRoutes(app, ctx)
insightRoutes(app, ctx)
processRoutes(app, ctx)
systemRoutes(app, ctx)
chatRoutes(app, ctx)
appRoutes(app, ctx)
suggestRoutes(app, ctx)
builderRoutes(app, ctx)
canvasRoutes(app, ctx)
nhapRoutes(app, ctx)
goiRoutes(app, ctx)
pluginRoutes(app, ctx)
pluginBroker(app, ctx)
ekgRoutes(app, ctx)
lienThongRoutes(app, ctx)
hoiDapRoutes(app, ctx)
troLyRoutes(app, ctx)
mcpRoutes(app, ctx)
quyCheRoutes(app, ctx)
hopDenRoutes(app, ctx)
thayDoiRoutes(app, ctx)
baiHocRoutes(app, ctx)
banSaoRoutes(app, ctx)
banTinRoutes(app, ctx)
app.decorate('ekgSync', ekgSync)
app.decorate('lienThong', lienThong)
app.decorate('phieu', phieu)
app.decorate('nguonNgoai', nguonNgoai)
app.decorate('ekg', ekg)
app.decorate('hopDenOutbox', hopDenOutbox)
app.decorate('troLy', troLy)
app.decorate('troLyWeb', troLyWeb)
app.decorate('troLyChat', troLyChat)
// The chat bot, set by the main block when chat is on: "Gửi bản tin ngay" posts through it.
app.decorate('chat', null)
app.addHook('onClose', async () => { hopDenOutbox.stop() })

// The landing's sample content names school words; a clean deployment must not serve it (spec: clean deployments).
app.register(fastifyStatic, { root: join(ROOT, 'dist'), allowedPath: (pathname) => servesSample(pathname, DEMO_DATA) })
return app
}

async function waitForPlatform(app) {
  for (let attempt = 1; ; attempt++) {
    try {
      const svc = await platform.bffToken()
      // The platform's own processes, in every mode: the confirmation process of the knowledge graph (spec 2).
      await deploySystem(platform.gw, svc, join(ROOT, 'processes', 'he-thong'), app.log)
      // The bundled demo processes of the sample organization (DEMO_ORG); a clean deployment starts with none.
      // The Node-RED demo's supplier source first, so the bundled supplier registration that writes into it deploys.
      if (DEMO_DATA && DEMO_ORG === 'doanh-nghiep' && process.env.DEMO === '1') {
        await seedMuaHang({ gw: platform.gw, bffToken: platform.bffToken, nguonNgoai: app.nguonNgoai, phieu: app.phieu, log: app.log })
          .catch((e) => app.log.warn({ err: e.message, detail: e.detail }, 'demo: the Node-RED supplier source is not set up (is the noi profile running?)'))
      }
      if (DEMO_DATA) await deployBundled(platform.gw, svc, bundledDir(ROOT), await loadSources(platform.gw, svc), app.log)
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
  // Recover any decision black box seals left pending before a restart and keep retrying transient failures.
  app.hopDenOutbox.start()
  // The graph's first sync, then every 5 minutes and after each change.
  app.ekgSync.start()
  // CSV sources are read again every 30 minutes.
  app.nguonNgoai.start()
  // Plugin catalogs are read again every day.
  app.pluginCatalog.start()
  // On every deployment: a draft left by a crash is never used again. In the background, so it delays nothing.
  cleanupDraftsLater(platform.gw, platform.bffToken, app.log)
  startWorker('lookup', lookupHandler(app.log, platform), app.log, { retry: true })
  startWorker('ai-screen', screenHandler(app.log), app.log)
  startWorker('issue-document', issueHandler(app.log), app.log, { retry: true })
  startWorker('ekg-lien-thong', (job, vars) => app.lienThong.decide(job, vars), app.log, { retry: true, untilDone: true })
  // A write block (Liên thông, luồng ghi): idempotent by the ticket's fingerprint, so its job may be retried until it succeeds.
  startWorker('ghi-du-lieu', (job, vars) => app.phieu.fromRequest(job, vars), app.log, { retry: true, untilDone: true })
  app.chat = startChatNotifier({ gw: platform.gw, bffToken: platform.bffToken, idp: platform.idp, levelsFor: app.ekg.levelsFor, log: app.log })
  if (process.env.MATTERMOST_BOT_TOKEN && process.env.MATTERMOST_URL) {
    app.troLyChat.start({ wsUrl: `${process.env.MATTERMOST_URL.replace(/^http/, 'ws')}/api/v4/websocket`, token: process.env.MATTERMOST_BOT_TOKEN })
      .catch((err) => app.log.warn({ err }, 'tro ly chat did not start'))
  }
  startWebhook({ gw: platform.gw, bffToken: platform.bffToken, log: app.log })
  // Mức 3: agreed tickets go to their source's receive address; a link source is read again at once, a database view at the next sync.
  startPhieuGui({ gw: platform.gw, bffToken: platform.bffToken, log: app.log,
    reread: (view) => (view.startsWith('ngoai_') ? app.nguonNgoai.refresh(view.slice('ngoai_'.length)).catch(() => app.ekgSync.touch()) : app.ekgSync.touch()) })
}
