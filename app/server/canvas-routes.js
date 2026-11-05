// SPDX-License-Identifier: Apache-2.0
// /api/admin/canvas/*: the canvas designer's routes (spec §10). The browser sends a graph; the server checks it, writes
// the package itself, and deploys through deployChecked, the validator and the ownership code an upload uses.
import { HttpError } from './forms.js'
import { serializeXml, byTag, NS } from './definition.js'
import { requireAdmin, keyStatus, latestOf, deployChecked, BODY_LIMIT, HAS_ERRORS, BUILDER_BUG } from './builder-routes.js'
import { loadOrg, readinessOf, orgFindings } from './canvas-org.js'
import { checkGraphShape, checkGraph, checkFiles } from './canvas-check.js'
import { prepareGraph } from './canvas-model.js'
import { graphToPackage, packageToGraph } from './canvas-codec.js'
import { zipStore } from './canvas-zip.js'
import { packageFiles } from './builder.js'
import { validatePackage } from './validate.js'
import { loadSources } from './lookup.js'
import { availableTemplates } from './templates.js'
import { manages } from './ownership.js'
import { keycloak } from './users.js'

const enc = encodeURIComponent
const KEY_TAKEN = 'Tên này trùng một quy trình đã có'
const isError = (f) => f.severity === 'error'
// A 400 that carries findings: index.js's error handler answers { message } only.
const refusal = (status, message, findings) => Object.assign(new HttpError(status, message), { findings })

// Per person, after sign-in, like TRY_LIMIT.
export const limitOf = (max) => ({ max, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req) => req.user.username })

export function canvasRoutes(app, { gw, bffToken, idp, definitionXml, managersOf, ownershipRefusal, codec = { graphToPackage, validatePackage } }) {
  const kc = keycloak(idp)
  const guarded = (handler) => async (req, reply) => {
    try {
      return await handler(req, reply)
    } catch (e) {
      if (e instanceof HttpError && e.findings) return reply.code(e.status).send({ message: e.message, findings: e.findings })
      throw e
    }
  }
  const running = async (svc, key) => (await gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(key)}&size=1`)).total

  // Shared by check, deploy, export and try. Throws the 400s; findings are answered, not thrown.
  async function prepare(req, input, baseVersion) {
    const shape = checkGraphShape(input)
    if (!shape.ok) throw refusal(400, 'Bản thiết kế không đúng định dạng khung vẽ', shape.findings)
    if (baseVersion !== null && !Number.isSafeInteger(baseVersion)) throw new HttpError(400, 'Thiếu phiên bản gốc của bản thiết kế')
    const svc = await bffToken()
    const sources = await loadSources(gw, svc)
    const templates = availableTemplates()
    let org = null
    try {
      org = await loadOrg({ gw, svc, kc, log: req.log })
    } catch (err) {
      req.log.warn({ err, detail: err.detail }, 'organization unavailable for canvas check')
    }
    const roles = org ? org.roles.map((r) => r.ma) : null
    const graph = prepareGraph(baseVersion === null ? input : { ...input, process: { ...input.process, keySource: 'deployed' } }, { sources })
    const key = graph.process.key
    const { status, current } = await keyStatus({ gw, definitionXml, managersOf }, svc, req.user.roles, key)
    const { findings, dataMap } = checkGraph(graph, { sources, templates, roles, callerGroups: req.user.roles, isNewKey: status === 'new' })
    if (org) findings.push(...orgFindings(graph, org))
    const keyEntry = graph.imports?.unresolved.some((u) => u.kind === 'key' && u.mappedTo === null)
    if (baseVersion === null && !keyEntry && (status === 'other' || (status === 'yours' && graph.process.keySource === 'name'))) {
      findings.push({ severity: 'error', code: 'key-taken', message: KEY_TAKEN })
    }
    let pkg = null
    let files = null
    if (!findings.some(isError)) {
      // The graph passed every check: a writer throw or a validator refusal is the codec's bug, not the author's.
      const codecBug = (err) => {
        req.log.error({ err, detail: err.detail }, 'canvas codec failed')
        return new HttpError(500, BUILDER_BUG)
      }
      try { pkg = codec.graphToPackage(graph, { sources }) } catch (err) { throw codecBug(err) }
      files = packageFiles(key, pkg)
      findings.push(...checkFiles(files.map(({ name, xml }) => ({ name, xml }))))
      if (!findings.some(isError)) {
        try { codec.validatePackage({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) }, sources, templates) } catch (err) { throw codecBug(err) }
      }
    }
    return { svc, sources, templates, org, roles, key, status, current, graph, findings, dataMap, pkg, files }
  }

  const checked = async (req, baseVersion) => {
    const p = await prepare(req, req.body?.graph, baseVersion)
    if (p.findings.some(isError)) throw refusal(400, HAS_ERRORS, p.findings)
    return p
  }

  app.get('/api/admin/canvas/process/:key', guarded(async (req) => {
    requireAdmin(req.user)
    const svc = await bffToken()
    const current = await latestOf(gw, svc, req.params.key)
    if (!current) throw new HttpError(404, 'Không tìm thấy quy trình')
    const doc = await definitionXml(svc, current.id)
    if (!manages(req.user.roles, managersOf(doc))) throw new HttpError(403, 'Quy trình này do nhóm khác quản lý')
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
    const { graph, diagram } = packageToGraph({ bpmn: serializeXml(doc), dmns }, { sources, templates })
    graph.process.keySource = 'deployed'
    if (missing.length) {
      graph.viewOnly = { reasons: [...missing.map((k) => `Không đọc được bảng quyết định "${k}" trên nền tảng`), ...(graph.viewOnly?.reasons ?? [])] }
    }
    const shape = checkGraphShape(graph)
    if (!shape.ok) throw refusal(400, 'Quy trình này vượt giới hạn của khung vẽ', shape.findings)
    return { graph, diagram, version: current.version, running: await running(svc, current.key) }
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
    const { svc, sources, key, current, files } = await checked(req, baseVersion)
    const result = await deployChecked({ gw, svc, user: req.user, key, files, sources, current, baseVersion, ownershipRefusal, log: req.log, from: 'canvas' })
    if (result.conflict) return reply.code(409).send({ message: result.conflict.message, version: result.conflict.version })
    return result
  }))

  app.post('/api/admin/canvas/export', { bodyLimit: BODY_LIMIT, config: { rateLimit: limitOf(30) } }, guarded(async (req, reply) => {
    requireAdmin(req.user)
    const { key, files } = await checked(req, req.body?.baseVersion ?? null)
    req.log.info({ by: req.user.username, key }, 'canvas export')
    return reply.header('content-type', 'application/zip').header('content-disposition', `attachment; filename="${key}.zip"`)
      .send(Buffer.from(zipStore(files.map((f) => ({ name: f.name, data: f.xml })))))
  }))

  app.get('/api/admin/canvas-readiness', { config: { rateLimit: limitOf(30) } }, async (req) => {
    requireAdmin(req.user)
    const org = await loadOrg({ gw, svc: await bffToken(), kc, log: req.log })
    req.log.info({ by: req.user.username }, 'canvas readiness')
    return readinessOf(org, req.user)
  })
}
