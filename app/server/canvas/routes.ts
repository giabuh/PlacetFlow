// SPDX-License-Identifier: Apache-2.0
// /api/admin/canvas/*: the canvas designer's routes (spec §10). The browser sends a graph; the server checks it, writes
// the package itself, and deploys through deployChecked, the validator and the ownership code an upload uses.
import { createHash } from 'node:crypto'
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'
import type { AuthUser, GwOptions, IdpOptions, gw as platformGw, idp as platformIdp } from '../infra/platform.ts'
import type { OrgWords, RoleRow, Terms } from '../org/types.ts'
import { readPendingRoles } from '../builder/pending-roles.ts'
import type { PluginManifest } from '../plugins/types.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { serializeXml, byTag, NS, parseWrite } from '../workflow/bpmn.ts'
import { requireAdmin, keyStatus, latestOf, deployChecked, BODY_LIMIT, HAS_ERRORS, BUILDER_BUG, TRY_LIMIT } from '../builder/routes.ts'
import { loadOrg, readinessOf, orgFindings } from './org.ts'
import { checkGraphShape, checkGraph, checkFiles } from './check.ts'
import { labelCtx } from './structure.ts'
import { prepareGraph, fillIds, followKey, endRenames, writeDecl, writeProps, portsOf } from './model.ts'
import { withWrites } from './ghi.ts'
import { graphToPackage, packageToGraph, specToGraph } from './codec.ts'
import { applicationFindings } from '../registers/publish.ts'
import { simulations, manifestsFor } from './replay.ts'
import type { TryRecording } from './types.ts'
import { canvasVariables, tryGraph, tryGraphs, MAX_VISITS } from './try.ts'
import { importUnresolved, remapGraph } from './import.ts'
import { checkPackageFiles, uploadedFiles } from '../workflow/deploy.ts'
import { normalizeSpec } from '../builder/spec-normalize.ts'
import { NOTE_CODES } from '../builder/proposal-repair.ts'
import { CONTROL } from '../builder/spec.ts'
import { zipStore } from './zip.ts'
import { VIEW_FILE, viewFile, withView } from './view-file.ts'
import { listTemplates, readTemplate } from './templates.ts'
import { packageFiles } from '../builder/build.ts'
import { validatePackage, validateBpmn, approverOutputs, MAX_PROCESS_KEY } from '../workflow/validate.ts'
import { loadSources, readLookupRow } from '../sources/lookup.ts'
import { availableTemplates } from '../workflow/templates.ts'
import { manages } from '../workflow/ownership.ts'
import { keycloak } from '../org/users.ts'
import { loadConfig } from '../org/config.ts'
import { wordsFrom } from '../org/terms.ts'
import { enabledPlugins } from '../plugins/registry.ts'
import type {
  ApprovalNode,
  ApprovalTaskNode,
  CanvasCheckResponse,
  CanvasDataMap,
  CanvasDecision,
  CanvasDmnFile,
  CanvasFinding,
  CanvasFromSpecResponse,
  CanvasGraph,
  CanvasLookup,
  CanvasNode,
  CanvasOpenResponse,
  CanvasOrg,
  CanvasPackage,
  CanvasProcessResponse,
  CanvasReadinessResponse,
  CanvasReadPackage,
  CanvasRemapResponse,
  CanvasSources,
  CanvasTemplatesResponse,
  CanvasTryBatchItem,
  CanvasTryBatchResponse,
  CanvasTryDefault,
  CanvasTryResponse,
  CanvasTryRunInput,
  CanvasTypedVar,
  CanvasWriteProps,
} from './types.ts'

type RefusalError = HttpError & { findings: CanvasFinding[] }
type KeptNote = { step: number; code: string; params: Record<string, unknown> }
type TryAudit = { by: string; key: string | null; outcome: string; views: string[] }
type TryBatchAudit = { by: string; key: string | null; outcome: string; runs: number }
type CanvasRoutesCtx = {
  testReceiver?: string
  gw: (token: string, path: string, opts?: GwOptions) => Promise<unknown>
  bffToken: () => Promise<string>
  idp?: typeof platformIdp | ((path: string, opts?: IdpOptions) => Promise<{ status: number; body: unknown; headers?: Headers }>)
  definitionXml?: (svc: string, id: string) => Promise<Document>
  managersOf?: (doc: Document) => string[]
  ownershipRefusal?: (svc: string, user: Pick<AuthUser, 'username' | 'roles'>, files: Array<{ name: string; content: string }>) => Promise<string | null>
  bundledKeys?: Set<string>
  templatesDir?: string
  codec?: { graphToPackage: typeof graphToPackage; validatePackage: typeof validatePackage }
}

const enc = encodeURIComponent
const KEY_TAKEN = (w: OrgWords): string => `Tên này trùng một ${w.t('quyTrinh')} đã có`
const isError = (f: CanvasFinding): boolean => f.severity === 'error'
const isPlain = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object' && !Array.isArray(v)
const SHAPE = 'Bản thiết kế không đúng định dạng khung vẽ'
const TOO_BIG = (terms: Terms): string => `${wordsFrom(terms).T('quyTrinh')} này vượt giới hạn của khung vẽ`
const BAD_RUN = 'Lựa chọn không hợp lệ'
const BAD_SPEC = 'Bản đặc tả không đọc được'
const BAD_CRITERIA = 'Gợi ý tiêu chí không hợp lệ'
const BAD_WRITES = 'Khối ghi đề xuất không hợp lệ'
// The assistant's proposed writes, read as an uploaded declaration is (bpmn.ts parseWrite); null when any is not one.
const writesOf = (ghi: unknown): CanvasWriteProps[] | null => {
  if (ghi == null) return []
  if (!Array.isArray(ghi) || ghi.length > 3) return null
  try { return ghi.map((w) => writeProps(parseWrite(JSON.stringify(writeDecl(w as CanvasWriteProps))))) } catch { return null }
}
const MAX_KEY = 64
const MAX_BATCH = 12
const PIN = /__[0-9a-f]{32}$/ // deploy.ts pinDecisions suffix
// The parts a failed assistant part leaves out (spec §8.2): part 2 holds the tables, part 3 the steps after them.
const SKIPS: Record<2 | 3, string[]> = { 2: ['rules', 'routing'], 3: ['approvals', 'supplement', 'screening', 'document'] }
// A 400 that carries findings: index.ts's error handler answers { message } only.
const refusal = (status: number, message: string, findings: CanvasFinding[]): RefusalError => Object.assign(new HttpError(status, message), { findings })

// The try request's run part (§10.1), checked against the graph: nothing in try.ts checks it again.
function runOk(
  graph: CanvasGraph,
  { choices, timeouts, staffValues, issueFails, useOwnRecord, pluginPorts = {} }: { choices?: unknown; timeouts?: unknown; staffValues?: unknown; issueFails?: unknown; useOwnRecord?: unknown; pluginPorts?: unknown },
): boolean {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const bool = (v: unknown): boolean => v === undefined || typeof v === 'boolean'
  // A decision, or up to MAX_VISITS decisions for the node's 1st, 2nd... visit (a later one is never reached).
  const decided = (node: ApprovalNode | ApprovalTaskNode, d: unknown): boolean => (Array.isArray(d) ? d.length >= 1 && d.length <= MAX_VISITS && d.every((x) => node.props.decisions.includes(x as CanvasDecision)) : node.props.decisions.includes(d as CanvasDecision))
  return isPlain(choices) && Object.entries(choices).every(([id, d]) => ['approval', 'approvalTask'].includes(byId.get(id)?.kind as string) && decided(byId.get(id) as ApprovalNode | ApprovalTaskNode, d))
    && Array.isArray(timeouts) && timeouts.every((id) => byId.get(id as string)?.timer != null)
    && isPlain(staffValues) && Object.entries(staffValues).every(([id, v]) => byId.get(id)?.kind === 'staff' && isPlain(v))
    && bool(issueFails) && bool(useOwnRecord)
    && isPlain(pluginPorts) && Object.entries(pluginPorts).every(([id, p]) => byId.get(id)?.kind === 'plugin' && portsOf(byId.get(id)!).includes(p as string))
}

const noteParam = (v: unknown): boolean => (typeof v === 'string' && v.length <= 200) || Number.isFinite(v) || (Array.isArray(v) && v.length <= 10 && v.every(Number.isFinite))
const keptNote = (n: unknown): n is KeptNote => isPlain(n) && NOTE_CODES.includes(n.code as string) && Number.isInteger(n.step) && (n.step as number) >= 1 && (n.step as number) <= 6
  && isPlain(n.params) && Object.keys(n.params).length <= 10 && Object.values(n.params).every(noteParam)
const goodCriteria = (a: unknown): a is string[] => Array.isArray(a) && a.length <= 50
  && a.every((c) => typeof c === 'string' && c.length <= 2000 && !CONTROL.test(c) && !c.includes('${') && !c.includes('#{'))

// The block an assistant note belongs to (§8.2), or null for the name pill and the "Trợ lý ghi chú" card.
export function blockOf(graph: CanvasGraph, { step, code, params }: KeptNote): string | null {
  const first = (pred: (x: CanvasNode) => boolean): string | null => graph.nodes.find(pred)?.id ?? null
  if (step === 2) return first((x) => x.kind === 'start')
  if (step === 3) return first((x) => x.kind === 'lookup')
  if (step === 4) {
    // Breadth-first from start, so the main rule wins over a re-check that shares its table.
    const byId = new Map(graph.nodes.map((n) => [n.id, n]))
    const reasons = (n: CanvasNode): boolean => n.kind === 'rule' && graph.tables.find((t) => t.key === n.props.table)?.role === 'reasons'
    const seen = new Set<string>()
    for (const queue = [graph.nodes.find((n) => n.kind === 'start')?.id]; queue.length;) {
      const id = queue.shift()
      if (id === undefined || seen.has(id)) continue
      seen.add(id)
      if (byId.get(id) && reasons(byId.get(id)!)) return id
      queue.push(...graph.edges.filter((e) => e.source === id).map((e) => e.target))
    }
    return null
  }
  if (step === 5) return typeof params.name === 'string' ? first((x) => (x.kind === 'approval' || x.kind === 'approvalTask') && x.name === params.name) : null
  if (step === 6 && code === 'write_dropped') return null
  if (step === 6) return first((x) => (code === 'no_template' ? x.kind === 'issue' || x.kind === 'issueTask' : x.kind === 'screening'))
  return null
}

// Per person, after sign-in, like TRY_LIMIT.
export const limitOf = (max: number) => ({ max, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (req: FastifyRequest): string => req.user.username })

export function canvasRoutes(
  app: FastifyInstance,
  { gw, bffToken, testReceiver, idp, definitionXml, managersOf, ownershipRefusal, bundledKeys = new Set(), templatesDir, codec = { graphToPackage, validatePackage } }: CanvasRoutesCtx,
): void {
  const sessions = simulations(testReceiver)
  const kc = keycloak(idp as typeof platformIdp)
  const guarded = <T>(handler: (req: FastifyRequest, reply: FastifyReply) => Promise<T>) => async (req: FastifyRequest, reply: FastifyReply) => {
    try {
      return await handler(req, reply)
    } catch (e) {
      if (e instanceof HttpError && (e as Partial<RefusalError>).findings) return reply.code(e.status).send({ message: e.message, findings: (e as RefusalError).findings })
      throw e
    }
  }
  const codecBug = (req: FastifyRequest, err: unknown): HttpError => {
    req.log.error({ err, detail: (err as { detail?: unknown }).detail }, 'canvas codec failed')
    return new HttpError(500, BUILDER_BUG)
  }
  // The enabled plugins (topic → manifest). If the list cannot be read the checks see none, so a plugin block is flagged and nothing deploys.
  async function loadPlugins(req: FastifyRequest): Promise<Map<string, PluginManifest>> {
    try { return await enabledPlugins({ gw, bffToken }) } catch (err) {
      req.log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'plugins unavailable for canvas check')
      return new Map()
    }
  }
  // What every graph route reads from the platform. The organization may be down: checks then skip its findings.
  async function platform(req: FastifyRequest, extraRoles: RoleRow[] = []) {
    const svc = await bffToken()
    const sources: CanvasSources = await loadSources(gw, svc)
    const templates: string[] = availableTemplates()
    let org: CanvasOrg | null = null
    try {
      org = await loadOrg({ gw, svc, kc, log: req.log })
    } catch (err) {
      req.log.warn({ err, detail: (err as { detail?: unknown }).detail }, 'organization unavailable for canvas check')
    }
    // The org's words (cached; on failure the last known or the defaults). `roles` stays the code list the checks use;
    // `roleList` carries the { ma, ten } objects the messages read.
    const { terms }: { terms: Terms } = await loadConfig(gw as typeof platformGw, svc, req.log)
    // extraRoles: groups a pack will create, only from the check route; with the organization down the checks skip groups anyway.
    const all = org ? [...org.roles, ...extraRoles.filter((x) => !org!.roles.some((r) => r.ma === x.ma))] : null
    return { svc, sources, templates, org, terms, roles: all ? all.map((r) => r.ma) : null, roleList: all, plugins: await loadPlugins(req) }
  }
  const running = async (svc: string, key: string): Promise<number> => ((await gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(key)}&size=1`)) as { total: number }).total

  // Shared by check, deploy, export and try. Throws the 400s; findings are answered, not thrown.
  async function prepare(req: FastifyRequest, input: unknown, baseVersion: unknown, extraRoles: RoleRow[] = []) {
    const shape = checkGraphShape(input)
    if (!shape.ok) throw refusal(400, SHAPE, shape.findings)
    if (baseVersion !== null && !Number.isSafeInteger(baseVersion)) throw new HttpError(400, 'Thiếu phiên bản gốc của bản thiết kế')
    const { svc, sources, templates, org, terms, roles, roleList, plugins } = await platform(req, extraRoles)
    const graph = prepareGraph(baseVersion === null ? input as CanvasGraph : { ...(input as CanvasGraph), process: { ...(input as CanvasGraph).process, keySource: 'deployed' } }, { sources })
    const key = graph.process.key
    const { status, current } = await keyStatus({ gw, definitionXml, managersOf } as unknown as Parameters<typeof keyStatus>[0], svc, req.user.roles, key)
    const { findings, dataMap } = checkGraph(graph, { sources, templates, plugins, roles, roleList, terms, callerGroups: req.user.roles, isNewKey: status === 'new' })
    if (org) findings.push(...orgFindings(graph, org, labelCtx({ sources, roleList, terms })))
    if (isSystemProcess(key)) findings.push({ severity: 'error', code: 'system-key', message: `Tên này dành cho ${wordsFrom(terms).t('quyTrinh')} của hệ thống: hãy đặt tên khác` })
    // A key not derived from the name (imported, or an existing process) can exceed what Flowable keeps in a definition id.
    if (key.length > MAX_PROCESS_KEY) findings.push({ severity: 'error', code: 'key-too-long', message: `Khóa quy trình "${key.slice(0, 20)}…" dài quá ${MAX_PROCESS_KEY} ký tự (dài hơn thì Flowable mất khóa trong mã định nghĩa). Hãy lưu thành quy trình mới với khóa ngắn hơn` })
    if (graph.process.congKhai) {
      const other = await app.dichVu.byMa(graph.process.congKhai.ma)
      if (other && other.key !== key) findings.push({ severity: 'error', code: 'cong-khai-ma-trung', message: `Mã dịch vụ "${other.ma}" đang được quy trình "${other.ten}" dùng` })
    const cungChu = (await app.dichVu.list()).find((d) => d.key !== key && d.cfg.tienTo === graph.process.congKhai!.tienTo)
    if (cungChu) findings.push({ severity: 'warning', code: 'cong-khai-tien-to-trung', message: `Chữ đầu số "${cungChu.cfg.tienTo}" đang được dịch vụ "${cungChu.ten}" dùng: hai dịch vụ sẽ gọi số giống nhau trên màn hình sảnh` })
    }
    const keyEntry = graph.imports?.unresolved.some((u) => u.kind === 'key' && u.mappedTo === null)
    if (baseVersion === null && !keyEntry && (status === 'other' || (status === 'yours' && graph.process.keySource === 'name'))) {
      findings.push({ severity: 'error', code: 'key-taken', message: KEY_TAKEN(wordsFrom(terms)) })
    }
    let pkg: CanvasPackage | null = null
    let files: { name: string; xml: string }[] | null = null
    if (!findings.some(isError)) {
      // The graph passed every check: a writer throw or a validator refusal is the codec's bug, not the author's.
      try { pkg = codec.graphToPackage(graph, { sources }) } catch (err) { throw codecBug(req, err) }
      try {
        files = packageFiles(key, pkg)
        findings.push(...checkFiles(files!.map(({ name, xml }) => ({ name, xml }))))
      } catch (err) { throw codecBug(req, err) }
      if (!findings.some(isError)) {
        try { codec.validatePackage({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) }, sources, templates, plugins) } catch (err) { throw codecBug(req, err) }
      }
    }
    return { svc, sources, templates, org, terms, plugins, roles, key, status, current, graph, findings, dataMap, pkg, files }
  }

  const checked = async (req: FastifyRequest, baseVersion: unknown) => {
    const p = await prepare(req, (req.body as { graph?: unknown } | undefined)?.graph, baseVersion)
    if (p.findings.some(isError)) throw refusal(400, HAS_ERRORS, p.findings)
    return p
  }

  app.get('/api/admin/canvas/process/:key', guarded(async (req): Promise<CanvasProcessResponse> => {
    requireAdmin(req.user)
    const svc = await bffToken()
    const { terms }: { terms: Terms } = await loadConfig(gw as typeof platformGw, svc, req.log)
    const words = wordsFrom(terms)
    if (isSystemProcess((req.params as { key: string }).key)) throw new HttpError(404, `Không tìm thấy ${words.t('quyTrinh')}`)
    const current = await latestOf(gw, svc, (req.params as { key: string }).key)
    if (!current) throw new HttpError(404, `Không tìm thấy ${words.t('quyTrinh')}`)
    const doc = await definitionXml!(svc, current.id)
    if (!manages(req.user.roles, managersOf!(current.managedBy ? await definitionXml!(svc, current.managedBy) : doc))) throw new HttpError(403, `${words.T('quyTrinh')} này do nhóm khác quản lý`)
    const sources: CanvasSources = await loadSources(gw, svc)
    const templates: string[] = availableTemplates()
    const keys = [...new Set((byTag(doc, NS.flowable, 'string') as Element[]).filter((s) => (s.parentNode as Element).getAttribute('name') === 'decisionTableReferenceKey')
      .map((s) => s.textContent!.trim()))]
    const missing: string[] = []
    const files = new Map<string, CanvasDmnFile | null>() // "<deploymentId>\n<resourceName>" -> { name, xml } | null, one read per resource
    for (const key of keys) {
      try {
        const found = ((await gw(svc, `/workflow-dmn/dmn-repository/decisions?key=${enc(key)}`)) as { data?: { deploymentId: string; resourceName: string }[] }).data?.[0]
        if (!found) { missing.push(key); continue }
        const id = `${found.deploymentId}\n${found.resourceName}`
        if (!files.has(id)) {
          files.set(id, null)
          const xml = await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(found.deploymentId)}/resourcedata/${enc(found.resourceName)}`, { raw: true }) as string
          files.set(id, { name: found.resourceName, xml })
        }
        if (!files.get(id)) missing.push(key)
      } catch (err) {
        req.log.warn({ err, detail: (err as { detail?: unknown }).detail, key }, 'deployed decision unavailable')
        missing.push(key)
      }
    }
    const dmns = [...files.values()].filter(Boolean) as CanvasDmnFile[]
    const { graph, diagram } = packageToGraph({ bpmn: serializeXml(doc), dmns }, { sources, templates, plugins: await loadPlugins(req) })
    graph.process.keySource = 'deployed'
    if (missing.length) {
      graph.viewOnly = { reasons: [...missing.map((k) => `Không đọc được bảng quyết định "${k.replace(PIN, '')}" trên nền tảng`), ...(graph.viewOnly?.reasons ?? [])] }
    }
    const shape = checkGraphShape(graph)
    if (!shape.ok) throw refusal(400, TOO_BIG(terms), shape.findings)
    return { graph, diagram, version: current.version, running: await running(svc, current.key!), bundled: bundledKeys.has((req.params as { key: string }).key) }
  }))

  app.post('/api/admin/canvas/check', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(120) } }, guarded(async (req): Promise<CanvasCheckResponse> => {
    requireAdmin(req.user)
    const { svc, status, current, graph, findings, dataMap } = await prepare(req, (req.body as { graph?: unknown } | undefined)?.graph, (req.body as { baseVersion?: unknown } | undefined)?.baseVersion, readPendingRoles((req.body as { pendingRoles?: unknown } | undefined)?.pendingRoles))
    findings.push(...await applicationFindings(gw, svc, req.user, graph))
    const yours = status === 'yours'
    return {
      graph, findings, dataMap, keyStatus: status,
      replaces: yours ? { version: current!.version, running: await running(svc, current!.key!) } : null,
      renamed: yours && current!.name !== graph.process.name ? { from: current!.name as string, to: graph.process.name } : null,
    }
  }))

  app.post('/api/admin/canvas/deploy', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(10) } }, guarded(async (req, reply) => {
    requireAdmin(req.user)
    const baseVersion = (req.body as { baseVersion?: unknown } | undefined)?.baseVersion
    const { svc, sources, plugins, key, current, files, graph } = await checked(req, baseVersion)
    const pages = await applicationFindings(gw, svc, req.user, graph)
    if (pages.some(isError)) throw refusal(400, HAS_ERRORS, pages)
    const result = await deployChecked({ gw, svc, user: req.user, key, files, sources, plugins, current, baseVersion, ownershipRefusal, log: req.log, from: 'canvas' } as Parameters<typeof deployChecked>[0])
    app.dichVu.reset()
    if ((result as { conflict?: { message: string; version: number | null } }).conflict) return reply.code(409).send({ message: (result as { conflict: { message: string; version: number | null } }).conflict.message, version: (result as { conflict: { message: string; version: number | null } }).conflict.version })
    return result
  }))

  app.post('/api/admin/canvas/export', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(30) } }, guarded(async (req, reply) => {
    requireAdmin(req.user)
    const { key, files, graph } = await checked(req, (req.body as { baseVersion?: unknown } | undefined)?.baseVersion ?? null)
    req.log.info({ by: req.user.username, key }, 'canvas export')
    const view = viewFile(graph)
    return reply.header('content-type', 'application/zip').header('content-disposition', `attachment; filename="${key}.zip"`)
      .send(Buffer.from(zipStore([...files!.map((f) => ({ name: f.name, data: f.xml })), ...(view ? [view] : [])])))
  }))

  // The checks both tries share, in order: admin, graph, findings, group. Nothing is read here.
  async function vetted<A extends { key: string | null; outcome: string }>(req: FastifyRequest, audit: A) {
    const refuse = <E>(outcome: string, err: E): E => { audit.outcome = outcome; return err }
    audit.outcome = 'not-admin'
    requireAdmin(req.user)
    audit.outcome = 'failed'
    const body: Record<string, unknown> = req.body as Record<string, unknown> ?? {}
    if (typeof (body.graph as { process?: { key?: unknown } } | undefined)?.process?.key === 'string') audit.key = (body.graph as { process: { key: string } }).process.key.slice(0, MAX_KEY)
    let p: Awaited<ReturnType<typeof prepare>>
    try {
      p = await prepare(req, body.graph, body.baseVersion ?? null)
    } catch (e) {
      if (e instanceof HttpError && e.status === 400) audit.outcome = 'invalid-graph'
      throw e
    }
    if (typeof p.graph.process.key === 'string') audit.key = p.graph.process.key.slice(0, MAX_KEY)
    if (p.findings.some(isError)) throw refuse('has-errors', refusal(400, HAS_ERRORS, p.findings))
    if (p.status === 'other') throw refuse('other-group', new HttpError(403, `${wordsFrom(p.terms).T('quyTrinh')} này do nhóm khác quản lý`))
    return { body, p, refuse } as { body: typeof body; p: typeof p & { pkg: CanvasPackage }; refuse: typeof refuse }
  }

  // The dry-run (§8.3). The order is the privacy rule: no row is read before every check passed and the package exists.
  async function tryRun(req: FastifyRequest, audit: TryAudit): Promise<CanvasTryResponse> {
    const { body, p, refuse } = await vetted(req, audit)
    const { svc, sources, templates, graph, pkg, org, terms, plugins } = p
    const inspect = body.inspect === true || body.mode !== undefined
    if (inspect && (body.useOwnRecord || body.readKeys)) throw refuse('reads-row', new HttpError(400, 'Chỉ phát lại được dữ liệu mẫu.'))
    const replay = body.mode !== undefined ? sessions.resume(body, req.user, graph, plugins) : undefined
    const { values, looked, useOwnRecord, readKeys, choices = {}, timeouts = [], staffValues = {}, issueFails, pluginPorts = {} } = body
    if (!runOk(graph, { choices, timeouts, staffValues, issueFails, useOwnRecord, pluginPorts })) throw refuse('bad-input', new HttpError(400, BAD_RUN))

    // Typed values by default. A real row is read only for the caller's own record, or from a non-personal source. A
    // personal source is never read with a typed key: the answer would reveal that person's record.
    // Own properties only: a lookup may be named "constructor".
    const typedKey = (l: CanvasLookup): unknown => {
      const key = isPlain(readKeys) && Object.hasOwn(readKeys, l.name) ? readKeys[l.name] : undefined
      return key !== undefined && key !== null && key !== '' ? key : undefined
    }
    // Every typed key is checked before any row is read, so a later refusal never follows an earlier read.
    for (const l of graph.lookups) {
      const key = typedKey(l)
      if (key === undefined) continue
      const source = sources[l.view]
      if (source.ca_nhan !== false) throw refuse('personal-key', new HttpError(400, `Nguồn "${source.nhan}" chứa dữ liệu cá nhân: không đọc được theo mã nhập tay`))
      if (typeof key !== 'string' && typeof key !== 'number') throw refuse('bad-key', new HttpError(400, 'Mã tra không hợp lệ'))
    }
    const rows: Record<string, unknown> = {}
    for (const l of graph.lookups) {
      const source = sources[l.view]
      const key = typedKey(l)
      if (key !== undefined) {
        audit.views.push(l.view)
        rows[l.name] = (await readLookupRow(gw, svc, l, source, key)) ?? null
      } else if (useOwnRecord === true && l.from === 'initiator') {
        audit.views.push(l.view)
        rows[l.name] = (await readLookupRow(gw, svc, l, source, req.user.username)) ?? null
      }
    }
    const { variables, defaults, errors } = replay
      ? { variables: replay.run.variables, defaults: replay.run.defaults, errors: [] }
      : canvasVariables(graph, sources, { values, looked, username: inspect ? 'sample' : req.user.username, rows })
    if (errors.length) {
      throw refuse('missing-input', refusal(400, 'Hãy điền đủ giá trị để chạy thử', errors.map((e) => ({ severity: 'error', code: 'try-input', message: e.message, field: e.field }))))
    }
    const context = validateBpmn(pkg.bpmn, sources, templates, approverOutputs(Object.values(pkg.dmns)), plugins)
    const samples = replay?.run.samples ?? { choices, timeouts, staffValues, issueFails, pluginPorts } as CanvasTryRunInput
    const recording: TryRecording | undefined = replay?.recording ?? (inspect ? { frames: [], prefix: [] } : undefined)
    const r = await tryGraph({ gw, svc, log: req.log }, {
      graph, pkg, context, variables, run: { ...samples, sources, plugins, roles: org?.roles ?? null, terms, recording },
    })
    const trace = recording && sessions.remember({
      owner: req.user.id || req.user.username, graph, version: body.baseVersion ?? null,
      samples, variables, defaults, path: r.path, frames: recording.frames,
      manifests: manifestsFor(graph, plugins), deliveries: replay?.run.deliveries ?? new Map(),
    }, req.user, plugins, !!recording.one && !!r.stoppedAt && r.path.length === recording.prefix.length + 1 && !!r.path.at(-1)?.edge)
    audit.outcome = 'ok'
    return { ...r, defaults, ...(trace && { trace }) }
  }

  app.post('/api/admin/canvas/test-plugin', { bodyLimit: BODY_LIMIT, config: { rateLimit: TRY_LIMIT } }, guarded(async (req) => {
    const audit: TryAudit = { by: req.user.username, key: null, outcome: 'failed', views: [] }
    try {
      const { body, p } = await vetted(req, audit)
      const sent = await sessions.send(body, req.user, p.graph, p.plugins)
      audit.outcome = 'sent'
      return sent
    } finally {
      req.log.info(audit, 'canvas integration test')
    }
  }))

  app.post('/api/admin/canvas/try', { bodyLimit: BODY_LIMIT, config: { rateLimit: TRY_LIMIT } }, guarded(async (req) => {
    // Every call, whatever it answered: who, which process, what happened, which views. Never a value or a typed key.
    const audit: TryAudit = { by: req.user.username, key: null, outcome: 'failed', views: [] }
    try {
      return await tryRun(req, audit)
    } finally {
      req.log.info(audit, 'canvas try')
    }
  }))

  // Several runs of one graph: one draft per table for all of them. A batch never reads a row, so it takes no own record
  // and no typed key, and what it answers cannot reveal anyone's data.
  async function tryBatch(req: FastifyRequest, audit: TryBatchAudit): Promise<CanvasTryBatchResponse> {
    const { body, p, refuse } = await vetted(req, audit)
    const { svc, sources, templates, graph, pkg, org, terms, plugins } = p
    const runs = body.runs
    if (!Array.isArray(runs) || runs.length < 1 || runs.length > MAX_BATCH) throw refuse('bad-input', new HttpError(400, BAD_RUN))
    audit.runs = runs.length
    const reads = (o: unknown): boolean => isPlain(o) && (Object.hasOwn(o, 'useOwnRecord') || Object.hasOwn(o, 'readKeys'))
    if (reads(body) || runs.some(reads)) throw refuse('reads-row', new HttpError(400, 'Chạy hàng loạt không đọc hồ sơ nào'))
    const parts: (Record<string, unknown> | null)[] = runs.map((r) => (isPlain(r) ? { ...r, choices: r.choices === undefined ? {} : r.choices, timeouts: r.timeouts === undefined ? [] : r.timeouts, staffValues: r.staffValues === undefined ? {} : r.staffValues } : null))
    if (parts.some((r) => !r || !runOk(graph, r))) throw refuse('bad-input', new HttpError(400, BAD_RUN))
    const results: CanvasTryBatchItem[] = new Array(parts.length)
    const todo: { i: number; defaults: CanvasTryDefault[]; variables: CanvasTypedVar[]; run: CanvasTryRunInput }[] = []
    parts.forEach((r, i) => {
      const { variables, defaults, errors } = canvasVariables(graph, sources, { values: r!.values, looked: r!.looked, username: req.user.username, rows: {} })
      if (errors.length) {
        results[i] = { error: { message: 'Hãy điền đủ giá trị để chạy thử', findings: errors.map((e) => ({ severity: 'error', code: 'try-input', message: e.message, field: e.field })) } }
      } else {
        todo.push({ i, defaults, variables, run: { sources, choices: r!.choices, timeouts: r!.timeouts, staffValues: r!.staffValues, issueFails: r!.issueFails, plugins, pluginPorts: r!.pluginPorts, roles: org?.roles ?? null, terms } as CanvasTryRunInput })
      }
    })
    if (todo.length) {
      const context = validateBpmn(pkg.bpmn, sources, templates, approverOutputs(Object.values(pkg.dmns)), plugins)
      const done = await tryGraphs({ gw, svc, log: req.log }, { graph, pkg, context, runs: todo })
      todo.forEach((t, k) => { results[t.i] = { path: done[k].path, reasons: done[k].reasons, outcome: done[k].outcome, stoppedAt: done[k].stoppedAt, defaults: t.defaults } })
    }
    audit.outcome = 'ok'
    return { results }
  }

  app.post('/api/admin/canvas/try-batch', { bodyLimit: BODY_LIMIT, config: { rateLimit: TRY_LIMIT } }, guarded(async (req) => {
    // One line per call: who, which process, what happened, how many runs. Never a value or a key.
    const audit: TryBatchAudit = { by: req.user.username, key: null, outcome: 'failed', runs: 0 }
    try {
      return await tryBatch(req, audit)
    } finally {
      req.log.info(audit, 'canvas try batch')
    }
  }))

  const fits = (graph: CanvasGraph, terms: Terms): void => {
    const shape = checkGraphShape(graph)
    if (!shape.ok) throw refusal(400, TOO_BIG(terms), shape.findings)
  }

  // Import and templates share this: a package (bpmn xml + dmn files) becomes a graph with its diagram, unresolved links marked.
  // asNew: the graph is a starting point, not the bundled process, so it carries no key and inherits no ownership state.
  async function openPackage(req: FastifyRequest, { bpmn, dmns }: CanvasReadPackage, { asNew = false } = {}): Promise<CanvasOpenResponse> {
    const { svc, sources, templates, roles, terms, plugins } = await platform(req)
    const read = packageToGraph({ bpmn, dmns }, { sources, templates, plugins })
    fits(read.graph, terms)
    // Regenerates hidden tables from this install's sources first, so stored table contents cannot add column entries.
    let prepared = prepareGraph(read.graph, { sources })
    if (asNew) prepared = { ...prepared, process: { ...prepared.process, key: '', keySource: 'name' } }
    // prepareGraph renames ends to their outcome (the only node ids it changes on reader output); the diagram follows.
    const renames = endRenames(followKey(fillIds(read.graph)))
    const to = <T extends string | null>(id: T): T => renames.get(id as string) as T ?? id
    const diagram = { ...read.diagram, start: to(read.diagram.start),
      nodes: read.diagram.nodes.map((n) => ({ ...n, id: to(n.id), ...(n.attachedTo !== undefined && { attachedTo: to(n.attachedTo) }) })),
      edges: read.diagram.edges.map((e) => ({ ...e, from: to(e.from), to: to(e.to) })) }
    const { status } = await keyStatus({ gw, definitionXml, managersOf } as unknown as Parameters<typeof keyStatus>[0], svc, req.user.roles, prepared.process.key)
    const graph = importUnresolved(prepared, { roles, callerRoles: req.user.roles, keyStatus: status, sources })
    fits(graph, terms)
    return { graph, diagram }
  }

  app.post('/api/admin/canvas/import', { bodyLimit: 3 * 1024 * 1024, config: { rateLimit: limitOf(10) } }, guarded(async (req): Promise<CanvasOpenResponse> => {
    requireAdmin(req.user)
    // The board's view file (groups) is read beside the package, never as part of it.
    const sent = Array.isArray((req.body as { files?: unknown } | undefined)?.files) ? (req.body as { files: { name?: string; content?: string }[] }).files : null
    const view = sent?.find((f) => f?.name === VIEW_FILE && typeof f.content === 'string' && Buffer.byteLength(f.content) <= 262144) // 256 KB, as a package file
    const files: { name: string; xml: string }[] = (uploadedFiles(sent ? { files: sent.filter((f) => f?.name !== VIEW_FILE) } : req.body) as { name: string; content: string }[]).map((f) => ({ name: f.name, xml: f.content }))
    const size = checkFiles(files)
    if (size.length) throw refusal(400, 'Tệp vượt quá 256 KB', size)
    const { bpmn, dmns }: { bpmn: { xml: string }; dmns: CanvasDmnFile[] } = checkPackageFiles(files)
    const opened = await openPackage(req, { bpmn: bpmn.xml, dmns })
    const graph = view ? withView(opened.graph, view.content!) : opened.graph
    const { diagram } = opened
    req.log.info({ by: req.user.username, key: graph.process.key, files: files.map((f) => ({ name: f.name, sha256: createHash('sha256').update(f.xml).digest('hex') })),
      unresolved: graph.imports?.unresolved.length ?? 0 }, 'canvas import')
    return { graph, diagram }
  }))

  app.get('/api/admin/canvas/templates', { config: { rateLimit: limitOf(30) } }, guarded(async (req): Promise<CanvasTemplatesResponse> => {
    requireAdmin(req.user)
    return templatesDir ? listTemplates(templatesDir) : []
  }))

  app.get('/api/admin/canvas/templates/:id', { config: { rateLimit: limitOf(30) } }, guarded(async (req): Promise<CanvasOpenResponse> => {
    requireAdmin(req.user)
    const found = templatesDir ? readTemplate(templatesDir, (req.params as { id: string }).id) : null
    if (!found) throw new HttpError(404, 'Không tìm thấy mẫu')
    const { graph, diagram } = await openPackage(req, found, { asNew: true })
    return { graph, diagram }
  }))

  app.post('/api/admin/canvas/remap', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(60) } }, guarded(async (req): Promise<CanvasRemapResponse> => {
    requireAdmin(req.user)
    const before = checkGraphShape((req.body as { graph?: unknown } | undefined)?.graph)
    if (!before.ok) throw refusal(400, SHAPE, before.findings)
    const graph = remapGraph((req.body as { graph: CanvasGraph; mapping: unknown }).graph, (req.body as { graph: CanvasGraph; mapping: unknown }).mapping)
    const after = checkGraphShape(graph)
    // remapGraph checked every value: a graph it breaks is the server's bug, not the person's.
    if (!after.ok) throw codecBug(req, Object.assign(new Error('remap broke the graph shape'), { detail: `${after.findings.length} shape findings` }))
    return { graph }
  }))

  app.post('/api/admin/canvas/from-spec', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(10) } }, guarded(async (req): Promise<CanvasFromSpecResponse> => {
    requireAdmin(req.user)
    const { spec, notes, aiCriteria, ghi } = isPlain(req.body) ? req.body : {}
    if (!isPlain(spec) || (notes != null && !(Array.isArray(notes) && notes.length <= 200))) throw new HttpError(400, BAD_SPEC)
    if (aiCriteria != null && !goodCriteria(aiCriteria)) throw new HttpError(400, BAD_CRITERIA)
    const writes = writesOf(ghi)
    if (!writes) throw new HttpError(400, BAD_WRITES)
    const kept = (notes as unknown[] ?? []).filter(keptNote)
    const skip = [...new Set(kept.filter((n) => n.code === 'part_failed' && (n.params.part === 2 || n.params.part === 3)).flatMap((n) => SKIPS[n.params.part as 2 | 3]))]
    const svc = await bffToken()
    const sources: CanvasSources = await loadSources(gw, svc)
    const { terms }: { terms: Terms } = await loadConfig(gw as typeof platformGw, svc, req.log)
    let graph: CanvasGraph
    try { graph = withWrites(specToGraph(normalizeSpec(spec), { sources, skip }), writes) } catch (err) { throw codecBug(req, err) }
    fits(graph, terms)
    return { graph, notes: kept.map((n) => ({ node: blockOf(graph, n), code: n.code, params: n.params })), aiCriteria: aiCriteria ?? [] }
  }))

  app.get('/api/admin/canvas-readiness', { config: { rateLimit: limitOf(30) } }, async (req): Promise<CanvasReadinessResponse> => {
    requireAdmin(req.user)
    const org = await loadOrg({ gw, svc: await bffToken(), kc, log: req.log })
    req.log.info({ by: req.user.username }, 'canvas readiness')
    return readinessOf(org, req.user)
  })
}
