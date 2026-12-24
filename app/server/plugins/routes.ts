// SPDX-License-Identifier: Apache-2.0
import { isDeepStrictEqual } from 'node:util'
// Admin routes for plugins: preview, install or upgrade, enable or disable, rotate the secret, list.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'
import { screenUpload } from '../infra/scan.ts'
import type { Ctx } from '../index.ts'
import { adminGuard } from '../org/users.ts'
import { definitionsInUse } from '../studio/generic-active.ts'
import { newestDefinitions } from '../workflow/newest.ts'
import type { GwCall } from '../workflow/types.ts'
import { checkCoreVersion, checkManifest, majorOf, topicOf } from './manifest.ts'
import { coreVersion } from '../version.ts'
import { pluginClients } from './keycloak.ts'
import { MAX_BUNDLE, createCatalog, newer, sourceLabel } from './catalog.ts'
import { readiness } from './readiness.ts'
import { runSnippet } from './run-snippet.ts'
import { RUNS_CAP, getPlugin, listPlugins, markRemoved, recentRuns, runsWithVersions, savePlugin, setEnabled, setSource } from './registry.ts'
import type {
  CatalogRow,
  PluginCatalogImportResponse,
  PluginCatalogRefreshResponse,
  PluginCatalogResponse,
  PluginCatalogService,
  PluginDb,
  PluginInstallResponse,
  PluginKeycloakClients,
  PluginManifest,
  PluginPreviewResponse,
  PluginRemoveResponse,
  PluginRevokedRuns,
  PluginRow,
  PluginSecretResponse,
  PluginsListResponse,
  PluginSource,
  PluginToggleResponse,
  PluginUsedProcess,
} from './types.ts'

const BODY = { bodyLimit: 128 * 1024 }
const BUNDLE_BODY = { bodyLimit: MAX_BUNDLE + 64 * 1024 }
const UNSIGNED = 'Tiện ích này không có chữ ký: chỉ thêm khi bạn tin nơi phát hành'
const enc = encodeURIComponent

type DeployedUsingFn = (topic: string) => Promise<PluginUsedProcess[]>
type InstallResult = PluginInstallResponse & { manifest: PluginManifest }

// Process definitions in use whose BPMN names the topic: the newest, or of a released application the active one. The XML of a definition never changes, so it is cached by id.
export function usedByDefinitions({ gw, bffToken }: PluginDb): DeployedUsingFn {
  const xmls = new Map<string, string>()
  return async (topic) => {
    const svc = await bffToken()
    const defs = await definitionsInUse(gw as GwCall, svc, await newestDefinitions<{ id: string; key: string; name: string | null }>(gw as GwCall, svc))
    const used: PluginUsedProcess[] = []
    for (const d of defs) {
      if (!xmls.has(d.id)) xmls.set(d.id, await gw(svc, `/workflow/repository/process-definitions/${enc(d.id)}/resourcedata`, { raw: true }) as string)
      if (String(xmls.get(d.id)).includes(`flowable:topic="${topic}"`)) used.push({ key: d.key, name: d.name })
    }
    return used
  }
}

export function pluginRoutes(app: FastifyInstance, { gw, bffToken, idp, log, deps = {} }: Pick<Ctx, 'gw' | 'bffToken' | 'idp' | 'log' | 'deps'>): void {
  const db = { gw, bffToken }
  const clients = deps.clients as PluginKeycloakClients | undefined ?? pluginClients(idp)
  const catalog = deps.catalog as PluginCatalogService | undefined ?? createCatalog({ db, log })
  app.decorate('pluginCatalog', catalog)
  const publicUrl = (deps.publicUrl as string | undefined ?? process.env.PUBLIC_URL ?? 'http://localhost:9080').replace(/\/$/, '')
  const coreOf = deps.coreVersion as (() => string) | undefined ?? coreVersion
  const deployedUsing = deps.deployedUsing as DeployedUsingFn | undefined ?? usedByDefinitions(db)

  const known = async (id: string): Promise<PluginRow> => {
    const row = await getPlugin(db, id)
    if (!row || row.removed_at) throw new HttpError(404, 'Không tìm thấy tiện ích')
    return row
  }
  // The manifest checked, with the core-version floor folded into the problems (computed once).
  const inspect = (raw: unknown) => {
    const { manifest, problems } = checkManifest(raw)
    const tooNew = manifest ? checkCoreVersion(manifest, coreOf()) : null
    if (tooNew) problems.push(tooNew)
    return { manifest, problems }
  }
  // A removed plugin counts as not installed: installing it again starts clean.
  const current = async (manifest: PluginManifest | null): Promise<PluginRow | null> => {
    const old = manifest ? await getPlugin(db, manifest.id) : null
    return old && !old.removed_at ? old : null
  }
  type GateResult = { code?: number; message?: string; sourceChange?: boolean; warning?: string }
  // What stops or warns about putting `manifest` from `source` over an installed `old`: an older version is never installed over a newer
  // one, another source needs `replaceSource`, and a manual or URL manifest may not be a version a stored index revokes.
  const gate = async (manifest: PluginManifest | null, old: PluginRow | null, source: PluginSource, replace: boolean): Promise<GateResult> => {
    if (!manifest) return {}
    if (source.kind !== 'catalog') {
      const why = await catalog.revokedReason(manifest.id, manifest.version)
      if (why) return { code: 400, message: `Phiên bản này đã bị thu hồi: ${why}` }
    }
    if (!old) return {}
    if (newer(old.version, manifest.version)) return { code: 409, message: 'Không cài bản cũ hơn bản đang dùng; gỡ cài đặt trước.' }
    if ((old.source?.kind ?? 'manual') === source.kind && old.source?.url === source.url) return {}
    const message = `Tiện ích này đã cài từ nguồn khác: ${sourceLabel(old)}. Gỡ cài đặt hoặc xác nhận thay nguồn.`
    return replace ? { warning: message } : { code: 400, message, sourceChange: true }
  }
  const previewOf = async (raw: unknown, extra: { catalog?: { name: string; keyId: string; sha256: string } } = {}, source: PluginSource = { kind: 'manual' }): Promise<PluginPreviewResponse> => {
    const { manifest, problems } = inspect(raw)
    const old = await current(manifest)
    const g = await gate(manifest, old, source, false)
    if (g.code && !g.sourceChange) problems.push(g.message!)
    const warnings = g.sourceChange ? [g.message!] : []
    return { manifest, problems, warnings, upgrade: old ? { from: old.version, major: majorOf(manifest!.version) !== majorOf(old.version) } : null, ...extra }
  }
  // Re-validates, ensures the Keycloak client, saves; `source` says where the manifest came from.
  // The error handler sends only a message, so the two answers that carry a list are sent here.
  async function install(req: FastifyRequest, reply: FastifyReply, raw: unknown, source: PluginSource, replace = false): Promise<InstallResult | FastifyReply> {
    const { manifest, problems } = inspect(raw) as { manifest: PluginManifest; problems: string[] }
    if (problems.length) return reply.code(400).send({ message: problems[0], problems })
    const old = await current(manifest)
    const g = await gate(manifest, old, source, replace)
    if (g.code) return reply.code(g.code).send({ message: g.message, ...(g.sourceChange && { code: 'NGUON_KHAC' }) })
    const pinned = old && (manifest.schema === 2 || old.manifest.schema === 2)
    if (old && (majorOf(old.version) !== majorOf(manifest.version) || (pinned && !isDeepStrictEqual(old.manifest, manifest)))) {
      const usedBy = await deployedUsing(topicOf(old.manifest))
      if (usedBy.length) return reply.code(409).send({ message: pinned ? 'Còn quy trình đang dùng thao tác của phiên bản đã cài' : 'Còn quy trình đang dùng phiên bản lớn cũ', usedBy })
    }
    // A Keycloak failure throws before anything is saved; the 4xx for an unlocked client carries its own Vietnamese message.
    let client: { clientId: string; secret: string | null | undefined; created: boolean }
    try { client = await clients.ensure(manifest.id) } catch (err) {
      if ((err as Error).message.startsWith('Client ')) throw new HttpError(409, (err as Error).message)
      throw err
    }
    // The BFF never starts containers and never switches a plugin back on: the revoked image may still be running.
    // Decided before the save, which clears disabled_reason: a failure here or later leaves the old row, so a retry decides the same.
    const replaceContainer = !!old && !old.enabled && (String(old.disabled_reason ?? '').startsWith('Bị thu hồi') || !!(await catalog.revokedReason(old.id, old.version, old.source?.kind === 'catalog' ? old.source.url : null)))
    // If the save fails after the client was created we keep the client: installing again repairs it.
    await savePlugin(db, { manifest, enabled: old ? old.enabled : true, user: req.user.username })
    const plugin = await setSource(db, manifest.id, source)
    if (!plugin) throw new HttpError(404, 'Không tìm thấy tiện ích')
    const res: InstallResult = { plugin, clientId: client.clientId, secret: client.secret, manifest }
    if (replaceContainer) res.replaceContainer = true
    if (!old && client.secret == null) res.message = 'Tài khoản kết nối đã có sẵn nên chưa có khóa; hãy tạo khóa mới cho tiện ích.'
    return res
  }
  const runOf = (manifest: PluginManifest, clientId: string) => runSnippet({ manifest, clientId, gatewayUrl: publicUrl, tokenUrl: `${publicUrl}/auth/realms/placetflow/protocol/openid-connect/token` })
  const withRun = (res: InstallResult): PluginInstallResponse => {
    const { manifest, ...rest } = res
    return { ...rest, run: runOf(manifest, res.clientId) }
  }

  app.post('/api/admin/plugins/preview', BODY, async (req) => {
    adminGuard(req)
    return previewOf((req.body as { manifest?: unknown } | null)?.manifest)
  })

  app.post('/api/admin/plugins', BODY, async (req, reply) => {
    adminGuard(req)
    const res = await install(req, reply, (req.body as { manifest?: unknown } | null)?.manifest, { kind: 'manual' }, (req.body as { replaceSource?: unknown } | null)?.replaceSource === true)
    return reply.sent ? res : withRun(res as InstallResult)
  })

  const idVersion = (req: FastifyRequest): { id: string; version: string } => {
    const { id, version } = req.body as { id?: unknown; version?: unknown } ?? {}
    if (typeof id !== 'string' || typeof version !== 'string') throw new HttpError(400, 'Cần id và version của tiện ích trong danh mục')
    return { id, version }
  }
  app.get('/api/admin/plugins/catalog', async (req): Promise<PluginCatalogResponse> => {
    adminGuard(req)
    await catalog.refreshAll() // at most once per 10 minutes per catalog
    return { catalogs: await catalog.catalogs(), entries: await catalog.entries() }
  })
  app.post('/api/admin/plugins/catalog/refresh', async (req): Promise<PluginCatalogRefreshResponse> => {
    adminGuard(req)
    const results = await catalog.refreshAll({ force: true })
    return { results, catalogs: await catalog.catalogs(), entries: await catalog.entries() }
  })
  app.post('/api/admin/plugins/catalog/import', BUNDLE_BODY, async (req): Promise<PluginCatalogImportResponse> => {
    adminGuard(req)
    // The JSON text escapes backslashes, so the bundle's string values are also scanned as they really are.
    const strings: string[] = []
    JSON.stringify(req.body ?? null, (_k, v: unknown) => { if (typeof v === 'string') strings.push(v); return v })
    await screenUpload(Buffer.from(`${JSON.stringify(req.body ?? null)}\n${strings.join('\n')}`), { name: 'goi-danh-muc.json', user: req.user.username, log: req.log })
    return { catalog: await catalog.importBundle(req.body) }
  })
  app.post('/api/admin/plugins/catalog/preview', BODY, async (req) => {
    adminGuard(req)
    const { id, version } = idVersion(req)
    const m = await catalog.manifestFor(id, version, (req.body as { catalog?: string | null }).catalog)
    return previewOf(m.json, { catalog: m.catalog }, m.source)
  })
  app.post('/api/admin/plugins/catalog/install', BODY, async (req, reply) => {
    adminGuard(req)
    const { id, version } = idVersion(req)
    const m = await catalog.manifestFor(id, version, (req.body as { catalog?: string | null }).catalog)
    const res = await install(req, reply, m.json, m.source, (req.body as { replaceSource?: unknown }).replaceSource === true)
    return reply.sent ? res : withRun(res as InstallResult)
  })
  const urlOf = (req: FastifyRequest): string => {
    const url = (req.body as { url?: unknown } | null)?.url
    if (typeof url !== 'string' || !url.trim()) throw new HttpError(400, 'Cần địa chỉ của bản kê khai tiện ích')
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
    if ((req.body as { confirmUnsigned?: unknown } | null)?.confirmUnsigned !== true) throw new HttpError(400, 'Cần xác nhận cài tiện ích chưa được ký (confirmUnsigned)')
    const m = await catalog.manifestAt(url)
    const res = await install(req, reply, m.json, m.source, (req.body as { replaceSource?: unknown }).replaceSource === true)
    return reply.sent ? res : withRun(res as InstallResult)
  })

  const toggle = (enabled: boolean) => async (req: FastifyRequest): Promise<PluginToggleResponse> => {
    adminGuard(req)
    const row = await known((req.params as { id: string }).id)
    if (enabled && row.source?.kind === 'catalog' && await catalog.revokedReason(row.id, row.version, row.source.url)) throw new HttpError(409, 'Bản này đã bị thu hồi')
    const plugin = await setEnabled(db, row.id, enabled)
    if (!plugin) throw new HttpError(404, 'Không tìm thấy tiện ích')
    return { plugin, usedBy: await deployedUsing(topicOf(row.manifest)) }
  }
  // Literal paths: the governance test matches docs/API_REFERENCE.md against registered routes.
  app.post('/api/admin/plugins/:id/enable', toggle(true))
  app.post('/api/admin/plugins/:id/disable', toggle(false))

  app.post('/api/admin/plugins/:id/secret', async (req): Promise<PluginSecretResponse> => {
    adminGuard(req)
    const row = await known((req.params as { id: string }).id)
    const { clientId, secret } = await clients.regenerate(row.id)
    return { clientId, secret, run: runOf(row.manifest, clientId) }
  })

  // Uninstall: off and unused first; the Keycloak client goes before the row is hidden, so a failure leaves everything as it was.
  app.delete('/api/admin/plugins/:id', async (req, reply): Promise<PluginRemoveResponse | FastifyReply> => {
    adminGuard(req)
    const row = await known((req.params as { id: string }).id)
    const usedBy = await deployedUsing(topicOf(row.manifest))
    if (row.enabled) return reply.code(409).send({ message: 'Hãy tắt tiện ích trước', usedBy })
    if (usedBy.length) return reply.code(409).send({ message: 'Còn quy trình đang dùng tiện ích này', usedBy })
    try { await clients.remove(row.id) } catch (err) {
      req.log.error({ err, plugin: row.id }, 'plugin client not deleted')
      return reply.code(502).send({ message: `Không xóa được client Keycloak plugin-${row.id}; tiện ích vẫn còn trong danh sách, hãy thử lại.` })
    }
    if (!(await markRemoved(db, row.id))) throw new HttpError(404, 'Không tìm thấy tiện ích')
    return { id: row.id, removed: true }
  })

  // Runs made with a version its source catalog now revokes. null when the log or the catalogs cannot be read: never a guess.
  const revokedRunsOf = async (row: PluginRow, indexes: CatalogRow[]): Promise<PluginRevokedRuns | null> => {
    try {
      const versions = await catalog.revokedVersions(row.id, row.source?.kind === 'catalog' ? row.source.url : null, indexes)
      const runs = await runsWithVersions(db, row.id, versions)
      return { count: runs.length, truncated: runs.length >= RUNS_CAP, requestIds: [...new Set(runs.map((x) => x.process_instance_id).filter(Boolean) as string[])], versions: [...new Set(runs.map((x) => x.version))] }
    } catch (err) { app.log.error?.({ err, plugin: row.id }, 'revoked runs not read'); return null }
  }
  app.get('/api/admin/plugins', async (req): Promise<PluginsListResponse> => {
    adminGuard(req)
    const rows = await listPlugins(db)
    // The stored catalogs are read once for the whole list; if that fails every row gets revokedRuns: null.
    const indexes = await catalog.indexes().catch((err) => { app.log.error?.({ err }, 'catalogs not read'); return null })
    return Promise.all(rows.map(async (r) => ({ ...r, usedBy: await deployedUsing(topicOf(r.manifest)), runs: await recentRuns(db, r.id), revokedRuns: indexes ? await revokedRunsOf(r, indexes) : null, connected: readiness(app, r) !== 'offline' })))
  })
}
