// SPDX-License-Identifier: Apache-2.0
// Domain packs from the browser: read the files and show what would change, install them, ask the AI what to draw.
// The install goes through the existing routes with the caller's own token, so their checks and audit lines still apply.
import { createHash } from 'node:crypto'
import { HttpError } from '../errors.ts'
import { chat as realChat } from '../ai/agent.ts'
import { providerOf } from '../ai/llm.ts'
import { loadConfig } from '../org/config.ts'
import { BUSY_MESSAGE } from '../builder/suggest.ts'
import { references, dependencies } from './dependencies.ts'
import { parsePack } from './parse.ts'
import { listPlugins } from '../plugins/registry.ts'
import { installPack } from './install.ts'
import { futureRoles } from './future-roles.ts'
import { parseXml } from '../workflow/bpmn.ts'
import { endWarnings, flowGraph } from '../workflow/progress.ts'
import { suggestProcesses, promptData } from './de-xuat.ts'
import type { FastifyInstance, FastifyRequest, InjectOptions } from 'fastify'
import type { AppDeps } from '../index.ts'
import type { gw as realGw } from '../infra/platform.ts'
import type { GoiDeXuatResponse, GoiInstallResponse, GoiPreviewResponse, PackFile, ParsedPack, RouteCall } from './types.ts'

const NEEDS = ['quan-tri-he-thong', 'ban-giam-doc', 'quan-tri-quy-trinh']
const BODY = { bodyLimit: 3 * 1024 * 1024 }
const CACHE_SIZE = 20
const TZ = 'Asia/Ho_Chi_Minh'

function readBody(req: FastifyRequest): PackFile[] {
  if (!NEEDS.every((r) => req.user.roles.includes(r))) throw new HttpError(403, 'Cần đủ quyền quản trị hệ thống, Ban Giám đốc và quản trị quy trình để cài gói')
  const files = (req.body as { files?: unknown } | null | undefined)?.files
  if (!Array.isArray(files) || !files.length || files.length > 40 || !files.every((f) => typeof f?.name === 'string' && typeof f?.content === 'string')) {
    throw new HttpError(400, 'Hãy chọn các tệp của gói')
  }
  return files as PackFile[]
}

// SemVer precedence (a prerelease is below its release); build metadata does not count.
function cmpVersion(a: string, b: string): number {
  const [na, pa] = a.split('+')[0].split(/-(.*)/s), [nb, pb] = b.split('+')[0].split(/-(.*)/s)
  const x = na.split('.').map(Number), y = nb.split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1
  if (!pa || !pb) return pa ? -1 : pb ? 1 : 0
  const ia = pa.split('.'), ib = pb.split('.')
  for (let i = 0; i < Math.min(ia.length, ib.length); i++) {
    if (ia[i] === ib[i]) continue
    const da = /^\d+$/.test(ia[i]), db = /^\d+$/.test(ib[i])
    if (da && db) return Number(ia[i]) < Number(ib[i]) ? -1 : 1
    if (da !== db) return da ? -1 : 1
    return ia[i] < ib[i] ? -1 : 1
  }
  return Math.sign(ia.length - ib.length)
}

export function goiRoutes(app: FastifyInstance, { gw, bffToken, deps: { chat = realChat, provider } = {} }: { gw: typeof realGw; bffToken: () => Promise<string>; deps?: Pick<AppDeps, 'chat' | 'provider'> }): void {
  const readPack = async (files: PackFile[]): Promise<ParsedPack> => {
    const svc = await bffToken()
    const [roles, units] = await Promise.all([gw<Array<{ ma: string }>>(svc, '/data/vai_tro?select=ma'), gw<Array<{ ma_dv: string }>>(svc, '/data/ns_don_vi?select=ma_dv')])
    return parsePack(files, { roles: roles.map((r) => r.ma), unitsNow: units.map((u) => u.ma_dv) })
  }
  // A failing listPlugins throws, so an install never goes through on a guess.
  const checkPlugins = async (pack: ParsedPack): Promise<void> => {
    const refs = references(pack)
    if (!pack.plugins.length && !refs.length) return
    const installed = await listPlugins({gw,bffToken})
    dependencies(app,pack,refs,installed)
    const have = new Map(installed.map(p => [p.id,p]))
    for (const { id, minVersion } of pack.plugins) {
      const p = have.get(id)
      const why = !p ? 'chưa cài' : !p.enabled ? 'đang tắt' : cmpVersion(p.version, minVersion) < 0 ? `đang là ${p.version}` : null
      if (why) pack.problems.push(`Gói cần plugin ${id} từ ${minVersion}: ${why}`)
    }
  }
  // The caller's token, so the inner route decides exactly as it would for them.
  const asCaller = (req: FastifyRequest): RouteCall => async (method, url, body) => {
    const res = await app.inject({ method, url, headers: { authorization: req.headers.authorization }, ...(body === undefined ? {} : { payload: body as InjectOptions['payload'] }) })
    let json: Record<string, unknown> | null = null
    try { json = JSON.parse(res.body) } catch { /* an empty answer */ }
    return { status: res.statusCode, body: json }
  }

  // The processes the pack carries, named as the process screen would; a failing one is a problem of the pack.
  const previewPackages = async (req: FastifyRequest, pack: ParsedPack): Promise<GoiPreviewResponse['processes']> => {
    const call = asCaller(req)
    const processes: GoiPreviewResponse['processes'] = []
    for (const p of pack.packages) {
      const r = await call('POST', '/api/admin/processes/preview', { files: p.files })
      if (r.status === 200 && r.body!.ok) {
        const bpmn = p.files.find((f) => f.name.endsWith('.bpmn20.xml'))!
        pack.warnings.push(...endWarnings(flowGraph(parseXml(bpmn.content))).map((m) => `Quy trình ${p.key}: ${m}`))
        processes.push({ key: p.key, name: r.body!.name as string, status: r.body!.replaces ? 'update' : 'new' })
      } else {
        // A group of a unit this same pack creates does not exist yet: the real upload checks it again at the end.
        const said: string[] = r.body?.problems as string[] ?? [r.body?.message as string ?? `lỗi ${r.status}`]
        const real = said.filter((m) => !m.startsWith('Nhóm duyệt chưa có'))
        pack.problems.push(...real.map((m) => `Quy trình ${p.key}: ${m}`))
        pack.warnings.push(...said.filter((m) => !real.includes(m)).map((m) => `Quy trình ${p.key}: ${m}`))
        processes.push({ key: p.key, name: p.key, status: 'new' })
      }
    }
    return processes
  }

  // Reads and reports; writes nothing.
  app.post('/api/admin/goi/xem-truoc', BODY, async (req): Promise<GoiPreviewResponse> => {
    const pack = await readPack(readBody(req))
    await checkPlugins(pack)
    const svc = await bffToken()
    const [{ orgName }, unitsNow, staffNow, rolesNow] = await Promise.all([loadConfig(gw, svc, req.log as unknown as Parameters<typeof loadConfig>[2]), gw<Array<{ ma_dv: string; nhom_truong: string | null }>>(svc, '/data/ns_don_vi?select=ma_dv,nhom_truong'), gw<Array<{ ma_cb: string }>>(svc, '/data/ns_can_bo?select=ma_cb'), gw<Array<{ ma: string }>>(svc, '/data/vai_tro?select=ma')])
    const units = new Set(unitsNow.map((u) => u.ma_dv)), staff = new Set(staffNow.map((s) => s.ma_cb))
    const processes = await previewPackages(req, pack)
    return { ok: pack.problems.length === 0, problems: pack.problems, warnings: pack.warnings,
      org: pack.org && { orgName: pack.org.orgName, current: orgName },
      units: pack.units.map((u) => ({ ma: u.ma, ten: u.ten, truong: u.truong, status: units.has(u.ma) ? 'update' : 'new' })),
      people: pack.people.map((p) => ({ ma: p.ma, hoTen: p.hoTen, donVi: p.donVi, chucVu: p.chucVu, roles: p.roles, status: staff.has(p.ma) ? 'update' : 'new' })),
      budgets: pack.budgets.map((b) => ({ donVi: b.donVi, hanMuc: b.hanMuc, nguong: b.nguong })),
      sources: pack.sources.map((s) => ({ ten: s.ten, donVi: s.donVi, soDong: s.soDong })),
      processes, hasDescription: !!pack.description, roles: futureRoles(pack, { roles: rolesNow.map((r) => r.ma), units: unitsNow }) }
  })

  // The files are read again here: what the browser previewed earlier proves nothing.
  app.post('/api/admin/goi/cai', BODY, async (req): Promise<GoiInstallResponse> => {
    const pack = await readPack(readBody(req))
    await checkPlugins(pack)
    if (pack.problems.length) throw new HttpError(400, `Gói còn ${pack.problems.length} lỗi, hãy xem trước để sửa: ${pack.problems[0]}`)
    const svc = await bffToken()
    const nam = Number(new Intl.DateTimeFormat('en', { timeZone: TZ, year: 'numeric' }).format())
    const result = await installPack(pack, {
      call: asCaller(req),
      dichVu: app.dichVu,
      writeBudgets: (rows) => gw(svc, '/data/tc_dinh_muc', { method: 'POST', prefer: 'resolution=merge-duplicates,return=minimal',
        body: rows.map((b) => ({ don_vi: b.donVi, nam, han_muc: b.hanMuc, nguong_truong_phong: b.nguong })) }),
      log: req.log,
    })
    // The counts only: the answer holds first-time passwords.
    req.log.info({ by: req.user.username, ok: result.ok, units: pack.units.length, people: pack.people.length, created: result.accounts.length, processes: pack.packages.length }, 'pack installed')
    return result
  })

  // The same files answer from memory, so looking again costs nothing.
  const cache = new Map<string, GoiDeXuatResponse>()
  let inFlight = false
  const LIMIT = { max: 6, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (req: FastifyRequest) => req.user.username }
  app.post('/api/admin/goi/de-xuat', { ...BODY, config: { rateLimit: LIMIT } }, async (req, reply): Promise<GoiDeXuatResponse | void> => {
    const pack = await readPack(readBody(req))
    if (pack.problems.length) throw new HttpError(400, `Gói còn ${pack.problems.length} lỗi, hãy xem trước để sửa: ${pack.problems[0]}`)
    const defs = await gw<{ data: Array<{ name?: string }> }>(await bffToken(), '/workflow/repository/process-definitions?latest=true&size=100&sort=name')
    const deployed = defs.data.map((d) => d.name).filter(Boolean as unknown as (n: string | undefined) => n is string)
    const names = [...new Set([...deployed, ...(await previewPackages(req, pack)).map((p) => p.name)])]
    const hash = createHash('sha256').update(promptData(pack, names)).digest('hex')
    if (cache.has(hash)) return cache.get(hash)
    // One model on Ollama, shared with the screening worker.
    const gated = (provider || providerOf)() === 'ollama'
    if (gated && inFlight) return reply.code(429).send({ code: 'busy', message: BUSY_MESSAGE })
    if (gated) inFlight = true
    const t0 = Date.now()
    try {
      const answer = await suggestProcesses(chat, pack, names, { log: req.log })
      // Never the description or the answer: they may hold personal data.
      req.log.info({ by: req.user.username, ms: Date.now() - t0, proposed: answer.processes.length, notes: answer.notes.length, descriptionLength: pack.description.length }, 'pack suggestion')
      if (cache.size >= CACHE_SIZE) cache.delete(cache.keys().next().value!)
      cache.set(hash, answer)
      return answer
    } finally {
      if (gated) inFlight = false
    }
  })
}
