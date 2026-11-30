// SPDX-License-Identifier: Apache-2.0
// @ts-nocheck
// Admin routes for plugins: preview, install or upgrade, enable or disable, rotate the secret, list.
import { HttpError } from '../errors.ts'
import { adminGuard } from '../org/users.ts'
import { checkCoreVersion, checkManifest, majorOf, topicOf } from './manifest.ts'
import { coreVersion } from '../version.ts'
import { pluginClients } from './keycloak.ts'
import { MAX_BUNDLE, createCatalog, newer, sourceLabel } from './catalog.ts'
import { runSnippet } from './run-snippet.ts'
import { RUNS_CAP, getPlugin, listPlugins, markRemoved, recentRuns, runsWithVersions, savePlugin, setEnabled, setSource } from './registry.ts'

const BODY = { bodyLimit: 128 * 1024 }
const BUNDLE_BODY = { bodyLimit: MAX_BUNDLE + 64 * 1024 }
const UNSIGNED = 'Plugin này không có chữ ký: chỉ cài khi anh/chị tin nguồn'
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

export function pluginRoutes(app, { gw, bffToken, idp, log, deps = {} }) {
  const db = { gw, bffToken }
  const clients = deps.clients ?? pluginClients(idp)
  const catalog = deps.catalog ?? createCatalog({ db, log })
  app.decorate('pluginCatalog', catalog)
  const publicUrl = (deps.publicUrl ?? process.env.PUBLIC_URL ?? 'http://localhost:9080').replace(/\/$/, '')
  const coreOf = deps.coreVersion ?? coreVersion
  const deployedUsing = deps.deployedUsing ?? defaultDeployedUsing(db)

  const known = async (id) => {
    const row = await getPlugin(db, id)
    if (!row || row.removed_at) throw new HttpError(404, 'Không tìm thấy plugin')
    return row
  }
  // The manifest checked, with the core-version floor folded into the problems (computed once).
  const inspect = (raw) => {
    const { manifest, problems } = checkManifest(raw)
    const tooNew = manifest ? checkCoreVersion(manifest, coreOf()) : null
    if (tooNew) problems.push(tooNew)
    return { manifest, problems }
  }
  // A removed plugin counts as not installed: installing it again starts clean.
  const current = async (manifest) => {
    const old = manifest ? await getPlugin(db, manifest.id) : null
    return old && !old.removed_at ? old : null
  }
  // What stops or warns about putting `manifest` from `source` over an installed `old`: an older version is never installed over a newer
  // one, another source needs `replaceSource`, and a manual or URL manifest may not be a version a stored index revokes.
  const gate = async (manifest, old, source, replace) => {
    if (!manifest) return {}
    if (source.kind !== 'catalog') {
      const why = await catalog.revokedReason(manifest.id, manifest.version)
      if (why) return { code: 400, message: `Phiên bản này đã bị thu hồi: ${why}` }
    }
    if (!old) return {}
    if (newer(old.version, manifest.version)) return { code: 409, message: 'Không cài bản cũ hơn bản đang dùng; gỡ cài đặt trước.' }
    if ((old.source?.kind ?? 'manual') === source.kind && old.source?.url === source.url) return {}
    const message = `Plugin này đã cài từ nguồn khác: ${sourceLabel(old)}. Gỡ cài đặt hoặc xác nhận thay nguồn.`
    return replace ? { warning: message } : { code: 400, message, sourceChange: true }
  }
  const previewOf = async (raw, extra = {}, source = { kind: 'manual' }) => {
    const { manifest, problems } = inspect(raw)
    const old = await current(manifest)
    const g = await gate(manifest, old, source, false)
    if (g.code && !g.sourceChange) problems.push(g.message)
    const warnings = g.sourceChange ? [g.message] : []
    return { manifest, problems, warnings, upgrade: old ? { from: old.version, major: majorOf(manifest.version) !== majorOf(old.version) } : null, ...extra }
  }
  // Re-validates, ensures the Keycloak client, saves; `source` says where the manifest came from.
  // The error handler sends only a message, so the two answers that carry a list are sent here.
  async function install(req, reply, raw, source, replace = false) {
    const { manifest, problems } = inspect(raw)
    if (problems.length) return reply.code(400).send({ message: problems[0], problems })
    const old = await current(manifest)
    const g = await gate(manifest, old, source, replace)
    if (g.code) return reply.code(g.code).send({ message: g.message, ...(g.sourceChange && { code: 'NGUON_KHAC' }) })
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
    // The BFF never starts containers and never switches a plugin back on: the revoked image may still be running.
    // Decided before the save, which clears disabled_reason: a failure here or later leaves the old row, so a retry decides the same.
    const replaceContainer = !!old && !old.enabled && (String(old.disabled_reason ?? '').startsWith('Bị thu hồi') || !!(await catalog.revokedReason(old.id, old.version, old.source?.kind === 'catalog' ? old.source.url : null)))
    // If the save fails after the client was created we keep the client: installing again repairs it.
    await savePlugin(db, { manifest, enabled: old ? old.enabled : true, user: req.user.username })
    const plugin = await setSource(db, manifest.id, source)
    if (!plugin) throw new HttpError(404, 'Không tìm thấy plugin')
    const res = { plugin, clientId: client.clientId, secret: client.secret, manifest }
    if (replaceContainer) res.replaceContainer = true
    if (!old && client.secret == null) res.message = 'Client Keycloak đã có sẵn nên chưa có mật khẩu; hãy tạo mật khẩu mới cho plugin.'
    return res
  }
  const withRun = (res) => {
    const { manifest, ...rest } = res
    return { ...rest, run: runSnippet({ manifest, clientId: res.clientId, gatewayUrl: publicUrl, tokenUrl: `${publicUrl}/auth/realms/placetflow/protocol/openid-connect/token` }) }
  }
  const noManifest = ({ manifest: _m, ...rest }) => rest

  app.post('/api/admin/plugins/preview', BODY, async (req) => {
    adminGuard(req)
    return previewOf(req.body?.manifest)
  })

  app.post('/api/admin/plugins', BODY, async (req, reply) => {
    adminGuard(req)
    const res = await install(req, reply, req.body?.manifest, { kind: 'manual' }, req.body?.replaceSource === true)
    return reply.sent ? res : noManifest(res)
  })

  const idVersion = (req) => {
    const { id, version } = req.body ?? {}
    if (typeof id !== 'string' || typeof version !== 'string') throw new HttpError(400, 'Cần id và version của plugin trong danh mục')
    return { id, version }
  }
  app.get('/api/admin/plugins/catalog', async (req) => {
    adminGuard(req)
    await catalog.refreshAll() // at most once per 10 minutes per catalog
    return { catalogs: await catalog.catalogs(), entries: await catalog.entries() }
  })
  app.post('/api/admin/plugins/catalog/refresh', async (req) => {
    adminGuard(req)
    const results = await catalog.refreshAll({ force: true })
    return { results, catalogs: await catalog.catalogs(), entries: await catalog.entries() }
  })
  app.post('/api/admin/plugins/catalog/import', BUNDLE_BODY, async (req) => {
    adminGuard(req)
    return { catalog: await catalog.importBundle(req.body) }
  })
  app.post('/api/admin/plugins/catalog/preview', BODY, async (req) => {
    adminGuard(req)
    const { id, version } = idVersion(req)
    const m = await catalog.manifestFor(id, version, req.body.catalog)
    return previewOf(m.json, { catalog: m.catalog }, m.source)
  })
  app.post('/api/admin/plugins/catalog/install', BODY, async (req, reply) => {
    adminGuard(req)
    const { id, version } = idVersion(req)
    const m = await catalog.manifestFor(id, version, req.body.catalog)
    const res = await install(req, reply, m.json, m.source, req.body.replaceSource === true)
    return reply.sent ? res : withRun(res)
  })
  const urlOf = (req) => {
    const url = req.body?.url
    if (typeof url !== 'string' || !url.trim()) throw new HttpError(400, 'Cần địa chỉ của bản kê khai plugin')
    return url.trim()
  }
  app.post('/api/admin/plugins/url/preview', BODY, async (req) => {
    adminGuard(req)
    const m = await catalog.manifestAt(urlOf(req))
    const res = await previewOf(m.json, {}, m.source)
    res.warnings.push(UNSIGNED)
    return res
  })
  app.post('/api/admin/plugins/url/install', BODY, async (req, reply) => {
    adminGuard(req)
    const url = urlOf(req)
    if (req.body?.confirmUnsigned !== true) throw new HttpError(400, 'Cần xác nhận cài plugin chưa được ký (confirmUnsigned)')
    const m = await catalog.manifestAt(url)
    const res = await install(req, reply, m.json, m.source, req.body.replaceSource === true)
    return reply.sent ? res : withRun(res)
  })

  const toggle = (enabled) => async (req) => {
    adminGuard(req)
    const row = await known(req.params.id)
    if (enabled && row.source?.kind === 'catalog' && await catalog.revokedReason(row.id, row.version, row.source.url)) throw new HttpError(409, 'Bản này đã bị thu hồi')
    const plugin = await setEnabled(db, row.id, enabled)
    if (!plugin) throw new HttpError(404, 'Không tìm thấy plugin')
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

  // Uninstall: off and unused first; the Keycloak client goes before the row is hidden, so a failure leaves everything as it was.
  app.delete('/api/admin/plugins/:id', async (req, reply) => {
    adminGuard(req)
    const row = await known(req.params.id)
    const usedBy = await deployedUsing(topicOf(row.manifest))
    if (row.enabled) return reply.code(409).send({ message: 'Hãy tắt plugin trước', usedBy })
    if (usedBy.length) return reply.code(409).send({ message: 'Còn quy trình đang dùng plugin này', usedBy })
    try { await clients.remove(row.id) } catch (err) {
      req.log.error({ err, plugin: row.id }, 'plugin client not deleted')
      return reply.code(502).send({ message: `Không xóa được client Keycloak plugin-${row.id}; plugin vẫn còn trong danh sách, hãy thử lại.` })
    }
    if (!(await markRemoved(db, row.id))) throw new HttpError(404, 'Không tìm thấy plugin')
    return { id: row.id, removed: true }
  })

  // Runs made with a version its source catalog now revokes. null when the log or the catalogs cannot be read: never a guess.
  const revokedRunsOf = async (row, indexes) => {
    try {
      const versions = await catalog.revokedVersions(row.id, row.source?.kind === 'catalog' ? row.source.url : null, indexes)
      const runs = await runsWithVersions(db, row.id, versions)
      return { count: runs.length, truncated: runs.length >= RUNS_CAP, requestIds: [...new Set(runs.map((x) => x.process_instance_id).filter(Boolean))], versions: [...new Set(runs.map((x) => x.version))] }
    } catch (err) { app.log.error?.({ err, plugin: row.id }, 'revoked runs not read'); return null }
  }
  app.get('/api/admin/plugins', async (req) => {
    adminGuard(req)
    const rows = await listPlugins(db)
    // The stored catalogs are read once for the whole list; if that fails every row gets revokedRuns: null.
    const indexes = await catalog.indexes().catch((err) => { app.log.error?.({ err }, 'catalogs not read'); return null })
    return Promise.all(rows.map(async (r) => ({ ...r, usedBy: await deployedUsing(topicOf(r.manifest)), runs: await recentRuns(db, r.id), revokedRuns: indexes ? await revokedRunsOf(r, indexes) : null })))
  })
}
