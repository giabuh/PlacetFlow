// SPDX-License-Identifier: Apache-2.0
// /api/admin/builder/catalog, plus the checks an upload and the canvas routes share (build, deploy with ownership, key status).
import { HttpError } from '../errors.ts'
import { NS, parseXml, serializeXml, byTag, all } from '../workflow/bpmn.ts'
import { normalizeSpec } from './spec-normalize.ts'
import { validateSpec } from './spec.ts'
import { build } from './build.ts'
import { deployPackage } from '../workflow/deploy.ts'
import { validatePackage, MAX_FILE, isNamespaceDecl } from '../workflow/validate.ts'
import { manages, ADMIN_ROLE } from '../workflow/ownership.ts'
import { loadCatalog } from './catalog.ts'
import { allowPackageLink } from '../registers/publish.ts'
import { definitionsInUse, managersFrom } from '../studio/generic-active.ts'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import type { AuthUser, GwOptions } from '../infra/platform.ts'
import type { PluginManifest } from '../plugins/types.ts'
import type { GwCall } from '../workflow/types.ts'
import type {
  BuildResult,
  DeployCheckedResult,
  KeyStatusResult,
  PackageFile,
  ProcessDefinitionSummary,
  ProcessSpec,
  SourceRegistry,
  SpecValidationError,
} from './types.ts'

type GwLike = (token: string, path: string, opts?: GwOptions) => Promise<unknown>
type RouteLog = {
  info: (obj: Record<string, unknown>, msg?: string) => void
  warn: (obj: Record<string, unknown>, msg?: string) => void
}

const enc = encodeURIComponent
export const BODY_LIMIT = 512 * 1024
export const BUILDER_BUG = 'Không tạo được quy trình từ bản thiết kế này. Hãy báo quản trị hệ thống.'
export const HAS_ERRORS = 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại'
// Per person, after sign-in: counted per address, ten refused calls by anyone at an office would lock out its administrators.
export const TRY_LIMIT = { max: 10, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (req: FastifyRequest) => req.user.username }
const TOO_BIG: SpecValidationError[] = [{ step: 1, field: 'name', message: 'Quy trình quá lớn: tệp sinh ra vượt 256 KB. Hãy bớt mục hoặc bước duyệt.' }]

// A validator refusal after a passing schema is a bug of the builder, not the author's to fix: a short message for them,
// the detail in the log. The one exception is size, which the schema cannot see.
export function buildChecked(spec: ProcessSpec, sources: SourceRegistry): { built: BuildResult | null; errors: SpecValidationError[] } {
  let built: BuildResult
  try {
    built = build(spec, sources)
  } catch (e) {
    throw Object.assign(new HttpError(500, BUILDER_BUG), { detail: String((e as Error).message) })
  }
  if ([built.bpmn, ...Object.values(built.dmns)].some((x) => Buffer.byteLength(x) > MAX_FILE)) return { built: null, errors: TOO_BIG }
  try {
    validatePackage({ bpmn: built.bpmn, dmns: Object.values(built.dmns) }, sources)
  } catch (e) {
    throw Object.assign(new HttpError(500, BUILDER_BUG), { detail: String((e as Error).message) })
  }
  return { built, errors: [] }
}

const isBpmnEl = (node: Node | null | undefined, name: string): node is Element => (node as Element | null | undefined)?.namespaceURI === NS.bpmn && (node as Element).localName === name

// An upload may carry a spec, but only one the builder would turn into exactly this package (§6.7). Anything else
// deploys without it: the form must never open a spec that says something else than the BPMN runs. This is in the upload
// route and not in deployPackage, so bundled files and pinned XML are never compared.
export function checkUploadedSpec(files: PackageFile[], sources: SourceRegistry): { files: PackageFile[]; specStripped: string | null } {
  const none = { files, specStripped: null }
  const bpmn = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  if (bpmn.length !== 1) return none
  let doc: Document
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
  if (all(attributes).some((a: Attr) => !isNamespaceDecl(a)) || all(childNodes).some((c: ChildNode) => c.nodeType === 1)) return none
  const reason = embeddedSpecProblem(elements[0].textContent!, bpmn[0].xml, files, sources)
  if (!reason) return none
  holder.removeChild(elements[0])
  if (!holder.getElementsByTagName('*').length) holder.parentNode!.removeChild(holder)
  return { files: files.map((f) => (f === bpmn[0] ? { ...f, xml: serializeXml(doc) } : f)), specStripped: reason }
}

function embeddedSpecProblem(text: string, bpmnXml: string, files: PackageFile[], sources: SourceRegistry): string | null {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { return 'Bản thiết kế trong tệp không đọc được' }
  const spec = normalizeSpec(raw)
  const errors = validateSpec(spec, { sources })
  if (errors.length) return `Bản thiết kế trong tệp không hợp lệ: ${errors[0].message}`
  let built: BuildResult
  try { built = build(spec, sources) } catch { return 'Bản thiết kế trong tệp không dựng được quy trình' }
  if (built.bpmn !== bpmnXml) return 'Tệp BPMN khác với quy trình dựng từ bản thiết kế'
  const uploaded = files.filter((f) => f.name.endsWith('.dmn')).map((f) => f.xml).sort()
  const expected = Object.values(built.dmns).sort()
  if (uploaded.length !== expected.length || uploaded.some((x, i) => x !== expected[i])) return 'Tệp DMN khác với quy tắc dựng từ bản thiết kế'
  return null
}

// The definition of a key in use: the newest one, or a released application's active one. Its managers decide who may read or change it.
export const latestOf = async (gw: GwLike, svc: string, key: string): Promise<ProcessDefinitionSummary | null> => (await definitionsInUse(gw as GwCall, svc,
  (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`) as { data?: ProcessDefinitionSummary[] }).data ?? []))[0] ?? null

// After the caller's own checks: ownership on the files that will deploy, then the version the author started from,
// then the deploy. Returns { conflict } without deploying; throws 403 when ownership refuses.
export async function deployChecked({ gw, svc, user, key, files, sources, plugins, current, baseVersion, ownershipRefusal, log, from = 'designer' }: {
  gw: GwLike
  svc: string
  user: Pick<AuthUser, 'username' | 'roles'> & { id?: string }
  key: string
  files: PackageFile[]
  sources: SourceRegistry
  plugins?: Map<string, PluginManifest>
  current: { version: number; [key: string]: unknown } | null
  baseVersion: number | null
  ownershipRefusal: (svc: string, user: Pick<AuthUser, 'username' | 'roles'>, files: Array<{ name: string; content: string }>) => Promise<string | null>
  log: RouteLog
  from?: string
}): Promise<DeployCheckedResult> {
  const refusal = await ownershipRefusal(svc, user, files.map((f) => ({ name: f.name, content: f.xml })))
  if (refusal) throw new HttpError(403, refusal)
  // Not atomic with the deploy: two deploys in the same moment are accepted as rare, and the later one is still a
  // complete, valid version.
  if (current ? current.version !== baseVersion : baseVersion !== null) {
    // A base version the platform never had is not "older": it comes from a broken or edited client.
    const unknown = current && baseVersion !== null && (baseVersion < 1 || baseVersion > current.version)
    const message = !current ? 'Quy trình đã bị xóa khỏi hệ thống'
      : unknown ? `Không có phiên bản ${baseVersion} của quy trình này; phiên bản mới nhất là ${current.version}`
        : `Quy trình đã có phiên bản ${current.version} mới hơn bản bạn đang sửa`
    return { conflict: { message, version: current?.version ?? null } }
  }
  // Before the version is live: a case may start on it at once, and only the owner of a linked register may open it.
  const bpmn = files.find((f) => f.name.endsWith('.bpmn20.xml'))?.xml
  if (bpmn) await allowPackageLink(gw, svc, user, bpmn)
  await deployPackage(gw, svc, files, sources, plugins)
  // The version is live: a failed read of its number must not tell the author the deploy failed.
  const latest = await latestOf(gw, svc, key).catch((err: unknown) => { log.warn({ err, detail: (err as { detail?: unknown }).detail, key }, 'deployed version unavailable'); return null })
  log.info({ key, by: user.username, version: latest?.version, from }, 'process deployed')
  return { key, version: latest?.version ?? null }
}

export const requireAdmin = (user: Pick<AuthUser, 'roles'>): void => { if (!user.roles.includes(ADMIN_ROLE)) throw new HttpError(403, 'Chỉ quản trị quy trình được dùng chức năng này') }

export async function keyStatus({ gw, definitionXml, managersOf }: {
  gw: GwLike
  definitionXml: (svc: string, id: string) => Promise<string>
  managersOf: (xml: string) => string[]
}, svc: string, roles: string[], key: string): Promise<KeyStatusResult> {
  const current = key ? await latestOf(gw, svc, key) : null
  if (!current) return { status: 'new', current: null }
  return { status: manages(roles, managersOf(await definitionXml(svc, managersFrom(current)))) ? 'yours' : 'other', current }
}

export function builderRoutes(app: FastifyInstance, { gw, bffToken }: Pick<Ctx, 'gw' | 'bffToken'>): void {
  app.get('/api/admin/builder/catalog', async (req) => {
    requireAdmin(req.user)
    return loadCatalog(gw, await bffToken())
  })
}
