// SPDX-License-Identifier: Apache-2.0
// Process administration: list what is deployed, upload a BPMN with its DMN tables through the validator, and preview
// a package before it replaces a version.
import { HttpError } from '../errors.js'
import { isSystemProcess } from './system.js'
import { processName } from './forms.js'
import { parseXml, byTag, NS } from './bpmn.js'
import { flowGraph, graphJson } from './progress.js'
import { manages } from './ownership.js'
import { loadSources } from '../sources/lookup.js'
import { deployPackage, pluginsFor, checkPackageFiles, uploadedFiles, latestIsSame } from './deploy.js'
import { validatePackage } from './validate.js'
import { checkUploadedSpec } from '../builder/routes.js'
import { checkGraphShape } from '../canvas/check.js'
import { availableTemplates } from './templates.js'
import { loadConfig } from '../org/config.js'
import { managersOf } from './definitions.js'
import { previewPackage } from './preview.js'
import { requireAdmin } from './admin.js'

const enc = encodeURIComponent

export function processRoutes(app, ctx) {
const { gw, bffToken, definitionXml, processHealth, ownershipRefusal, canvasRead, canvasCheck } = ctx

// A step handed to a role that does not exist waits forever, so it stops at the upload. Groups computed at run time
// (${...}) are known only then.
async function refuseUnknownGroups(svc, bpmn) {
  const groups = byTag(parseXml(bpmn), NS.bpmn, 'userTask').flatMap((t) => (t.getAttributeNS(NS.flowable, 'candidateGroups') ?? '').split(','))
    .map((g) => g.trim()).filter((g) => g && !g.includes('${'))
  if (!groups.length) return
  const roles = (await gw(svc, '/data/vai_tro?select=ma')).map((r) => r.ma)
  const unknown = [...new Set(groups)].filter((g) => !roles.includes(g))
  if (unknown.length) throw new HttpError(400, `Nhóm duyệt chưa có trong hệ thống: ${unknown.join(', ')}. Hãy tạo vai trò hoặc đơn vị trước khi tải lên`)
}

app.get('/api/admin/processes', async (req) => {
  requireAdmin(req.user)
  const svc = await bffToken()
  const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')
  const rows = await Promise.all(defs.data.filter((d) => !isSystemProcess(d.key)).map(async (d) => {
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
  const bpmn = checked.files.find((f) => f.name.endsWith('.bpmn20.xml'))?.xml
  if (bpmn) await refuseUnknownGroups(svc, bpmn)
  const same = bpmn && await latestIsSame(gw, svc, checked.files.map((f) => ({ name: f.name, xml: f.xml })))
  if (same) return { ...same, specStripped: checked.specStripped }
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
    ;({ key } = validatePackage({ bpmn: pack.bpmn.xml, dmns: pack.dmns.map((f) => f.xml) }, sources, undefined, await pluginsFor(gw, svc, pack.bpmn.xml)))
    await refuseUnknownGroups(svc, pack.bpmn.xml)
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
}
