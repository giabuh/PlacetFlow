// SPDX-License-Identifier: Apache-2.0
// Spec 5 (C3): lessons from sent-back requests. The graph is read as the service (a process administrator's own scopes do
// not cover requests), so every route checks who may see what before it answers; nothing here writes the process.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { Ctx } from '../index.ts'
import type { AuthUser } from '../infra/platform.ts'
import { HttpError } from '../errors.ts'
import { orDown } from './gateway-errors.ts'
import { latestOf, requireAdmin } from '../builder/routes.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { manages } from '../workflow/ownership.ts'
import { processName } from '../workflow/forms.ts'
import { definitionConfig } from '../workflow/bpmn.ts'
import { latestDefinitions, managedKeys } from './hop-den-routes.ts'
import { managersOf } from '../workflow/definitions.ts'
import { managersFrom } from '../studio/generic-active.ts'
import { expenseConfig } from './expense.ts'
import { addDays, vnToday } from './dates.ts'
import { lessonsOf, warningsOf, dmnText, ruleInDmn, hasVariant, requestsOf, writeKhoa, KHOA_MAX } from './bai-hoc.ts'
import { KEY } from './concepts.ts'
import { varsOf } from '../requests/instances.ts'
import type { FlowableHistoricInstance } from '../requests/types.ts'
import { endWord } from '../workflow/progress.ts'
import type {
  BaiHocCanhBaoResponse,
  BaiHocDeXuatResponse,
  BaiHocHoSoResponse,
  BaiHocListResponse,
  BaiHocMutationResponse,
  Lesson,
  LessonFields,
  LessonSourceRow,
  LessonStateRow,
  ProcessDefinitionSummary,
} from './types.ts'

const enc = encodeURIComponent
const BAD = 'Thiếu hoặc sai thông tin'
const NO_LESSON = 'Không tìm thấy lý do này'
const NO_RULE = 'Bản đang dùng chưa có quy tắc này'
const DOWN = 'Chưa đọc được lý do hay bị trả lại, hãy thử lại sau'
const HO_SO_MAX = 50
const isText = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max

type StartFormProp = {
  id: string
  name?: string
  type: string
  required?: boolean
  writable?: boolean
  enumValues?: Array<{ id: string; name?: string }>
}

export function baiHocRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, definitionXml, startForm, startableDefinition, requireLatest, analyzable, w, deXuatBaiHoc, shown } = ctx

// The processes whose lessons the user reads (Vướng mắc): the ones a process administrator manages, which they may also
// act on (`quanTri`), and the ones whose fixed review group the user holds, read only.
async function readable(svc: string, user: AuthUser): Promise<{ defs: ProcessDefinitionSummary[]; acts: Set<string> }> {
  const defs = await latestDefinitions(gw, svc)
  const admin = user.roles.includes('quan-tri-quy-trinh')
  const [managed, reviewed] = await Promise.all([admin ? managedKeys(defs, definitionXml, svc, user) : [], analyzable(svc, user) as Promise<Array<{ key: string }>>])
  if (!admin && !reviewed.length) requireAdmin(user)
  const acts = new Set(managed)
  const reads = new Set([...managed, ...reviewed.map((p) => p.key)])
  return { defs: defs.filter((d) => reads.has(d.key)), acts }
}

// The category and amount form fields (both must be required fields of the start form: a rule may not read an optional
// one), and the labels of the category's values.
async function fieldsOf(svc: string, def: ProcessDefinitionSummary): Promise<{
  config: Record<string, unknown> & { screeningRule?: string }
  fields: LessonFields | null
  categoryLabels: Record<string, string>
}> {
  const config = await definitionConfig(gw, svc, def.id) as Record<string, unknown> & { screeningRule?: string }
  const cfg = expenseConfig(config)
  const props = await startForm(svc, def.id) as StartFormProp[]
  const required = (id: string): boolean => props.some((p) => p.id === id && p.required)
  const fields = cfg?.category && required(cfg.category) && required(cfg.amount) ? { category: cfg.category, amount: cfg.amount } : null
  const prop = fields && props.find((p) => p.id === fields.category)
  const categoryLabels = Object.fromEntries((prop?.enumValues ?? []).map((v) => [v.id, v.name ?? v.id]))
  return { config, fields, categoryLabels }
}

// Everything one call needs, read once; `build` groups it (again, after a write) into lessons.
async function read(svc: string, def: ProcessDefinitionSummary): Promise<{
  config: Record<string, unknown> & { screeningRule?: string }
  fields: LessonFields | null
  items: Lesson[]
  build: (list?: LessonStateRow[]) => Lesson[]
  states: LessonStateRow[]
}> {
  const { config, fields, categoryLabels } = await fieldsOf(svc, def)
  const [rows, states] = await Promise.all([
    gw(svc, '/data/rpc/ekg_bai_hoc_nguon', { method: 'POST', body: { p: { quy_trinh: def.key, tu: addDays(vnToday(), -365) } } }) as Promise<LessonSourceRow[] | null>,
    gw(svc, `/data/bai_hoc?quy_trinh=eq.${enc(def.key)}`) as Promise<LessonStateRow[]>,
  ])
  const build = (list = states): Lesson[] => lessonsOf(rows ?? [], { states: list, categoryLabels, fields })
  return { config, fields, items: build(), build, states }
}

const save = (svc: string, p: Record<string, unknown>): Promise<LessonStateRow> => gw(svc, '/data/rpc/bai_hoc_luu', { method: 'POST', body: { p } }) as Promise<LessonStateRow>

async function managedDefinition(svc: string, req: FastifyRequest, key: unknown): Promise<ProcessDefinitionSummary> {
  if (!isText(key, 200)) throw new HttpError(400, BAD)
  const def = isSystemProcess(key) ? null : await latestOf(gw, svc, key)
  if (!def || !manages(req.user.roles, managersOf(await definitionXml(svc, managersFrom(def))))) throw new HttpError(404, `Không tìm thấy ${await w('quyTrinh')} này`)
  return def
}

app.get('/api/bai-hoc', async (req: FastifyRequest): Promise<BaiHocListResponse> => {
  const asked = (req.query as { quyTrinh?: unknown } | undefined)?.quyTrinh
  if (asked !== undefined && !isText(asked, 200)) throw new HttpError(400, BAD)
  return orDown(DOWN, async () => {
    const svc = await bffToken()
    const { defs, acts } = await readable(svc, req.user)
    const processes = defs.map((d) => ({ key: d.key, name: processName(d) as string | null }))
    let def = asked === undefined ? defs[0] : defs.find((d) => d.key === asked)
    if (!def && asked !== undefined) throw new HttpError(404, `Không tìm thấy ${await w('quyTrinh')} này`)
    if (!def) return { processes, quyTrinh: null, quanTri: false, fields: null, reasonsTable: false, items: [] }
    let found = await read(svc, def)
    // Nobody chose: a process made yesterday has nothing to show, the next one may.
    if (asked === undefined && !found.items.length) {
      for (const d of defs.slice(1)) {
        const other = await read(svc, d)
        if (other.items.length) { def = d; found = other; break }
      }
    }
    const { config, fields, items } = found
    return { processes, quyTrinh: def.key, quanTri: acts.has(def.key), fields, reasonsTable: Boolean(config.screeningRule), items }
  })
})

// The cases behind a reason. Whoever reads the reason gets the ones that are theirs to open (caseLinks) and how many there are in all.
app.get('/api/bai-hoc/ho-so', async (req: FastifyRequest): Promise<BaiHocHoSoResponse> => {
  const { quyTrinh, ma } = req.query as { quyTrinh?: unknown; ma?: unknown } ?? {}
  if (!isText(quyTrinh, 200) || !isText(ma, KHOA_MAX)) throw new HttpError(400, BAD)
  return orDown(DOWN, async () => {
    const svc = await bffToken()
    const { defs, acts } = await readable(svc, req.user)
    const def = defs.find((d) => d.key === quyTrinh)
    if (!def) throw new HttpError(404, `Không tìm thấy ${await w('quyTrinh')} này`)
    const lesson = (await read(svc, def)).items.find((l) => hasVariant(l, ma))
    if (!lesson) throw new HttpError(404, NO_LESSON)
    const prefix = KEY.request('')
    const ids = requestsOf(lesson).filter((k) => k.startsWith(prefix)).slice(0, HO_SO_MAX).map((k) => k.slice(prefix.length))
    const { cases } = await app.caseLinks(req.user, ids)
    const wanted = ids.filter((id) => cases.has(id))
    if (!wanted.length) return { total: lesson.requests, rows: [] }
    const { data } = await gw(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processInstanceIds: wanted, includeProcessVariables: true, size: wanted.length } }) as { data: FlowableHistoricInstance[] }
    const byId = new Map(data.map((h) => [h.id, h]))
    const rows = await Promise.all(wanted.flatMap((id) => byId.get(id) ?? []).map(async (h) => {
      const vars = varsOf(h.variables)
      const title = acts.has(def.key) ? vars.title : (await shown.forPerson(h.processDefinitionId, { username: req.user.username, roles: req.user.roles, vars })).title(vars.title, h.id!)
      return { id: h.id!, title: (title as string | null) ?? null, at: h.startTime ?? null, state: h.endTime ? endWord(h.endActivityId, vars, h.deleteReason) : 'Đang xử lý', href: cases.get(h.id!)! }
    }))
    return { total: lesson.requests, rows }
  })
})

app.post('/api/bai-hoc/an', async (req: FastifyRequest): Promise<BaiHocMutationResponse> => {
  requireAdmin(req.user)
  const { quyTrinh, ma, an } = req.body as { quyTrinh?: unknown; ma?: unknown; an?: unknown } ?? {}
  if (!isText(quyTrinh, 200) || !isText(ma, KHOA_MAX) || typeof an !== 'boolean') throw new HttpError(400, BAD)
  return orDown(DOWN, async () => {
    const svc = await bffToken()
    const def = await managedDefinition(svc, req, quyTrinh)
    const now = await read(svc, def)
    const lesson = now.items.find((l) => hasVariant(l, ma))
    if (!lesson) throw new HttpError(404, NO_LESSON)
    const row = await save(svc, { quy_trinh: def.key, khoa: writeKhoa(lesson), nguoi: req.user.username, an })
    return { item: now.build([...now.states.filter((s) => s.khoa !== row.khoa), row]).find((l) => hasVariant(l, ma)) }
  })
})

app.post('/api/bai-hoc/luat', async (req: FastifyRequest): Promise<BaiHocMutationResponse> => {
  requireAdmin(req.user)
  const { quyTrinh, ma, version, category, min } = req.body as { quyTrinh?: unknown; ma?: unknown; version?: unknown; category?: unknown; min?: unknown } ?? {}
  const text = typeof (req.body as { text?: unknown } | undefined)?.text === 'string' ? dmnText((req.body as { text: string }).text) : ''
  if (!isText(quyTrinh, 200) || !isText(ma, KHOA_MAX) || !Number.isInteger(version) || !text || !isText(category, 200)
    || !Number.isSafeInteger(min) || (min as number) <= 0) throw new HttpError(400, BAD)
  return orDown(DOWN, async () => {
    const svc = await bffToken()
    const def = await managedDefinition(svc, req, quyTrinh)
    const now = await read(svc, def)
    const lesson = now.items.find((l) => hasVariant(l, ma))
    if (!lesson) throw new HttpError(404, NO_LESSON)
    if (def.version !== version) throw new HttpError(409, NO_RULE)
    const { config, fields } = now
    if (!fields || !config.screeningRule) throw new HttpError(409, NO_RULE)
    // The decision is read from the DMN repository (latest deployment of the key), as the canvas does.
    const found = (await gw(svc, `/workflow-dmn/dmn-repository/decisions?key=${enc(config.screeningRule)}&latest=true`) as { data?: Array<{ deploymentId: string; resourceName: string }> }).data?.[0]
    const xml = found && await gw(svc, `/workflow-dmn/dmn-repository/deployments/${enc(found.deploymentId)}/resourcedata/${enc(found.resourceName)}`, { raw: true })
    if (!xml || !ruleInDmn(xml, { categoryField: fields.category, category, amountField: fields.amount, min, text, decision: config.screeningRule } as Parameters<typeof ruleInDmn>[1])) throw new HttpError(409, NO_RULE)
    const row = await save(svc, { quy_trinh: def.key, khoa: writeKhoa(lesson), nguoi: req.user.username,
      luat: { text, category, min, field_category: fields.category, field_amount: fields.amount }, phien_ban: version })
    return { item: now.build([...now.states.filter((s) => s.khoa !== row.khoa), row]).find((l) => hasVariant(l, ma)) }
  })
})

// The process that learns (spec AI làm giúp, K5): one change of the start form for a lesson, proposed, never written. The
// process administrator opens it on the canvas (web) and deploys there, through the same check as any drawing.
app.post('/api/bai-hoc/de-xuat', async (req: FastifyRequest): Promise<BaiHocDeXuatResponse> => {
  requireAdmin(req.user)
  const { quyTrinh, ma } = req.body as { quyTrinh?: unknown; ma?: unknown } ?? {}
  if (!isText(quyTrinh, 200) || !isText(ma, KHOA_MAX)) throw new HttpError(400, BAD)
  return orDown(DOWN, async () => {
    const svc = await bffToken()
    const def = await managedDefinition(svc, req, quyTrinh)
    const [now, props] = await Promise.all([read(svc, def), startForm(svc, def.id) as Promise<StartFormProp[]>])
    const lesson = now.items.find((l) => hasVariant(l, ma))
    if (!lesson) throw new HttpError(404, NO_LESSON)
    const fields = props.filter((p) => p.writable !== false).map(({ id, name, type, required }) => ({ id, name: name ?? id, type, required: !!required }))
    return { deXuat: await deXuatBaiHoc.deXuat({ processName: processName(def), lesson, fields }), version: def.version }
  })
})

// For a requester: lesson text, count and category ids only.
// shortcut: clusters every reason of the process on each call (about 1 s for 5000 mostly distinct requests, on the event
// loop); cache the lessons per process and graph version when forms get busy.
app.get('/api/bai-hoc/canh-bao', async (req: FastifyRequest): Promise<BaiHocCanhBaoResponse> => {
  const { processId } = req.query as { processId?: unknown } ?? {}
  if (!isText(processId, 200)) throw new HttpError(400, BAD)
  // Outside orDown(), like the requests routes: an unknown definition id is the platform's 404, not "try later".
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId) as ProcessDefinitionSummary
  await requireLatest(svc, def)
  return orDown(DOWN, async () => {
    const { fields, items } = await read(svc, def)
    return { fields, items: warningsOf(items) }
  })
})
}
