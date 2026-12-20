// SPDX-License-Identifier: Apache-2.0
// Requests and tasks: the catalog, AI drafting and the pre-send check, sending, tracking, the inbox, deciding, attachments.
import { randomUUID } from 'node:crypto'
import type { FastifyBaseLogger, FastifyInstance } from 'fastify'
import QRCode from 'qrcode'
import { HttpError } from '../errors.ts'
import type { Ctx } from '../index.ts'
import { chat as defaultChat } from '../ai/agent.ts'
import { docBaoGiaBangVision } from '../truyen-thong/ai-media.ts'
import { taoChuoiVietQr } from '../truyen-thong/vietqr.ts'
import type { AuthUser, IdpResponse } from '../infra/platform.ts'
import { isSystemProcess, keyOf } from '../workflow/system.ts'
import { toVariables, describe, processName } from '../workflow/forms.ts'
import { intakeOrThrow } from '../workflow/intake.ts'
import { hangChoOf, congKhaiOf, personalOf, UU_TIEN_THUONG, HANG_CHO } from '../workflow/cong-khai.ts'
import { definitionConfig, screeningConfig, parseXml, byTag, NS, dataObjects, processMeta, fieldHints, parseWrites, deviceFieldsOf } from '../workflow/bpmn.ts'
import { flowGraph, planSteps, progressOf, outcomeOf } from '../workflow/progress.ts'
import { readAttachment, KEY } from '../infra/pdftext.ts'
import { screenUpload } from '../infra/scan.ts'
import { verdictFrom } from './screening.ts'
import { linkedData, ruleOf, staffData } from '../sources/linked.ts'
import { runLookups, loadSources } from '../sources/lookup.ts'
import type { LinkedBlock, RuleResult, SourceRegistry } from '../sources/types.ts'
import { executeDecision } from '../workflow/rules.ts'
import { templateLabel } from '../workflow/templates.ts'
import { trailLine } from '../insights/overview.ts'
import { OVERDUE_HOURS } from '../insights/operations.ts'
import { loadConfig } from '../org/config.ts'
import { t, T } from '../org/terms.ts'
import { canStart } from './catalog.ts'
import { validateDraft, requestGuidance, parseRevisions } from './assistance.ts'
import { instanceProcess, shownChanges, isReview, parseTrail, escalationOf, varsOf } from './instances.ts'
import { LEVEL_LABEL } from '../ekg/format.ts'
import { checkDeviceFiles, headFrom } from './device.ts'
import { ownedBy, ownFile } from '../infra/platform.ts'
import { sealsOf } from '../ekg/hop-den-routes.ts'
import { phieuEvents } from '../ekg/phieu.ts'
import type {
  BatchSkippedItem,
  BatchUnconfirmedItem,
  CreateRequestResponse,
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

const enc = encodeURIComponent

export function requestRoutes(app: FastifyInstance, ctx: Ctx): void {
const { gw, bffToken, putFile, getFile, aiLimit, words, w, W, draftForm, suggestClarification,
  webSuggestClarification = suggestClarification, internalWebSurfaceToken, reviewContent,
  startForm, taskForm, readTaskForm, rawXml, definitionXml, labelledSources, allowedTask, startableDefinition, requireLatest, completeTask, checkAttachment, passkeyTask, taskHasFile, idp, ekg, ekgSync, lienThong, live } = ctx

// The catalog: what each startable process is, who may send it, its review steps from the start and what it issues.
// managers (quanLyNhom) stays on the server: it only decides who administers the process.
// The processes a person may start, as the catalog lists them. The assistant picks among the same (server/tro-ly/de-nghi.ts).
async function processCatalog(user: AuthUser, log: FastifyBaseLogger): Promise<ProcessCatalogResponse> {
  const svc = await bffToken()
  const defs = await gw<{ data: FlowableProcessDefinition[] }>(svc, '/workflow/repository/process-definitions?latest=true&suspended=false&size=100&sort=name')
  // shortcut: a few calls per definition; fine for a handful of processes.
  const rows = await Promise.all(defs.data.filter((d) => !isSystemProcess(d.key)).map(async (d) => {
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
      const steps = planSteps(flowGraph(doc)).filter((s) => s.state !== 'current').map(({ id, name, state }) => ({ id, name, state }))
      return { id: d.id, key: d.key, name: processName(d), fields: withHints(fields, fieldHints(objects)), description, department, starters, steps, document: templateLabel(objects.documentTemplate), congKhai: congKhaiOf(objects)?.ma ?? null }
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

app.post('/api/agent/draft', aiLimit, async (req) => {
  const { processId, text } = req.body as { processId?: unknown; text?: unknown } ?? {}
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw new HttpError(400, 'Hãy mô tả yêu cầu (tối đa 2000 ký tự)')
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId)
  if (Object.keys(personalOf(await definitionConfig(gw, svc, def.id))).length) throw new HttpError(409, 'Quy trình này có dữ liệu cá nhân: hãy tự điền biểu mẫu')
  return draftForm(processName(def)!, await startForm(svc, def.id) as Parameters<typeof draftForm>[1], text, { log: req.log })
})

app.post('/api/agent/doc-bao-gia', aiLimit, async (req) => {
  const { fileKey } = (req.body as { fileKey?: unknown } | null | undefined) ?? {}
  const key = typeof fileKey === 'string' ? fileKey.trim() : ''
  if (!KEY.test(key)) throw new HttpError(400, 'Mã tệp báo giá không hợp lệ')
  const ownedGet = ownFile(getFile, req.user.username)
  const fileRes = await ownedGet(key)
  const mimeType = (fileRes.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  const buffer = Buffer.from(await fileRes.arrayBuffer())
  if (!buffer.length) throw new HttpError(400, 'Tệp báo giá rỗng')

  let textHint = ''
  if (mimeType === 'application/pdf' || mimeType === 'text/plain' || key.toLowerCase().endsWith('.pdf')) {
    const read = await readAttachment(key, { getFile: ownedGet }).catch(() => ({ text: '' }))
    textHint = String(read.text ?? '')
  }

  const extracted = await docBaoGiaBangVision(
    { buffer, mimeType: mimeType || 'application/octet-stream', textHint },
    { env: ctx.deps?.env ?? process.env, fetch: (ctx.deps?.fetch as typeof fetch | undefined) ?? fetch, chat: ctx.deps?.chat ?? defaultChat, log: req.log },
  )
  return extracted
})

app.post('/api/agent/preflight', aiLimit, async (req): Promise<PreflightResponse> => {
  const { processId, values } = req.body as { processId?: unknown; values?: unknown } ?? {}
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId)
  await requireLatest(svc, def)
  const props = await startForm(svc, def.id)
  const draft = validateDraft(props, values)
  const config = await definitionConfig(gw, svc, def.id)
  // Personal values are replaced here, before the rule table or the AI sees anything: from now on only taken.values exists.
  const taken = intakeOrThrow(config, def.key, draft.values)
  const nextSteps = draft.missing.map((p) => `Hãy bổ sung ${p.name!.toLowerCase()}.`)
  const screening = screeningConfig(config)
  // The DMN may read any required field: run it only on a complete draft (a missing variable breaks the table).
  if ((!config.screeningRule && !screening) || draft.missing.length) {
    const review = config.screeningRule || screening ? 'Điền đủ các mục bắt buộc để kiểm tra điều kiện.' : `Chưa có bước kiểm tra trước cho ${await w('quyTrinh')} này.`
    return { missing: draft.missing, rule: null, ai: null, verdict: 'khong-kha-dung', review, nextSteps }
  }
  const formVars = [...toVariables(props.filter((p) => p.writable).map((p) => ({ ...p, required: false })), taken.values), ...taken.extra,
    { name: 'initiator', type: 'string' as const, value: req.user.username }]
  const vars = { ...config, ...Object.fromEntries(formVars.map((v) => [v.name, v.value])) }
  const sources = await loadSources(gw, svc)
  const looked = await runLookups(gw, svc, vars, sources)
  // Criteria alone turn the AI on (the worker reads them with no rule too), so a missing rule only skips the DMN.
  const decided = config.screeningRule ? await executeDecision(gw, svc, config.screeningRule, [...formVars, ...looked]) : []
  const reasons = decided.map((r) => r.reason as string).filter(Boolean)
  const rule = { ok: !reasons.length, reasons }
  let ai: ScreeningAiResult | null | undefined
  if (screening) {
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
  const verdict = verdictFrom(rule, ai)
  if (!rule.ok) nextSteps.push(`Điều kiện trong ${await w('hoSo')} hiện chưa đạt. Hãy liên hệ ${await w('donVi')} xử lý để kiểm tra hoặc làm rõ.`)
  if (ai?.flag) nextSteps.push(`Hãy kiểm tra lại nội dung theo cảnh báo; ${await w('nguoiDuyet')} sẽ quyết định.`)
  if (ai === null) nextSteps.push(`AI chưa kiểm tra được nội dung; bạn vẫn có thể gửi để ${await w('nguoiDuyet')} đọc.`)
  return { missing: draft.missing, rule, ai, ...verdict, nextSteps }
})

// Starts a request as `username`; the caller has already checked that this person may start this definition.
// Shared with the device page's breach rules (server/ot/su-co.ts), which start one for the device's requester.
async function startRequest(svc: string, username: string, processId: string, values: unknown, log: FastifyBaseLogger): Promise<CreateRequestResponse> {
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
  const pi = await gw<FlowableProcessInstance>(svc, '/workflow/runtime/process-instances', { method: 'POST', body: { processDefinitionId: processId, variables } })
  const title = variables.find((v) => v.name === 'title')?.value ?? pi.processDefinitionName ?? pi.processDefinitionId
  let row: RequestRow
  try {
    // Through the service token: only the BFF may write these rows (app/sql/001_app.sql), and the split check reads them.
    ;[row] = await gw<RequestRow[]>(svc, '/data/requests', {
      method: 'POST',
      body: { owner: username, process_instance_id: pi.id, process_key: pi.processDefinitionKey ?? keyOf(processId), title },
    })
  } catch (e) {
    // Without its row nobody could see the process, so undo it.
    await gw(svc, `/workflow/runtime/process-instances/${enc(pi.id)}`, { method: 'DELETE' }).catch((err) => log.error(err))
    throw e
  }
  // After the request is safely created: nothing here may undo it.
  const quyTrinh = row?.process_key ?? keyOf(processId)
  try { ekgSync?.touch() } catch (err) { log.error(err) }
  try { if (quyTrinh && !isSystemProcess(quyTrinh)) live?.publish({ loai: 'gui', quyTrinh }) } catch (err) { log.error(err) }
  return row
}
app.startRequest = startRequest

app.post('/api/requests', async (req): Promise<CreateRequestResponse> => {
  const { processId, values } = req.body as { processId?: unknown; values?: unknown } ?? {}
  const svc = await bffToken()
  await requireLatest(svc, await startableDefinition(svc, req.user, processId))
  return startRequest(svc, req.user.username, String(processId), values, req.log)
})

app.get('/api/requests', async (req): Promise<RequestsResponse> => {
  const rows = await gw<RequestRow[]>(req.user.token, '/data/requests?order=created_at.desc&limit=50')
  const svc = await bffToken()
  const { terms } = await loadConfig(gw, svc, req.log)
  // Whether a definition issues a document: read once per definition per call, only for requests that ended approved
  // without one. An unreadable definition keeps the old wording.
  const issues = new Map<string, Promise<boolean>>()
  const hasIssue = (definitionId: string): Promise<boolean> => {
    if (!issues.has(definitionId)) issues.set(definitionId, definitionXml(svc, definitionId)
      .then((doc) => [...flowGraph(doc).nodes.values()].some((n) => n.issue))
      .catch((err) => { req.log.warn({ err, definition: definitionId }, 'definition unreadable for guidance'); return true }))
    return issues.get(definitionId)!
  }
  // shortcut: 2-3 workflow calls per row; fine for 50 rows, use one Flowable query when lists grow.
  return Promise.all(rows.map(async (r) => {
    const pid = enc(r.process_instance_id)
    const [hist, vars] = await Promise.all([
      gw<FlowableHistoricInstance>(svc, `/workflow/history/historic-process-instances/${pid}`),
      gw<{ data: FlowableHistoricVarItem[] }>(svc, `/workflow/history/historic-variable-instances?processInstanceId=${pid}&size=1000`),
    ])
    const v = Object.fromEntries(vars.data.map((x) => [x.variable.name, x.variable.value]))
    // Rows from before only the BFF could write them may point at any process, so a row only counts for its initiator.
    if (v.initiator !== req.user.username) return null
    let status: string, currentTask: FlowableTask | null = null
    if (hist.endTime) status = outcomeOf(hist.endActivityId) === 'approved' ? 'Đã duyệt' : 'Từ chối'
    else {
      currentTask = (await gw<{ data: FlowableTask[] }>(svc, `/workflow/runtime/tasks?processInstanceId=${pid}`)).data[0] ?? null
      status = currentTask?.name ?? `${T(terms, 'hoSo')} đang được xử lý`
    }
    const issue = hist.endTime && outcomeOf(hist.endActivityId) === 'approved' && !v.documentId ? await hasIssue(hist.processDefinitionId) : true
    return { ...r, title: v.title as string ?? r.title, process: instanceProcess(hist), status, done: Boolean(hist.endTime), running: !hist.endTime && !currentTask, comment: v.comment,
      taskId: currentTask && currentTask.assignee === req.user.username ? currentTask.id : null,
      escalation: escalationOf(v, currentTask),
      guidance: requestGuidance(hist, v, currentTask, terms, { hasIssue: issue }), revisions: parseRevisions(v.revisionHistory, terms),
    }
  })).then((list) => list.filter(Boolean) as RequestListItem[])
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
  const canViewMarketingTimeline = keyOf(hist.processDefinitionId) === 'duyet-truyen-thong'
    && req.user.roles.some((r) => r === 'ban-giam-doc' || r === 'quan-tri-he-thong' || r === 'quan-tri-quy-trinh' || r.startsWith('tp-') || r.startsWith('truong-'))
  if (v.initiator !== req.user.username && !canViewMarketingTimeline) throw new HttpError(403, `Bạn không có quyền xem ${t(terms, 'hoSo')} này`)
  const done = Boolean(hist.endTime)
  const [task, doc, tickets] = await Promise.all([
    done ? null : gw<{ data: FlowableTask[] }>(svc, `/workflow/runtime/tasks?processInstanceId=${pid}`).then((r) => r.data[0] ?? null),
    definitionXml(svc, hist.processDefinitionId),
    // The request's own history still reads when the ticket table cannot.
    gw<Parameters<typeof phieuEvents>[0]>(svc, `/data/phieu_du_lieu?ho_so=eq.${pid}&select=phong_ban,trang_thai,tao_luc,doi_luc,khop_luc&order=id`)
      .catch((err) => { req.log.warn({ err, pid: (req.params as { pid: string }).pid }, 'tickets unreadable for the timeline'); return [] }),
  ])
  const trail = parseTrail(v.approvalTrail)
  const graph = flowGraph(doc)
  const steps = planSteps(graph, { trail, current: task?.taskDefinitionKey ?? null, ended: done, approved: outcomeOf(hist.endActivityId) === 'approved' })
  // A re-issued document replaces the one the process recorded: the newest of the request is the one to open.
  const [newest] = v.documentId ? await gw<{ id: string }[]>(svc, `/data/documents?process_instance_id=eq.${pid}&select=id&order=issued_at.desc&limit=1`) : []
  const documentId = newest?.id ?? (v.documentId as string || null)
  const seals = await sealsOf(gw, svc, (req.params as { pid: string }).pid, req.log) as TimelineSeal[]
  const events: TimelineEvent[] = [
    { at: hist.startTime as string, text: `Gửi ${t(terms, 'deNghi')}` },
    ...parseRevisions(v.revisionHistory, terms).map((r) => ({ at: r.at, text: `Bổ sung ${t(terms, 'hoSo')}` })),
    ...trail.map((r) => ({ at: r.at as string, text: trailLine(r) })),
    ...(documentId && hist.endTime ? [{ at: hist.endTime, text: `Đã cấp ${t(terms, 'vanBan')}` }] : []),
    ...phieuEvents(tickets) as TimelineEvent[],
  ].filter((e) => e.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const status = done ? (outcomeOf(hist.endActivityId) === 'approved' ? 'Đã duyệt' : 'Từ chối') : task?.name ?? `${T(terms, 'hoSo')} đang được xử lý`
  // How long the open step has waited; a task without a readable createTime has no waiting line.
  const since = Date.parse(task?.createTime!)
  const waitingSince = Number.isFinite(since) ? new Date(since).toISOString() : null
  const overdue = waitingSince !== null && Date.now() - since >= OVERDUE_HOURS * 3600_000
  return { processInstanceId: (req.params as { pid: string }).pid, process: instanceProcess(hist), title: v.title ?? null, status, done, running: !done && !task, waitingSince, overdue,
    taskId: task && task.assignee === req.user.username ? task.id : null, documentId, steps, progress: progressOf(steps, graph), events, seals }
})

app.get('/api/requests/:pid/vietqr', async (req) => {
  const svc = await bffToken()
  const rawPid = String((req.params as { pid: string }).pid ?? '').trim()
  const pid = enc(rawPid)
  const [hist, vars] = await Promise.all([
    gw<FlowableHistoricInstance>(svc, `/workflow/history/historic-process-instances/${pid}`).catch((e: { status?: number }) => {
      throw e.status === 404 ? new HttpError(404, 'Không tìm thấy hồ sơ') : e
    }),
    gw<{ data: FlowableHistoricVarItem[] }>(svc, `/workflow/history/historic-variable-instances?processInstanceId=${pid}&size=1000`),
  ])
  const v = Object.fromEntries(vars.data.map((x) => [x.variable.name, x.variable.value]))
  const canView = v.initiator === req.user.username
    || req.user.roles.includes('ban-giam-doc')
    || req.user.roles.includes('quan-tri-he-thong')
  if (!canView) throw new HttpError(403, 'Bạn không có quyền xem mã thanh toán này')

  const approved = Boolean(hist.endTime) && outcomeOf(hist.endActivityId) === 'approved'
  const soTien = Number(v.soTien ?? 0)
  if (!approved || !Number.isFinite(soTien) || soTien <= 0) {
    throw new HttpError(404, 'Hồ sơ chưa được duyệt chi hoặc không có khoản thanh toán')
  }

  const mstNcc = String(v.mstNcc ?? '').trim()
  let tenNcc = String(v.ncc_ten ?? v.ncc_ten_nha_cung_cap ?? '').trim()
  let rawStk = String(v.ncc_stk ?? v.ncc_so_tai_khoan ?? '').trim()

  if (mstNcc && !rawStk) {
    const mh = await gw<Array<{ ten?: string; stk?: string }>>(svc, `/data/mh_ncc?mst=eq.${enc(mstNcc)}&limit=1`).catch(() => [])
    if (mh?.[0]?.stk) {
      rawStk = String(mh[0].stk)
      tenNcc = tenNcc || String(mh[0].ten ?? '')
    } else {
      const ext = await gw<Array<{ ten_nha_cung_cap?: string; so_tai_khoan?: string }>>(
        svc,
        `/data/ngoai_nha_cung_cap?ma_so_thue=eq.${enc(mstNcc)}&limit=1`,
      ).catch(() => [])
      if (ext?.[0]?.so_tai_khoan) {
        rawStk = String(ext[0].so_tai_khoan)
        tenNcc = tenNcc || String(ext[0].ten_nha_cung_cap ?? '')
      }
    }
  }

  const stk = rawStk.replace(/\D/g, '')
  const env = ctx.deps?.env ?? process.env
  const maNganHang = (env.VIETQR_DEFAULT_BIN || '970407').trim()
  const noiDung = `TT ${String(v.title ?? rawPid).slice(0, 42)}`
  const chuoiQr = taoChuoiVietQr({ maNganHang, soTaiKhoan: stk, soTien: Math.round(soTien), noiDung })
  if (!chuoiQr) throw new HttpError(404, 'Nhà cung cấp chưa có số tài khoản hợp lệ để tạo mã VietQR')

  const qrDataUrl = await QRCode.toDataURL(chuoiQr, { width: 280, margin: 1 })
  return {
    chuoiQr,
    qrDataUrl,
    tenNcc: tenNcc || (mstNcc ? `MST ${mstNcc}` : 'Nhà cung cấp'),
    stk,
    maNganHang,
    soTien: Math.round(soTien),
    noiDung,
  }
})

function taskFormFromXml(doc: Document | null | undefined, taskDefinitionKey: string | undefined): Array<{ id: string | null; writable: boolean }> | null {
  if (!doc || !taskDefinitionKey) return null
  const el = byTag(doc, NS.bpmn, 'userTask').find((u) => u.getAttribute('id') === taskDefinitionKey)
  if (!el) return null
  return byTag(el, NS.flowable, 'formProperty').map((p) => ({
    id: p.getAttribute('id'),
    writable: p.getAttribute('writable') !== 'false',
  }))
}

app.get('/api/tasks', async (req): Promise<TasksResponse> => {
  const svc = await bffToken()
  // Every open task, page by page: a reviewer with more than one page still reaches the oldest (and overdue) ones.
  // shortcut: stops at 2000 tasks per query, move to a paged inbox if one person ever holds more.
  const query = async (body: Record<string, unknown>): Promise<{ data: FlowableTask[] }> => {
    const data: FlowableTask[] = []
    for (let start = 0; start < 2000; start += 100) {
      const page = await gw<{ data: FlowableTask[] }>(svc, '/workflow/query/tasks', { method: 'POST', body: { ...body, withoutCategory: true, includeProcessVariables: true, start, size: 100, sort: 'createTime', order: 'desc' } })
      data.push(...page.data)
      if (page.data.length < 100) break
    }
    return { data }
  }
  const [byGroup, mine, standIn, defs] = await Promise.all([query({ candidateGroupIn: req.user.roles }), query({ assignee: req.user.username }),
    query({ candidateUser: req.user.username }),
    gw<{ data: FlowableProcessDefinition[] }>(svc, '/workflow/repository/process-definitions?latest=true&size=100')])
  // A task of an older version is named after the latest version of its process.
  const names = new Map(defs.data.map((d) => [d.key, processName(d)]))
  // Newest first, like the requests list: the two queries overlap and come back in no shared order.
  const tasks = [...new Map([...byGroup.data, ...mine.data, ...standIn.data].map((t) => [t.id, t])).values()].sort((x, y) => Date.parse(y.createTime!) - Date.parse(x.createTime!))
  // Determine whether each step is a review step using the same isReview(form) rule as POST /api/tasks/batch,
  // reading each distinct BPMN definition at most once instead of fetching full task detail per row.
  const defIds = [...new Set(tasks.map((t) => t.processDefinitionId).filter(Boolean))]
  const docs = new Map<string, Document | null>(await Promise.all(defIds.map(async (id): Promise<[string, Document | null]> => [id, await definitionXml(svc, id).catch(() => null)])))
  const [levels, reviewFlags] = await Promise.all([
    // Advisory only: a level that cannot be computed (also an expense request without a valid amount) is null with impactFailed, so the inbox
    // tells it from a task the graph does not rate (null alone) and leaves it out of batch approval.
    ekg.levelsFor(req.user, tasks) as Promise<Map<string, { level?: string | null; failed?: boolean }>>,
    Promise.all(tasks.map(async (t) => {
      const xmlForm = taskFormFromXml(docs.get(t.processDefinitionId), t.taskDefinitionKey)
      if (xmlForm !== null) return isReview(xmlForm)
      return taskForm(svc, t.id).then((f) => (Array.isArray(f) ? isReview(f) : null)).catch(() => null)
    })),
  ])
  return tasks.map((t, i) => {
    const v = Object.fromEntries((t.variables ?? []).map((x) => [x.name, x.value]))
    const processKey = keyOf(t.processDefinitionId) || null
    return { id: t.id, name: t.name, taskDefinitionKey: t.taskDefinitionKey, createTime: t.createTime, title: v.title, initiator: v.initiator, aiVerdict: v.aiVerdict,
      // A review task of a case the caller sent: they cannot decide it (completeTask), so batch approval leaves it out.
      ownRequest: !t.assignee && v.initiator === req.user.username,
      escalation: escalationOf(v, t), processKey, process: names.get(processKey!) ?? null, impactLevel: levels.get(t.id)?.level ?? null,
      impactFailed: levels.get(t.id)?.failed ?? false, review: reviewFlags[i] }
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
  const v = Object.fromEntries(vars.map((x) => [x.name, x.value]))
  // Department data is for reviewers and staff steps: the requester's supplement step gets none.
  const review = isReview(form)
  // A staff step: candidate groups, no decision, no assignee (spec §7 #3). Its people need the department data too.
  const staff = !review && (!task.assignee || task.category === HANG_CHO)
  let linked: LinkedBlock[] = [], rule: RuleResult | null = null, staffValues: TaskStaffStep[] = [], ghi: TaskWriteSummary[] = []
  let docP: Promise<Document> | null = null, sourcesP: Promise<SourceRegistry> | null = null
  const docOf = (): Promise<Document> => (docP ??= definitionXml(svc, pi.processDefinitionId))
  const sourcesOf = (): Promise<SourceRegistry> => (sourcesP ??= labelledSources(svc))
  if (review) rule = ruleOf(v)
  if (review || staff) {
    try {
      linked = linkedData(dataObjects(await docOf()), v, await sourcesOf())
    } catch (e) {
      // A bad lookup declaration or an unreachable registry must not hide the task itself.
      req.log.warn({ err: e, task: task.id }, 'linked data unavailable')
    }
  }
  // A reviewer's own form is the decision and its comment: hints are for staff steps and the requester's supplement step.
  let hints = new Map<string, string>()
  if (!review) {
    try { hints = fieldHints(dataObjects(await docOf())) } catch (e) { req.log.warn({ err: e, task: task.id }, 'field hints unavailable') }
  }
  if (review) {
    try {
      const doc = await docOf()
      const kinds = deviceFieldsOf(doc)
      staffValues = staffData(doc, v).map((st) => ({ ...st, fields: st.fields.map((f) => (Object.hasOwn(kinds, f.id!) ? { ...f, device: kinds[f.id!] } : f)) }))
    } catch (e) { req.log.warn({ err: e, task: task.id }, 'staff data unavailable') }
    if (!isSystemProcess(pi.processDefinitionId)) {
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
  return {
    id: task.id,
    processInstanceId: task.processInstanceId,
    taskDefinitionKey: task.taskDefinitionKey,
    name: task.name,
    process: instanceProcess(pi),
    processKey: keyOf(pi.processDefinitionId) || null,
    initiator: v.initiator,
    // The web shows a notice instead of the decision buttons (completeTask is the real guard).
    ownRequest: review && v.initiator === req.user.username,
    // A reviewer decides afresh each round: Flowable fills a property from the variable of the same name, which after a
    // supplement round is the earlier decision ('bo-sung') and question (kept apart in lastComment). The requester's
    // supplement step keeps their earlier answers to edit.
    form: withHints(form.map((p) => ({ ...p, value: review && p.writable ? '' : p.value ?? v[p.id] ?? '' })), hints),
    details: describe(start, vars),
    // The AI label helps whoever decides; the requester's supplement step never shows it.
    ai: (review || staff) && v.aiVerdict ? { verdict: v.aiVerdict, review: v.aiReview, ...(v.aiNgoai as boolean && { aiNgoai: true as const }) } : null,
    ruleReasons: v.ruleReasons || null,
    issueError: v.issueError || null,
    escalation: escalationOf(v, task),
    lastComment: v.comment ?? null,
    changes: shownChanges(start, v.supplementChanges ? JSON.parse(v.supplementChanges as string) : []),
    revisions: parseRevisions(v.revisionHistory, await words()).map((r) => ({ ...r, changes: shownChanges(start, r?.changes) })),
    linked,
    rule,
    mode: review ? 'review' : staff ? 'staff' : 'supplement',
    staffData: staffValues,
    ghi,
    // The web asks for a passkey before it submits (completeTask is the real guard).
    needsPasskey: await passkeyTask(svc, task).catch((err) => { req.log.warn({ err, task: task.id }, 'passkey step unreadable'); return true }),
  }
})

// Whether the signed-in person has a passkey registered: asking Keycloak to step up without one ends on its error page.
app.get('/api/me/passkey', async (req): Promise<PasskeyStatusResponse> => {
  let res: IdpResponse | null
  try { res = await idp(`/users/${enc(req.user.id)}/credentials`) } catch { res = null }
  if (!res || res.status !== 200 || !Array.isArray(res.body)) throw new HttpError(503, 'Chưa kiểm tra được passkey')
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
  return clarify(describe(await startForm(svc, pi.processDefinitionId), vars) as Parameters<typeof clarify>[0], v.aiReview as string ?? '', { log: req.log, huong })
})

app.post('/api/tasks/:id', async (req): Promise<TaskCompleteResponse> => {
  const troLy = troLyOf(req.body)
  const chamSoc = chamSocOf(req.body)
  const phuongAnChon = phuongAnChonOf(req.body)
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, (req.params as { id: string }).id)
  const rawValues = (req.body as { values?: Record<string, unknown> } | null)?.values
  let submitValues: unknown = rawValues && typeof rawValues === 'object' && !Array.isArray(rawValues) && 'phuongAnChon' in rawValues
    ? Object.fromEntries(Object.entries(rawValues).filter(([k]) => k !== 'phuongAnChon'))
    : rawValues
  // A confirmation of the knowledge graph is checked against its proposal first (spec 2, C6).
  if (isSystemProcess(task.processDefinitionId)) await lienThong.check(svc, task, rawValues ?? {})
  const procKey = keyOf(task.processDefinitionId)
  if (procKey === 'duyet-truyen-thong' && rawValues && typeof rawValues === 'object') {
    const rows = await gw<Array<{
      id: string
      phuong_an_chon: 'A' | 'B'
      poster_key: string | null
      kiem_soat?: { A?: { loi?: unknown[] }; B?: { loi?: unknown[] } }
    }>>(svc, `/data/bai_truyen_thong?process_instance_id=eq.${enc(task.processInstanceId)}&limit=1`).catch(() => [])
    const bai = rows?.[0]
    if (bai && rawValues.decision === 'duyet') {
      const chon = phuongAnChon ?? bai.phuong_an_chon
      const loiCount = bai.kiem_soat?.[chon]?.loi?.length ?? 0
      if (loiCount > 0) {
        throw new HttpError(
          400,
          `Phương án ${chon} còn ${loiCount} lỗi quy chế/EKG — hãy dùng AI sửa nhanh, đổi phương án hoặc trả về chỉnh sửa trước khi duyệt đăng`,
        )
      }
    }
    if (bai && task.taskDefinitionKey === 'supplement') {
      const chon = bai.phuong_an_chon === 'B' ? 'B' : 'A'
      submitValues = {
        ...(submitValues && typeof submitValues === 'object' ? submitValues as Record<string, unknown> : rawValues),
        soLoiQuyChe: bai.kiem_soat?.[chon]?.loi?.length ?? 0,
        coPoster: bai.poster_key ? 'co' : 'khong',
      }
    }
  }
  await completeTask(svc, req.user, task, submitValues, { troLy, chamSoc, phuongAnChon })
  if (procKey === 'duyet-truyen-thong' && rawValues?.decision === 'tu-choi') {
    await gw(svc, `/data/bai_truyen_thong?process_instance_id=eq.${enc(task.processInstanceId)}`, {
      method: 'PATCH',
      body: { trang_thai: 'tu-choi', cap_nhat_luc: new Date().toISOString() },
    }).catch(() => {})
  }
  return { ok: true }
})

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

// Optional customer follow-up flag for AI customer-channel decisions (kept out of BPMN form properties so Canvas stays editable).
function chamSocOf(body: unknown): 'co' | 'khong' {
  const c = (body as { chamSoc?: unknown } | null)?.chamSoc
  if (c === undefined || c === null || c === '') return 'khong'
  if (c === 'co' || c === 'khong') return c
  throw new HttpError(400, 'Giá trị chăm sóc không hợp lệ')
}

// Optional A/B variant choice for duyet-truyen-thong (kept out of BPMN form properties so Canvas stays editable).
function phuongAnChonOf(body: unknown): 'A' | 'B' | undefined {
  const b = body as { phuongAnChon?: unknown; values?: Record<string, unknown> } | null
  const raw = b?.phuongAnChon !== undefined ? b.phuongAnChon : b?.values?.phuongAnChon
  if (raw === undefined || raw === null || raw === '') return undefined
  if (raw === 'A' || raw === 'B') return raw
  throw new HttpError(400, 'Phương án chọn không hợp lệ')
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
    if (e instanceof HttpError && e.status === 404 && e.code === 'TASK_CLOSED') {
      return { id, closed: true, message: e.message }
    }
    throw e
  })
  const done: string[] = []
  const skipped: BatchSkippedItem[] = []
  const unconfirmed: BatchUnconfirmedItem[] = []
  // Sequential on purpose: a failure on one task is reported for that id and does not abort the rest.
  for (const entry of checked) {
    if (entry.closed) {
      skipped.push({ id: entry.id, message: entry.message, closed: true })
      continue
    }
    const { task } = entry
    try {
      if (isSystemProcess(task.processDefinitionId)) {
        skipped.push({ id: task.id, message: `Việc "${task.name}" là xác nhận liên thông, hãy mở để xử lý` })
        continue
      }
      if (keyOf(task.processDefinitionId) === 'duyet-truyen-thong') {
        skipped.push({ id: task.id, message: 'Bài truyền thông cần mở xem trước trước khi duyệt' })
        continue
      }
      const form = await readTaskForm(svc, task.id)
      const vars = await gw<FlowableVariable[]>(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)
      const verdict = vars.find((v) => v.name === 'aiVerdict')?.value
      if (!isReview(form)) {
        skipped.push({ id: task.id, message: `Việc "${task.name}" không phải bước duyệt, hãy mở để xử lý` })
        continue
      }
      // One touch decides one request (device spec 4.3): a passkey step is never approved in bulk.
      if (await passkeyTask(svc, task)) {
        skipped.push({ id: task.id, message: 'Bước này cần xác nhận bằng passkey, hãy duyệt từng hồ sơ.' })
        continue
      }
      if (verdict !== 'hop-le') {
        skipped.push({ id: task.id, message: `${await W('hoSo')} chưa được AI xác nhận là hợp lệ, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      // A request that would cost the organization much is read one by one, never approved in bulk (spec B7).
      const impact = await ekg.levelOf(req.user, task, varsOf(vars)) as { level?: string | null; failed?: boolean } | null
      if (impact?.failed) {
        skipped.push({ id: task.id, message: `Chưa tính được mức tác động, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      if (impact?.level === 'cao' || impact?.level === 'nghiem-trong') {
        skipped.push({ id: task.id, message: `Mức tác động ${LEVEL_LABEL[impact.level]}, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      await completeTask(svc, req.user, task, { ...values, decision: 'duyet' }, { troLy })
      done.push(task.id)
    } catch (e) {
      if (e instanceof HttpError) req.log.warn({ err: e }, 'batch item skipped')
      else req.log.error({ err: e, detail: (e as { detail?: unknown }).detail }, 'batch item failed')
      if (e instanceof HttpError && e.code === 'TASK_UNCONFIRMED') {
        unconfirmed.push({ id: task.id, message: e.message })
      } else {
        const closed = e instanceof HttpError && e.code === 'TASK_CLOSED'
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

// Requests this user approved that are still running, with where they wait (e.g. moved up to Ban Giám đốc).
app.get('/api/handled', async (req): Promise<HandledResponse> => {
  const svc = await bffToken()
  const list = await gw<{ data: FlowableHistoricInstance[] }>(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: {
    finished: false, includeProcessVariables: true, size: 50, sort: 'startTime', order: 'desc',
    variables: [{ name: 'approvers', value: `%,${req.user.username},%`, operation: 'like', type: 'string' }],
  } })
  return Promise.all(list.data.map(async (h) => {
    const v = Object.fromEntries((h.variables ?? []).map((x) => [x.name, x.value]))
    const current = (await gw<{ data: FlowableTask[] }>(svc, `/workflow/runtime/tasks?processInstanceId=${enc(h.id!)}`)).data[0] ?? null
    return { processInstanceId: h.id!, process: instanceProcess(h), title: v.title ?? null, waitingFor: current?.name ?? 'Đang xử lý tự động',
      escalation: escalationOf(v, current), issueError: v.issueError || null }
  }))
})

app.post('/api/files', async (req): Promise<UploadFileResponse> => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Chỉ nhận PDF, PNG, JPEG hoặc TXT, tối đa 10 MB')
  let name = String(req.headers['x-file-name'] ?? 'tep')
  try { name = decodeURIComponent(name) } catch { /* keep the raw header; it is sanitised below */ }
  name = name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 100)
  // An empty or dots-only name would give a key that KEY (and so the download route) refuses.
  if (!/[^.]/.test(name)) name = 'tep'
  const key = `${randomUUID()}/${name}`
  await screenUpload(req.body, { name, user: req.user.username, log: req.log })
  await putFile(key, req.body as Buffer<ArrayBuffer>, req.headers['content-type']!, req.user.username)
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
  reply.header('Content-Type', res.headers.get('content-type') ?? 'application/octet-stream')
  return reply.send(Buffer.from(await res.arrayBuffer()))
})
}
