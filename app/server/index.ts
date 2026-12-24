// SPDX-License-Identifier: Apache-2.0
// BFF for the approvals app (Tier 2). Users read /data with their own token (row-level security);
// workflow calls use the platform service token, so every access check on tasks happens here.
import { randomBytes } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import Fastify from 'fastify'
import type { FastifyBaseLogger, FastifyError, FastifyInstance, FastifyRequest } from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { HttpError } from './errors.ts'
import { MCP_CLIENT } from './mcp/auth.ts'
import { mcpRoutes } from './mcp/routes.ts'
import * as platform from './infra/platform.ts'
import { authKind } from './infra/platform.ts'
import type { AuthPlugin, AuthUser } from './infra/platform.ts'
import { serveWebFiles } from './infra/web-files.ts'
import * as agent from './ai/agent.ts'
import { startWorker } from './workflow/workers.ts'
import { screenHandler, reviewContent as screenContent } from './requests/screening.ts'
import { issueHandler, reissue, reissueFields } from './documents/issuing.ts'
import { DEMO_DATA } from './workflow/templates.ts'
import { ORG_NAME } from './org/config.ts'
import type { TermKey, Terms } from './org/types.ts'
import { bundledDir, DEMO_ORG } from './org/demo.ts'
import { seedMuaHang } from './ekg/demo-mua-hang.ts'
import { documentLabels } from './documents/labels.ts'
import { documentRoutes } from './documents/routes.ts'
import { requestAccess } from './requests/access.ts'
import { withdrawal } from './requests/withdraw.ts'
import { requestRoutes } from './requests/routes.ts'
import { watching } from './insights/watch.ts'
import { insightRoutes } from './insights/routes.ts'
import { processAdmin } from './workflow/admin.ts'
import { processRoutes } from './workflow/routes.ts'
import { definitions, managersOf } from './workflow/definitions.ts'
import { userRoutes } from './org/users.ts'
import { unitRoutes } from './org/units.ts'
import { UPLOAD_TYPES } from './infra/file-kind.ts'
import { createRecordName } from './org/record-name.ts'
import { chatRoutes } from './integrations/chat.ts'
import { appRoutes } from './integrations/apps.ts'
import { startChatNotifier, mattermost } from './integrations/chat-notify.ts'
import { startWebhook } from './integrations/webhook.ts'
import { builderRoutes } from './builder/routes.ts'
import { cleanupDraftsLater } from './builder/try.ts'
import { loadSources, lookupHandler } from './sources/lookup.ts'
import { deployBundled, deploySystem } from './workflow/deploy.ts'
import { packageToGraph } from './canvas/codec.ts'
import { studioRoutes } from './studio/routes.ts'
import { latestDefinitions, workspaceRoutes } from './workspaces/routes.ts'
import { currentDefinitions } from './studio/generic-active.ts'
import { startInspections } from './registers/automation.ts'
import { registerRoutes } from './registers/routes.ts'
import { canvasRoutes } from './canvas/routes.ts'
import { nhapRoutes } from './canvas/nhap.ts'
import { clearOrgCache } from './canvas/org.ts'
import { checkGraph } from './canvas/check.ts'
import { suggestRoutes } from './builder/suggest.ts'
import { t, T } from './org/terms.ts'
import { loadConfig, clearConfigCache } from './org/config.ts'
import { orgConfigRoutes } from './org/routes.ts'
import { goiRoutes } from './goi/routes.ts'
import { pluginRoutes } from './plugins/routes.ts'
import { pluginBroker } from './plugins/broker.ts'
import { clearStatusCache } from './system/status.ts'
import { systemRoutes } from './system/routes.ts'
import { createNarrator } from './ekg/narrate.ts'
import { createSync } from './ekg/sync.ts'
import { createLive, publishSynced } from './ekg/live.ts'
import { banSaoRoutes } from './ekg/ban-sao-routes.ts'
import { createImpactService } from './ekg/service.ts'
import { heldBy } from './requests/waiting.ts'
import { createEmbedder, indexRequests } from './ekg/embed.ts'
import { ekgRoutes } from './ekg/routes.ts'
import { createLienThong } from './ekg/lien-thong.ts'
import { createPhieu } from './ekg/phieu.ts'
import { createRegistry } from './dich-vu/registry.ts'
import { createPow } from './dich-vu/pow.ts'
import { createSoThuTu } from './dich-vu/so-thu-tu.ts'
import { dichVuRoutes } from './dich-vu/routes.ts'
import { startDonDep as startDonDepDichVu } from './dich-vu/don-dep.ts'
import { hangChoRoutes } from './hang-cho/routes.ts'
import { createDem } from './hang-cho/pick.ts'
import { createSnapshot } from './hang-cho/snapshot.ts'
import { createShown } from './workspaces/shown.ts'
import { createSelfApproval } from './requests/self-approval.ts'
import { createLichSu } from './hang-cho/uoc-tinh.ts'
import { startPhieuGui } from './ekg/phieu-gui.ts'
import { createNguonNgoai } from './ekg/nguon-ngoai.ts'
import { createMapper } from './ekg/mapping.ts'
import { lienThongRoutes } from './ekg/lien-thong-routes.ts'
import { hoiDapRoutes } from './ekg/hoi-dap-routes.ts'
import { createHoiDap } from './ekg/hoi-dap.ts'
import { createTroLy } from './tro-ly/tro-ly.ts'
import { createQueue } from './tro-ly/hang-doi.ts'
import { createNhatKy } from './tro-ly/nhat-ky.ts'
import { troLyRoutes, nguonAs } from './tro-ly/routes.ts'
import { createDeNghi } from './tro-ly/de-nghi.ts'
import { createDeXuat } from './ekg/bai-hoc-de-xuat.ts'
import { createDanhTinh } from './tro-ly/danh-tinh.ts'
import { createTroLyChat } from './tro-ly/chat.ts'
import { createLamGiup } from './tro-ly/lam-giup.ts'
import { aiReady, claudeChat, effortOf, lookForModel, providerOf, webConfigOf } from './ai/llm.ts'
import type { ChatFn, ChatMessage, ChatOptions, ChatTool, CreateAgentOptions } from './ai/types.ts'
import type { BulletinData } from './ekg/types.ts'
import { createCanCu } from './ekg/can-cu.ts'
import { quyCheRoutes } from './ekg/quy-che-routes.ts'
import { hopDenRoutes } from './ekg/hop-den-routes.ts'
import { createHopDenOutbox } from './ekg/hop-den-outbox.ts'
import { thayDoiRoutes } from './ekg/thay-doi-routes.ts'
import { baiHocRoutes } from './ekg/bai-hoc-routes.ts'
import { banTinRoutes } from './ekg/ban-tin-routes.ts'
import { otRoutes, startDonDep } from './ot/routes.ts'
import { BULLETIN_SYSTEM } from './ekg/ban-tin.ts'

export type AppDeps = {
  verifyUser?: typeof platform.verifyUser
  verifyPlugin?: typeof platform.verifyPlugin
  bffToken?: typeof platform.bffToken
  gw?: typeof platform.gw
  idp?: typeof platform.idp
  putFile?: typeof platform.putFile
  getFile?: typeof platform.getFile
  tokenFor?: typeof platform.tokenFor
  canvasRead?: typeof packageToGraph
  canvasCheck?: typeof checkGraph
  bundledKeys?: Set<string>
  env?: NodeJS.ProcessEnv
  llm?: CreateAgentOptions & {
    [key: string]: unknown
  }
  systemAgent?: typeof agent
  webAgent?: typeof agent
  draftForm?: typeof agent.draftForm
  suggestClarification?: typeof agent.suggestClarification
  webSuggestClarification?: typeof agent.suggestClarification
  reviewContent?: typeof screenContent
  logger?: boolean | Record<string, unknown>
  templatesDir?: string
  phieu?: ReturnType<typeof createPhieu>
  dichVu?: ReturnType<typeof createRegistry>
  thu?: ReturnType<typeof createPow>
  soThuTu?: ReturnType<typeof createSoThuTu>
  dem?: ReturnType<typeof createDem>
  hangCho?: ReturnType<typeof createSnapshot>
  lichSu?: ReturnType<typeof createLichSu>
  lienThong?: ReturnType<typeof createLienThong>
  nguonNgoai?: ReturnType<typeof createNguonNgoai>
  embedder?: ReturnType<typeof createEmbedder>
  live?: ReturnType<typeof createLive>
  liveTiming?: Record<string, unknown>
  ekgSync?: ReturnType<typeof createSync>
  mapper?: ReturnType<typeof createMapper>
  ekg?: ReturnType<typeof createImpactService>
  narrateImpact?: ReturnType<typeof createNarrator>
  hopDenOutbox?: ReturnType<typeof createHopDenOutbox>
  hopDenLog?: FastifyBaseLogger
  hopDenSpoolDir?: string
  hopDenStore?: unknown
  hopDenNow?: () => number
  isChatRunning?: (env?: NodeJS.ProcessEnv, fetcher?: typeof fetch) => Promise<boolean>
  mcpEnabled?: boolean | (() => boolean)
  narrateBulletin?: ReturnType<typeof createNarrator>
  hoiDap?: ReturnType<typeof createHoiDap>
  hoiDapWeb?: ReturnType<typeof createHoiDap>
  troLyWeb?: ReturnType<typeof createTroLy>
  lamGiup?: ReturnType<typeof createLamGiup>
  deXuatBaiHoc?: ReturnType<typeof createDeXuat>
  deNghi?: ReturnType<typeof createDeNghi>
  troLyChat?: ReturnType<typeof createTroLyChat>
  reissue?: typeof reissue
  reissueFields?: typeof reissueFields
  chat?: typeof agent.chat
  provider?: () => string
  [key: string]: unknown
}

export type AiRateLimit = {
  config: {
    rateLimit: {
      max: number
      timeWindow: string
      hook: 'preHandler'
      keyGenerator: (req: FastifyRequest) => string
    }
  }
}

type BaseCtx = {
  gw: typeof platform.gw
  bffToken: typeof platform.bffToken
  idp: typeof platform.idp
  putFile: typeof platform.putFile
  getFile: typeof platform.getFile
  log: FastifyBaseLogger
  deps: AppDeps
  aiLimit: AiRateLimit
  words: () => Promise<Terms>
  w: (key: TermKey) => Promise<string>
  W: (key: TermKey) => Promise<string>
  draftForm: typeof agent.draftForm
  suggestClarification: typeof agent.suggestClarification
  webSuggestClarification: typeof agent.suggestClarification
  internalWebSurfaceToken: string
  aiReady: () => boolean
  reviewContent: typeof screenContent
  canvasRead: typeof packageToGraph
  canvasCheck: typeof checkGraph
  onOrgChange: typeof clearOrgCache
  managersOf: typeof managersOf
  recordName: ReturnType<typeof createRecordName>
  bundledKeys: Set<string>
  templatesDir: string
  ekg: ReturnType<typeof createImpactService>
  ekgSync: ReturnType<typeof createSync>
  hopDenOutbox: ReturnType<typeof createHopDenOutbox>
  live: ReturnType<typeof createLive>
  liveTiming: Record<string, unknown> | undefined
  lienThong: ReturnType<typeof createLienThong>
  phieu: ReturnType<typeof createPhieu>
  shown: ReturnType<typeof createShown>
  selfApproval: ReturnType<typeof createSelfApproval>
  nguonNgoai: ReturnType<typeof createNguonNgoai>
  mapper: ReturnType<typeof createMapper>
  embedder: ReturnType<typeof createEmbedder>
  narrateBulletin: ReturnType<typeof createNarrator>
  hoiDap: ReturnType<typeof createHoiDap>
  troLy: ReturnType<typeof createTroLy>
  troLyWeb: ReturnType<typeof createTroLy>
  troLyChat: ReturnType<typeof createTroLyChat>
  lamGiup: ReturnType<typeof createLamGiup>
  nhatKy: ReturnType<typeof createNhatKy>
  deNghi: ReturnType<typeof createDeNghi>
  deXuatBaiHoc: ReturnType<typeof createDeXuat>
  reissue: typeof reissue
  reissueFields: typeof reissueFields
  tokenFor: typeof platform.tokenFor
  verifyUser: typeof platform.verifyUser
}

export type Ctx = BaseCtx
  & ReturnType<typeof documentLabels>
  & ReturnType<typeof definitions>
  & ReturnType<typeof withdrawal>
  & ReturnType<typeof requestAccess>
  & ReturnType<typeof watching>
  & ReturnType<typeof processAdmin>

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser
    plugin: AuthPlugin
  }
  interface FastifyInstance {
    ekgSync: ReturnType<typeof createSync>
    lienThong: ReturnType<typeof createLienThong>
    phieu: ReturnType<typeof createPhieu>
    dichVu: ReturnType<typeof createRegistry>
    thu: ReturnType<typeof createPow>
    soThuTu: ReturnType<typeof createSoThuTu>
    dem: ReturnType<typeof createDem>
    hangCho: ReturnType<typeof createSnapshot>
    shown: ReturnType<typeof createShown>
    selfApproval: ReturnType<typeof createSelfApproval>
    lichSu: ReturnType<typeof createLichSu>
    nguonNgoai: ReturnType<typeof createNguonNgoai>
    ekg: ReturnType<typeof createImpactService>
    hopDenOutbox: ReturnType<typeof createHopDenOutbox>
    troLy: ReturnType<typeof createTroLy>
    troLyWeb: ReturnType<typeof createTroLy>
    troLyChat: ReturnType<typeof createTroLyChat>
    chat: ReturnType<typeof startChatNotifier> | null
    pluginCatalog: { start: () => void; [key: string]: unknown }
    processCatalog: (user: AuthUser, log: FastifyBaseLogger) => Promise<unknown[]>
    caseLinks: (user: AuthUser, ids: string[]) => Promise<import('./workspaces/types.ts').CaseLinks>
    startRequest: (svc: string, username: string, processId: string, values: unknown, log: FastifyBaseLogger, sent?: { requestId?: string; userId?: string; sameById?: boolean }) => Promise<{ process_instance_id: string; title?: string | null }>
  }
}

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const MAX_UPLOAD = 10 * 1024 * 1024

const NOT_TAKEN: Record<number, string> = {
  400: 'Hệ thống không đọc được nội dung vừa gửi, hãy tải lại trang rồi thử lại',
  413: 'Nội dung hoặc tệp gửi lên quá lớn, hãy gửi tệp nhỏ hơn',
  415: 'Loại tệp này không gửi được ở đây, hãy chọn tệp khác',
  429: 'Bạn thao tác quá nhanh, hãy đợi một phút rồi thử lại',
}

// What a person types can be in an address (a search, a name), so our own log lines name the path and never the query.
const pathOf = (url: string | undefined): string => (url ?? '').split('?')[0]
const loggerOf = (logger: AppDeps['logger'] = true) => logger && { ...(logger !== true && logger), serializers: {
  req: (req: FastifyRequest) => ({ method: req.method, url: pathOf(req.url), host: req.host, remoteAddress: req.ip, remotePort: req.socket?.remotePort }) } }

export async function buildApp(deps: AppDeps = {}): Promise<FastifyInstance> {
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
const words = async (): Promise<Terms> => (await loadConfig(gw, await bffToken(), app.log)).terms
const w = async (key: TermKey): Promise<string> => t(await words(), key)
const W = async (key: TermKey): Promise<string> => T(await words(), key)
const env = deps.env ?? process.env
const isolatedAi = Boolean(deps.env || deps.llm || deps.systemAgent)
const systemAgent = deps.systemAgent ?? (isolatedAi ? agent.createAgent({ env, ...(deps.llm ?? {}) }) : agent)
const webCfg = webConfigOf(env)
const webAgent = deps.webAgent ?? (webCfg.inherited && !isolatedAi ? systemAgent : agent.createWebAgent({ env, ...(deps.llm ?? {}) }))
const internalWebSurfaceToken = randomBytes(16).toString('hex')
const { draftForm, suggestClarification } = { draftForm: systemAgent.draftForm, suggestClarification: systemAgent.suggestClarification, ...deps }
const reviewContent = deps.reviewContent ?? (isolatedAi ? (input: Parameters<typeof screenContent>[0], opts?: Parameters<typeof screenContent>[1]) => screenContent(input, { ...opts, chat: systemAgent.chat }) : screenContent)
// Trust one hop (APISIX, hop 0; port 8000 is not published to the host) so rate-limit reads the client IP APISIX
// appended at the end of X-Forwarded-For, not an entry the client forged. (In Fastify 5 a numeric `trustProxy: 1`
// returns `() => false` in lib/request.js, so the 1-hop predicate `(_ip, hop) => hop < 1` is required.)
const app = Fastify({ logger: loggerOf(deps.logger), trustProxy: (_ip: string, hop: number) => hop < 1 })
// Per person (hook preHandler: after the one below sets req.user), so a shared address or a second door cannot pool or dodge it.
const aiLimit: AiRateLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req) => req.user?.username ?? req.ip } } }

// global: false, so only routes that opt in with config.rateLimit are limited.
await app.register(rateLimit, { global: false })

// Whether the bytes are what the type says is checked by the route (checkKind), which also knows the name.
app.addContentTypeParser(UPLOAD_TYPES, { parseAs: 'buffer', bodyLimit: MAX_UPLOAD }, (_req, body, done) => done(null, body))
app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string' }, (_req, body, done) => {
  done(null, Object.fromEntries(new URLSearchParams(String(body ?? ''))))
})

app.setNotFoundHandler((req, reply) => {
  req.log.info(`Route ${req.method}:${pathOf(req.url)} not found`)
  return reply.code(404).send({ message: 'Địa chỉ này không có trong hệ thống, hãy tải lại trang' })
})
app.setErrorHandler((err: FastifyError & { status?: number; detail?: unknown }, req, reply) => {
  const status = err.status ?? err.statusCode ?? 500
  if (status >= 500) req.log.error({ err, detail: err.detail }, 'request failed')
  // HttpError messages are written for users; anything else is the framework's English or may leak internals.
  reply.code(status).send({ message: err instanceof HttpError ? err.message : status < 500 ? NOT_TAKEN[status] ?? NOT_TAKEN[400] : 'Lỗi hệ thống, vui lòng thử lại', ...(err instanceof HttpError && err.code && { code: err.code }), ...(err instanceof HttpError && err.run && { process_instance_id: err.run }) })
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
// ctx.definitionXml exists once the definitions are built below; it is only called while a request or a tick is served.
const shown = createShown({ definitionXml: (svc, id) => ctx.definitionXml(svc, id), bffToken, words, log: app.log })
const selfApproval = createSelfApproval({ gw, bffToken, idp, definitionXml: (svc, id) => ctx.definitionXml(svc, id), log: app.log })
const phieu = deps.phieu ?? createPhieu({ gw, bffToken, shown, log: app.log })
const dichVu = deps.dichVu ?? createRegistry({ gw, bffToken })
const thu = deps.thu ?? createPow()
const soThuTu = deps.soThuTu ?? createSoThuTu({ gw, bffToken })
const dem = deps.dem ?? createDem()
const hangCho = deps.hangCho ?? createSnapshot({ gw, bffToken, registry: dichVu, dem, shown })
const lichSu = deps.lichSu ?? createLichSu({ gw, bffToken })
const lienThong = deps.lienThong ?? createLienThong({ gw, bffToken, log: app.log, touch: () => ekgSync.touch(), phieu })
const nguonNgoai = deps.nguonNgoai ?? createNguonNgoai({ gw, bffToken, log: app.log, touch: () => ekgSync.touch() })
const embedder = deps.embedder ?? createEmbedder({ log: app.log })
const live = deps.live ?? createLive()
const ekgSync = deps.ekgSync ?? createSync({ gw, bffToken, idp, shown, log: app.log, reconcile: lienThong.reconcile, verify: (svc: string) => phieu.verify(svc),
  onSynced: publishSynced(live),
  index: (svc: string) => indexRequests({ gw, svc, embedder, log: app.log }) })
const mapper = deps.mapper ?? createMapper({ ...(isolatedAi && { chat: systemAgent.chat }), log: app.log })
// ctx.rawXml exists once the definitions are built below; it is only called at decision time.
const ekg = deps.ekg ?? createImpactService({ gw, bffToken, narrate: deps.narrateImpact ?? createNarrator({ ...(isolatedAi && { chat: systemAgent.chat }), log: app.log }), log: app.log,
  canCu: createCanCu({ gw, rawXml: (...a: Parameters<Ctx['rawXml']>) => ctx.rawXml(...a), log: app.log }), heldBy: (svc, user, cases) => heldBy(ctx, svc, user as AuthUser, cases) })
const hopDenOutbox = deps.hopDenOutbox ?? createHopDenOutbox({ gw, bffToken, log: deps.hopDenLog ?? app.log,
  dir: deps.hopDenSpoolDir ?? process.env.HOP_DEN_SPOOL_DIR, store: deps.hopDenStore as Parameters<typeof createHopDenOutbox>[0]['store'], now: deps.hopDenNow })
const narrateBulletin = deps.narrateBulletin ?? createNarrator({ ...(isolatedAi && { chat: systemAgent.chat }), log: app.log, system: BULLETIN_SYSTEM })
// System Hỏi đáp + Trợ lý (used by Mattermost and /api/hoi-dap/* metadata endpoints): follows LLM_PROVIDER.
// What the departments' data disagree on: the read of the risk bulletin (nothing else of it is asked for).
const docLech = async () => gw(await bffToken(), '/data/rpc/ekg_ban_tin', { method: 'POST', body: { p: {} } }) as Promise<BulletinData>
const hoiDap = deps.hoiDap ?? createHoiDap({ gw, docLech, chat: systemAgent.chat, embedder, log: app.log, duongTat: ['ollama', 'off'].includes(providerOf(env)) })
const recordName = createRecordName({ gw, bffToken })
const nhatKy = createNhatKy({ gw, bffToken, log: app.log, recordName })
const aiQueue = createQueue()
const troLy = createTroLy({ hoiDap, queue: aiQueue, nhatKy })
// Dedicated Web Assistant stack: inherits system config when WEB_ASSISTANT_LLM_* is unset, or runs on its own provider/model (e.g. Haiku) without affecting Mattermost, screening, builder or page narrators.
const hoiDapWeb = deps.hoiDapWeb ?? deps.hoiDap ?? (webCfg.inherited && !isolatedAi && !deps.webAgent ? hoiDap
  : createHoiDap({ gw, docLech, chat: webAgent.chat, embedder, log: app.log, duongTat: ['ollama', 'off'].includes(webCfg.provider) }))
const troLyWeb = deps.troLyWeb ?? (hoiDapWeb === hoiDap ? troLy : createTroLy({ hoiDap: hoiDapWeb, queue: aiQueue, nhatKy }))
const webFallbackChat: ChatFn | null = webCfg.fallback === 'anthropic'
  ? (deps.llm?.claude
    ? (m: ChatMessage[], t?: ChatTool[], o?: ChatOptions) => deps.llm!.claude!(m, t, { ...o, env, ...(deps.llm!.client && { client: deps.llm!.client }), model: env.ANTHROPIC_MODEL || 'claude-haiku-5-5', effort: effortOf(env) })
    : (m: ChatMessage[], t?: ChatTool[], o?: ChatOptions) => claudeChat(m, t, { ...o, env }))
  : null
// The web assistant's prepared actions: uses webAgent; Claude fallback only when web runs on Ollama with LLM_FALLBACK=anthropic.
const lamGiup = deps.lamGiup ?? createLamGiup({ chat: webAgent.chat, claude: webFallbackChat, log: app.log, queue: aiQueue })
// A lesson's change of the start form (K5), proposed by the system model, kept to what the form allows.
const deXuatBaiHoc = deps.deXuatBaiHoc ?? createDeXuat({ ...(isolatedAi && { chat: systemAgent.chat }), log: app.log })
// The request a spending question asks for in the web assistant, drafted through webAgent from the catalog the person may start.
const deNghi = deps.deNghi ?? createDeNghi({ gw, bffToken, draftForm: deps.draftForm ?? webAgent.draftForm, chat: webAgent.chat, log: app.log, catalog: (user: AuthUser, log: FastifyBaseLogger) => app.processCatalog(user, log) })
const webSuggestClarification = deps.webSuggestClarification ?? deps.suggestClarification ?? webAgent.suggestClarification
// The assistant in the team chat, when the chat is on (scripts/setup-chat.sh wrote the bot token). Its socket opens in the main block.
const chatOn = Boolean(process.env.MATTERMOST_BOT_TOKEN && process.env.MATTERMOST_URL)
const mmChat = chatOn ? mattermost({ url: process.env.MATTERMOST_URL, token: process.env.MATTERMOST_BOT_TOKEN }) : null
const troLyChat = deps.troLyChat ?? createTroLyChat({ mm: mmChat, troLy, nhatKy, log: app.log, nguonOf: (user: AuthUser) => nguonAs(app, `Bearer ${user.token}`),
  danhTinh: mmChat && createDanhTinh({ mm: mmChat, idp, exchange: tokenFor, verifyUser }) })
const routeDeps: AppDeps = isolatedAi ? { ...deps, chat: deps.chat ?? systemAgent.chat, provider: deps.provider ?? (() => providerOf(env)) } : deps

// What the routes of each domain read: platform calls, the organization's words, and the shared readers built below.
const ctx = { gw, bffToken, idp, putFile, getFile, log: app.log, deps: routeDeps, aiLimit, words, w, W,
  draftForm, suggestClarification, webSuggestClarification, internalWebSurfaceToken, aiReady: () => aiReady(env), reviewContent, canvasRead, canvasCheck,
  onOrgChange: clearOrgCache, managersOf, recordName, bundledKeys, templatesDir: deps.templatesDir ?? bundledDir(ROOT), ekg, ekgSync, hopDenOutbox, live, liveTiming: deps.liveTiming, lienThong, phieu, shown, selfApproval, nguonNgoai, mapper, embedder, narrateBulletin, hoiDap, troLy, troLyWeb, troLyChat, lamGiup, nhatKy, deNghi, deXuatBaiHoc,
  reissue: deps.reissue ?? reissue, reissueFields: deps.reissueFields ?? reissueFields, tokenFor, verifyUser } as Ctx
Object.assign(ctx, documentLabels(ctx), definitions(ctx))
Object.assign(ctx, withdrawal(ctx))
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
appRoutes(app, ctx as Parameters<typeof appRoutes>[1])
suggestRoutes(app, ctx)
builderRoutes(app, ctx)
canvasRoutes(app, { ...ctx, testReceiver: env.CANVAS_TEST_RECEIVER })
studioRoutes(app, ctx)
workspaceRoutes(app, ctx, async (svc, key) => currentDefinitions(ctx.gw, svc, await latestDefinitions(ctx.gw)(svc, key), app.log))
registerRoutes(app, ctx)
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
otRoutes(app, ctx)
app.decorate('ekgSync', ekgSync)
app.decorate('lienThong', lienThong)
app.decorate('phieu', phieu)
app.decorate('dichVu', dichVu)
app.decorate('thu', thu)
app.decorate('dem', dem)
app.decorate('hangCho', hangCho)
app.decorate('shown', shown)
app.decorate('selfApproval', selfApproval)
app.decorate('lichSu', lichSu)
app.decorate('soThuTu', soThuTu)
// After the decorations: the routes read them when they register.
dichVuRoutes(app, ctx)
hangChoRoutes(app, ctx)
app.decorate('nguonNgoai', nguonNgoai)
app.decorate('ekg', ekg)
app.decorate('hopDenOutbox', hopDenOutbox)
app.decorate('troLy', troLy)
app.decorate('troLyWeb', troLyWeb)
app.decorate('troLyChat', troLyChat)
// The chat bot, set by the main block when chat is on: "Gửi bản tin ngay" posts through it.
app.decorate('chat', null)
app.addHook('onClose', async () => { hopDenOutbox.stop() })

serveWebFiles(app, join(ROOT, 'dist'), DEMO_DATA)
return app
}

async function waitForPlatform(app: FastifyInstance): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      const svc = await platform.bffToken()
      // The platform's own processes, in every mode: the confirmation process of the knowledge graph (spec 2).
      await deploySystem(platform.gw, svc, join(ROOT, 'processes', 'he-thong'), app.log)
      // The bundled demo processes of the sample organization (DEMO_ORG); a clean deployment starts with none.
      // The Node-RED demo's supplier source first, so the bundled supplier registration that writes into it deploys.
      if (DEMO_DATA && DEMO_ORG === 'doanh-nghiep' && process.env.DEMO === '1') {
        await seedMuaHang({ gw: platform.gw, bffToken: platform.bffToken, nguonNgoai: app.nguonNgoai, phieu: app.phieu, log: app.log })
          .catch((e: Error & { detail?: unknown }) => app.log.warn({ err: e.message, detail: e.detail }, 'demo: the Node-RED supplier source is not set up (is the noi profile running?)'))
      }
      if (DEMO_DATA) await deployBundled(platform.gw, svc, bundledDir(ROOT), await loadSources(platform.gw, svc), app.log)
      await platform.ensureBucket()
      return
    } catch (e) {
      if (attempt >= 60) throw e
      app.log.warn({ err: (e as Error).message, detail: (e as { detail?: unknown }).detail }, 'platform not ready, retrying')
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
  void lookForModel()
  let stopInspections: (() => void) | undefined
  app.addHook('onClose', async () => stopInspections?.())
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
  stopInspections = startInspections(platform, err => app.log.warn({ err }, 'register inspection failed'))
  startWorker('lookup', lookupHandler(app.log, platform), app.log, { retry: true })
  startWorker('ai-screen', screenHandler(app.log), app.log)
  startWorker('issue-document', issueHandler(app.log), app.log, { retry: true })
  startWorker('ekg-lien-thong', (job: unknown, vars: unknown) => app.lienThong.decide(job, vars), app.log, { retry: true, untilDone: true })
  // A write block (Liên thông, luồng ghi): idempotent by the ticket's fingerprint, so its job may be retried until it succeeds.
  startWorker('ghi-du-lieu', (job: unknown, vars: unknown) => app.phieu.fromRequest(job, vars), app.log, { retry: true, untilDone: true })
  // Reviews whose sender is the only approver go to the next level, those already waiting too.
  app.selfApproval.start()
  startDonDepDichVu({ gw: platform.gw, bffToken: platform.bffToken, soThuTu: app.soThuTu, registry: app.dichVu, log: app.log })
  app.chat = startChatNotifier({ gw: platform.gw, bffToken: platform.bffToken, idp: platform.idp, levelsFor: app.ekg.levelsFor, shown: app.shown, ready: app.selfApproval.sweep, log: app.log })
  if (process.env.MATTERMOST_BOT_TOKEN && process.env.MATTERMOST_URL) {
    app.troLyChat.start({ wsUrl: `${process.env.MATTERMOST_URL.replace(/^http/, 'ws')}/api/v4/websocket`, token: process.env.MATTERMOST_BOT_TOKEN })
      .catch((err: unknown) => app.log.warn({ err }, 'tro ly chat did not start'))
  }
  startWebhook({ gw: platform.gw, bffToken: platform.bffToken, shown: app.shown, log: app.log })
  startDonDep({ gw: platform.gw, bffToken: platform.bffToken, log: app.log })
  // Mức 3: agreed tickets go to their source's receive address; a link source is read again at once, a database view at the next sync.
  startPhieuGui({ gw: platform.gw, bffToken: platform.bffToken, log: app.log,
    reread: (view: string) => (view.startsWith('ngoai_') ? app.nguonNgoai.refresh(view.slice('ngoai_'.length)).catch(() => app.ekgSync.touch()) : app.ekgSync.touch()) })
}
