// SPDX-License-Identifier: Apache-2.0
// Figures for the signed-in person, the obstacles in a process, and where the open requests of a process stand.
import { HttpError } from '../errors.js'
import { processName } from '../workflow/forms.js'
import { flowGraph, planSteps, progressOf, outcomeOf } from '../workflow/progress.js'
import { manages } from '../workflow/ownership.js'
import { loadConfig } from '../org/config.js'
import { parseRevisions } from '../requests/assistance.js'
import { varsOf, keyOf, hasApprover, parseTrail } from '../requests/instances.js'
import { UUID, labelOf } from '../documents/labels.js'
import { managersOf } from '../workflow/definitions.js'
import { isSystemProcess } from '../workflow/system.js'
import { summarize, lineageOf, LINEAGE_ITEMS, chooseView, periodBounds, DAYS } from './overview.js'
import { operationsBoard } from './operations.js'
import { fixedReviewGroups } from './watch.js'
import { vnd } from '../ekg/format.js'

const enc = encodeURIComponent
// Flowable's documented maximum page size; a query with more results marks the overview as limited (spec §9.3).
const QUERY_LIMIT = 1000
// Document ids per PostgREST id=in.(…) read: 100 UUIDs keep the URL near 4 KB.
const ID_CHUNK = 100
const ID_READS = 4

export function insightRoutes(app, ctx) {
const { gw, bffToken, aiLimit, words, w, summarizeObstacles, definitionXml, labelledSources, docLabels, analyzable, watchable } = ctx

app.get('/api/insights/processes', async (req) => analyzable(await bffToken(), req.user))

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
  const processKey = String(req.query.processKey ?? '')
  if (!processKey) throw new HttpError(400, `Chưa chọn ${await w('quyTrinh')}`)
  const svc = await bffToken()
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

// Overview by role (spec §5.3, §9.2, §9.3): the BFF reads the history, open tasks and documents of the user's scope
// and filters them to that scope before summarize counts them. The lineage route reads the same, without the
// requester's per-request progress reads.
async function loadOverview(req, { progress: withProgress = true } = {}) {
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

  const defs = (await gw(svc, '/workflow/repository/process-definitions?latest=true&size=100&sort=name')).data.filter((d) => !isSystemProcess(d.key))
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
  if (view === 'requester' && withProgress) {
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

  return { terms, view, username, roles, days, now, limited, processes: scope.map(({ key, name }) => ({ key, name })),
    instances, tasks, documents, docEvents: events.filter((e) => ids.has(e.document_id)), quotas,
    unitLabels: sources?.dinh_muc_con_lai?.cot?.don_vi?.gia_tri, progress }
}

app.get('/api/overview', async (req) => summarize(await loadOverview(req)))

// The records behind one overview figure (spec 7): the same reads and scope as the overview, one figure kept.
// shortcut: reads the whole overview for one figure; cache the input per user and period if this gets slow.
app.get('/api/overview/nguon-goc', async (req) => {
  const input = await loadOverview(req, { progress: false })
  const found = lineageOf(input, String(req.query.so ?? ''), { process: req.query.quyTrinh ?? null, unit: req.query.donVi ?? null })
  if (!found) throw new HttpError(404, 'Không có số liệu này trên trang tổng quan của bạn')
  let members = found.members, check = null, total = members.length
  if (found.metric === 'quota.used') {
    const r = await gw(await bffToken(), '/data/rpc/dinh_muc_nguon', { method: 'POST', body: { p: { don_vi: req.query.donVi } } })
    members = [...r.phieu.map((x) => ({ kind: 'phieu', id: null, title: 'Phiếu phê duyệt', at: x.issued_at, note: vnd(x.so_tien), href: null })),
      ...r.so_chi_cu.map((x) => ({ kind: 'soChiCu', id: x.ma, title: x.loai_chi ? `${x.ma} · ${x.loai_chi}` : x.ma, at: x.ngay, note: vnd(x.so_tien), href: null }))]
      .sort((a, b) => Date.parse(b.at) - Date.parse(a.at))
    total = r.phieu_so + r.so_chi_cu_so // the lists are capped at 200 rows each; the counts are the real ones
    check = { sum: r.total, matches: r.total === found.value }
  }
  const { members: _, ...figure } = found
  const more = Math.max(0, total - LINEAGE_ITEMS)
  return { ...figure, computedAt: input.now.toISOString(), items: members.slice(0, LINEAGE_ITEMS), more, check }
})
}
