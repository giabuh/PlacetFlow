// SPDX-License-Identifier: Apache-2.0
// /api/admin/builder/*: the designer's routes. The browser never sends XML; the server builds from the spec, and
// everything still goes through deployPackage, the validator and the ownership code an upload uses.
import { HttpError } from './forms.js'
import { parseXml } from './definition.js'
import { normalizeSpec } from './spec-normalize.js'
import { validateSpec, openSpec } from './spec.js'
import { build } from './builder.js'
import { flowGraph, graphJson } from './progress.js'
import { loadSources } from './lookup.js'
import { validatePackage, MAX_FILE } from './validate.js'
import { manages, ADMIN_ROLE } from './ownership.js'
import { loadCatalog } from './builder-catalog.js'

const enc = encodeURIComponent
const BODY_LIMIT = 512 * 1024
const BUILDER_BUG = 'Không tạo được quy trình từ bản thiết kế này. Hãy báo quản trị hệ thống.'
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

export function builderRoutes(app, { gw, bffToken, definitionXml, managersOf }) {
  const requireAdmin = (user) => { if (!user.roles.includes(ADMIN_ROLE)) throw new HttpError(403, 'Chỉ quản trị quy trình được dùng chức năng này') }

  const latestOf = async (svc, key) => (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`)).data?.[0] ?? null

  async function keyStatus(svc, roles, key) {
    const current = key ? await latestOf(svc, key) : null
    if (!current) return { status: 'new', current: null }
    return { status: manages(roles, managersOf(await definitionXml(svc, current.id))) ? 'yours' : 'other', current }
  }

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
    const current = await latestOf(svc, req.params.key)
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
    const { status } = await keyStatus(svc, req.user.roles, spec.key)
    errors.push(...authorErrors(spec, req.user.roles, status))
    let graph = null
    if (!errors.length) {
      const { built, errors: size } = buildChecked(spec, sources)
      errors.push(...size)
      if (built) graph = graphJson(flowGraph(parseXml(built.bpmn)))
    }
    return { spec, errors, graph, keyStatus: status }
  })
}
