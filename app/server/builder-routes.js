// SPDX-License-Identifier: Apache-2.0
// /api/admin/builder/*: the designer's routes. The browser never sends XML; the server builds from the spec, and
// everything still goes through deployPackage, the validator and the ownership code an upload uses.
import { HttpError } from './forms.js'
import { NS, parseXml, serializeXml, byTag, all } from './definition.js'
import { normalizeSpec } from './spec-normalize.js'
import { validateSpec, openSpec } from './spec.js'
import { build, packageFiles } from './builder.js'
import { deployPackage } from './deploy.js'
import { flowGraph, graphJson } from './progress.js'
import { loadSources, readLookupRow } from './lookup.js'
import { validateBpmn, validatePackage, MAX_FILE, isNamespaceDecl } from './validate.js'
import { reasonsOf } from './rules.js'
import { tryVariables, trySteps, runDrafts } from './builder-try.js'
import { manages, ADMIN_ROLE } from './ownership.js'
import { loadCatalog } from './builder-catalog.js'

const enc = encodeURIComponent
export const BODY_LIMIT = 512 * 1024
const MAX_KEY = 64
export const BUILDER_BUG = 'Không tạo được quy trình từ bản thiết kế này. Hãy báo quản trị hệ thống.'
export const HAS_ERRORS = 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại'
const isObject = (x) => typeof x === 'object' && x !== null
const refused = (reply, status, message, extra = {}) => reply.code(status).send({ message, ...extra })
// Per person, after sign-in: counted per address, ten refused calls by anyone at an office would lock out its administrators.
export const TRY_LIMIT = { max: 10, timeWindow: '1 minute', hook: 'preHandler', keyGenerator: (req) => req.user.username }
const TOO_BIG = [{ step: 1, field: 'name', message: 'Quy trình quá lớn: tệp sinh ra vượt 256 KB. Hãy bớt mục hoặc bước duyệt.' }]

// A validator refusal after a passing schema is a bug of the builder, not the author's to fix: a short message for them,
// the detail in the log. The one exception is size, which the schema cannot see.
export function buildChecked(spec, sources) {
  let built
  try {
    built = build(spec, sources)
  } catch (e) {
    throw Object.assign(new HttpError(500, BUILDER_BUG), { detail: String(e.message) })
  }
  if ([built.bpmn, ...Object.values(built.dmns)].some((x) => Buffer.byteLength(x) > MAX_FILE)) return { built: null, errors: TOO_BIG }
  try {
    validatePackage({ bpmn: built.bpmn, dmns: Object.values(built.dmns) }, sources)
  } catch (e) {
    throw Object.assign(new HttpError(500, BUILDER_BUG), { detail: String(e.message) })
  }
  return { built, errors: [] }
}

const isBpmnEl = (node, name) => node?.namespaceURI === NS.bpmn && node.localName === name

// An upload may carry a spec, but only one the builder would turn into exactly this package (§6.7). Anything else
// deploys without it: the form must never open a spec that says something else than the BPMN runs. This is in the upload
// route and not in deployPackage, so bundled files and pinned XML are never compared.
export function checkUploadedSpec(files, sources) {
  const none = { files, specStripped: null }
  const bpmn = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  if (bpmn.length !== 1) return none
  let doc
  // Unreadable XML and a repeated, misplaced or malformed spec are refused by the validator with a better message.
  try { doc = parseXml(bpmn[0].xml) } catch { return none }
  const elements = byTag(doc, NS.spec, 'spec')
  if (elements.length !== 1) return none
  const holder = elements[0].parentNode
  // Stripping would hide a misplaced spec from the validator, and removing the parent it empties would change the process.
  if (!isBpmnEl(holder, 'extensionElements') || !isBpmnEl(holder.parentNode, 'process')) return none
  // The same for one the validator refuses by shape: a child element is markup the DOM readers see, such as a second
  // quanLyNhom data object, so removing it would make what was checked differ from what deploys.
  const { attributes, childNodes } = elements[0]
  if (all(attributes).some((a) => !isNamespaceDecl(a)) || all(childNodes).some((c) => c.nodeType === 1)) return none
  const reason = embeddedSpecProblem(elements[0].textContent, bpmn[0].xml, files, sources)
  if (!reason) return none
  holder.removeChild(elements[0])
  if (!holder.getElementsByTagName('*').length) holder.parentNode.removeChild(holder)
  return { files: files.map((f) => (f === bpmn[0] ? { ...f, xml: serializeXml(doc) } : f)), specStripped: reason }
}

function embeddedSpecProblem(text, bpmnXml, files, sources) {
  let raw
  try { raw = JSON.parse(text) } catch { return 'Bản thiết kế trong tệp không đọc được' }
  const spec = normalizeSpec(raw)
  const errors = validateSpec(spec, { sources })
  if (errors.length) return `Bản thiết kế trong tệp không hợp lệ: ${errors[0].message}`
  let built
  try { built = build(spec, sources) } catch { return 'Bản thiết kế trong tệp không dựng được quy trình' }
  if (built.bpmn !== bpmnXml) return 'Tệp BPMN khác với quy trình dựng từ bản thiết kế'
  const uploaded = files.filter((f) => f.name.endsWith('.dmn')).map((f) => f.xml).sort()
  const expected = Object.values(built.dmns).sort()
  if (uploaded.length !== expected.length || uploaded.some((x, i) => x !== expected[i])) return 'Tệp DMN khác với luật dựng từ bản thiết kế'
  return null
}

export const latestOf = async (gw, svc, key) => (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`)).data?.[0] ?? null

// After the caller's own checks: ownership on the files that will deploy, then the version the author started from,
// then the deploy. Returns { conflict } without deploying; throws 403 when ownership refuses.
export async function deployChecked({ gw, svc, user, key, files, sources, current, baseVersion, ownershipRefusal, log, from = 'designer' }) {
  const refusal = await ownershipRefusal(svc, user, files.map((f) => ({ name: f.name, content: f.xml })))
  if (refusal) throw new HttpError(403, refusal)
  // Not atomic with the deploy: two deploys in the same moment are accepted as rare, and the later one is still a
  // complete, valid version.
  if (current ? current.version !== baseVersion : baseVersion !== null) {
    // A base version the platform never had is not "older": it comes from a broken or edited client.
    const unknown = current && baseVersion !== null && (baseVersion < 1 || baseVersion > current.version)
    const message = !current ? 'Quy trình đã bị xóa khỏi nền tảng'
      : unknown ? `Không có phiên bản ${baseVersion} của quy trình này; phiên bản mới nhất là ${current.version}`
        : `Quy trình đã có phiên bản ${current.version} mới hơn bản bạn đang sửa`
    return { conflict: { message, version: current?.version ?? null } }
  }
  await deployPackage(gw, svc, files, sources)
  // The version is live: a failed read of its number must not tell the author the deploy failed.
  const latest = await latestOf(gw, svc, key).catch((err) => { log.warn({ err, detail: err.detail, key }, 'deployed version unavailable'); return null })
  log.info({ key, by: user.username, version: latest?.version, from }, 'process deployed')
  return { key, version: latest?.version ?? null }
}

export const requireAdmin = (user) => { if (!user.roles.includes(ADMIN_ROLE)) throw new HttpError(403, 'Chỉ quản trị quy trình được dùng chức năng này') }

export async function keyStatus({ gw, definitionXml, managersOf }, svc, roles, key) {
  const current = key ? await latestOf(gw, svc, key) : null
  if (!current) return { status: 'new', current: null }
  return { status: manages(roles, managersOf(await definitionXml(svc, current.id))) ? 'yours' : 'other', current }
}

export function builderRoutes(app, { gw, bffToken, definitionXml, managersOf, ownershipRefusal }) {
  const keyStatusIn = (svc, roles, key) => keyStatus({ gw, definitionXml, managersOf }, svc, roles, key)

  // Nobody may create a process for a department they are not in. An existing key is ownershipRefusal's alone, so a
  // current owner may still hand a process over.
  const authorErrors = (spec, roles, status) => (status === 'new' && Array.isArray(spec.managers) && spec.managers.length && !spec.managers.some((g) => roles.includes(g))
    ? [{ step: 1, field: 'managers', message: 'Quy trình mới phải giao cho ít nhất một nhóm bạn thuộc về' }] : [])

  app.get('/api/admin/builder/catalog', async (req) => {
    requireAdmin(req.user)
    return loadCatalog(gw, await bffToken())
  })

  app.get('/api/admin/builder/spec/:key', async (req) => {
    requireAdmin(req.user)
    const svc = await bffToken()
    const current = await latestOf(gw, svc, req.params.key)
    if (!current) throw new HttpError(404, 'Không tìm thấy quy trình')
    const doc = await definitionXml(svc, current.id)
    if (!manages(req.user.roles, managersOf(doc))) throw new HttpError(403, 'Quy trình này do nhóm khác quản lý')
    const [sources, running] = await Promise.all([loadSources(gw, svc), gw(svc, `/workflow/runtime/process-instances?processDefinitionKey=${enc(current.key)}&size=1`)])
    return { ...openSpec(doc, { sources }), version: current.version, running: running.total, graph: graphJson(flowGraph(doc)) }
  })

  // Whether a used key is an error is the form's to say (§6.2), since only it knows it is creating; deploy answers 409 anyway.
  app.post('/api/admin/builder/preview', { bodyLimit: BODY_LIMIT }, async (req) => {
    requireAdmin(req.user)
    const svc = await bffToken()
    const sources = await loadSources(gw, svc)
    const spec = normalizeSpec(req.body?.spec)
    const errors = validateSpec(spec, { sources })
    const { status } = await keyStatusIn(svc, req.user.roles, spec.key)
    errors.push(...authorErrors(spec, req.user.roles, status))
    let graph = null
    if (!errors.length) {
      const { built, errors: size } = buildChecked(spec, sources)
      errors.push(...size)
      if (built) graph = graphJson(flowGraph(parseXml(built.bpmn)))
    }
    return { spec, errors, graph, keyStatus: status }
  })

  app.post('/api/admin/builder/deploy', { bodyLimit: BODY_LIMIT }, async (req, reply) => {
    requireAdmin(req.user)
    const { spec: raw, baseVersion } = req.body ?? {}
    if (baseVersion !== null && !Number.isSafeInteger(baseVersion)) throw new HttpError(400, 'Thiếu phiên bản gốc của bản thiết kế')
    const svc = await bffToken()
    const sources = await loadSources(gw, svc)
    const spec = normalizeSpec(raw)
    const errors = validateSpec(spec, { sources })
    if (errors.length) return refused(reply, 400, HAS_ERRORS, { errors })
    const { status, current } = await keyStatusIn(svc, req.user.roles, spec.key)
    const author = authorErrors(spec, req.user.roles, status)
    if (author.length) return refused(reply, 400, HAS_ERRORS, { errors: author })
    const { built, errors: size } = buildChecked(spec, sources)
    if (!built) return refused(reply, 400, HAS_ERRORS, { errors: size })
    const files = packageFiles(spec.key, built)
    const result = await deployChecked({ gw, svc, user: req.user, key: spec.key, files, sources, current, baseVersion, ownershipRefusal, log: req.log })
    if (result.conflict) return refused(reply, 409, result.conflict.message, { version: result.conflict.version })
    return result
  })

  async function tryRun(req, reply, audit) {
    const refuse = (outcome, status, message, extra) => { audit.outcome = outcome; return refused(reply, status, message, extra) }
    audit.outcome = 'not-admin'
    requireAdmin(req.user)
    audit.outcome = 'failed'
    const { spec: raw, values, looked, useOwnRecord, readKeys } = req.body ?? {}
    const svc = await bffToken()
    const sources = await loadSources(gw, svc)
    const spec = normalizeSpec(raw)
    if (typeof spec.key === 'string') audit.key = spec.key.slice(0, MAX_KEY)
    const errors = validateSpec(spec, { sources })
    if (errors.length) return refuse('invalid-spec', 400, HAS_ERRORS, { errors })
    const { status } = await keyStatusIn(svc, req.user.roles, spec.key)
    if (status === 'other') return refuse('other-group', 403, 'Quy trình này do nhóm khác quản lý')
    const author = authorErrors(spec, req.user.roles, status)
    if (author.length) return refuse('not-your-group', 400, HAS_ERRORS, { errors: author })

    // Before any read: a spec that cannot run must not read anyone's record, not even the caller's.
    const { built, errors: size } = buildChecked(spec, sources)
    if (!built) return refuse('too-big', 400, HAS_ERRORS, { errors: size })
    const context = validateBpmn(built.bpmn, sources)

    // Typed values by default. A real row is read only for the caller's own record, or from a non-personal source. A
    // personal source is never read with a typed key: the answer would reveal that person's record.
    const rows = {}
    for (const l of spec.lookups) {
      const source = sources[l.view]
      // Own properties only: a lookup may be named "constructor".
      const key = isObject(readKeys) && Object.hasOwn(readKeys, l.name) ? readKeys[l.name] : undefined
      if (key !== undefined && key !== null && key !== '') {
        if (source.ca_nhan !== false) return refuse('personal-key', 400, `Nguồn "${source.nhan}" chứa dữ liệu cá nhân: không đọc được theo mã nhập tay`)
        if (typeof key !== 'string' && typeof key !== 'number') return refuse('bad-key', 400, 'Mã tra không hợp lệ')
        audit.views.push(l.view)
        rows[l.name] = (await readLookupRow(gw, svc, l, source, key)) ?? null
      } else if (useOwnRecord === true && l.from === 'initiator') {
        audit.views.push(l.view)
        rows[l.name] = (await readLookupRow(gw, svc, l, source, req.user.username)) ?? null
      }
    }
    const { variables, defaults, errors: inputs } = tryVariables(spec, sources, { values, looked, username: req.user.username, rows })
    if (inputs.length) return refuse('missing-input', 400, 'Hãy điền đủ giá trị để chạy thử', { errors: inputs })

    const results = Object.keys(built.dmns).length ? await runDrafts(gw, svc, built.dmns, context, variables, req.log) : {}
    const route = results.capDuyet?.[0] ?? null
    const vars = Object.fromEntries(variables.map((v) => [v.name, v.value]))
    if (route) vars.capDuyet = route.capDuyet
    audit.outcome = 'ok'
    return { reasons: reasonsOf(results.dieuKien ?? []), capDuyet: route?.capDuyet ?? null, steps: trySteps(spec, vars), defaults }
  }

  app.post('/api/admin/builder/try', { config: { rateLimit: TRY_LIMIT }, bodyLimit: BODY_LIMIT }, async (req, reply) => {
    // Every call, whatever it answered: who, which process, what happened, which views. Never a typed value or key.
    const audit = { by: req.user.username, key: null, outcome: 'failed', views: [] }
    try {
      return await tryRun(req, reply, audit)
    } finally {
      req.log.info(audit, 'designer try')
    }
  })
}
