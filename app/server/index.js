// SPDX-License-Identifier: Apache-2.0
// BFF for the approvals app (Tier 2). Users read /data with their own token (row-level security);
// workflow calls use the platform service token, so every access check on tasks happens here.
import { randomUUID } from 'node:crypto'
import { readdirSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import Fastify from 'fastify'
import fastifyStatic from '@fastify/static'
import rateLimit from '@fastify/rate-limit'
import { HttpError, toVariables, describe, shownValue, processName } from './forms.js'
import * as platform from './platform.js'
import { canStart } from './catalog.js'
import * as agent from './agent.js'
import { startWorker } from './workers.js'
import { readAttachment } from './pdftext.js'
import { screenHandler, docTypeNames, reviewContent as screenContent, verdictFrom } from './screening.js'
import { issueHandler } from './issuing.js'
import { parseAnchor } from './anchors.js'
import { DEMO_DATA, ORG_NAME } from './documents.js'
import { validateDraft, requestGuidance, revisionVariables, parseRevisions } from './assistance.js'
import { definitionConfig, screeningConfig, parseXml, byTag, NS, dataObjects, processMeta } from './definition.js'
import { flowGraph, graphJson, planSteps, progressOf, outcomeOf } from './progress.js'
import { userRoutes } from './users.js'
import { orgRoutes } from './org.js'
import { chatRoutes } from './chat.js'
import { appRoutes } from './apps.js'
import { startChatNotifier } from './chat-notify.js'
import { operationsBoard } from './operations.js'
import { builderRoutes, checkUploadedSpec } from './builder-routes.js'
import { cleanupDraftsLater } from './builder-try.js'
import { linkedData, ruleOf, withOrgLabels, staffData } from './linked.js'
import { runLookups, loadSources, lookupHandler } from './lookup.js'
import { executeDecision } from './rules.js'
import { deployBundled, deployPackage, checkPackageFiles, uploadedFiles } from './deploy.js'
import { previewPackage } from './preview.js'
import { validatePackage } from './validate.js'
import { packageToGraph } from './canvas-codec.js'
import { canvasRoutes } from './canvas-routes.js'
import { clearOrgCache } from './canvas-org.js'
import { checkGraph, checkGraphShape } from './canvas-check.js'
import { templateLabel, availableTemplates } from './templates.js'
import { suggestRoutes } from './builder-suggest.js'
import { ADMIN_ROLE, NOT_ADMIN, manages, uploadRefusal } from './ownership.js'
import { summarize, chooseView, periodBounds, DAYS, trailLine } from './overview.js'
import { validateConfig, configFrom, t, T } from './terms.js'
import { loadConfig, clearConfigCache, CONFIG_ROLE } from './config.js'
import { clearStatusCache, isSystemAdmin, measureStatus } from './status.js'

const ROOT = fileURLToPath(new URL('..', import.meta.url))
const MAX_UPLOAD = 10 * 1024 * 1024
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const UPLOAD_TYPES = new Set(['application/pdf', 'image/png', 'image/jpeg', 'text/plain'])
const enc = encodeURIComponent
// Flowable's documented maximum page size; a query with more results marks the overview as limited (spec §9.3).
const QUERY_LIMIT = 1000
// Document ids per PostgREST id=in.(…) read: 100 UUIDs keep the URL near 4 KB.
const ID_CHUNK = 100
const ID_READS = 4
const varsOf = (list) => Object.fromEntries((list ?? []).map((x) => [x.name, x.value]))
const keyOf = (definitionId) => String(definitionId ?? '').split(':')[0] || null
// A nameless process is called by its key (forms.js processName); an instance carries only its definition id.
const instanceProcess = (h) => h?.processDefinitionName || keyOf(h?.processDefinitionId)
const hasApprover = (approvers, username) => String(approvers ?? '').includes(`,${username},`)
const managersOf = (doc) => processMeta(dataObjects(doc)).managers

export async function buildApp(deps = {}) {
const { verifyUser, bffToken, gw, idp, putFile, getFile } = { ...platform, ...deps }
// Seams so a test can make the canvas read or check fail.
// The packages deployBundled puts back at startup (only with DEMO_DATA): editing one is overwritten when the bundle changes.
const bundledStems = () => (DEMO_DATA ? readdirSync(join(ROOT, 'processes')).filter((f) => f.endsWith('.bpmn20.xml')).map((f) => f.slice(0, -'.bpmn20.xml'.length)) : [])
const { canvasRead = packageToGraph, canvasCheck = checkGraph, bundledKeys = new Set(bundledStems()) } = deps
// A test's fake gateway must not meet another test's value.
clearConfigCache()
clearStatusCache()
clearOrgCache()
// The organization's word at the moment a text is built. Cached, and never fails.
const words = async () => (await loadConfig(gw, await bffToken(), app.log)).terms
const w = async (key) => t(await words(), key)
const W = async (key) => T(await words(), key)
const { draftForm, suggestClarification, summarizeObstacles } = { ...agent, ...deps }
const reviewContent = deps.reviewContent ?? screenContent
// Trust one hop (APISIX, hop 0; port 8000 is not published to the host) so rate-limit reads the client IP APISIX
// appended at the end of X-Forwarded-For, not an entry the client forged. (In Fastify 5 a numeric `trustProxy: 1`
// returns `() => false` in lib/request.js, so the 1-hop predicate `(_ip, hop) => hop < 1` is required.)
const app = Fastify({ logger: deps.logger ?? true, trustProxy: (_ip, hop) => hop < 1 })
const aiLimit = { config: { rateLimit: { max: 10, timeWindow: '1 minute' } } }

// global: false, so only routes that opt in with config.rateLimit are limited.
await app.register(rateLimit, { global: false })

app.addContentTypeParser([...UPLOAD_TYPES], { parseAs: 'buffer', bodyLimit: MAX_UPLOAD }, (_req, body, done) => done(null, body))

app.setErrorHandler((err, req, reply) => {
  const status = err.status ?? err.statusCode ?? 500
  if (status >= 500) req.log.error({ err, detail: err.detail }, 'request failed')
  // HttpError messages are written for users; anything else may leak internals.
  const ours = err instanceof HttpError || status < 500
  reply.code(status).send({ message: ours ? err.message : 'Lỗi hệ thống, vui lòng thử lại' })
})

// The matched route decides, not the raw URL: '/%61pi/me' is routed to '/api/me'. The raw prefix
// still counts so unknown /api/ paths answer 401 rather than reaching the static files.
app.addHook('preHandler', async (req) => {
  if (req.routeOptions.url?.startsWith('/api/') || req.url.startsWith('/api/')) req.user = await verifyUser(req.headers.authorization)
})

const startForm = async (svc, processId) =>
  (await gw(svc, `/workflow/form/form-data?processDefinitionId=${enc(processId)}`)).formProperties
const taskForm = async (svc, taskId) => (await gw(svc, `/workflow/form/form-data?taskId=${enc(taskId)}`)).formProperties
const rawXml = (svc, definitionId) => gw(svc, `/workflow/repository/process-definitions/${enc(definitionId)}/resourcedata`, { raw: true })
const definitionXml = async (svc, definitionId) => parseXml(await rawXml(svc, definitionId))

// The source registry with unit names and approval-group labels for people to read; the plain one if the org tables fail.
async function labelledSources(svc) {
  const [sources, units, roles] = await Promise.all([loadSources(gw, svc), gw(svc, '/data/ns_don_vi?select=ma_dv,ten'), gw(svc, '/data/vai_tro?select=ma,ten')]
    .map((p, i) => (i ? p.catch((e) => { app.log.warn({ err: e }, 'org labels unavailable'); return null }) : p)))
  return units && roles ? withOrgLabels(sources, units, roles) : sources
}

// A task is visible to its assignee or to members of its candidate groups. task.groups feeds lastApproverGroup.
async function allowedTask(svc, user, taskId) {
  const [task, links] = await Promise.all([
    gw(svc, `/workflow/runtime/tasks/${enc(taskId)}`).catch((e) => {
      throw e instanceof HttpError && e.status === 404 ? new HttpError(404, 'Việc này đã được xử lý hoặc không còn chờ duyệt') : e
    }),
    gw(svc, `/workflow/runtime/tasks/${enc(taskId)}/identitylinks`),
  ])
  task.groups = links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group)
  if (task.assignee === user.username || task.groups.some((g) => user.roles.includes(g))) return task
  throw new HttpError(403, 'Bạn không có quyền xử lý việc này')
}

// Supplement changes are stored raw (as entered); people read them like the details, field by field.
const shownChanges = (props, changes) => (Array.isArray(changes) ? changes : []).map((c) => {
  const p = props.find((x) => x.id === c?.id)
  return p ? { ...c, before: shownValue(p, c.before), after: shownValue(p, c.after) } : c
})

// A review step is any user task whose form has a writable `decision` field (BPMN convention).
const isReview = (form) => form.some((p) => p.id === 'decision' && p.writable)
const parseTrail = (value) => { try { const t = JSON.parse(value || '[]'); return Array.isArray(t) ? t : [] } catch { return [] } }
// Shown when a later rule check moved an already-approved request to a higher level.
const escalationOf = (v, current) => (current && v.approvers && v.lyDoChuyenCap ? v.lyDoChuyenCap : null)

// Returns the definition when the user may start it; hidden processes answer 403 on every route.
async function startableDefinition(svc, user, processId) {
  const [def, links] = await Promise.all([
    gw(svc, `/workflow/repository/process-definitions/${enc(String(processId))}`),
    gw(svc, `/workflow/repository/process-definitions/${enc(String(processId))}/identitylinks`),
  ])
  if (!canStart(links, user.roles)) throw new HttpError(403, `Bạn không được khởi tạo ${await w('quyTrinh')} này`)
  return def
}

app.get('/healthz', async () => ({ ok: true }))

app.get('/api/me', async (req) => ({ username: req.user.username, roles: req.user.roles }))

app.get('/api/roles', async () => gw(await bffToken(), '/data/vai_tro?select=ma,ten,phong_ban&order=ma'))

// No service token is one more failed read for loadConfig, which warns and answers the last value or the defaults.
app.get('/api/config', async (req) => loadConfig(gw, await bffToken().catch(() => null), req.log))

// The whole organization's name and words: not for a process administrator (spec §4.6).
app.put('/api/admin/config', async (req) => {
  if (!req.user.roles.includes(CONFIG_ROLE)) throw new HttpError(403, 'Bạn không có quyền đổi cài đặt của tổ chức')
  const fields = validateConfig(req.body, ORG_NAME)
  const [row] = await gw(await bffToken(), '/data/cau_hinh?on_conflict=id', {
    method: 'POST',
    prefer: 'resolution=merge-duplicates,return=representation',
    body: { id: true, ...fields, cap_nhat_luc: new Date().toISOString(), cap_nhat_boi: req.user.username },
  })
  const config = configFrom(row, ORG_NAME)
  clearConfigCache(config)
  req.log.info({ by: req.user.username }, 'settings changed')
  return config
})

// The catalog: what each startable process is, who may send it, its review steps from the start and what it issues.
// managers (quanLyNhom) stays on the server: it only decides who administers the process.
app.get('/api/processes', async (req) => {
  const svc = await bffToken()
  const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&suspended=false&size=100&sort=name')
  // shortcut: a few calls per definition; fine for a handful of processes.
  const rows = await Promise.all(defs.data.map(async (d) => {
    // Gateway calls fail the request (an outage must not look like an empty catalog); only a definition that cannot be
    // read or derived is skipped.
    const links = await gw(svc, `/workflow/repository/process-definitions/${enc(d.id)}/identitylinks`)
    if (!canStart(links, req.user.roles)) return null
    const [fields, xml] = await Promise.all([startForm(svc, d.id), rawXml(svc, d.id)])
    try {
      const doc = parseXml(xml)
      const objects = dataObjects(doc)
      const { description, department } = processMeta(objects)
      const starters = links.filter((l) => l.type === 'candidate' && l.group).map((l) => l.group)
      const steps = planSteps(flowGraph(doc)).filter((s) => s.state !== 'current').map(({ id, name, state }) => ({ id, name, state }))
      return { id: d.id, key: d.key, name: processName(d), fields, description, department, starters, steps, document: templateLabel(objects.documentTemplate) }
    } catch (err) {
      // One definition whose BPMN cannot be read must not empty the whole catalog.
      req.log.warn({ err, definition: d.id }, 'process skipped in the catalog')
      return null
    }
  }))
  return rows.filter(Boolean)
})

// A form opened on an old version still names it: without this, a process that just gained an approver would keep
// accepting requests on the old path. Only these two routes: an old id on /agent/draft is harmless.
// Staff read this, so the message follows the organization's word for a process.
async function requireLatest(svc, def) {
  const latest = (await gw(svc, `/workflow/repository/process-definitions?key=${enc(def.key)}&latest=true`)).data?.[0]
  if (latest && latest.id !== def.id) throw new HttpError(409, `${await W('quyTrinh')} vừa được cập nhật, hãy tải lại biểu mẫu`)
}

app.post('/api/agent/draft', aiLimit, async (req) => {
  const { processId, text } = req.body ?? {}
  if (typeof text !== 'string' || !text.trim() || text.length > 2000) throw new HttpError(400, 'Hãy mô tả yêu cầu (tối đa 2000 ký tự)')
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId)
  return draftForm(processName(def), await startForm(svc, def.id), text)
})

app.post('/api/agent/preflight', aiLimit, async (req) => {
  const { processId, values } = req.body ?? {}
  const svc = await bffToken()
  const def = await startableDefinition(svc, req.user, processId)
  await requireLatest(svc, def)
  const props = await startForm(svc, def.id)
  const draft = validateDraft(props, values)
  const nextSteps = draft.missing.map((p) => `Hãy bổ sung ${p.name.toLowerCase()}.`)
  const config = await definitionConfig(gw, svc, def.id)
  const screening = screeningConfig(config)
  // The DMN may read any required field: run it only on a complete draft (a missing variable breaks the table).
  if ((!config.screeningRule && !screening) || draft.missing.length) {
    const review = config.screeningRule || screening ? 'Điền đủ các mục bắt buộc để kiểm tra điều kiện.' : `Chưa có bước kiểm tra trước cho ${await w('quyTrinh')} này.`
    return { missing: draft.missing, rule: null, ai: null, verdict: 'khong-kha-dung', review, nextSteps }
  }
  const formVars = [...toVariables(props.filter((p) => p.writable).map((p) => ({ ...p, required: false })), draft.values),
    { name: 'initiator', type: 'string', value: req.user.username }]
  const vars = { ...config, ...Object.fromEntries(formVars.map((v) => [v.name, v.value])) }
  const sources = await loadSources(gw, svc)
  const looked = await runLookups(gw, svc, vars, sources)
  // Criteria alone turn the AI on (the worker reads them with no rule too), so a missing rule only skips the DMN.
  const decided = config.screeningRule ? await executeDecision(gw, svc, config.screeningRule, [...formVars, ...looked]) : []
  const reasons = decided.map((r) => r.reason).filter(Boolean)
  const rule = { ok: !reasons.length, reasons }
  let ai
  if (screening) {
    const variables = { ...vars, ...Object.fromEntries(looked.map((v) => [v.name, v.value])) }
    try {
      ai = await reviewContent({ objects: config, vars: variables, formProps: props, sources }, { readAttachment: (key) => readAttachment(key, { getFile }) })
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

app.post('/api/requests', async (req) => {
  const { processId, values } = req.body ?? {}
  const svc = await bffToken()
  await requireLatest(svc, await startableDefinition(svc, req.user, processId))
  const props = await startForm(svc, String(processId))
  const draft = validateDraft(props, values, false)
  const variables = [...toVariables(props, draft.values), { name: 'initiator', type: 'string', value: req.user.username }]
  const pi = await gw(svc, '/workflow/runtime/process-instances', { method: 'POST', body: { processDefinitionId: processId, variables } })
  const title = variables.find((v) => v.name === 'title')?.value ?? pi.processDefinitionName ?? pi.processDefinitionId
  try {
    // Through the service token: only the BFF may write these rows (app/sql/001_app.sql), and the split check reads them.
    const [row] = await gw(svc, '/data/requests', {
      method: 'POST',
      body: { owner: req.user.username, process_instance_id: pi.id, process_key: pi.processDefinitionKey ?? String(processId).split(':')[0], title },
    })
    return row
  } catch (e) {
    // Without its row nobody could see the process, so undo it.
    await gw(svc, `/workflow/runtime/process-instances/${enc(pi.id)}`, { method: 'DELETE' }).catch((err) => req.log.error(err))
    throw e
  }
})

app.get('/api/requests', async (req) => {
  const rows = await gw(req.user.token, '/data/requests?order=created_at.desc&limit=50')
  const svc = await bffToken()
  const { terms } = await loadConfig(gw, svc, req.log)
  // Whether a definition issues a document: read once per definition per call, only for requests that ended approved
  // without one. An unreadable definition keeps the old wording.
  const issues = new Map()
  const hasIssue = (definitionId) => {
    if (!issues.has(definitionId)) issues.set(definitionId, definitionXml(svc, definitionId)
      .then((doc) => [...flowGraph(doc).nodes.values()].some((n) => n.issue))
      .catch((err) => { req.log.warn({ err, definition: definitionId }, 'definition unreadable for guidance'); return true }))
    return issues.get(definitionId)
  }
  // shortcut: 2-3 workflow calls per row; fine for 50 rows, use one Flowable query when lists grow.
  return Promise.all(rows.map(async (r) => {
    const pid = enc(r.process_instance_id)
    const [hist, vars] = await Promise.all([
      gw(svc, `/workflow/history/historic-process-instances/${pid}`),
      gw(svc, `/workflow/history/historic-variable-instances?processInstanceId=${pid}&size=1000`),
    ])
    const v = Object.fromEntries(vars.data.map((x) => [x.variable.name, x.variable.value]))
    // Rows from before only the BFF could write them may point at any process, so a row only counts for its initiator.
    if (v.initiator !== req.user.username) return null
    let status, currentTask = null
    if (hist.endTime) status = outcomeOf(hist.endActivityId) === 'approved' ? 'Đã duyệt' : 'Từ chối'
    else {
      currentTask = (await gw(svc, `/workflow/runtime/tasks?processInstanceId=${pid}`)).data[0] ?? null
      status = currentTask?.name ?? `${T(terms, 'hoSo')} đang được xử lý`
    }
    const issue = hist.endTime && outcomeOf(hist.endActivityId) === 'approved' && !v.documentId ? await hasIssue(hist.processDefinitionId) : true
    return { ...r, title: v.title ?? r.title, process: instanceProcess(hist), status, done: Boolean(hist.endTime), running: !hist.endTime && !currentTask, comment: v.comment,
      taskId: currentTask && currentTask.assignee === req.user.username ? currentTask.id : null,
      escalation: escalationOf(v, currentTask),
      guidance: requestGuidance(hist, v, currentTask, terms, { hasIssue: issue }), revisions: parseRevisions(v.revisionHistory, terms),
    }
  })).then((list) => list.filter(Boolean))
})

// Where one request stands: its planned steps (done from the approval trail, the open task, what is still ahead)
// and what happened to it. Only its initiator may read it, as in /api/requests.
app.get('/api/requests/:pid/timeline', async (req) => {
  const svc = await bffToken()
  const { terms } = await loadConfig(gw, svc, req.log)
  const pid = enc(req.params.pid)
  const [hist, vars] = await Promise.all([
    // Flowable answers 404 for an id it does not know; the user reads that the request does not exist.
    gw(svc, `/workflow/history/historic-process-instances/${pid}`).catch((e) => { throw e.status === 404 ? new HttpError(404, `Không tìm thấy ${t(terms, 'hoSo')}`) : e }),
    gw(svc, `/workflow/history/historic-variable-instances?processInstanceId=${pid}&size=1000`),
  ])
  const v = Object.fromEntries(vars.data.map((x) => [x.variable.name, x.variable.value]))
  if (v.initiator !== req.user.username) throw new HttpError(403, `Bạn không có quyền xem ${t(terms, 'hoSo')} này`)
  const done = Boolean(hist.endTime)
  const [task, doc] = await Promise.all([
    done ? null : gw(svc, `/workflow/runtime/tasks?processInstanceId=${pid}`).then((r) => r.data[0] ?? null),
    definitionXml(svc, hist.processDefinitionId),
  ])
  const trail = parseTrail(v.approvalTrail)
  const graph = flowGraph(doc)
  const steps = planSteps(graph, { trail, current: task?.taskDefinitionKey ?? null, ended: done, approved: outcomeOf(hist.endActivityId) === 'approved' })
  const documentId = v.documentId || null
  const events = [
    { at: hist.startTime, text: `Gửi ${t(terms, 'deNghi')}` },
    ...parseRevisions(v.revisionHistory, terms).map((r) => ({ at: r.at, text: `Bổ sung ${t(terms, 'hoSo')}` })),
    ...trail.map((r) => ({ at: r.at, text: trailLine(r) })),
    ...(documentId && hist.endTime ? [{ at: hist.endTime, text: `Đã cấp ${t(terms, 'vanBan')}` }] : []),
  ].filter((e) => e.at).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const status = done ? (outcomeOf(hist.endActivityId) === 'approved' ? 'Đã duyệt' : 'Từ chối') : task?.name ?? `${T(terms, 'hoSo')} đang được xử lý`
  return { processInstanceId: req.params.pid, process: instanceProcess(hist), title: v.title ?? null, status, done, running: !done && !task,
    taskId: task && task.assignee === req.user.username ? task.id : null, documentId, steps, progress: progressOf(steps, graph), events }
})

app.get('/api/tasks', async (req) => {
  const svc = await bffToken()
  const query = (body) => gw(svc, '/workflow/query/tasks', { method: 'POST', body: { ...body, includeProcessVariables: true, size: 100 } })
  const [byGroup, mine, defs] = await Promise.all([query({ candidateGroupIn: req.user.roles }), query({ assignee: req.user.username }),
    gw(svc, '/workflow/repository/process-definitions?latest=true&size=100')])
  // A task of an older version is named after the latest version of its process.
  const names = new Map(defs.data.map((d) => [d.key, processName(d)]))
  const tasks = new Map([...byGroup.data, ...mine.data].map((t) => [t.id, t]))
  return [...tasks.values()].map((t) => {
    const v = Object.fromEntries((t.variables ?? []).map((x) => [x.name, x.value]))
    const processKey = String(t.processDefinitionId ?? '').split(':')[0] || null
    return { id: t.id, name: t.name, taskDefinitionKey: t.taskDefinitionKey, createTime: t.createTime, title: v.title, initiator: v.initiator, aiVerdict: v.aiVerdict,
      escalation: escalationOf(v, t), processKey, process: names.get(processKey) ?? null }
  })
})

app.get('/api/tasks/:id', async (req) => {
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, req.params.id)
  const [form, vars, pi] = await Promise.all([
    taskForm(svc, task.id),
    gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`),
    gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`),
  ])
  const start = await startForm(svc, pi.processDefinitionId)
  const v = Object.fromEntries(vars.map((x) => [x.name, x.value]))
  // Department data is for reviewers and staff steps: the requester's supplement step gets none.
  const review = isReview(form)
  // A staff step: candidate groups, no decision, no assignee (spec §7 #3). Its people need the department data too.
  const staff = !review && !task.assignee
  let linked = [], rule = null, staffValues = []
  if (review) rule = ruleOf(v)
  if (review || staff) {
    try {
      linked = linkedData(await definitionConfig(gw, svc, pi.processDefinitionId), v, await labelledSources(svc))
    } catch (e) {
      // A bad lookup declaration or an unreachable registry must not hide the task itself.
      req.log.warn({ err: e, task: task.id }, 'linked data unavailable')
    }
  }
  if (review) {
    try { staffValues = staffData(await definitionXml(svc, pi.processDefinitionId), v) } catch (e) { req.log.warn({ err: e, task: task.id }, 'staff data unavailable') }
  }
  return {
    id: task.id,
    taskDefinitionKey: task.taskDefinitionKey,
    name: task.name,
    process: instanceProcess(pi),
    initiator: v.initiator,
    // A reviewer decides afresh each round: Flowable fills a property from the variable of the same name, which after a
    // supplement round is the earlier decision ('bo-sung') and question (kept apart in lastComment). The requester's
    // supplement step keeps their earlier answers to edit.
    form: form.map((p) => ({ ...p, value: review && p.writable ? '' : p.value ?? v[p.id] ?? '' })),
    details: describe(start, vars),
    // The AI label helps whoever decides; the requester's supplement step never shows it.
    ai: (review || staff) && v.aiVerdict ? { verdict: v.aiVerdict, review: v.aiReview } : null,
    ruleReasons: v.ruleReasons || null,
    issueError: v.issueError || null,
    escalation: escalationOf(v, task),
    lastComment: v.comment ?? null,
    changes: shownChanges(start, v.supplementChanges ? JSON.parse(v.supplementChanges) : []),
    revisions: parseRevisions(v.revisionHistory, await words()).map((r) => ({ ...r, changes: shownChanges(start, r?.changes) })),
    linked,
    rule,
    mode: review ? 'review' : staff ? 'staff' : 'supplement',
    staffData: staffValues,
  }
})

app.post('/api/tasks/:id/clarification', aiLimit, async (req) => {
  const svc = await bffToken()
  const task = await allowedTask(svc, req.user, req.params.id)
  const form = await taskForm(svc, task.id)
  if (!isReview(form) || !form.find((p) => p.id === 'decision')?.enumValues?.some((v) => v.id === 'bo-sung')) {
    throw new HttpError(403, 'Bước này không có yêu cầu bổ sung')
  }
  const [vars, pi] = await Promise.all([
    gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`),
    gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`),
  ])
  const v = Object.fromEntries(vars.map((x) => [x.name, x.value]))
  return suggestClarification(describe(await startForm(svc, pi.processDefinitionId), vars), v.aiReview ?? '')
})

async function completeTask(svc, user, task, values) {
  const props = await taskForm(svc, task.id)
  const draft = validateDraft(props, values, false)
  let variables = toVariables(props, draft.values)
  const vars = await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)
  const previous = Object.fromEntries(vars.map((v) => [v.name, v.value]))
  if (!isReview(props)) {
    if (task.assignee) {
      // The requester's own supplement step: only they complete it.
      if (previous.initiator !== user.username || task.assignee !== user.username) throw new HttpError(403, `Chỉ ${await w('nguoiGui')} được bổ sung ${await w('hoSo')}`)
      variables = revisionVariables(props, previous, draft.values, user.username, await words())
    } else if (!(task.groups ?? []).some((g) => user.roles.includes(g))) {
      // A staff step belongs to its candidate groups (allowedTask checked it too; this keeps the rule next to the write).
      throw new HttpError(403, 'Bạn không có quyền xử lý việc này')
    }
    // A staff step writes its typed values and <id>_by only: no trail row, the trail is printed on the document.
  } else {
    if (draft.values.decision === 'bo-sung') {
      if (!draft.values.comment?.trim()) throw new HttpError(400, `Hãy nêu rõ thông tin ${await w('nguoiGui')} cần bổ sung`)
      if (parseRevisions(previous.revisionHistory, await words()).length >= 50) throw new HttpError(409, `${await W('hoSo')} đã bổ sung 50 lần; hãy liên hệ ${await w('donVi')} xử lý`)
      const pi = await gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}`)
      const start = await startForm(svc, pi.processDefinitionId)
      const before = Object.fromEntries(start.filter((p) => p.writable).map((p) => [p.id, previous[p.id] ?? '']))
      variables = [...variables, { name: 'supplementBefore', type: 'string', value: JSON.stringify(before) }]
    }
    for (const name of ['comment', 'exceptionNote']) {
      if (props.some((p) => p.id === name && p.writable) && !variables.some((v) => v.name === name)) variables = [...variables, { name, type: 'string', value: '' }]
    }
    const group = (task.groups ?? []).find((g) => user.roles.includes(g)) ?? ''
    const trail = [...parseTrail(previous.approvalTrail), {
      step: task.name, by: user.username, byName: user.name, group, at: new Date().toISOString(), decision: draft.values.decision, comment: draft.values.comment ?? '',
    }].slice(-50)
    variables = [...variables,
      { name: 'lastApprover', type: 'string', value: user.username },
      { name: 'lastApproverGroup', type: 'string', value: group },
      { name: 'approvalTrail', type: 'string', value: JSON.stringify(trail) },
      { name: 'approvers', type: 'string', value: (previous.approvers || ',').includes(`,${user.username},`) ? previous.approvers : `${previous.approvers || ','}${user.username},` },
    ]
  }
  variables = [...variables, { name: `${task.taskDefinitionKey}_by`, type: 'string', value: user.username }]
  await gw(svc, `/workflow/runtime/tasks/${enc(task.id)}`, { method: 'POST', body: { action: 'complete', variables } })
}

app.post('/api/tasks/:id', async (req) => {
  const svc = await bffToken()
  await completeTask(svc, req.user, await allowedTask(svc, req.user, req.params.id), req.body?.values)
  return { ok: true }
})

const MAX_BATCH = 100

// Approves many screened requests at once. Only 'hop-le' ones are approved; the rest are reported in `skipped`.
app.post('/api/tasks/batch', async (req) => {
  const { ids, values } = req.body ?? {}
  if (!Array.isArray(ids) || !ids.length || ids.length > MAX_BATCH || !ids.every((i) => typeof i === 'string' && i)) {
    throw new HttpError(400, `Hãy chọn từ 1 đến ${MAX_BATCH} ${await w('hoSo')}`)
  }
  const svc = await bffToken()
  // All-or-nothing authorization: one id the caller may not handle rejects the whole batch (403) before anything completes.
  const tasks = await Promise.all([...new Set(ids)].map((id) => allowedTask(svc, req.user, id)))
  const done = []
  const skipped = []
  // Sequential on purpose: a failure on one task is reported for that id and does not abort the rest.
  for (const task of tasks) {
    try {
      const [form, vars] = await Promise.all([taskForm(svc, task.id), gw(svc, `/workflow/runtime/process-instances/${enc(task.processInstanceId)}/variables`)])
      const verdict = vars.find((v) => v.name === 'aiVerdict')?.value
      if (!isReview(form)) {
        skipped.push({ id: task.id, message: `Việc "${task.name}" không phải bước duyệt, hãy mở để xử lý` })
        continue
      }
      if (verdict !== 'hop-le') {
        skipped.push({ id: task.id, message: `${await W('hoSo')} chưa được AI xác nhận là hợp lệ, hãy xem từng ${await w('hoSo')}` })
        continue
      }
      await completeTask(svc, req.user, task, { ...values, decision: 'duyet' })
      done.push(task.id)
    } catch (e) {
      req.log.error({ err: e, detail: e.detail }, 'batch item failed')
      skipped.push({ id: task.id, message: e instanceof HttpError ? e.message : 'Không duyệt được, hãy thử lại' })
    }
  }
  return { done, skipped }
})

// Requests this user approved that are still running, with where they wait (e.g. moved up to Ban Giám đốc).
app.get('/api/handled', async (req) => {
  const svc = await bffToken()
  const list = await gw(svc, '/workflow/query/historic-process-instances', { method: 'POST', body: {
    finished: false, includeProcessVariables: true, size: 50, sort: 'startTime', order: 'desc',
    variables: [{ name: 'approvers', value: `%,${req.user.username},%`, operation: 'like', type: 'string' }],
  } })
  return Promise.all(list.data.map(async (h) => {
    const v = Object.fromEntries((h.variables ?? []).map((x) => [x.name, x.value]))
    const current = (await gw(svc, `/workflow/runtime/tasks?processInstanceId=${enc(h.id)}`)).data[0] ?? null
    return { processInstanceId: h.id, process: instanceProcess(h), title: v.title ?? null, waitingFor: current?.name ?? 'Đang xử lý tự động',
      escalation: escalationOf(v, current), issueError: v.issueError || null }
  }))
})

// Fixed candidate groups of a process's review steps (from its deployed BPMN). Groups taken from data
// (${...}) are not known in advance and do not grant access to the aggregate view.
const fixedReviewGroups = (doc) => byTag(doc, NS.bpmn, 'userTask')
  .filter((t) => byTag(t, NS.flowable, 'formProperty').some((p) => p.getAttribute('id') === 'decision'))
  .flatMap((t) => (t.getAttributeNS(NS.flowable, 'candidateGroups') || '').split(','))
  .filter((g) => /^[a-z0-9-]+$/.test(g))
const reviewGroups = async (svc, definitionId) => fixedReviewGroups(await definitionXml(svc, definitionId))
async function analyzable(svc, user) {
  const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')
  const rows = await Promise.all(defs.data.map(async (d) => ((await reviewGroups(svc, d.id)).some((g) => user.roles.includes(g)) ? { key: d.key, name: processName(d) } : null)))
  return rows.filter(Boolean)
}

app.get('/api/insights/processes', async (req) => analyzable(await bffToken(), req.user))

// Operations board (K15): the processes a viewer may watch as a whole, as the overview scopes them: the leadership
// sees every process, a process administrator the ones they manage, a reviewer those whose fixed review group they hold.
async function watchable(svc, roles) {
  const defs = (await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')).data
  const rows = await Promise.all(defs.map(async (d) => {
    const doc = await definitionXml(svc, d.id)
    const sees = roles.includes('ban-giam-doc') || manages(roles, managersOf(doc)) || fixedReviewGroups(doc).some((g) => roles.includes(g))
    return sees ? { key: d.key, name: processName(d), doc } : null
  }))
  return rows.filter(Boolean)
}

app.get('/api/operations', async (req) => (await watchable(await bffToken(), req.user.roles)).map(({ key, name }) => ({ key, name })))

app.get('/api/operations/:key', async (req) => {
  const svc = await bffToken()
  const p = (await watchable(svc, req.user.roles)).find((x) => x.key === req.params.key)
  if (!p) throw new HttpError(403, `Bạn không theo dõi ${await w('quyTrinh')} này`)
  const [hist, tasks] = await Promise.all([
    gw(svc, '/workflow/query/historic-process-instances',
      { method: 'POST', body: { processDefinitionKey: p.key, finished: false, includeProcessVariables: true, size: QUERY_LIMIT } }),
    gw(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: p.key, size: QUERY_LIMIT } }),
  ])
  const limited = (hist.total ?? 0) > QUERY_LIMIT || (tasks.total ?? 0) > QUERY_LIMIT
  return { key: p.key, name: p.name, limited, ...operationsBoard({ graph: flowGraph(p.doc), instances: hist.data, tasks: tasks.data, now: Date.now() }) }
})

app.get('/api/insights', aiLimit, async (req) => {
  const svc = await bffToken()
  const processKey = String(req.query.processKey ?? '')
  const process = (await analyzable(svc, req.user)).find((p) => p.key === processKey)
  if (!process) throw new HttpError(403, `Bạn không phụ trách duyệt ${await w('quyTrinh')} này`)
  const [history, current] = await Promise.all([
    gw(svc, `/workflow/history/historic-process-instances?processDefinitionKey=${enc(processKey)}&sort=startTime&order=desc&size=100`),
    gw(svc, '/workflow/query/tasks', { method: 'POST', body: { candidateGroupIn: req.user.roles, size: 100 } }),
  ])
  const rows = await Promise.all(history.data.map(async (h) => {
    const vars = await gw(svc, `/workflow/history/historic-variable-instances?processInstanceId=${enc(h.id)}&size=1000`)
    const v = Object.fromEntries(vars.data.map((x) => [x.variable.name, x.variable.value]))
    return { h, v, revisions: parseRevisions(v.revisionHistory, await words()) }
  }))
  const obstacles = rows.filter(({ h, v, revisions }) => revisions.length || v.decision === 'bo-sung' || outcomeOf(h.endActivityId) === 'rejected' || v.aiVerdict === 'can-luu-y' || v.aiVerdict === 'khong-du-dieu-kien' || v.issueError)
  const redact = (text) => String(text ?? '').replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, '[email]').replace(/\b\d{9,12}\b/g, '[mã/số]').slice(0, 2000)
  // shortcut: AI reads only 12 short cases to fit the local model; paginate analysis when volume grows.
  const cases = obstacles.slice(0, 12).map(({ h, v, revisions }) => ({
    id: h.id, title: redact(v.title).slice(0, 120), note: redact(v.note).slice(0, 200), comment: redact([v.comment, ...revisions.map((r) => r.comment)].filter(Boolean).join('; ')).slice(0, 200),
    ruleReasons: redact(v.ruleReasons).slice(0, 200), aiReview: redact(v.aiReview).slice(0, 200),
  }))
  let groups = [], aiAvailable = true
  if (cases.length) {
    try {
      const summary = await summarizeObstacles(cases)
      groups = summary.groups.map((g) => {
        const ids = [...new Set(g.requestIds)].filter((id) => cases.some((c) => c.id === id))
        if (!ids.length) throw new Error('insight group without evidence')
        return { ...g, requestIds: ids, count: ids.length, examples: ids.slice(0, 3).map((id) => {
          const c = cases.find((c) => c.id === id)
          return { id, excerpt: c.comment || c.ruleReasons || c.aiReview || c.note || c.title, taskId: current.data.find((t) => t.processInstanceId === id)?.id ?? null }
        }) }
      })
    } catch (e) { req.log.error({ err: e }, 'insights AI unavailable'); aiAvailable = false }
  }
  const hoSo = await w('hoSo')
  return { total: rows.length, needsSupplement: rows.filter(({ v, revisions }) => v.decision === 'bo-sung' || revisions.length).length,
    rejected: rows.filter(({ h }) => outcomeOf(h.endActivityId) === 'rejected').length,
    groups, aiAvailable, analyzed: cases.length, scope: `Số đếm trên tối đa 100 ${hoSo} "${process.name}" gần nhất (${rows.length}/${history.total ?? rows.length} ${hoSo}); AI nhóm ${cases.length} ${hoSo} có vướng mắc gần nhất, mỗi nhóm chỉ đếm ${hoSo} trong mẫu này. Số liệu mô tả, chưa kết luận nguyên nhân.` }
})

// Documents. Users read the list through RLS (holders: their own, issuing groups: what they issued); writes go through the ledger RPCs.
// Label per document: the enum label of its process's docType field, else the process name.
async function docLabels(svc, keys) {
  return Object.fromEntries(await Promise.all([...new Set(keys)].map(async (key) => {
    const def = (await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`)).data[0]
    return [key, def ? { name: processName(def), types: await docTypeNames(svc, def.id) } : { name: key, types: {} }]
  })))
}
const labelOf = (labels, doc) => labels[doc.process_key]?.types[doc.doc_type] ?? labels[doc.process_key]?.name ?? doc.doc_type

app.get('/api/documents', async (req) => {
  const svc = await bffToken()
  const rows = await gw(req.user.token, '/data/document_list?order=issued_at.desc')
  const labels = await docLabels(svc, rows.map((r) => r.process_key))
  return rows.map((r) => ({ ...r, doc_type_label: labelOf(labels, r), can_revoke: r.status !== 'da-thu-hoi' && req.user.roles.includes(r.issuer_group) }))
})

// Public: no login. verify_document returns only the abbreviated name and the last 4 digits of the student id.
app.get('/public/verify/:id', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (req, reply) => {
  reply.header('Cache-Control', 'no-store')
  if (!UUID.test(req.params.id)) return { status: 'khong-ton-tai' }
  // Anchors are optional. A malformed paper anchor (even an empty or repeated one) is a mismatch without asking
  // the ledger; a malformed browser anchor is ignored. Absent anchors are omitted: SQL treats a JSON null as malformed.
  const query = req.query ?? {}
  const moc = parseAnchor(query.moc)
  if (Object.hasOwn(query, 'moc') && !moc) return { status: 'khong-xac-minh', khong_khop: ['moc'] }
  const nho = parseAnchor(query.nho)
  const svc = await bffToken()
  const doc = await gw(svc, '/data/rpc/verify_document', { method: 'POST', body: { p: { id: req.params.id, ...(moc && { moc }), ...(nho && { nho }) } } })
  if (doc.status === 'khong-ton-tai') return { status: doc.status, ...(doc.dau_so && { dau_so: doc.dau_so }) }
  if (doc.status === 'khong-xac-minh') return { status: doc.status, khong_khop: doc.khong_khop }
  const labels = await docLabels(svc, [doc.process_key]).catch(() => ({}))
  return { ...doc, doc_type_label: labelOf(labels, doc), template_label: templateLabel(doc.template), org_name: doc.org_name ?? ORG_NAME }
})

app.get('/v/:id', (_req, reply) => reply.sendFile('verify.html'))

async function visibleDocument(user, id) {
  const [doc] = UUID.test(id) ? await gw(user.token, `/data/document_list?id=eq.${id}`) : []
  if (!doc) throw new HttpError(404, `Không tìm thấy ${await w('vanBan')}`)
  return doc
}

app.get('/api/documents/:id/pdf', async (req, reply) => {
  const doc = await visibleDocument(req.user, req.params.id)
  // Seeded sample certificates have a ledger row but no file.
  const { terms } = await loadConfig(gw, await bffToken(), req.log)
  const res = await getFile(`documents/${doc.id}.pdf`).catch((e) => {
    throw e.status === 404 ? new HttpError(404, `${T(terms, 'vanBan')} này không có file PDF`) : e
  })
  reply.header('Content-Type', 'application/pdf')
  return reply.send(Buffer.from(await res.arrayBuffer()))
})

app.post('/api/documents/:id/revoke', async (req) => {
  const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''
  if (!reason || reason.length > 500) throw new HttpError(400, 'Hãy nhập lý do thu hồi (tối đa 500 ký tự)')
  const doc = await visibleDocument(req.user, req.params.id)
  if (!req.user.roles.includes(doc.issuer_group)) throw new HttpError(403, `Chỉ ${await w('donVi')} đã cấp ${await w('vanBan')} được thu hồi`)
  if (doc.status === 'da-thu-hoi') throw new HttpError(409, `${await W('vanBan')} này đã bị thu hồi`)
  try {
    await gw(await bffToken(), '/data/rpc/revoke_document', { method: 'POST', body: { p: { id: doc.id, reason, actor: req.user.username } } })
  } catch (e) {
    // Another officer revoked it between the check above and the call.
    if (String(e.detail ?? '').includes('đã bị thu hồi')) throw new HttpError(409, `${await W('vanBan')} này đã bị thu hồi`)
    throw e
  }
  return { ok: true }
})

// Overview by role (spec §5.3, §9.2, §9.3): the BFF reads the history, open tasks and documents of the user's scope
// and filters them to that scope before summarize counts them.
app.get('/api/overview', async (req) => {
  const days = DAYS.find((d) => String(d) === String(req.query.days ?? '30'))
  if (!days) throw new HttpError(400, `Kỳ thống kê chỉ nhận ${DAYS.join(', ')} ngày`)
  const { username, roles } = req.user
  const svc = await bffToken()
  const { terms } = await loadConfig(gw, svc, req.log)
  const now = new Date()
  const since = periodBounds(now, days).prevFrom.toISOString()
  let limited = false
  const capped = (res) => { if ((res?.total ?? 0) > QUERY_LIMIT) limited = true; return res?.data ?? [] }
  const xml = new Map()
  const xmlOf = (definitionId) => { if (!xml.has(definitionId)) xml.set(definitionId, definitionXml(svc, definitionId)); return xml.get(definitionId) }

  const defs = (await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')).data
  const catalog = await Promise.all(defs.map(async (d) => {
    const doc = await xmlOf(d.id)
    return { key: d.key, name: processName(d), managers: managersOf(doc), groups: fixedReviewGroups(doc) }
  }))
  const nameOf = new Map(catalog.map((p) => [p.key, p.name]))

  const instanceOf = (h) => {
    const v = varsOf(h.variables)
    return { id: h.id, processKey: h.processDefinitionKey ?? keyOf(h.processDefinitionId), processDefinitionId: h.processDefinitionId,
      process: h.processDefinitionName || null, startTime: h.startTime ?? null, endTime: h.endTime ?? null, endActivityId: h.endActivityId ?? null,
      title: v.title ?? null, aiVerdict: v.aiVerdict ?? null, initiator: v.initiator ?? null, approvers: v.approvers ?? '',
      trail: parseTrail(v.approvalTrail), revisions: parseRevisions(v.revisionHistory, terms) }
  }
  const taskOf = (t) => {
    const v = varsOf(t.variables)
    return { id: t.id, name: t.name, taskDefinitionKey: t.taskDefinitionKey, processInstanceId: t.processInstanceId, processKey: keyOf(t.processDefinitionId),
      createTime: t.createTime, aiVerdict: v.aiVerdict ?? null, review: !(t.assignee && t.assignee === v.initiator) }
  }
  const unique = (lists) => [...new Map(lists.flat().map((x) => [x.id, x])).values()]
  // One request shape for every history read; figures go through capped, the approver probe does not.
  const historicPage = (body) => gw(svc, '/workflow/query/historic-process-instances',
    { method: 'POST', body: { ...body, includeProcessVariables: true, size: QUERY_LIMIT } })
  const historic = async (body) => capped(await historicPage(body))
  // Started or finished since the previous period began, plus every request still open whenever it started.
  const instancesWhere = async (filter) => unique(await Promise.all([{ startedAfter: since }, { finishedAfter: since }, { finished: false }]
    .map((q) => historic({ ...filter, ...q })))).map(instanceOf)
  const taskQuery = async (body) => capped(await gw(svc, '/workflow/query/tasks', { method: 'POST', body: { ...body, includeProcessVariables: true, size: QUERY_LIMIT } }))
  const perProcess = async (scope, read) => (await Promise.all(scope.map((p) => read({ processDefinitionKey: p.key })))).flat()

  let view = chooseView(roles, 0)
  let scope = [], instances, tasks
  if (view === 'admin' || view === 'leader') {
    scope = view === 'admin' ? catalog.filter((p) => manages(roles, p.managers)) : catalog
    ;[instances, tasks] = await Promise.all([perProcess(scope, instancesWhere), perProcess(scope, taskQuery).then((list) => list.map(taskOf))])
  } else {
    // Tasks waiting on the user, as in /api/tasks; only review tasks (not their own supplement step) make them a reviewer.
    const [byGroup, mine, approved] = await Promise.all([
      roles.length ? taskQuery({ candidateGroupIn: roles }) : [],
      taskQuery({ assignee: username }),
      // A scope probe, not a figure: it only finds which processes the user approved in, so its size does not set `limited`.
      historicPage({ variables: [{ name: 'approvers', value: `%,${username},%`, operation: 'like', type: 'string' }] }).then((r) => r?.data ?? []),
    ])
    tasks = unique([byGroup, mine]).map(taskOf)
    const reviews = tasks.filter((t) => t.review)
    const waitingOn = new Set(reviews.map((t) => t.processInstanceId))
    // A fixed review group shows the whole process; a process reached only through a dynamic group or approvers shows
    // just the requests the user approved or that wait on them (spec §9.2).
    const whole = new Set(catalog.filter((p) => p.groups.some((g) => roles.includes(g))).map((p) => p.key))
    const keys = new Set([...whole, ...reviews.map((t) => t.processKey),
      ...approved.map(instanceOf).filter((i) => hasApprover(i.approvers, username)).map((i) => i.processKey)].filter(Boolean))
    view = chooseView(roles, keys.size)
    if (view === 'reviewer') {
      scope = [...keys].map((key) => ({ key, name: nameOf.get(key) ?? key }))
      instances = (await perProcess(scope, instancesWhere))
        .filter((i) => whole.has(i.processKey) || hasApprover(i.approvers, username) || waitingOn.has(i.id))
    } else {
      // The requester's own requests: initiator is set by the BFF at start, as /api/requests and the timeline rely on.
      // Re-checked here as well: another person's request must never reach a requester's overview.
      instances = (await instancesWhere({ variables: [{ name: 'initiator', value: username, operation: 'equals', type: 'string' }] }))
        .filter((i) => i.initiator === username)
    }
  }
  // Every view's table in Vietnamese name order: Flowable's sort=name follows the database collation.
  scope = [...scope].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  const scopeKeys = new Set(scope.map((p) => p.key))

  let progress = null
  if (view === 'requester') {
    const open = instances.filter((i) => !i.endTime).sort((a, b) => Date.parse(b.startTime) - Date.parse(a.startTime))
    progress = await Promise.all(open.map(async (i) => {
      const [task, doc] = await Promise.all([
        gw(svc, `/workflow/runtime/tasks?processInstanceId=${enc(i.id)}`).then((r) => r.data[0] ?? null),
        xmlOf(i.processDefinitionId),
      ])
      const graph = flowGraph(doc)
      // No open task (an automated step is running): no current step, so no "bước a/b" and nulls rather than a guess.
      const p = progressOf(planSteps(graph, { trail: i.trail, current: task?.taskDefinitionKey ?? null }), graph)
      return { processInstanceId: i.id, title: i.title, process: i.process ?? nameOf.get(i.processKey) ?? i.processKey,
        current: task?.name ?? null, at: p?.at ?? null, of: p?.of ?? null }
    }))
  }

  // Requesters count all their documents, whenever issued, with the status the ledger view computes. The other views
  // read the documents issued since the previous period began, plus older ones issued or revoked in that time (so a
  // revocation shows in activity; summarize counts as issued only what was issued in a period). Rows from before the
  // ledger had these columns default as api.document_list does.
  const columns = 'id,process_key,issuer_group,holder_id,issued_at,doc_type,template'
  const events = await gw(svc, `/data/document_events?select=document_id,kind,at&at=gt.${enc(since)}`)
  let documents
  if (view === 'requester') {
    documents = await gw(req.user.token, `/data/document_list?select=${columns},status&holder_id=eq.${enc(username)}`)
  } else {
    const ids = [...new Set(events.map((e) => e.document_id))].filter((id) => UUID.test(String(id)))
    // Documents issued in the time, plus the older ones an event names, read in id lists short enough for a URL.
    const read = (filter) => gw(svc, `/data/documents?select=${columns},process_instance_id&${filter}`)
    const chunks = Array.from({ length: Math.ceil(ids.length / ID_CHUNK) }, (_, i) => ids.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK))
    const pages = [await read(`issued_at=gt.${enc(since)}`)]
    // At most ID_READS id lists in flight at a time.
    for (let i = 0; i < chunks.length; i += ID_READS) pages.push(...await Promise.all(chunks.slice(i, i + ID_READS).map((c) => read(`id=in.(${c.join(',')})`))))
    documents = [...new Map(pages.flat().map((d) => [d.id, d])).values()]
      .map((d) => ({ ...d, process_key: d.process_key ?? 'xac-nhan-sinh-vien', issuer_group: d.issuer_group ?? 'ctsv' }))
      .filter((d) => (view === 'reviewer' ? roles.includes(d.issuer_group) : scopeKeys.has(d.process_key)))
  }
  // Leaders read the budgets per unit, each unit named as the linked-data registry labels it (as on the review card).
  const [labels, quotas, sources] = await Promise.all([
    docLabels(svc, documents.map((d) => d.process_key)),
    view === 'leader' ? gw(svc, '/data/dinh_muc_con_lai') : null,
    // As on the review card: an unreachable registry must not hide the budgets; the units then show their codes.
    view === 'leader' ? labelledSources(svc).catch((e) => { req.log.warn({ err: e }, 'unit labels unavailable'); return null }) : null,
  ])
  documents = documents.map((d) => ({ ...d, doc_type_label: labelOf(labels, d) }))
  const ids = new Set(documents.map((d) => d.id))

  return summarize({ terms, view, username, roles, days, now, limited, processes: scope.map(({ key, name }) => ({ key, name })),
    instances, tasks, documents, docEvents: events.filter((e) => ids.has(e.document_id)), quotas,
    unitLabels: sources?.dinh_muc_con_lai?.cot?.don_vi?.gia_tri, progress })
})

// Process administration: list what is deployed, upload a BPMN with its DMN tables through the validator.
// Each administrator sees and changes only the processes their groups manage (quanLyNhom, spec §5.7).
const requireAdmin = (user) => { if (!user.roles.includes(ADMIN_ROLE)) throw new HttpError(403, NOT_ADMIN) }
suggestRoutes(app, { gw, bffToken, chat: deps.chat, ...(deps.provider && { provider: deps.provider }) })
const DAY_MS = 864e5

// Nothing else tells anyone that a process has left requests where nobody sees them. Dead letters count every version,
// since running instances stay on older ones. unassigned leaves out the requester's supplement tasks, so a slow requester
// does not mark a process stuck. A failed read says "not known" on its row, not a failed list.
async function processHealth(svc, log, key) {
  try {
    const definitions = await gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&size=100`)
    const counts = await Promise.all(definitions.data.map((d) => gw(svc, `/workflow/management/deadletter-jobs?processDefinitionId=${enc(d.id)}&size=1`)))
    const oldest = await gw(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, unassigned: true, sort: 'createTime', order: 'asc', size: 1 } })
    const at = oldest.data?.[0]?.createTime
    // Rounded up, so a task older than 3 days reads as more than 3.
    return { deadLetters: counts.reduce((n, c) => n + c.total, 0), oldestReviewDays: at ? Math.ceil((Date.now() - Date.parse(at)) / DAY_MS) : null }
  } catch (err) {
    log.warn({ err, detail: err.detail, key }, 'process health unavailable')
    return null
  }
}

app.get('/api/admin/processes', async (req) => {
  requireAdmin(req.user)
  const svc = await bffToken()
  const defs = await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')
  const rows = await Promise.all(defs.data.map(async (d) => {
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

// Who may upload this package: the managers of the version deployed under its key, or for a new key the managers the
// file declares. Read from the same <process> the validator takes the key from; a package without one fails validation.
async function ownershipRefusal(svc, user, files) {
  const bpmn = files.filter((f) => f.name.endsWith('.bpmn20.xml'))
  if (bpmn.length !== 1) return null
  const doc = parseXml(bpmn[0].content)
  const key = byTag(doc, NS.bpmn, 'process')[0]?.getAttribute('id')
  if (!key) return null
  const [deployed, roles] = await Promise.all([
    gw(svc, `/workflow/repository/process-definitions?key=${enc(key)}&latest=true`),
    gw(svc, '/data/vai_tro?select=ma,ten,phong_ban&order=ma'),
  ])
  const current = deployed.data?.[0]
  const names = new Map(roles.map((r) => [r.ma, r.ten]))
  return uploadRefusal({ roles: user.roles, key, deployedManagers: current ? managersOf(await definitionXml(svc, current.id)) : null,
    uploadedManagers: managersOf(doc), label: (g) => names.get(g) ?? g })
}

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
    ;({ key } = validatePackage({ bpmn: pack.bpmn.xml, dmns: pack.dmns.map((f) => f.xml) }, sources))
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

userRoutes(app, { idp, gw, bffToken, onOrgChange: clearOrgCache })
orgRoutes(app, { idp, gw, bffToken, w, W, onOrgChange: clearOrgCache })
chatRoutes(app)
appRoutes(app, deps)
builderRoutes(app, { gw, bffToken })
canvasRoutes(app, { gw, bffToken, idp, definitionXml, managersOf, ownershipRefusal, bundledKeys })
app.get('/api/admin/status', async (req) => {
  if (!isSystemAdmin(req.user.roles)) throw new HttpError(403, 'Chỉ quản trị hệ thống được dùng chức năng này')
  return measureStatus({ gw, bffToken, fetch: deps.fetch, env: deps.env })
})

app.post('/api/files', async (req) => {
  if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Chỉ nhận PDF, PNG, JPEG hoặc TXT, tối đa 10 MB')
  let name = String(req.headers['x-file-name'] ?? 'tep')
  try { name = decodeURIComponent(name) } catch { /* keep the raw header; it is sanitised below */ }
  name = name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(0, 100)
  const key = `${randomUUID()}/${name}`
  await putFile(key, req.body, req.headers['content-type'])
  return { key }
})

// shortcut: anyone signed in who knows the random key can download; check the owning request when files get sensitive.
app.get('/api/files/:id/:name', async (req, reply) => {
  // Certificates live in the same bucket but are only served through /api/documents/:id/pdf.
  if (req.params.id === 'documents') throw new HttpError(404, 'Không tìm thấy tệp')
  const res = await getFile(`${enc(req.params.id)}/${enc(req.params.name)}`)
  reply.header('Content-Type', res.headers.get('content-type') ?? 'application/octet-stream')
  return reply.send(Buffer.from(await res.arrayBuffer()))
})

app.register(fastifyStatic, { root: join(ROOT, 'dist') })
return app
}

async function waitForPlatform(app) {
  for (let attempt = 1; ; attempt++) {
    try {
      const svc = await platform.bffToken()
      // The bundled demo processes are school content; a clean deployment starts with none.
      if (DEMO_DATA) await deployBundled(platform.gw, svc, join(ROOT, 'processes'), await loadSources(platform.gw, svc), app.log)
      await platform.ensureBucket()
      return
    } catch (e) {
      if (attempt >= 60) throw e
      app.log.warn({ err: e.message, detail: e.detail }, 'platform not ready, retrying')
      await new Promise((r) => setTimeout(r, 5000))
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!ORG_NAME) {
    console.error('ORG_NAME must be set in .env: a deployment without demo data must name the organization printed on its papers.')
    process.exit(1)
  }
  const app = await buildApp()
  await app.listen({ host: '0.0.0.0', port: Number(process.env.PORT ?? 8000) })
  await waitForPlatform(app)
  // On every deployment: a draft left by a crash is never used again. In the background, so it delays nothing.
  cleanupDraftsLater(platform.gw, platform.bffToken, app.log)
  startWorker('lookup', lookupHandler(app.log, platform), app.log, { retry: true })
  startWorker('ai-screen', screenHandler(app.log), app.log)
  startWorker('issue-document', issueHandler(app.log), app.log)
  startChatNotifier({ gw: platform.gw, bffToken: platform.bffToken, idp: platform.idp, log: app.log })
}
