// SPDX-License-Identifier: Apache-2.0
import { workspaceOf } from '../studio/workspace.ts'
// Requests and tasks: the catalog, AI drafting and the pre-send check, sending, tracking, the inbox, deciding, attachments.
import { randomUUID } from 'node:crypto'
import type { FastifyBaseLogger, FastifyInstance, FastifyRequest } from 'fastify'
import { fieldAccess, taskFieldsOf } from '../workflow/task-fields.ts'
import { HttpError } from '../errors.ts'
import type { Ctx } from '../index.ts'
import type { AuthUser, IdpResponse } from '../infra/platform.ts'
import { releasedPage } from '../studio/enrollment/page.ts'
import { requireActive, startableNow, stopped } from '../studio/generic-active.ts'
import { isCheck } from '../studio/enrollment/parallel.ts'
import { newestDefinitions } from '../workflow/newest.ts'
import { isStudioKey, isSystemProcess, keyOf } from '../workflow/system.ts'
import { toVariables, describe, leftEmpty, processName } from '../workflow/forms.ts'
import { intakeOrThrow } from '../workflow/intake.ts'
import { parseMeanings } from '../workflow/meanings.ts'
import { hangChoOf, congKhaiOf, personalOf, UU_TIEN_THUONG, HANG_CHO } from '../workflow/cong-khai.ts'
import { definitionConfig, screeningConfig, parseXml, byTag, NS, dataObjects, processMeta, fieldHints, parseWrites, deviceFieldsOf, formRights, parseLookups } from '../workflow/bpmn.ts'
import { answerSteps, endWord, flowGraph, passedOver, planSteps, progressOf, outcomeOf, withAnswers } from '../workflow/progress.ts'
import { readAttachment, KEY } from '../infra/pdftext.ts'
import { screenUpload } from '../infra/scan.ts'
import { checkKind } from '../infra/file-kind.ts'
import { verdictBy, verdictFrom } from './verdict.ts'
import { linkedData, ruleOf, staffData } from '../sources/linked.ts'
import { runLookups, loadSources } from '../sources/lookup.ts'
import { findSuppliers, lookupsOf, looksUp, registrations, supplierByNumber, supplierFields, supplierNames, withSuppliers, type Registration } from '../sources/suppliers.ts'
import { dmnXml } from '../ekg/dmn-cache.ts'
import type { LinkedBlock, RuleResult, SourceRegistry } from '../sources/types.ts'
import { executeDecision, reasonFields } from '../workflow/rules.ts'
import { templateLabel } from '../workflow/templates.ts'
import { trailLine } from '../insights/overview.ts'
import { OVERDUE_HOURS } from '../insights/operations.ts'
import { loadConfig } from '../org/config.ts'
import { t, T } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import type { DescribedField } from '../workflow/types.ts'
import { requestHistory } from './history.ts'
import { resendForm, submittedFields } from './submitted.ts'
import { caseAddress } from '../workspaces/access.ts'
import { readDefinition } from '../workspaces/definition.ts'
import { startOnce } from './once.ts'
import { COMPLETER_VAR, isClosed } from './access.ts'
import { whatBecame } from './sent.ts'
import { canStart } from './catalog.ts'
import { validateDraft, requestGuidance, parseRevisions } from './assistance.ts'
import { recordedName, staffNames } from './people.ts'
import { remindersOf } from './reminders.ts'
import { hasApprover, instanceProcess, shownChanges, isReview, parseTrail, escalationOf, varsOf } from './instances.ts'
import { LEVEL_LABEL } from '../ekg/format.ts'
import { T as THRESHOLDS } from '../ekg/thresholds.ts'
import { expenseConfig } from '../ekg/expense.ts'
import { checkDeviceFiles, headFrom } from './device.ts'
import { ownedBy, ownFile } from '../infra/platform.ts'
import { papersOf, paperEvents, paperNews, paperNote, type Paper } from '../documents/papers.ts'
import { levelUpOf, levelUps, whoDecides } from './level-up.ts'
import { readHolders, stepIn, willAsk, type OwnHead } from './holders.ts'
import { reasonWithLimit, whenAsked } from './levels.ts'
import { sendStored } from '../infra/stored-file.ts'
import { startLinked } from '../registers/cases.ts'
import { sealsOf } from '../ekg/hop-den-routes.ts'
import { phieuEvents } from '../ekg/phieu.ts'
import type {
  BatchSkippedItem,
  BatchUnconfirmedItem,
  CreateRequestResponse,
  SentResponse,
  SuppliersResponse,
  FlowableHistoricInstance,
  FlowableHistoricVarItem,
  FlowableProcessDefinition,
  FlowableProcessInstance,
  FlowableTask,
  FlowableVariable,
  FormProperty,
  HandledResponse,
  IdentityLink,
  PasskeyStatusResponse,
  PreflightResponse,
  ProcessCatalogField,
  ProcessCatalogItem,
  ProcessCatalogResponse,
  RequestListItem,
  RequestRow,
  RequestsResponse,
  RequestTimelineResponse,
  ScreeningAiResult,
  TaskBatchResponse,
  TaskCompleteResponse,
  TaskDetailResponse,
  TaskStaffStep,
  TasksResponse,
  TaskWriteSummary,
  TimelineEvent,
  TimelineSeal,
  TroLyMark,
  TroLyViec,
  UploadFileResponse,
} from './types.ts'

// The hint the process gives under a field (goiYMuc), for whoever fills it in.
const withHints = (fields: FormProperty[], hints: Map<string, string>): ProcessCatalogField[] =>
  fields.map((f) => (hints.has(f.id) ? { ...f, hint: hints.get(f.id) } : f))

// A case of an application is called what the application calls it, in every sentence about it.
const caseTerms = (terms: Terms, doc: Document): Terms => {
  const subject = workspaceOf(dataObjects(doc))?.subject
  return subject ? { ...terms, hoSo: subject, deNghi: subject } : terms
}

const enc = encodeURIComponent
// How long the open step has waited; a task without a readable createTime has no waiting line.
const waiting = (task: FlowableTask | null): { waitingSince: string | null; overdue: boolean } => {
  const since = Date.parse(task?.createTime ?? '')
  return Number.isFinite(since) ? { waitingSince: new Date(since).toISOString(), overdue: Date.now() - since >= OVERDUE_HOURS * 3600_000 } : { waitingSince: null, overdue: false }
}
// What a case asks for, when its process says which field is the amount.
const amountOf = (v: Record<string, unknown>): number | null => { const n = Number(v[expenseConfig(v)?.amount ?? '']); return n > 0 ? n : null }
// The case was approved, but what its sender reads first is that the paper no longer counts.
const REVOKED = 'Đã thu hồi'

export function requestRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, putFile, getFile, aiLimit, words, w, W, draftForm, suggestClarification,
  webSuggestClarification = suggestClarification, internalWebSurfaceToken, reviewContent,
  deviceInfoOf, startForm, taskForm, readTaskForm, untouched, withdraw, rawXml, definitionXml, labelledSources, allowedTask, startableDefinition, requireLatest, completeTask, ownCaseError, checkAttachment, passkeyTask, taskHasFile, idp, ekg, ekgSync, lienThong, live, shown, selfApproval } = ctx

// Without the registrations a form asks for the tax code itself, as before: they must not take the form away.
const suppliersKnown = (svc: string, log: FastifyBaseLogger): Promise<Registration[]> =>
  registrations(gw, svc).catch((err) => { log.warn({ err }, 'supplier lists unreadable'); return [] })

// The names of the groups. Without them a step is called by its own name.
const groupNames = (svc: string, log: FastifyBaseLogger): Promise<Map<string, string | null>> =>
  gw<{ ma: string; ten: string | null }[]>(svc, '/data/vai_tro?select=ma,ten').then((rows) => new Map(rows.map((r) => [r.ma, r.ten])))
    .catch((err) => { log.warn({ err }, 'names of the groups unavailable'); return new Map() })
// The head of the sender's own unit, by title. A sender who is that head, and the only one, reads who decides instead (D55).
function ownHeadOf(svc: string, user: AuthUser, log: FastifyBaseLogger): OwnHead {
  const read = new Map<string, ReturnType<OwnHead>>()
  const find = async ({ view, column }: Parameters<OwnHead>[0], field: string): ReturnType<OwnHead> => {
    const above = await gw<Record<string, unknown>[]>(svc, `/data/${view}?${column}=eq.${enc(user.username)}&select=${field}&limit=1`).then((rows) => {
      const groups = String(rows?.[0]?.[field] ?? '').split(',').filter(Boolean)
      return groups.some((g) => user.roles.includes(g)) ? selfApproval.above(svc, groups, user.username) : null
    }).catch((err) => { log.warn({ err }, 'not known whether the sender is the head of their unit'); return null })
    return above ? { who: above, when: 'thay bạn' } : { who: `Trưởng ${await w('donVi')} của bạn` }
  }
  return (lookup, field) => { const key = `${lookup.view} ${lookup.column} ${field}`; return read.get(key) ?? read.set(key, find(lookup, field)).get(key)! }
}
const namedBy = (names: Map<string, string>) => (f: DescribedField): DescribedField => { const named = names.get(f.id); return named ? { ...f, named } : f }

// The catalog: what each startable process is, who may send it, its review steps from the start and what it issues.
// managers (quanLyNhom) stays on the server: it only decides who administers the process.
// The processes a person may start, as the catalog lists them. The assistant picks among the same (server/tro-ly/de-nghi.ts).
async function processCatalog(user: AuthUser, log: FastifyBaseLogger): Promise<ProcessCatalogResponse> {
  const svc = await bffToken()
  const defs = await newestDefinitions(gw, svc)
  let vendors: Promise<Registration[]> | undefined
  const vendorsOf = () => (vendors ??= suppliersKnown(svc, log))
  let groups: ReturnType<typeof groupNames> | undefined
  const groupsOf = () => (groups ??= groupNames(svc, log)), ownHead = ownHeadOf(svc, user, log)
  // shortcut: a few calls per definition; fine for a handful of processes.
  const rows = await Promise.all((await startableNow(gw, svc, defs, log)).filter((d) => !isSystemProcess(d.key)).map(async (d) => {
    // Gateway calls fail the request (an outage must not look like an empty catalog); only a definition that cannot be
    // read or derived is skipped.
    const links = await gw<IdentityLink[]>(svc, `/workflow/repository/process-definitions/${enc(d.id)}/identitylinks`)
    if (!canStart(links, user.roles)) return null
    // A definition the form reader cannot read (503, device fields fail closed) is skipped; a gateway outage is not.
    let fields: FormProperty[], xml: string
    try {
      ;[fields, xml] = await Promise.all([startForm(svc, d.id), rawXml(svc, d.id)])
    } catch (err) {
      if ((err as { status?: number } | null)?.status !== 503) throw err
      log.warn({ err, definition: d.id }, 'process skipped in the catalog')
      return null
    }
    try {
      const doc = parseXml(xml)
      const objects = dataObjects(doc)
      const { description, department } = processMeta(objects)
      const starters = links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group!)
      const steps = planSteps(flowGraph(doc)).filter((s) => s.state !== 'current')
      const roles = steps.some((s) => !s.issue) ? await groupsOf() : new Map()
      const workspace = workspaceOf(objects)
      return { ...(workspace && { workspace }), id: d.id, key: d.key, name: processName(d), fields: withHints(looksUp(objects, fields) ? withSuppliers(fields, objects, await vendorsOf()) : fields, fieldHints(objects)), description, department, starters, steps: await Promise.all(steps.map(async ({ id, name, state, issue }) => {
        const { who, review } = issue ? {} : await willAsk(doc, id, lookupsOf(objects), roles, ownHead)
        // The rule of the process, the same for every request: whether this one is above what is left is never tried out before sending (D72).
        const when = state === 'maybe' ? whenAsked(doc, id, {}) : undefined
        return { id, name, state, ...(who && { who }), ...(when && { when }), ...(review !== undefined && { review }) }
      })), document: templateLabel(objects.documentTemplate), congKhai: congKhaiOf(objects)?.ma ?? null }
    } catch (err) {
      // One definition whose BPMN cannot be read must not empty the whole catalog.
      log.warn({ err, definition: d.id }, 'process skipped in the catalog')
      return null
    }
  }))
  return rows.filter(Boolean) as ProcessCatalogItem[]
}
app.processCatalog = processCatalog
app.get('/api/processes', async (req) => processCatalog(req.user, req.log))

// Suppliers for a field of a start form, by name or number: at most eight, and no other column of the list (spec D61). Whatever is not
// such a field of a process the asker may start answers 404, so nobody searches people or accounts through it. Asked while typing.
const SUPPLIERS = { config: { rateLimit: { max: 60, timeWindow: '1 minute', hook: 'preHandler' as const, keyGenerator: (req: FastifyRequest) => req.user?.username ?? req.ip } } }
app.get('/api/requests/suppliers', SUPPLIERS, async (req): Promise<SuppliersResponse> => {
  const { processId, field, q } = req.query as { processId?: unknown; field?: unknown; q?: unknown }
  const absent = new HttpError(404, 'Không tìm thấy danh sách nhà cung cấp cho mục này')
  if (typeof processId !== 'string' || !processId || typeof field !== 'string' || typeof q !== 'string' || q.length > 200) throw absent
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId).catch((e: { status?: number }) => { throw e.status === 403 || e.status === 404 ? absent : e })
  const objects = await definitionConfig(gw, svc, def.id), fields = await startForm(svc, def.id)
  const source = looksUp(objects, fields) ? supplierFields(objects, fields, await registrations(gw, svc)).get(field) : undefined
  if (!source) throw absent
  return findSuppliers(gw, svc, source, q)
})

app.post('/api/agent/draft', aiLimit, async (req) => {
  const { processId, text } = req.body as { processId?: unknown; text?: unknown } ?? {}
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw new HttpError(400, 'Hãy mô tả yêu cầu (tối đa 2000 ký tự)')
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId)
  if (Object.keys(personalOf(await definitionConfig(gw, svc, def.id))).length) throw new HttpError(409, 'Quy trình này có dữ liệu cá nhân: hãy tự điền biểu mẫu')
  return draftForm(processName(def)!, await startForm(svc, def.id) as Parameters<typeof draftForm>[1], text, { log: req.log })
})

app.post('/api/agent/preflight', aiLimit, async (req): Promise<PreflightResponse> => {
  // rulesOnly: the check that is part of sending. It waits for no model, whose opinion is not for the sender.
  const { processId, values, rulesOnly } = req.body as { processId?: unknown; values?: unknown; rulesOnly?: unknown } ?? {}
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId)
  await requireLatest(svc, def)
  const props = await startForm(svc, def.id)
  const draft = validateDraft(props, values)
  const config = await definitionConfig(gw, svc, def.id)
  // Personal values are replaced here, before the rule table or the AI sees anything: from now on only taken.values exists.
  const taken = intakeOrThrow(config, def.key, draft.values)
  const formVars = [...toVariables(props.filter((p) => p.writable).map((p) => ({ ...p, required: false })), taken.values), ...taken.extra,
    { name: 'initiator', type: 'string' as const, value: req.user.username }]
  const nextSteps = draft.missing.map((p) => `Hãy bổ sung ${p.name!.toLowerCase()}.`)
  const dead = draft.missing.length ? null : await selfApproval.deadEnd(svc, def.id, req.user.username, formVars, config)
  const blocked = dead ? { blocked: nobodyElse(dead) } : {}
  if (dead) nextSteps.push(nobodyElse(dead))
  const screening = screeningConfig(config)
  // The DMN may read any required field: run it only on a complete draft (a missing variable breaks the table).
  if ((!config.screeningRule && !screening) || draft.missing.length) {
    const review = config.screeningRule || screening ? 'Điền đủ các mục bắt buộc để kiểm tra điều kiện.' : `Chưa có bước kiểm tra trước cho ${await w('quyTrinh')} này.`
    return { missing: draft.missing, rule: null, ai: null, verdict: 'khong-kha-dung', review, by: 'luat', nextSteps, ...blocked }
  }
  const vars = { ...config, ...Object.fromEntries(formVars.map((v) => [v.name, v.value])) }
  const sources = await loadSources(gw, svc)
  const looked = await runLookups(gw, svc, vars, sources)
  // Criteria alone turn the AI on (the worker reads them with no rule too), so a missing rule only skips the DMN.
  const decided = config.screeningRule ? await executeDecision(gw, svc, config.screeningRule, [...formVars, ...looked]) : []
  const reasons = decided.map((r) => r.reason as string).filter(Boolean)
  const rule = { ok: !reasons.length, reasons }
  const about = reasons.length ? await reasonsAbout(svc, config, props, reasons, req.log) : {}
  let ai: ScreeningAiResult | null | undefined
  if (screening && rulesOnly !== true) {
    const variables = { ...vars, ...Object.fromEntries(looked.map((v) => [v.name, v.value])) }
    try {
      ai = await reviewContent({ objects: config, vars: variables, formProps: props, sources }, { log: req.log, readAttachment: (key) => readAttachment(key, { getFile: ownFile(getFile, req.user.username) }) })
    } catch (e) {
      req.log.error({ err: e }, 'preflight AI unavailable')
      ai = null
    }
  } else if (config.aiNoteReview === 'true') {
    // The worker answers khong-kha-dung on this definition: saying hop-le here would promise what it will not give.
    ai = null
  }
  const ran = Boolean(config.screeningRule)
  const verdict = verdictFrom(rule, ai, ran)
  // The rule only knows that the supplier is missing. The process that adds one is named to whoever can open it here.
  const newSupplier = looked.some((v) => v.name === 'ncc_found' && v.value === false) && (await processCatalog(req.user, req.log)).find((p) => p.key === 'dang-ky-nha-cung-cap')
  if (newSupplier) nextSteps.push(`Bạn có thể gửi "${newSupplier.name}" trước, rồi quay lại ${await w('deNghi')} này.`)
  // A reason about a field says itself what to correct.
  if (reasons.some((r) => !about[r])) nextSteps.push(`Điều kiện trong ${await w('hoSo')} hiện chưa đạt. Hãy liên hệ ${await w('donVi')} xử lý để kiểm tra hoặc làm rõ.`)
  if (ai?.flag) nextSteps.push(`Hãy kiểm tra lại nội dung theo cảnh báo; ${await w('nguoiDuyet')} sẽ quyết định.`)
  if (ai === null && rule.ok) nextSteps.push(`Bạn có thể gửi ${await w('deNghi')} ngay.`)
  return { missing: draft.missing, rule: ran ? rule : null, ai, ...verdict, nextSteps, ...blocked, ...(Object.keys(about).length && { about }) }
})

async function reasonsAbout(svc: string, config: Record<string, string>, props: FormProperty[], reasons: string[], log: FastifyBaseLogger): Promise<Record<string, string>> {
  try {
    const xml = await dmnXml(gw as Parameters<typeof dmnXml>[0], svc, config.screeningRule!)
    const all = xml ? reasonFields(xml, parseLookups(config), props.filter((p) => p.writable).map((p) => p.id)) : {}
    return Object.fromEntries(reasons.filter((r) => all[r]).map((r) => [r, all[r]!]))
  } catch (err) { log.warn({ err }, 'reasons without their fields'); return {} }
}

const nobodyElse = ({ step, level }: { step: string; level: string }): string =>
  `Chưa gửi được: bước “${step}” chỉ có bạn duyệt được, mà không ai tự duyệt việc của mình. Hãy nhờ người quản trị hệ thống thêm một người vào ${level} rồi gửi lại.`

// Starts a request as `username`; the caller has already checked that this person may start this definition.
// Shared with the device page's breach rules (server/ot/su-co.ts), which start one for the device's requester.
// sent.requestId makes sending it again safe: the first case is the answer (once.ts; registers/cases.ts for one that keeps a register row).
async function startRequest(svc: string, username: string, processId: string, values: unknown, log: FastifyBaseLogger, sent: { requestId?: string; userId?: string; sameById?: boolean } = {}): Promise<CreateRequestResponse> {
  await requireActive(gw, svc, processId, W)
  // A public process is started through the ticket handler only (dich-vu/routes.ts): every case of it has a number.
  // Here, not in the POST route, because this function is shared (ot/su-co.ts starts requests through it).
  const config = await definitionConfig(gw, svc, processId)
  if (config.congKhai !== undefined) throw new HttpError(409, 'Quy trình này cấp số thứ tự: hãy mở trang dịch vụ để lấy số', { code: 'cong-khai' })
  const props = await startForm(svc, processId)
  const draft = validateDraft(props, values, false)
  checkAttachment(draft.values)
  await checkDeviceFiles(headFrom(getFile, (res) => ownedBy(res, username)), props, draft.values)
  // Personal values are replaced before anything is written (workflow/intake.ts); from here on only taken.values exists.
  const taken = intakeOrThrow(config, keyOf(processId) ?? processId, draft.values)
  const variables = [...toVariables(props, taken.values), ...taken.extra,
    ...(Object.keys(hangChoOf(config)).length ? [{ name: 'uuTien', type: 'long', value: UU_TIEN_THUONG }] : []),
    { name: 'initiator', type: 'string', value: username }]
  // Said before anything starts. A device opens its cases for a fixed person and has nobody to tell: those start, and wait for the next level.
  const dead = sent.sameById ? null : await selfApproval.deadEnd(svc, processId, username, variables, config)
  if (dead) throw new HttpError(409, nobodyElse(dead), { code: 'self-approval' })
  const start = (businessKey?: string) => gw<FlowableProcessInstance>(svc, '/workflow/runtime/process-instances', { method: 'POST', body: { processDefinitionId: processId, ...(businessKey && { businessKey }), variables } })
    // Stopped between the check above and now: the engine has the last word.
    .catch(async (e) => { throw /is suspended/i.test(String((e as { detail?: unknown }).detail ?? '')) ? await stopped(W) : e })
  // With what intake derived: a hashed number keeps only its last digits in taken.values, and a corrected one must not pass for the same.
  const stored = { ...taken.values, ...Object.fromEntries(taken.extra.map((v) => [v.name, v.value])) }
  const titled = variables.find((v) => v.name === 'title')?.value
  const link = workspaceOf(config)?.record
  const processKey = keyOf(processId) ?? (await gw<FlowableProcessDefinition>(svc, `/workflow/repository/process-definitions/${enc(processId)}`)).key
  let row: RequestRow
  if (link) {
    row = await startLinked({ gw, words, log }, svc, link, { username, userId: sent.userId ?? username, requestId: sent.requestId ?? randomUUID(), sameById: sent.sameById, definition: processId,
      processKey, values: stored, personal: Object.keys(personalOf(config)), title: titled }, start)
  } else {
    row = await startOnce({ gw, words, log }, svc, { username, processKey, title: titled, values: stored, requestId: sent.requestId, sameById: sent.sameById }, start)
  }
  // After the request is safely created: nothing here may undo it.
  const quyTrinh = row?.process_key ?? keyOf(processId)
  try { ekgSync?.touch() } catch (err) { log.error(err) }
  try { if (quyTrinh && !isSystemProcess(quyTrinh)) live?.publish({ loai: 'gui', quyTrinh }) } catch (err) { log.error(err) }
  return row
}
app.startRequest = startRequest

const isRequestId = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v)
app.post('/api/requests', async (req): Promise<CreateRequestResponse> => {
  const { processId, values, requestId } = req.body as { processId?: unknown; values?: unknown; requestId?: unknown } ?? {}
  // Optional: the same id sent again returns the case it started.
  if (requestId !== undefined && !isRequestId(requestId)) throw new HttpError(400, 'Mã lần gửi không hợp lệ')
  const svc = await bffToken()
  await requireLatest(svc, await startableDefinition(svc, req.user, processId))
  return startRequest(svc, req.user.username, String(processId), values, req.log, { requestId, userId: req.user.id })
})

app.post('/api/requests/sent', async (req): Promise<SentResponse> => {
  const { requestId } = req.body as { requestId?: unknown } ?? {}
  if (!isRequestId(requestId)) throw new HttpError(400, 'Mã lần gửi không hợp lệ')
  return whatBecame({ gw, words, log: req.log }, await bffToken(), req.user.username, requestId)
})

const REQUESTS_MAX = 500
app.get('/api/requests', async (req): Promise<RequestsResponse> => {
  // The newest first; whoever wants older ones asks for more of the same list.
  const limit = (req.query as { limit?: unknown }).limit ?? '50'
  if (typeof limit !== 'string' || !/^\d{1,3}$/.test(limit) || +limit < 1 || +limit > REQUESTS_MAX) throw new HttpError(400, 'Tham số limit không hợp lệ')
  const rows = await gw<RequestRow[]>(req.user.token, `/data/requests?order=created_at.desc&limit=${limit}`)
  const svc = await bffToken()
  const { terms } = await loadConfig(gw, svc, req.log)
  // The case's own words and whether its definition issues a document: read once per definition per call. An unreadable
  // definition keeps the organization's words and the old wording.
  const read = new Map<string, Promise<{ caseWords: Terms; issue: boolean; doc: Document | null }>>()
  const definitionOf = (definitionId: string) => {
    if (!read.has(definitionId)) read.set(definitionId, definitionXml(svc, definitionId)
      .then((doc) => ({ caseWords: caseTerms(terms, doc), issue: [...flowGraph(doc).nodes.values()].some((n) => n.issue), doc }))
      .catch((err) => { req.log.warn({ err, definition: definitionId }, 'definition unreadable for guidance'); return { caseWords: terms, issue: true, doc: null } }))
    return read.get(definitionId)!
  }
  const batch = await requestHistory(gw, svc, rows.map(r => r.process_instance_id))
  const single = async (pid: string) => {
    const [hist, vars] = await Promise.all([
      gw<FlowableHistoricInstance>(svc, `/workflow/history/historic-process-instances/${pid}`),
      gw<{ data: FlowableHistoricVarItem[] }>(svc, `/workflow/history/historic-variable-instances?processInstanceId=${pid}&size=1000`),
    ])
    return { ...hist, variables: vars.data.map(x => x.variable) }
  }
  const papers = await papersOf(gw, svc, rows.map((r) => r.process_instance_id)).catch((err) => { req.log.warn({ err }, 'papers unreadable for the request list'); return new Map<string, Paper[]>() })
  const found = (await Promise.all(rows.map(async (r) => {
    const pid = enc(r.process_instance_id)
    const paper = paperNews(papers.get(r.process_instance_id))
    const hist = batch?.get(r.process_instance_id) ?? await single(pid)
    let v = varsOf(hist.variables)
    // Rows from before only the BFF could write them may point at any process, so a row only counts for its initiator.
    if (v.initiator !== req.user.username) return null
    const { caseWords, issue, doc } = await definitionOf(hist.processDefinitionId)
    let status: string, currentTask: FlowableTask | null = null
    if (hist.endTime) status = paper?.revoked ? REVOKED : endWord(hist.endActivityId, v, hist.deleteReason)
    else {
      currentTask = (await gw<{ data: FlowableTask[] }>(svc, `/workflow/runtime/tasks?processInstanceId=${pid}`)).data[0] ?? null
      status = currentTask?.name ?? `${T(caseWords, 'hoSo')} đang được xử lý`
      if (currentTask && doc) v = await selfApproval.soon(svc, doc, currentTask, v, req.user)
    }
    return { r, paper, hist, v, caseWords, issue, doc, status, currentTask }
  }))).filter((x) => x !== null)
  const holderOf = await readHolders(gw, svc, found.flatMap((x) => x.currentTask ?? []), req.log)
  return found.map(({ r, paper, hist, v, caseWords, issue, doc, status, currentTask }): RequestListItem => ({ ...r, title: v.title as string ?? r.title, process: instanceProcess(hist), amount: amountOf(v), status, done: Boolean(hist.endTime), running: !hist.endTime && !currentTask, comment: v.comment,
    taskId: currentTask && currentTask.assignee === req.user.username ? currentTask.id : null, ...waiting(currentTask),
    escalation: escalationOf(v, currentTask),
    guidance: requestGuidance(hist, v, currentTask, caseWords, { hasIssue: issue, paper, holder: currentTask && doc && holderOf({ task: currentTask, vars: v, named: true, ...stepIn(doc, currentTask.taskDefinitionKey) }) }), revisions: parseRevisions(v.revisionHistory, caseWords),
  }))
})

// Where one request stands: its planned steps (done from the approval trail, the open task, what is still ahead)
// and what happened to it. Only its initiator may read it, as in /api/requests.
app.get('/api/requests/:pid/timeline', async (req): Promise<RequestTimelineResponse> => {
  const svc = await bffToken()
  const { terms } = await loadConfig(gw, svc, req.log)
  const pid = enc((req.params as { pid: string }).pid)
  const [hist, vars] = await Promise.all([
    // Flowable answers 404 for an id it does not know; the user reads that the request does not exist.
    gw<FlowableHistoricInstance>(svc, `/workflow/history/historic-process-instances/${pid}`).catch((e: { status?: number }) => { throw e.status === 404 ? new HttpError(404, `Không tìm thấy ${t(terms, 'hoSo')}`) : e }),
    gw<{ data: FlowableHistoricVarItem[] }>(svc, `/workflow/history/historic-variable-instances?processInstanceId=${pid}&size=1000`),
  ])
  const v = Object.fromEntries(vars.data.map((x) => [x.variable.name, x.variable.value]))
  if (v.initiator !== req.user.username) throw new HttpError(403, `Bạn không có quyền xem ${t(terms, 'hoSo')} này`)
  const done = Boolean(hist.endTime)
  const [task, doc, tickets] = await Promise.all([
    done ? null : gw<{ data: FlowableTask[] }>(svc, `/workflow/runtime/tasks?processInstanceId=${pid}`).then((r) => r.data[0] ?? null),
    definitionXml(svc, hist.processDefinitionId),
    // The request's own history still reads when the ticket table cannot.
    gw<Parameters<typeof phieuEvents>[0]>(svc, `/data/phieu_du_lieu?ho_so=eq.${pid}&select=phong_ban,trang_thai,tao_luc,doi_luc,khop_luc&order=id`)
      .catch((err) => { req.log.warn({ err, pid: (req.params as { pid: string }).pid }, 'tickets unreadable for the timeline'); return [] }),
  ])
  const trail = parseTrail(v.approvalTrail), revisions = parseRevisions(v.revisionHistory, terms)
  const caseWords = caseTerms(terms, doc)
  const graph = flowGraph(doc)
  const standing = task ? await selfApproval.soon(svc, doc, task, v, req.user) : v
  const outcome = done ? outcomeOf(hist.endActivityId, hist.deleteReason) : null
  const steps = planSteps(graph, { trail, current: task?.taskDefinitionKey ?? null, ended: done, approved: outcome === 'approved' })
  // Who comes next, and when, for the steps still ahead.
  const ahead = steps.filter((s) => !s.issue && (s.state === 'maybe' || s.state === 'next'))
  if (ahead.length) {
    const roles = await groupNames(svc, req.log), ownHead = ownHeadOf(svc, req.user, req.log), lookups = lookupsOf(dataObjects(doc))
    await Promise.all(ahead.map(async (s) => {
      const { who, when } = await willAsk(doc, s.id, lookups, roles, ownHead), only = s.state === 'maybe' ? whenAsked(doc, s.id, v) : undefined
      // A step nobody could be named for, asked again: whoever asked.
      const asker = !task && s.state === 'next' ? trail.findLast((r) => r.step === s.name)?.byName : undefined
      Object.assign(s, (who ?? asker) && { who: who ?? asker }, (when ?? only) && { when: when ?? only })
    }))
  }
  // A re-issued document replaces the one the process recorded: the newest of the request is the one to open.
  const id = (req.params as { pid: string }).pid
  const papers = v.documentId ? (await papersOf(gw, svc, [id])).get(id) ?? [] : []
  const documentId = papers.at(-1)?.id ?? (v.documentId as string || null)
  const paper = paperNews(papers)
  const seals = await sealsOf(gw, svc, (req.params as { pid: string }).pid, req.log) as TimelineSeal[]
  const events: TimelineEvent[] = [
    { at: hist.startTime as string, text: workspaceOf(dataObjects(doc))?.create || `Gửi ${t(terms, 'deNghi')}` },
    ...revisions.map((r) => ({ at: r.at, text: `Bổ sung ${t(caseWords, 'hoSo')}` })),
    ...trail.map((r) => ({ at: r.at as string, text: trailLine(r) })),
    ...levelUps(v).filter((l) => l.to).map((l) => ({ at: l.at, text: `Chuyển ${l.name} duyệt bước ${l.step}, vì bạn là người duyệt duy nhất của bước này` })),
    ...(outcome === 'withdrawn' ? [{ at: hist.endTime!, text: `Rút lại ${t(terms, 'deNghi')}` }] : []),
    ...(documentId && hist.endTime ? [{ at: hist.endTime, text: `Đã cấp ${t(terms, 'vanBan')}` }] : []),
    ...paperEvents(papers, terms),
    ...phieuEvents(tickets) as TimelineEvent[],
  ].filter((e) => e.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const status = done ? paper?.revoked ? REVOKED : endWord(hist.endActivityId, v, hist.deleteReason) : task?.name ?? `${T(caseWords, 'hoSo')} đang được xử lý`
  // Said only when the process says why.
  const over = v.lyDoChuyenCap && !levelUpOf(standing, task) ? passedOver(graph, steps) : []
  const holder = task && (await readHolders(gw, svc, [task], req.log))({ task, vars: standing, named: true, ...stepIn(doc, task.taskDefinitionKey) })
  let sent: RequestTimelineResponse['sent'] = null, resend: RequestTimelineResponse['resend'] = null
  try {
    const def = readDefinition(doc)
    const names = await supplierNames(dataObjects(doc), def.flow.start.fields.map((f) => ({ id: f.id, type: f.type, writable: !f.readOnly })), v, () => suppliersKnown(svc, req.log), undefined,
      // Right after sending the case has not looked the supplier up yet.
      done || task ? undefined : (s, number) => supplierByNumber(gw, svc, s, number).catch((err) => { req.log.warn({ err }, 'supplier not read for a new request'); return '' }))
    sent = submittedFields(def, v).map(namedBy(names))
    // A public case is started at the ticket page only.
    if (outcome && (outcome !== 'approved' || paper?.revoked) && !def.public) resend = resendForm(hist.processDefinitionId, def, v)
  } catch (err) {
    // Where the request stands still reads without what was sent.
    req.log.warn({ err, definition: hist.processDefinitionId }, 'sent values unreadable for the timeline')
  }
  // An outage leaves the action out; the page itself still reads.
  const canWithdraw = !done && !trail.length && await untouched(svc, (req.params as { pid: string }).pid, hist.processDefinitionId)
    .catch((err) => { req.log.warn({ err, pid: (req.params as { pid: string }).pid }, 'finished steps unreadable for the timeline'); return false })
  return { processInstanceId: (req.params as { pid: string }).pid, process: instanceProcess(hist), processKey: keyOf(hist.processDefinitionId) || null, title: v.title ?? null, status, done, running: !done && !task, ...waiting(task),
    taskId: task && task.assignee === req.user.username ? task.id : null, documentId, paper: paper && { revoked: paper.revoked, note: paperNote(paper, terms) }, steps: withAnswers(steps, answerSteps(graph, revisions, true)), progress: progressOf(steps, graph), events, seals, sent, canWithdraw,
    asksMore: !!task && stepIn(doc, task.taskDefinitionKey).asks,
    guidance: requestGuidance(hist, standing, task, caseWords, { hasIssue: [...graph.nodes.values()].some((n) => n.issue), paper, holder }), resend, passedOver: over.length ? { steps: over, reason: reasonWithLimit(doc, v.lyDoChuyenCap as string, v) } : null }
})

// The sender takes the request back (withdraw.ts). Asking again after a lost answer finds it done.
app.post('/api/requests/:pid/withdraw', async (req): Promise<{ ok: true }> => {
  await withdraw(await bffToken(), req.user.username, (req.params as { pid: string }).pid)
  return { ok: true }
})

function taskFormFromXml(doc: Document | null | undefined, taskDefinitionKey: string | undefined): ReturnType<typeof formRights> | null {
  if (!doc || !taskDefinitionKey) return null
  const el = byTag(doc, NS.bpmn, 'userTask').find((u) => u.getAttribute('id') === taskDefinitionKey)
  return el ? formRights(el) : null
}

app.get('/api/tasks', async (req): Promise<TasksResponse> => {
  const svc = await bffToken()
  // Every open task in one answer: a reviewer with many still reaches the oldest (and overdue) ones. Not page by page, because tasks made
  // at the same moment come in any order, so a page could skip one.
  // shortcut: stops at 2000 tasks per query, move to a paged inbox if one person ever holds more.
  const query = (body: Record<string, unknown>) => gw<{ data: FlowableTask[] }>(svc, '/workflow/query/tasks',
    { method: 'POST', body: { ...body, withoutCategory: true, includeProcessVariables: true, start: 0, size: 2000, sort: 'createTime', order: 'desc' } })
  // An empty group filter must never become an unfiltered engine query after a role is revoked.
  const [byGroup, mine, standIn] = await Promise.all([
    req.user.roles.length ? query({ candidateGroupIn: req.user.roles }) : { data: [] },
    query({ assignee: req.user.username }),
    query({ candidateUser: req.user.username }),
  ])
  // Newest first, like the requests list: the two queries overlap and come back in no shared order.
  const tasks = [...new Map([...byGroup.data, ...mine.data, ...standIn.data].map((t) => [t.id, t])).values()].sort((x, y) => Date.parse(y.createTime!) - Date.parse(x.createTime!))
  // Determine whether each step is a review step using the same isReview(form) rule as POST /api/tasks/batch,
  // reading each distinct BPMN definition at most once instead of fetching full task detail per row.
  const defIds = [...new Set(tasks.map((t) => t.processDefinitionId).filter(Boolean))]
  const docs = new Map<string, Document | null>(await Promise.all(defIds.map(async (id): Promise<[string, Document | null]> => [id, await definitionXml(svc, id).catch(() => null)])))
  const definitions = new Map([...docs].map(([id, doc]) => [id, {
    name: doc && byTag(doc, NS.bpmn, 'process')[0]?.getAttribute('name'),
    workspace: doc ? workspaceOf(dataObjects(doc)) : undefined,
    fields: doc ? taskFieldsOf(doc) : undefined,
  }]))
  const [levels, names, sources, reviewFlags, reminders] = await Promise.all([
    // Advisory only: a level that cannot be computed (also an expense request without a valid amount) is null with impactFailed, so the inbox
    // tells it from a task the graph does not rate (null alone) and leaves it out of batch approval.
    ekg.levelsFor(req.user, tasks) as Promise<Map<string, { level?: string | null; failed?: boolean; why?: string }>>,
    staffNames(gw, svc, tasks.map((t) => varsOf(t.variables).initiator)),
    labelledSources(svc).catch(() => ({}) as SourceRegistry),
    Promise.all(tasks.map(async (t) => {
      const xmlForm = taskFormFromXml(docs.get(t.processDefinitionId), t.taskDefinitionKey)
      if (xmlForm !== null) return isReview(xmlForm)
      return taskForm(svc, t.id).then((f) => (Array.isArray(f) ? isReview(f) : null)).catch(() => null)
    })),
    tasks.length ? remindersOf(gw, svc, req.user.username, req.log) : null,
  ])
  return tasks.map((t, i) => {
    const v = Object.fromEntries((t.variables ?? []).map((x) => [x.name, x.value]))
    const processKey = keyOf(t.processDefinitionId) || null
    const definition = definitions.get(t.processDefinitionId)
    const access = fieldAccess(definition?.fields, t.taskDefinitionKey)
    // The assistant's opinion helps whoever decides. The sender never gets it, at a supplement or as a member of the group.
    const diagnostics = docs.get(t.processDefinitionId) && !access.restricted && v.initiator !== req.user.username
    const spent = expenseConfig(v)?.amount
    const amount = spent && access.canRead(spent) ? Number(v[spent]) : NaN
    const doc = docs.get(t.processDefinitionId)
    const mode = reviewFlags[i] === null ? undefined : reviewFlags[i] ? 'review' : t.assignee && t.category !== HANG_CHO ? 'supplement' : 'staff'
    return { ...(definition?.workspace && { workspace: definition.workspace }), id: t.id, name: t.name, taskDefinitionKey: t.taskDefinitionKey, processDefinitionId: t.processDefinitionId, mode,
      createTime: t.createTime, title: docs.get(t.processDefinitionId) && access.canRead('title') ? v.title : undefined,
      initiator: v.initiator, initiatorName: names.get(v.initiator as string) ?? (doc ? recordedName(dataObjects(doc), v, sources, access.canRead) : null),
      amount: Number.isFinite(amount) && amount > 0 ? amount : null, overdue: Date.now() - Date.parse(t.createTime!) >= OVERDUE_HOURS * 3600_000,
      reminder: reminders?.get(t.id) ?? null,
      aiVerdict: diagnostics ? v.aiVerdict : undefined, ...(diagnostics && v.aiVerdict ? { aiBy: verdictBy(v) } : {}),
      ruleWhy: diagnostics ? ruleOf(v)?.reasons[0] ?? null : null,
      question: mode === 'supplement' && t.assignee === req.user.username && typeof v.comment === 'string' ? v.comment.trim() || null : null,
      // A review task of a case the caller sent: they cannot decide it (completeTask), so batch approval leaves it out.
      ownRequest: !t.assignee && v.initiator === req.user.username,
      escalation: access.restricted ? null : escalationOf(v, t), processKey, process: definition?.name || processKey,
      impactLevel: diagnostics ? levels.get(t.id)?.level ?? null : null,
      impactWhy: diagnostics ? levels.get(t.id)?.why ?? null : null,
      impactFailed: !!diagnostics && (levels.get(t.id)?.failed ?? false), review: reviewFlags[i] }
  })
})

app.get('/api/tasks/:id', async (req): Promise<TaskDetailResponse> => {
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, (req.params as { id: string }).id)
  const [form, vars, pi] = await Promise.all([
    taskForm(svc, task.id),
    gw<FlowableVariable[]>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`),
    gw<FlowableProcessInstance>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`),
  ])
  const start = await startForm(svc, pi.processDefinitionId)
  const info = await deviceInfoOf(svc, pi.processDefinitionId)
  const access = fieldAccess(info.taskFields, task.taskDefinitionKey, start, form)
  const v = Object.fromEntries(vars.map((x) => [x.name, x.value]))
  const visibleChanges = (changes: unknown) => shownChanges(start, changes).filter((c) => access.canRead(c.id))
  // Department data is for reviewers and staff steps: the requester's supplement step gets none.
  const review = isReview(form)
  // A staff step: candidate groups, no decision, no assignee (spec §7 #3). Its people need the department data too.
  const staff = !review && (!task.assignee || task.category === HANG_CHO)
  let linked: LinkedBlock[] = [], rule: RuleResult | null = null, staffValues: TaskStaffStep[] = [], ghi: TaskWriteSummary[] = []
  let docP: Promise<Document> | null = null, sourcesP: Promise<SourceRegistry> | null = null
  const docOf = (): Promise<Document> => (docP ??= definitionXml(svc, pi.processDefinitionId))
  const sourcesOf = (): Promise<SourceRegistry> => (sourcesP ??= labelledSources(svc))
  if (review) rule = ruleOf(v)
  // Whoever may read only a part is told that the rules failed, never why: they have to say why they approve all the same (access.ts).
  if (rule && access.restricted) rule = rule.reasons.length ? { ok: false, reasons: [`${await W('hoSo')} không đạt quy tắc của ${await w('quyTrinh')}. Bước này không được xem lý do cụ thể`] } : null
  if (review || staff) {
    try {
      linked = linkedData(dataObjects(await docOf()), v, await sourcesOf(), access.canRead, !access.restricted)
    } catch (e) {
      // A bad lookup declaration or an unreachable registry must not hide the task itself.
      req.log.warn({ err: e, task: task.id }, 'linked data unavailable')
    }
  }
  let suppliers = new Map<string, string>()
  let hints = new Map<string, string>(), editable: ProcessCatalogField[] = access.editable(form), meanings: ReturnType<typeof parseMeanings> = {}
  try {
    const objects = dataObjects(await docOf())
    hints = fieldHints(objects)
    meanings = parseMeanings(objects.fieldMeanings)
    suppliers = await supplierNames(objects, start, v, () => suppliersKnown(svc, req.log), review || staff ? access.canRead : undefined)
    // Only the requester's supplement step asks for a supplier again.
    if (!review && !staff && looksUp(objects, editable)) editable = withSuppliers(editable, objects, await suppliersKnown(svc, req.log))
  } catch (e) { req.log.warn({ err: e, task: task.id }, 'field hints unavailable') }
  // In an application the case page shows the same person the same values (workspaces/), so its steps see them too.
  if (review || (staff && isStudioKey(pi.processDefinitionId))) {
    try {
      const doc = await docOf()
      const kinds = deviceFieldsOf(doc)
      staffValues = staffData(doc, v).map((st) => ({
        ...st,
        fields: st.fields.filter((f) => access.canRead(f.id!))
          .map((f) => Object.hasOwn(kinds, f.id!) ? { ...f, device: kinds[f.id!] } : f),
      })).filter((st) => st.fields.length)
    } catch (e) { req.log.warn({ err: e, task: task.id }, 'staff data unavailable') }
    if (review && !isSystemProcess(pi.processDefinitionId)) {
      try {
        const writes = parseWrites(dataObjects(await docOf()))
        if (writes.length) {
          const sources = await sourcesOf()
          ghi = writes.map((w) => ({ nguon: sources[w.view]?.nhan || w.view, phongBan: sources[w.view]?.phong_ban || '', thaoTac: w.op }))
        }
      } catch (e) {
        req.log.warn({ err: e, task: task.id }, 'write blocks unavailable')
      }
    }
  }
  const page = isStudioKey(pi.processDefinitionId) ? await releasedPage(gw, svc, pi.processDefinitionId, task.taskDefinitionKey, req.user.roles) : undefined
  const captions = new Map(Object.entries(page?.captions ?? {}))
  const [names, reminders] = await Promise.all([staffNames(gw, svc, [v.initiator]), remindersOf(gw, svc, req.user.username, req.log)])
  const recorded = names.size ? null : await Promise.all([docOf(), sourcesOf()]).then(([doc, sources]) => recordedName(dataObjects(doc), v, sources, access.canRead), () => null)
  const spent = expenseConfig(v)?.amount
  const own = review ? parseTrail(v.approvalTrail).findLast((r) => r.by === req.user.username) : undefined
  return {
    id: task.id,
    taskDefinitionKey: task.taskDefinitionKey,
    ...(page && { page }),
    processDefinitionId: pi.processDefinitionId,
    processInstanceId: task.processInstanceId,
    name: task.name,
    process: instanceProcess(pi),
    processKey: keyOf(pi.processDefinitionId) || null,
    initiator: v.initiator,
    initiatorName: names.get(v.initiator as string) ?? recorded,
    amount: spent && access.canRead(spent) && Number(v[spent]) > 0 ? Number(v[spent]) : null,
    // The web shows a notice instead of the decision buttons (completeTask is the real guard).
    ownRequestNote: whoDecides(levelUpOf(v, task)),
    reminder: reminders.get(task.id) ?? null,
    ownRequest: (review || (page && isCheck(task.taskDefinitionKey)) || false) && v.initiator === req.user.username,
    // A reviewer's own form is the decision and its comment: hints are for staff steps and the requester's supplement step.
    // A reviewer decides afresh each round: Flowable fills a property from the variable of the same name, which after a
    // supplement round is the earlier decision ('bo-sung') and question (kept apart in lastComment). The requester's
    // supplement step keeps their earlier answers to edit.
    form: withHints(editable.map((p) => ({ ...p,
      ...(captions.get(p.id) && { name: captions.get(p.id) }),
      value: review && p.writable ? '' : p.value ?? v[p.id] ?? '' })), review ? new Map() : hints),
    details: describe(start.filter((p) => access.canRead(p.id)), vars).map(namedBy(suppliers)),
    empty: review || staff ? leftEmpty(start.filter((p) => access.canRead(p.id)), v, { hints, money: !!spent, meanings }) : [],
    // The AI label helps whoever decides; the sender never sees it, at their supplement step or at one of their own group.
    ai: !access.restricted && (review || staff) && v.initiator !== req.user.username && v.aiVerdict ? { verdict: v.aiVerdict, review: v.aiReview, by: verdictBy(v), ...(v.aiNgoai as boolean && { aiNgoai: true as const }) } : null,
    ruleReasons: access.restricted ? null : v.ruleReasons || null,
    issueError: access.restricted ? null : v.issueError || null,
    approvedAt: own?.decision === 'duyet' ? own.at ?? null : null,
    escalation: access.restricted ? null : escalationOf(v, task),
    lastComment: access.canRead('approvalTrail') ? v.comment ?? null : null,
    changes: visibleChanges(v.supplementChanges ? JSON.parse(v.supplementChanges as string) : []),
    revisions: parseRevisions(v.revisionHistory, await words()).map((r) => ({
      ...(!access.restricted ? r : access.canRead('approvalTrail') ? { at: r.at, actor: '', question: r.question, comment: r.comment } : { at: r.at, actor: '', question: '', comment: '' }), changes: visibleChanges(r?.changes),
    })),
    linked,
    rule,
    mode: review ? 'review' : staff ? 'staff' : 'supplement',
    staffData: staffValues,
    expense: !access.restricted && !!expenseConfig(v),
    ghi,
    // The web asks for a passkey before it submits (completeTask is the real guard).
    needsPasskey: await passkeyTask(svc, task).catch((err) => { req.log.warn({ err, task: task.id }, 'passkey step unreadable'); return true }),
  }
})

// Whether the signed-in person has a passkey registered: asking Keycloak to step up without one ends on its error page.
app.get('/api/me/passkey', async (req): Promise<PasskeyStatusResponse> => {
  let res: IdpResponse | null
  try { res = await idp(`/users/${enc(req.user.id)}/credentials`) } catch { res = null }
  if (!res || res.status !== 200 || !Array.isArray(res.body)) throw new HttpError(503, 'Chưa kiểm tra được vân tay hoặc khuôn mặt đã cài đặt, hãy thử lại')
  return { registered: res.body.some((c: { type?: unknown } | null) => c?.type === 'webauthn-passwordless') }
})

app.post('/api/tasks/:id/clarification', aiLimit, async (req) => {
  // The reviewer's direction for the draft ("thiếu báo giá"): optional plain text, checked before any model call.
  const raw = (req.body as { huong?: unknown } | null)?.huong ?? ''
  if (typeof raw !== 'string' || raw.trim().length > 300) throw new HttpError(400, 'Ý muốn hỏi tối đa 300 ký tự')
  const huong = raw.trim()
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, (req.params as { id: string }).id)
  const form = await taskForm(svc, task.id)
  if (!isReview(form) || !form.find((p) => p.id === 'decision')?.enumValues?.some((v) => v.id === 'bo-sung')) {
    throw new HttpError(403, 'Bước này không có yêu cầu bổ sung')
  }
  const [vars, pi] = await Promise.all([
    gw<FlowableVariable[]>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`),
    gw<FlowableProcessInstance>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`),
  ])
  const v = Object.fromEntries(vars.map((x) => [x.name, x.value]))
  const clarify = internalWebSurfaceToken && req.headers['x-placetflow-internal-surface'] === internalWebSurfaceToken
    ? webSuggestClarification
    : suggestClarification
  const start = await startForm(svc, pi.processDefinitionId)
  const access = fieldAccess((await deviceInfoOf(svc, pi.processDefinitionId)).taskFields, task.taskDefinitionKey, start, form)
  return clarify(describe(start.filter((p) => access.canRead(p.id)), vars) as Parameters<typeof clarify>[0], access.restricted || v.initiator === req.user.username ? '' : v.aiReview as string ?? '', { log: req.log, huong })
})

app.post('/api/tasks/:id', async (req): Promise<TaskCompleteResponse> => {
  const troLy = troLyOf(req.body)
  const daXem = daXemOf(req.body)
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, (req.params as { id: string }).id)
  // A confirmation of the knowledge graph is checked against its proposal first (spec 2, C6).
  if (isSystemProcess(task.processDefinitionId)) await lienThong.check(svc, task, (req.body as { values?: Record<string, unknown> } | null)?.values ?? {})
  await completeTask(svc, req.user, task, (req.body as { values?: unknown } | null)?.values, { troLy, daXem, reply: replyOf(req.body) })
  return { ok: true }
})

// What the sender answers the reviewer beside the fields of a supplement.
function replyOf(body: unknown): string | undefined {
  const reply = (body as { reply?: unknown } | null)?.reply
  if (reply === undefined) return undefined
  if (typeof reply !== 'string' || reply.length > 2000) throw new HttpError(400, 'Lời nhắn tối đa 2000 ký tự')
  return reply.trim() || undefined
}

const MAX_BATCH = 100
// The assistant's mark on a decision it prepared ({ viec, cau, kenh? }; kenh 'mcp' = confirmed from a chat client), checked before anything completes.
const TRO_LY_VIEC: TroLyViec[] = ['duyet-nhanh', 'soan-y-kien', 'xep-viec', 'nhac', 'giao-tam']
function troLyOf(body: unknown): TroLyMark | undefined {
  const t = (body as { troLy?: unknown } | null)?.troLy as { viec?: unknown; cau?: unknown; kenh?: unknown } | null | undefined
  if (t === undefined || t === null) return undefined
  if (typeof t !== 'object' || Array.isArray(t) || !TRO_LY_VIEC.includes(t.viec as TroLyViec) || typeof t.cau !== 'string' || t.cau.length > 300
    || (t.kenh !== undefined && t.kenh !== 'mcp')) {
    throw new HttpError(400, 'Dấu của trợ lý không hợp lệ')
  }
  return { viec: t.viec as TroLyViec, cau: t.cau, ...(t.kenh && { kenh: t.kenh }) }
}

// What of the impact the case page had on the screen: the name of the figures the server showed, or null when none were there yet.
// Without it the decision was not made on the case page. It is only looked up, never kept (ekg/service.ts sealFor).
function daXemOf(body: unknown): string | null | undefined {
  const seen = (body as { daXem?: unknown } | null)?.daXem as { tacDong?: unknown } | null | undefined
  if (seen === undefined) return undefined
  if (!seen || typeof seen !== 'object' || (seen.tacDong !== null && !(typeof seen.tacDong === 'string' && /^[0-9a-f]{16}$/.test(seen.tacDong)))) {
    throw new HttpError(400, 'Ghi nhận phần đã xem không hợp lệ')
  }
  return seen.tacDong
}

// Approves many screened requests at once. Only 'hop-le' ones are approved; the rest are reported in `skipped`.
app.post('/api/tasks/batch', async (req): Promise<TaskBatchResponse> => {
  const { ids, values } = req.body as { ids?: unknown; values?: Record<string, unknown> } ?? {}
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_BATCH || !ids.every((i) => typeof i === 'string' && i)) {
    throw new HttpError(400, `Hãy chọn từ 1 đến ${MAX_BATCH} ${await w('hoSo')}`)
  }
  const troLy = troLyOf(req.body)
  const svc = await bffToken()
  // All-or-nothing authorization BEFORE any task completes: check every id first, and always surface 403 ahead of
  // closed-task skips so a batch mixing a closed task with an unauthorized task still rejects with 403 and 0 completions.
  const uniqueIds = [...new Set(ids as string[])]
  const settled = await Promise.allSettled(uniqueIds.map((id) => allowedTask(svc, req.user, id)))
  const forbidden = settled.find((r): r is PromiseRejectedResult => r.status === 'rejected' && r.reason instanceof HttpError && r.reason.status === 403)
  if (forbidden) throw forbidden.reason
  type CheckedEntry = { id: string; task: FlowableTask; closed?: false } | { id: string; closed: true; message: string }
  const checked: CheckedEntry[] = settled.map((r, i) => {
    const id = uniqueIds[i]
    if (r.status === 'fulfilled') return { id, task: r.value }
    const e = r.reason
    if (e instanceof HttpError && e.status === 404 && isClosed(e)) {
      return { id, closed: true, message: e.message }
    }
    throw e
  })
  const done: string[] = []
  const skipped: BatchSkippedItem[] = []
  const unconfirmed: BatchUnconfirmedItem[] = []
  // What this batch has already approved out of each budget: the graph learns of it only seconds later.
  const taken = new Map<string, number>()
  // Sequential on purpose: a failure on one task is reported for that id and does not abort the rest.
  for (const entry of checked) {
    if (entry.closed) {
      skipped.push({ id: entry.id, message: entry.message, closed: true })
      continue
    }
    const { task } = entry
    try {
      if (isSystemProcess(task.processDefinitionId)) {
        skipped.push({ id: task.id, message: `Việc "${task.name}" là xác nhận dữ liệu của phòng, hãy mở để xử lý` })
        continue
      }
      const form = await readTaskForm(svc, task.id)
      const vars = await gw<FlowableVariable[]>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)
      const verdict = vars.find((v) => v.name === 'aiVerdict')?.value
      if (!isReview(form)) {
        skipped.push({ id: task.id, message: `Việc "${task.name}" không phải bước duyệt, hãy mở để xử lý` })
        continue
      }
      // Before the verdict and the impact: neither may reach the sender, not even as the reason their request was left out.
      if (vars.find((v) => v.name === 'initiator')?.value === req.user.username) throw await ownCaseError(varsOf(vars), task)
      // One touch decides one request (device spec 4.3): a passkey step is never approved in bulk.
      if (await passkeyTask(svc, task)) {
        skipped.push({ id: task.id, message: 'Bước này cần xác nhận bằng vân tay hoặc khuôn mặt, hãy duyệt từng hồ sơ.' })
        continue
      }
      // Neither the verdict nor the impact may show here, not even as the reason a request was left out.
      if (fieldAccess((await deviceInfoOf(svc, task.processDefinitionId)).taskFields, task.taskDefinitionKey, form).restricted) {
        skipped.push({ id: task.id, message: `Bước này chỉ xem được một phần ${await w('hoSo')}, hãy mở từng ${await w('hoSo')} để duyệt` })
        continue
      }
      if (verdict === 'khong-kha-dung') {
        skipped.push({ id: task.id, message: `Nội dung ${await w('hoSo')} chưa được đọc trước, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      if (verdict !== 'hop-le') {
        skipped.push({ id: task.id, message: `${await W('hoSo')} chưa đạt kiểm tra tự động, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      // A request that would cost the organization much is read one by one, never approved in bulk (spec B7).
      const impact = await ekg.levelOf(req.user, task, varsOf(vars)) as { level?: string | null; failed?: boolean; budget?: { key: string; limit: number; remaining: number; amount: number } } | null
      if (impact?.failed) {
        skipped.push({ id: task.id, message: `Chưa tính được mức tác động, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      if (impact?.level === 'cao' || impact?.level === 'nghiem-trong') {
        skipped.push({ id: task.id, message: `Mức tác động ${LEVEL_LABEL[impact.level]}, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      const b = impact?.budget
      if (b && taken.has(b.key) && b.remaining < taken.get(b.key)!) {
        skipped.push({ id: task.id, message: `Ngân sách không còn đủ sau các ${await w('hoSo')} vừa duyệt, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      // The level above does not know what this batch took: with it, this one may use as much as makes a request Cao.
      if (b && taken.has(b.key) && (b.limit - b.remaining + taken.get(b.key)!) / b.limit >= THRESHOLDS.usage.high) {
        skipped.push({ id: task.id, message: `Mức tác động ${LEVEL_LABEL.cao} sau các ${await w('hoSo')} vừa duyệt, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      await completeTask(svc, req.user, task, { ...values, decision: 'duyet' }, { troLy })
      if (b) taken.set(b.key, (taken.get(b.key) ?? 0) + b.amount)
      done.push(task.id)
    } catch (e) {
      if (e instanceof HttpError) req.log.warn({ err: e }, 'batch item skipped')
      else req.log.error({ err: e, detail: (e as { detail?: unknown }).detail }, 'batch item failed')
      if (e instanceof HttpError && e.code === 'TASK_UNCONFIRMED') {
        unconfirmed.push({ id: task.id, message: e.message })
      } else {
        const closed = e instanceof HttpError && isClosed(e)
        const refresh = e instanceof HttpError && e.code === 'TASK_REFRESH_NEEDED'
        skipped.push({
          id: task.id,
          message: e instanceof HttpError ? e.message : 'Không duyệt được, hãy thử lại',
          ...(closed && { closed: true as const }),
          ...(refresh && { refresh: true as const }),
        })
      }
    }
  }
  return { done, skipped, ...(unconfirmed.length && { unconfirmed }) }
})

// The cases this person decided on, the finished ones too, the latest decision first: what they decided and where each stands now, read as the steps
// they completed may read them. The address opens for them because the case page follows the same approvers (workspaces/access.ts rolesOn).
const HANDLED_PAGE = 50, HANDLED_MAX = 100, HANDLED_KNOWN = 2000
app.get('/api/handled', async (req): Promise<HandledResponse> => {
  const query = req.query as Record<string, unknown>
  const count = (name: string, fallback: number, min: number, max: number): number => {
    const v = query[name] ?? String(fallback)
    if (typeof v !== 'string' || !/^\d{1,6}$/.test(v) || Number(v) < min || Number(v) > max) throw new HttpError(400, `Tham số ${name} không hợp lệ`)
    return Number(v)
  }
  const size = count('limit', HANDLED_PAGE, 1, HANDLED_MAX), start = count('offset', 0, 0, 999_999)
  const { username } = req.user
  const svc = await bffToken()
  // The engine sorts cases by when they were sent and cannot sort by a variable, so the order comes from the steps this person completed, by
  // when they completed them. That costs one more search; both answer without variables, and only the cases of the page are read whole.
  const [cases, steps] = await Promise.all([
    gw<{ data: FlowableHistoricInstance[]; total?: number }>(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: {
      ...(query['dang-chay'] === '1' && { finished: false }), start: 0, size: HANDLED_KNOWN, sort: 'startTime', order: 'desc',
      variables: [{ name: 'approvers', value: `%,${username},%`, operation: 'like', type: 'string' }],
    } }),
    gw<{ data: { name: string; processInstanceId: string; deleteReason?: string | null }[] }>(svc, '/workflow/query/historic-task-instances', { method: 'POST', body: {
      finished: true, taskVariables: [{ name: COMPLETER_VAR, value: username, operation: 'equals', type: 'string' }], start: 0, size: HANDLED_KNOWN, sort: 'endTime', order: 'desc',
    } }),
  ])
  const known = new Set(cases.data.map((h) => h.id!))
  const done = steps.data.filter((x) => known.has(x.processInstanceId) && !x.deleteReason)
  const dated = new Set(done.map((x) => x.processInstanceId))
  // A step finished before its person was written into it answers no search by person: those cases are the oldest and follow by when they were sent.
  const order = [...done, ...[...known].filter((id) => !dated.has(id)).map((id) => ({ name: '', processInstanceId: id }))]
  // Someone who did several steps of a case has it once, where they decided last.
  const placeOf = (id: string, step?: string) => { const own = order.findIndex((x) => x.processInstanceId === id && x.name === step); return own < 0 ? order.findIndex((x) => x.processInstanceId === id) : own }
  // "_" in a user name matches any character in the search, so each case is checked again and reading goes on until the page is full.
  const found: { h: FlowableHistoricInstance; v: ReturnType<typeof varsOf> }[] = []
  const others = new Set<string>()
  let at = start
  while (at < order.length && found.length < size) {
    const some = order.slice(at, at + size), ids = [...new Set(some.map((x) => x.processInstanceId))]
    const { data } = await gw<{ data: FlowableHistoricInstance[] }>(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: { processInstanceIds: ids, includeProcessVariables: true, size: ids.length } })
    const read = new Map(data.map((h) => [h.id!, { h, v: varsOf(h.variables) }]))
    for (const x of some) {
      if (found.length === size) break
      const c = read.get(x.processInstanceId)
      if (!c || !hasApprover(c.v.approvers, username)) others.add(x.processInstanceId)
      else if (placeOf(x.processInstanceId, parseTrail(c.v.approvalTrail).findLast((r) => r.by === username)?.step) === at) found.push(c)
      at++
    }
  }
  // What is left may only be earlier steps of cases already here.
  while (at < order.length && found.some(({ h }) => h.id === order[at]!.processInstanceId)) at++
  const total = (cases.total ?? cases.data.length) - others.size
  const names = await staffNames(gw, svc, found.map(({ v }) => v.initiator))
  const open = await Promise.all(found.map(async ({ h }) => (h.endTime ? null : (await gw<{ data: FlowableTask[] }>(svc, `/workflow/runtime/tasks?processInstanceId=${enc(h.id!)}`)).data[0] ?? null)))
  const holderOf = await readHolders(gw, svc, open.filter((x) => x !== null), req.log)
  // While no person has it: is the paper being issued right now, and what comes next? Not knowing costs only those words.
  const moving = (h: FlowableHistoricInstance, trail: ReturnType<typeof parseTrail>) => Promise.all([
    gw<{ data?: { activityId?: string; endTime?: string | null }[] }>(svc, `/workflow/history/historic-activity-instances?processInstanceId=${enc(h.id!)}&finished=false`).catch(() => ({ data: [] })), definitionXml(svc, h.processDefinitionId),
  ]).then(([{ data }, doc]) => {
    const graph = flowGraph(doc)
    return { issuing: (data ?? []).some((a) => !a.endTime && graph.nodes.get(a.activityId ?? '')?.issue),
      ahead: planSteps(graph, { trail }).filter((s) => s.state !== 'done').map((s) => ({ name: s.name, ...(s.state === 'maybe' && { maybe: true as const }) })) }
  }, () => ({ issuing: false, ahead: [] }))
  const rows = await Promise.all(found.map(async ({ h, v }, i) => {
    const ended = Boolean(h.endTime), current = open[i]!
    const seen = await shown.forPerson(h.processDefinitionId, { username, vars: v })
    const trail = parseTrail(v.approvalTrail), own = trail.findLast((r) => r.by === username), now = ended || current ? null : await moving(h, trail)
    const key = h.processDefinitionKey ?? keyOf(h.processDefinitionId)
    const spent = expenseConfig(v)?.amount, amount = spent && seen.canRead(spent) ? Number(v[spent]) : NaN
    return { processInstanceId: h.id!, process: instanceProcess(h), title: seen.title(v.title ?? null, h.id!), initiatorName: names.get(v.initiator as string) ?? null, amount: amount > 0 ? amount : null, decision: own?.decision ?? null, decidedAt: own?.at ?? null,
      waitingFor: ended ? null : current?.name ?? 'Đang xử lý tự động',
      holder: current && await definitionXml(svc, h.processDefinitionId).then((doc) => holderOf({ task: current, vars: v, named: false, canRead: seen.canRead, ...stepIn(doc, current.taskDefinitionKey) }), () => null), withSender: !!current?.assignee && current.assignee === v.initiator, ahead: now?.ahead ?? [], ending: ended ? endWord(h.endActivityId, v, h.deleteReason) : null, endedAt: h.endTime ?? null,
      escalation: seen.restricted ? null : escalationOf(v, current), issueError: seen.restricted || !current ? null : v.issueError || null,
      paper: ended ? v.issued === true && outcomeOf(h.endActivityId) === 'approved' ? 'issued' as const : null : now?.issuing ? 'issuing' as const : null,
      href: key && !isSystemProcess(key) ? caseAddress(key, h.id!) : null }
  }))
  return { rows, total, next: at < order.length ? at : null }
})

app.post('/api/files', async (req): Promise<UploadFileResponse> => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Chỉ nhận PDF, PNG, JPEG hoặc TXT, tối đa 10 MB')
  let name = String(req.headers['x-file-name'] ?? 'tep')
  try { name = decodeURIComponent(name) } catch { /* keep the raw header; it is sanitised below */ }
  name = name.replace(/[^\p{L}\p{N}._-]+/gu, '_')
  // A long name is cut before its ending, never through it.
  const ending = /\.[^.]{1,5}$/.exec(name)?.[0] ?? ''
  if (name.length > 100) name = name.slice(0, 100 - ending.length) + ending
  // An empty or dots-only name would give a key that KEY (and so the download route) refuses.
  if (!/[^.]/.test(name)) name = 'tep'
  const key = `${randomUUID()}/${name}`
  const type = checkKind(req.body, req.headers['content-type']!, name)
  await screenUpload(req.body, { name, user: req.user.username, log: req.log })
  await putFile(key, req.body as Buffer<ArrayBuffer>, type, req.user.username)
  return { key }
})

// Read by its uploader, or with ?task=<id> by a holder of that open task whose request holds the key as a file
// (spec 2026-11-25-quyen-doc-tep). Anyone else gets the answer a missing key gets.
app.get('/api/files/:id/:name', async (req, reply) => {
  const key = `${(req.params as { id: string; name: string }).id}/${(req.params as { id: string; name: string }).name}`
  // Only keys POST /api/files writes: certificates (documents/) and bucket listings ("." or "..") never pass.
  if (!KEY.test(key)) throw new HttpError(404, 'Không tìm thấy tệp')
  const res = await getFile(`${enc((req.params as { id: string; name: string }).id)}/${enc((req.params as { id: string; name: string }).name)}`)
  let allowed = ownedBy(res, req.user.username)
  try {
    allowed ||= await taskHasFile(await bffToken(), req.user, (req.query as { task?: unknown } | null)?.task, key)
  } finally {
    if (!allowed) await res.body?.cancel()
  }
  if (!allowed) throw new HttpError(404, 'Không tìm thấy tệp')
  return sendStored(reply, res, key)
})
}
