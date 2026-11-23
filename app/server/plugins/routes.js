// SPDX-License-Identifier: Apache-2.0
// Admin routes for plugins: preview, install or upgrade, enable or disable, rotate the secret, list.
import { HttpError } from '../errors.js'
import { adminGuard } from '../org/users.js'
import { checkCoreVersion, checkManifest, majorOf, topicOf } from './manifest.js'
import { coreVersion } from '../version.js'
import { pluginClients } from './keycloak.js'
import { getPlugin, listPlugins, recentRuns, savePlugin, setEnabled } from './registry.js'

const BODY = { bodyLimit: 128 * 1024 }
const enc = encodeURIComponent

// Latest deployed process definitions whose BPMN names the topic. The XML of a definition never changes, so it is cached by id.
function defaultDeployedUsing({ gw, bffToken }) {
  const xmls = new Map()
  return async (topic) => {
    const svc = await bffToken()
    const defs = (await gw(svc, '/workflow/repository/process-definitions?latest=true&size=1000')).data ?? []
    const used = []
    for (const d of defs) {
      if (!xmls.has(d.id)) xmls.set(d.id, await gw(svc, `/workflow/repository/process-definitions/${enc(d.id)}/resourcedata`, { raw: true }))
      if (String(xmls.get(d.id)).includes(`flowable:topic="${topic}"`)) used.push({ key: d.key, name: d.name })
    }
    return used
  }
}

export function pluginRoutes(app, { gw, bffToken, idp, deps = {} }) {
  const db = { gw, bffToken }
  const clients = deps.clients ?? pluginClients(idp)
  const tooNew = (m) => (m ? checkCoreVersion(m, (deps.coreVersion ?? coreVersion)()) : null)
  const deployedUsing = deps.deployedUsing ?? defaultDeployedUsing(db)

  const known = async (id) => {
    const row = await getPlugin(db, id)
    if (!row) throw new HttpError(404, 'Không tìm thấy plugin')
    return row
  }
  app.post('/api/admin/plugins/preview', BODY, async (req) => {
    adminGuard(req)
    const { manifest, problems } = checkManifest(req.body?.manifest)
    if (tooNew(manifest)) problems.push(tooNew(manifest))
    const old = manifest ? await getPlugin(db, manifest.id) : null
    return { manifest, problems, warnings: [], upgrade: old ? { from: old.version, major: majorOf(manifest.version) !== majorOf(old.version) } : null }
  })

  // The error handler sends only a message, so the two answers that carry a list are sent here.
  app.post('/api/admin/plugins', BODY, async (req, reply) => {
    adminGuard(req)
    const { manifest, problems } = checkManifest(req.body?.manifest)
    if (tooNew(manifest)) problems.push(tooNew(manifest))
    if (problems.length) return reply.code(400).send({ message: problems[0], problems })
    const old = await getPlugin(db, manifest.id)
    if (old && majorOf(old.version) !== majorOf(manifest.version)) {
      const usedBy = await deployedUsing(topicOf(old.manifest))
      if (usedBy.length) return reply.code(409).send({ message: 'Còn quy trình đang dùng phiên bản lớn cũ', usedBy })
    }
    // A Keycloak failure throws before anything is saved; the 4xx for an unlocked client carries its own Vietnamese message.
    let client
    try { client = await clients.ensure(manifest.id) } catch (err) {
      if (err.message.startsWith('Client ')) throw new HttpError(409, err.message)
      throw err
    }
    // If the save fails after the client was created we keep the client: installing again repairs it.
    const plugin = await savePlugin(db, { manifest, enabled: old ? old.enabled : true, user: req.user.username })
    const res = { plugin, clientId: client.clientId, secret: client.secret }
    if (!old && client.secret == null) res.message = 'Client Keycloak đã có sẵn nên chưa có mật khẩu; hãy tạo mật khẩu mới cho plugin.'
    return res
  })

  const toggle = (enabled) => async (req) => {
    adminGuard(req)
    const row = await known(req.params.id)
    const plugin = await setEnabled(db, row.id, enabled)
    return { plugin, usedBy: await deployedUsing(topicOf(row.manifest)) }
  }
  // Literal paths: the governance test matches docs/API_REFERENCE.md against registered routes.
  app.post('/api/admin/plugins/:id/enable', toggle(true))
  app.post('/api/admin/plugins/:id/disable', toggle(false))

  app.post('/api/admin/plugins/:id/secret', async (req) => {
    adminGuard(req)
    const row = await known(req.params.id)
    const { clientId, secret } = await clients.regenerate(row.id)
    return { clientId, secret }
  })

  app.get('/api/admin/plugins', async (req) => {
    adminGuard(req)
    const rows = await listPlugins(db)
    return Promise.all(rows.map(async (r) => ({ ...r, usedBy: await deployedUsing(topicOf(r.manifest)), runs: await recentRuns(db, r.id) })))
  })
}
