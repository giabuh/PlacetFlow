// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// /api/admin/canvas/*: the canvas designer's routes (spec §10). The browser sends a graph; the server checks it, writes
// the package itself, and deploys through deployChecked, the validator and the ownership code an upload uses.
import { createHash } from 'node:crypto'
import { HttpError } from '../errors.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { serializeXml, byTag, NS, parseWrite } from '../workflow/bpmn.ts'
import { requireAdmin, keyStatus, latestOf, deployChecked, BODY_LIMIT, HAS_ERRORS, BUILDER_BUG, TRY_LIMIT } from '../builder/routes.ts'
import { loadOrg, readinessOf, orgFindings } from './org.ts'
import { checkGraphShape, checkGraph, checkFiles } from './check.ts'
import { labelCtx } from './structure.ts'
import { prepareGraph, fillIds, followKey, endRenames, writeDecl, writeProps, portsOf } from './model.ts'
import { withWrites } from './ghi.ts'
import { graphToPackage, packageToGraph, specToGraph } from './codec.ts'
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

const enc = encodeURIComponent
const KEY_TAKEN = (w) => `Tên này trùng một ${w.t('quyTrinh')} đã có`
const isError = (f) => f.severity === 'error'
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
const SHAPE = 'Bản thiết kế không đúng định dạng khung vẽ'
const TOO_BIG = (terms) => `${wordsFrom(terms).T('quyTrinh')} này vượt giới hạn của khung vẽ`
const BAD_RUN = 'Lựa chọn không hợp lệ'
const BAD_SPEC = 'Bản đặc tả không đọc được'
const BAD_CRITERIA = 'Gợi ý tiêu chí không hợp lệ'
const BAD_WRITES = 'Khối ghi đề xuất không hợp lệ'
// The assistant's proposed writes, read as an uploaded declaration is (bpmn.js parseWrite); null when any is not one.
const writesOf = (ghi) => {
  if (ghi == null) return []
  if (!Array.isArray(ghi) || ghi.length > 3) return null
  try { return ghi.map((w) => writeProps(parseWrite(JSON.stringify(writeDecl(w))))) } catch { return null }
}
const MAX_KEY = 64
const MAX_BATCH = 12
const PIN = /__[0-9a-f]{32}$/ // deploy.js pinDecisions suffix
// The parts a failed assistant part leaves out (spec §8.2): part 2 holds the tables, part 3 the steps after them.
const SKIPS = { 2: ['rules', 'routing'], 3: ['approvals', 'supplement', 'screening', 'document'] }
// A 400 that carries findings: index.js's error handler answers { message } only.
const refusal = (status, message, findings) => Object.assign(new HttpError(status, message), { findings })

// The try request's run part (§10.1), checked against the graph: nothing in try.ts checks it again.
function runOk(graph, { choices, timeouts, staffValues, issueFails, useOwnRecord, pluginPorts = {} }) {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const bool = (v) => v === undefined || typeof v === 'boolean'
  // A decision, or up to MAX_VISITS decisions for the node's 1st, 2nd... visit (a later one is never reached).
  const decided = (node, d) => (Array.isArray(d) ? d.length >= 1 && d.length <= MAX_VISITS && d.every((x) => node.props.decisions.includes(x)) : node.props.decisions.includes(d))
  return isPlain(choices) && Object.entries(choices).every(([id, d]) => ['approval', 'approvalTask'].includes(byId.get(id)?.kind) && decided(byId.get(id), d))
    && Array.isArray(timeouts) && timeouts.every((id) => byId.get(id)?.timer != null)
    && isPlain(staffValues) && Object.entries(staffValues).every(([id, v]) => byId.get(id)?.kind === 'staff' && isPlain(v))
    && bool(issueFails) && bool(useOwnRecord)
    && isPlain(pluginPorts) && Object.entries(pluginPorts).every(([id, p]) => byId.get(id)?.kind === 'plugin' && portsOf(byId.get(id)).includes(p))
}

const noteParam = (v) => (typeof v === 'string' && v.length <= 200) || Number.isFinite(v) || (Array.isArray(v) && v.length <= 10 && v.every(Number.isFinite))
const keptNote = (n) => isPlain(n) && NOTE_CODES.includes(n.code) && Number.isInteger(n.step) && n.step >= 1 && n.step <= 6
  && isPlain(n.params) && Object.keys(n.params).length <= 10 && Object.values(n.params).every(noteParam)
const goodCriteria = (a) => Array.isArray(a) && a.length <= 50
  && a.every((c) => typeof c === 'string' && c.length <= 2000 && !CONTROL.test(c) && !c.includes('${') && !c.includes('#{'))

// The block an assistant note belongs to (§8.2), or null for the name pill and the "Trợ lý ghi chú" card.
export function blockOf(graph, { step, code, params }) {
  const first = (pred) => graph.nodes.find(pred)?.id ?? null
  if (step === 2) return first((x) => x.kind === 'start')
  if (step === 3) return first((x) => x.kind === 'lookup')
  if (step === 4) {
    // Breadth-first from start, so the main rule wins over a re-check that shares its table.
    const byId = new Map(graph.nodes.map((n) => [n.id, n]))
    const reasons = (n) => n.kind === 'rule' && graph.tables.find((t) => t.key === n.props.table)?.role === 'reasons'
    const seen = new Set()
    for (const queue = [graph.nodes.find((n) => n.kind === 'start')?.id]; queue.length;) {
      const id = queue.shift()
      if (id === undefined || seen.has(id)) continue
      seen.add(id)
      if (byId.get(id) && reasons(byId.get(id))) return id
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
export const limitOf = (max) => ({ max, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req) => req.user.username })

export function canvasRoutes(app, { gw, bffToken, idp, definitionXml, managersOf, ownershipRefusal, bundledKeys = new Set(), templatesDir, codec = { graphToPackage, validatePackage } }) {
  const kc = keycloak(idp)
  const guarded = (handler) => async (req, reply) => {
    try {
      return await handler(req, reply)
    } catch (e) {
      if (e instanceof HttpError && e.findings) return reply.code(e.status).send({ message: e.message, findings: e.findings })
      throw e
    }
  }
  const codecBug = (req, err) => {
    req.log.error({ err, detail: err.detail }, 'canvas codec failed')
    return new HttpError(500, BUILDER_BUG)
  }
  // The enabled plugins (topic → manifest). If the list cannot be read the checks see none, so a plugin block is flagged and nothing deploys.
  async function loadPlugins(req) {
    try { return await enabledPlugins({ gw, bffToken }) } catch (err) {
      req.log.warn({ err, detail: err.detail }, 'plugins unavailable for canvas check')
      return new Map()
    }
  }
  // What every graph route reads from the platform. The organization may be down: checks then skip its findings.
  async function platform(req) {
    const svc = await bffToken()
    const sources = await loadSources(gw, svc)
    const templates = availableTemplates()
    let org = null
    try {
      org = await loadOrg({ gw, svc, kc, log: req.log })
    } catch (err) {
      req.log.warn({ err, detail: err.detail }, 'organization unavailable for canvas check')
    }
    // The org's words (cached; on failure the last known or the defaults). `roles` stays the code list the checks use;
    // `roleList` carries the { ma, ten } objects the messages read.
    const { terms } = await loadConfig(gw, svc, req.log)
    return { svc, sources, templates, org, terms, roles: org ? org.roles.map((r) => r.ma) : null, roleList: org ? org.roles : null, plugins: await loadPlugins(req) }
  }
  const running = async (svc, key) => (await gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(key)}&size=1`)).total

  // Shared by check, deploy, export and try. Throws the 400s; findings are answered, not thrown.
  async function prepare(req, input, baseVersion) {
    const shape = checkGraphShape(input)
    if (!shape.ok) throw refusal(400, SHAPE, shape.findings)
    if (baseVersion !== null && !Number.isSafeInteger(baseVersion)) throw new HttpError(400, 'Thiếu phiên bản gốc của bản thiết kế')
    const { svc, sources, templates, org, terms, roles, roleList, plugins } = await platform(req)
    const graph = prepareGraph(baseVersion === null ? input : { ...input, process: { ...input.process, keySource: 'deployed' } }, { sources })
    const key = graph.process.key
    const { status, current } = await keyStatus({ gw, definitionXml, managersOf }, svc, req.user.roles, key)
    const { findings, dataMap } = checkGraph(graph, { sources, templates, plugins, roles, roleList, terms, callerGroups: req.user.roles, isNewKey: status === 'new' })
    if (org) findings.push(...orgFindings(graph, org, labelCtx({ sources, roleList, terms })))
    if (isSystemProcess(key)) findings.push({ severity: 'error', code: 'system-key', message: `Tên này dành cho ${wordsFrom(terms).t('quyTrinh')} của hệ thống: hãy đặt tên khác` })
    // A key not derived from the name (imported, or an existing process) can exceed what Flowable keeps in a definition id.
    if (key.length > MAX_PROCESS_KEY) findings.push({ severity: 'error', code: 'key-too-long', message: `Khóa quy trình "${key.slice(0, 20)}…" dài quá ${MAX_PROCESS_KEY} ký tự (dài hơn thì Flowable mất khóa trong mã định nghĩa). Hãy lưu thành quy trình mới với khóa ngắn hơn` })
    const keyEntry = graph.imports?.unresolved.some((u) => u.kind === 'key' && u.mappedTo === null)
    if (baseVersion === null && !keyEntry && (status === 'other' || (status === 'yours' && graph.process.keySource === 'name'))) {
      findings.push({ severity: 'error', code: 'key-taken', message: KEY_TAKEN(wordsFrom(terms)) })
    }
    let pkg = null
    let files = null
    if (!findings.some(isError)) {
      // The graph passed every check: a writer throw or a validator refusal is the codec's bug, not the author's.
      try { pkg = codec.graphToPackage(graph, { sources }) } catch (err) { throw codecBug(req, err) }
      try {
        files = packageFiles(key, pkg)
        findings.push(...checkFiles(files.map(({ name, xml }) => ({ name, xml }))))
      } catch (err) { throw codecBug(req, err) }
      if (!findings.some(isError)) {
        try { codec.validatePackage({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) }, sources, templates, plugins) } catch (err) { throw codecBug(req, err) }
      }
    }
    return { svc, sources, templates, org, terms, plugins, roles, key, status, current, graph, findings, dataMap, pkg, files }
  }

  const checked = async (req, baseVersion) => {
    const p = await prepare(req, req.body?.graph, baseVersion)
    if (p.findings.some(isError)) throw refusal(400, HAS_ERRORS, p.findings)
    return p
  }

  app.get('/api/admin/canvas/process/:key', guarded(async (req) => {
    requireAdmin(req.user)
    const svc = await bffToken()
    const { terms } = await loadConfig(gw, svc, req.log)
    const words = wordsFrom(terms)
    if (isSystemProcess(req.params.key)) throw new HttpError(404, `Không tìm thấy ${words.t('quyTrinh')}`)
    const current = await latestOf(gw, svc, req.params.key)
    if (!current) throw new HttpError(404, `Không tìm thấy ${words.t('quyTrinh')}`)
    const doc = await definitionXml(svc, current.id)
    if (!manages(req.user.roles, managersOf(doc))) throw new HttpError(403, `${words.T('quyTrinh')} này do nhóm khác quản lý`)
    const sources = await loadSources(gw, svc)
    const templates = availableTemplates()
    const keys = [...new Set(byTag(doc, NS.flowable, 'string').filter((s) => s.parentNode.getAttribute('name') === 'decisionTableReferenceKey')
      .map((s) => s.textContent.trim()))]
    const missing = []
    const files = new Map() // "<deploymentId>\n<resourceName>" -> { name, xml } | null, one read per resource
    for (const key of keys) {
      try {
        const found = (await gw(svc, `/workflow-dmn/dmn-repository/decisions?key=${enc(key)}`)).data?.[0]
        if (!found) { missing.push(key); continue }
        const id = `${found.deploymentId}\n${found.resourceName}`
        if (!files.has(id)) {
          files.set(id, null)
          const xml = await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(found.deploymentId)}/resourcedata/${enc(found.resourceName)}`, { raw: true })
          files.set(id, { name: found.resourceName, xml })
        }
        if (!files.get(id)) missing.push(key)
      } catch (err) {
        req.log.warn({ err, detail: err.detail, key }, 'deployed decision unavailable')
        missing.push(key)
      }
    }
    const dmns = [...files.values()].filter(Boolean)
    const { graph, diagram } = packageToGraph({ bpmn: serializeXml(doc), dmns }, { sources, templates, plugins: await loadPlugins(req) })
    graph.process.keySource = 'deployed'
    if (missing.length) {
      graph.viewOnly = { reasons: [...missing.map((k) => `Không đọc được bảng quyết định "${k.replace(PIN, '')}" trên nền tảng`), ...(graph.viewOnly?.reasons ?? [])] }
    }
    const shape = checkGraphShape(graph)
    if (!shape.ok) throw refusal(400, TOO_BIG(terms), shape.findings)
    return { graph, diagram, version: current.version, running: await running(svc, current.key), bundled: bundledKeys.has(req.params.key) }
  }))

  app.post('/api/admin/canvas/check', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(120) } }, guarded(async (req) => {
    requireAdmin(req.user)
    const { svc, status, current, graph, findings, dataMap } = await prepare(req, req.body?.graph, req.body?.baseVersion)
    const yours = status === 'yours'
    return {
      graph, findings, dataMap, keyStatus: status,
      replaces: yours ? { version: current.version, running: await running(svc, current.key) } : null,
      renamed: yours && current.name !== graph.process.name ? { from: current.name, to: graph.process.name } : null,
    }
  }))

  app.post('/api/admin/canvas/deploy', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(10) } }, guarded(async (req, reply) => {
    requireAdmin(req.user)
    const baseVersion = req.body?.baseVersion
    const { svc, sources, plugins, key, current, files } = await checked(req, baseVersion)
    const result = await deployChecked({ gw, svc, user: req.user, key, files, sources, plugins, current, baseVersion, ownershipRefusal, log: req.log, from: 'canvas' })
    if (result.conflict) return reply.code(409).send({ message: result.conflict.message, version: result.conflict.version })
    return result
  }))

  app.post('/api/admin/canvas/export', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(30) } }, guarded(async (req, reply) => {
    requireAdmin(req.user)
    const { key, files, graph } = await checked(req, req.body?.baseVersion ?? null)
    req.log.info({ by: req.user.username, key }, 'canvas export')
    const view = viewFile(graph)
    return reply.header('content-type', 'application/zip').header('content-disposition', `attachment; filename="${key}.zip"`)
      .send(Buffer.from(zipStore([...files.map((f) => ({ name: f.name, data: f.xml })), ...(view ? [view] : [])])))
  }))

  // The checks both tries share, in order: admin, graph, findings, group. Nothing is read here.
  async function vetted(req, audit) {
    const refuse = (outcome, err) => { audit.outcome = outcome; return err }
    audit.outcome = 'not-admin'
    requireAdmin(req.user)
    audit.outcome = 'failed'
    const body = req.body ?? {}
    if (typeof body.graph?.process?.key === 'string') audit.key = body.graph.process.key.slice(0, MAX_KEY)
    let p
    try {
      p = await prepare(req, body.graph, body.baseVersion ?? null)
    } catch (e) {
      if (e instanceof HttpError && e.status === 400) audit.outcome = 'invalid-graph'
      throw e
    }
    if (typeof p.graph.process.key === 'string') audit.key = p.graph.process.key.slice(0, MAX_KEY)
    if (p.findings.some(isError)) throw refuse('has-errors', refusal(400, HAS_ERRORS, p.findings))
    if (p.status === 'other') throw refuse('other-group', new HttpError(403, `${wordsFrom(p.terms).T('quyTrinh')} này do nhóm khác quản lý`))
    return { body, p, refuse }
  }

  // The dry-run (§8.3). The order is the privacy rule: no row is read before every check passed and the package exists.
  async function tryRun(req, audit) {
    const { body, p, refuse } = await vetted(req, audit)
    const { svc, sources, templates, graph, pkg, org, terms, plugins } = p
    const { values, looked, useOwnRecord, readKeys, choices = {}, timeouts = [], staffValues = {}, issueFails, pluginPorts = {} } = body
    if (!runOk(graph, { choices, timeouts, staffValues, issueFails, useOwnRecord, pluginPorts })) throw refuse('bad-input', new HttpError(400, BAD_RUN))

    // Typed values by default. A real row is read only for the caller's own record, or from a non-personal source. A
    // personal source is never read with a typed key: the answer would reveal that person's record.
    // Own properties only: a lookup may be named "constructor".
    const typedKey = (l) => {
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
    const rows = {}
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
    const { variables, defaults, errors } = canvasVariables(graph, sources, { values, looked, username: req.user.username, rows })
    if (errors.length) {
      throw refuse('missing-input', refusal(400, 'Hãy điền đủ giá trị để chạy thử', errors.map((e) => ({ severity: 'error', code: 'try-input', message: e.message, field: e.field }))))
    }
    const context = validateBpmn(pkg.bpmn, sources, templates, approverOutputs(Object.values(pkg.dmns)), plugins)
    const r = await tryGraph({ gw, svc, log: req.log }, { graph, pkg, context, variables, run: { sources, choices, timeouts, staffValues, issueFails, plugins, pluginPorts, roles: org?.roles ?? null, terms } })
    audit.outcome = 'ok'
    return { path: r.path, reasons: r.reasons, outcome: r.outcome, stoppedAt: r.stoppedAt, defaults }
  }

  app.post('/api/admin/canvas/try', { bodyLimit: BODY_LIMIT, config: { rateLimit: TRY_LIMIT } }, guarded(async (req) => {
    // Every call, whatever it answered: who, which process, what happened, which views. Never a value or a typed key.
    const audit = { by: req.user.username, key: null, outcome: 'failed', views: [] }
    try {
      return await tryRun(req, audit)
    } finally {
      req.log.info(audit, 'canvas try')
    }
  }))

  // Several runs of one graph: one draft per table for all of them. A batch never reads a row, so it takes no own record
  // and no typed key, and what it answers cannot reveal anyone's data.
  async function tryBatch(req, audit) {
    const { body, p, refuse } = await vetted(req, audit)
    const { svc, sources, templates, graph, pkg, org, terms, plugins } = p
    const runs = body.runs
    if (!Array.isArray(runs) || runs.length < 1 || runs.length > MAX_BATCH) throw refuse('bad-input', new HttpError(400, BAD_RUN))
    audit.runs = runs.length
    const reads = (o) => isPlain(o) && (Object.hasOwn(o, 'useOwnRecord') || Object.hasOwn(o, 'readKeys'))
    if (reads(body) || runs.some(reads)) throw refuse('reads-row', new HttpError(400, 'Chạy hàng loạt không đọc hồ sơ nào'))
    const parts = runs.map((r) => (isPlain(r) ? { ...r, choices: r.choices === undefined ? {} : r.choices, timeouts: r.timeouts === undefined ? [] : r.timeouts, staffValues: r.staffValues === undefined ? {} : r.staffValues } : null))
    if (parts.some((r) => !r || !runOk(graph, r))) throw refuse('bad-input', new HttpError(400, BAD_RUN))
    const results = new Array(parts.length)
    const todo = []
    parts.forEach((r, i) => {
      const { variables, defaults, errors } = canvasVariables(graph, sources, { values: r.values, looked: r.looked, username: req.user.username, rows: {} })
      if (errors.length) {
        results[i] = { error: { message: 'Hãy điền đủ giá trị để chạy thử', findings: errors.map((e) => ({ severity: 'error', code: 'try-input', message: e.message, field: e.field })) } }
      } else {
        todo.push({ i, defaults, variables, run: { sources, choices: r.choices, timeouts: r.timeouts, staffValues: r.staffValues, issueFails: r.issueFails, plugins, pluginPorts: r.pluginPorts, roles: org?.roles ?? null, terms } })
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
    const audit = { by: req.user.username, key: null, outcome: 'failed', runs: 0 }
    try {
      return await tryBatch(req, audit)
    } finally {
      req.log.info(audit, 'canvas try batch')
    }
  }))

  const fits = (graph, terms) => {
    const shape = checkGraphShape(graph)
    if (!shape.ok) throw refusal(400, TOO_BIG(terms), shape.findings)
  }

  // Import and templates share this: a package (bpmn xml + dmn files) becomes a graph with its diagram, unresolved links marked.
  // asNew: the graph is a starting point, not the bundled process, so it carries no key and inherits no ownership state.
  async function openPackage(req, { bpmn, dmns }, { asNew = false } = {}) {
    const { svc, sources, templates, roles, terms, plugins } = await platform(req)
    const read = packageToGraph({ bpmn, dmns }, { sources, templates, plugins })
    fits(read.graph, terms)
    // Regenerates hidden tables from this install's sources first, so stored table contents cannot add column entries.
    let prepared = prepareGraph(read.graph, { sources })
    if (asNew) prepared = { ...prepared, process: { ...prepared.process, key: '', keySource: 'name' } }
    // prepareGraph renames ends to their outcome (the only node ids it changes on reader output); the diagram follows.
    const renames = endRenames(followKey(fillIds(read.graph)))
    const to = (id) => renames.get(id) ?? id
    const diagram = { ...read.diagram, start: to(read.diagram.start),
      nodes: read.diagram.nodes.map((n) => ({ ...n, id: to(n.id), ...(n.attachedTo !== undefined && { attachedTo: to(n.attachedTo) }) })),
      edges: read.diagram.edges.map((e) => ({ ...e, from: to(e.from), to: to(e.to) })) }
    const { status } = await keyStatus({ gw, definitionXml, managersOf }, svc, req.user.roles, prepared.process.key)
    const graph = importUnresolved(prepared, { roles, callerRoles: req.user.roles, keyStatus: status, sources })
    fits(graph, terms)
    return { graph, diagram }
  }

  app.post('/api/admin/canvas/import', { bodyLimit: 3 * 1024 * 1024, config: { rateLimit: limitOf(10) } }, guarded(async (req) => {
    requireAdmin(req.user)
    // The board's view file (groups) is read beside the package, never as part of it.
    const sent = Array.isArray(req.body?.files) ? req.body.files : null
    const view = sent?.find((f) => f?.name === VIEW_FILE && typeof f.content === 'string' && Buffer.byteLength(f.content) <= 262144) // 256 KB, as a package file
    const files = uploadedFiles(sent ? { files: sent.filter((f) => f?.name !== VIEW_FILE) } : req.body).map((f) => ({ name: f.name, xml: f.content }))
    const size = checkFiles(files)
    if (size.length) throw refusal(400, 'Tệp vượt quá 256 KB', size)
    const { bpmn, dmns } = checkPackageFiles(files)
    const opened = await openPackage(req, { bpmn: bpmn.xml, dmns })
    const graph = view ? withView(opened.graph, view.content) : opened.graph
    const { diagram } = opened
    req.log.info({ by: req.user.username, key: graph.process.key, files: files.map((f) => ({ name: f.name, sha256: createHash('sha256').update(f.xml).digest('hex') })),
      unresolved: graph.imports?.unresolved.length ?? 0 }, 'canvas import')
    return { graph, diagram }
  }))

  app.get('/api/admin/canvas/templates', { config: { rateLimit: limitOf(30) } }, guarded(async (req) => {
    requireAdmin(req.user)
    return templatesDir ? listTemplates(templatesDir) : []
  }))

  app.get('/api/admin/canvas/templates/:id', { config: { rateLimit: limitOf(30) } }, guarded(async (req) => {
    requireAdmin(req.user)
    const found = templatesDir ? readTemplate(templatesDir, req.params.id) : null
    if (!found) throw new HttpError(404, 'Không tìm thấy mẫu')
    const { graph, diagram } = await openPackage(req, found, { asNew: true })
    return { graph, diagram }
  }))

  app.post('/api/admin/canvas/remap', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(60) } }, guarded(async (req) => {
    requireAdmin(req.user)
    const before = checkGraphShape(req.body?.graph)
    if (!before.ok) throw refusal(400, SHAPE, before.findings)
    const graph = remapGraph(req.body.graph, req.body.mapping)
    const after = checkGraphShape(graph)
    // remapGraph checked every value: a graph it breaks is the server's bug, not the person's.
    if (!after.ok) throw codecBug(req, Object.assign(new Error('remap broke the graph shape'), { detail: `${after.findings.length} shape findings` }))
    return { graph }
  }))

  app.post('/api/admin/canvas/from-spec', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(10) } }, guarded(async (req) => {
    requireAdmin(req.user)
    const { spec, notes, aiCriteria, ghi } = isPlain(req.body) ? req.body : {}
    if (!isPlain(spec) || (notes != null && !(Array.isArray(notes) && notes.length <= 200))) throw new HttpError(400, BAD_SPEC)
    if (aiCriteria != null && !goodCriteria(aiCriteria)) throw new HttpError(400, BAD_CRITERIA)
    const writes = writesOf(ghi)
    if (!writes) throw new HttpError(400, BAD_WRITES)
    const kept = (notes ?? []).filter(keptNote)
    const skip = [...new Set(kept.filter((n) => n.code === 'part_failed' && (n.params.part === 2 || n.params.part === 3)).flatMap((n) => SKIPS[n.params.part]))]
    const svc = await bffToken()
    const sources = await loadSources(gw, svc)
    const { terms } = await loadConfig(gw, svc, req.log)
    let graph
    try { graph = withWrites(specToGraph(normalizeSpec(spec), { sources, skip }), writes) } catch (err) { throw codecBug(req, err) }
    fits(graph, terms)
    return { graph, notes: kept.map((n) => ({ node: blockOf(graph, n), code: n.code, params: n.params })), aiCriteria: aiCriteria ?? [] }
  }))

  app.get('/api/admin/canvas-readiness', { config: { rateLimit: limitOf(30) } }, async (req) => {
    requireAdmin(req.user)
    const org = await loadOrg({ gw, svc: await bffToken(), kc, log: req.log })
    req.log.info({ by: req.user.username }, 'canvas readiness')
    return readinessOf(org, req.user)
  })
}
