// SPDX-License-Identifier: Apache-2.0
// Figures for the signed-in person, the obstacles in a process, and where the open requests of a process stand.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { HttpError } from '../errors.ts'
import type { AuthUser, bffToken as platformBffToken, gw as platformGw } from '../infra/platform.ts'
import type { TermKey } from '../org/types.ts'
import type { DocLabelsMap } from '../documents/types.ts'
import { processName } from '../workflow/forms.ts'
import { flowGraph, passedOver, planSteps, progressOf, reviewed } from '../workflow/progress.ts'
import { manages } from '../workflow/ownership.ts'
import { loadConfig } from '../org/config.ts'
import { T } from '../org/terms.ts'
import { parseRevisions } from '../requests/assistance.ts'
import { UNDONE } from '../requests/access.ts'
import { levelUps } from '../requests/level-up.ts'
import { varsOf, keyOf, hasApprover, parseTrail } from '../requests/instances.ts'
import { UUID, labelOf } from '../documents/labels.ts'
import { managersOf } from '../workflow/definitions.ts'
import { newestDefinitions } from '../workflow/newest.ts'
import { isSystemProcess } from '../workflow/system.ts'
import { shownVariables, type ShownReader } from '../workspaces/shown.ts'
import type { ApprovalTrailRow, FlowablePage, FlowableVariable, SourceRegistry } from '../workflow/types.ts'
import type { FlowableHistoricInstance, FlowableTask } from '../requests/types.ts'
import { summarize, lineageOf, LINEAGE_ITEMS, chooseView, periodBounds, DAYS, vnDay } from './overview.ts'
import { boardColumns, byWait, operationsBoard, standing } from './operations.ts'
import { fixedReviewGroups } from './watch.ts'
import { noticesFor, type Notice } from '../registers/automation.ts'
import { definitionsInUse, managersFrom } from '../studio/generic-active.ts'
import { vnd } from '../ekg/format.ts'
import { LEADERS, overdueKey } from '../ekg/ban-tin.ts'
import { readHolders, stepIn } from '../requests/holders.ts'
import type { Holder } from '../requests/holder.ts'
import { recordedName, staffNames } from '../requests/people.ts'
import { dataObjects } from '../workflow/bpmn.ts'
import type {
  AnalyzableProcess,
  BoardInstance,
  BoardTask,
  LineageMember,
  LineageResponse,
  LineageResult,
  OperationsBoardResponse,
  OperationsProcessResponse,
  OverviewDocEvent,
  OverviewDocument,
  OverviewInput,
  OverviewInstance,
  OverviewProgressItem,
  OverviewQuotaRow,
  OverviewResponse,
  OverviewTask,
  ProgressResponse,
  ProgressRow,
  SlowestStep,
  WatchableProcess,
} from './types.ts'

const enc = encodeURIComponent
// Flowable's documented maximum page size; a query with more results marks the overview as limited (spec §9.3).
const QUERY_LIMIT = 1000
// Document ids per PostgREST id=in.(…) read: 100 UUIDs keep the URL near 4 KB.
const ID_CHUNK = 100
const ID_READS = 4
const PROGRESS_PAGE = 50

type InsightRoutesCtx = {
  gw: typeof platformGw
  bffToken: typeof platformBffToken
  w: (key: TermKey) => Promise<string>
  definitionXml: (svc: string, definitionId: string) => Promise<Document>
  labelledSources: (svc: string) => Promise<SourceRegistry>
  docLabels: (svc: string, keys: readonly string[]) => Promise<DocLabelsMap>
  analyzable: (svc: string, user: Pick<AuthUser, 'roles'>) => Promise<AnalyzableProcess[]>
  watchable: (svc: string, roles: string[]) => Promise<WatchableProcess[]>
  shown: ShownReader
}

export function insightRoutes(app: FastifyInstance, ctx: InsightRoutesCtx): void {
const { gw, bffToken, w, definitionXml, labelledSources, docLabels, analyzable, watchable, shown } = ctx

app.get('/api/insights/processes', async (req): Promise<OperationsProcessResponse> => analyzable(await bffToken(), req.user))

app.get('/api/operations', async (req): Promise<OperationsProcessResponse> => (await watchable(await bffToken(), req.user.roles)).map(({ key, name }) => ({ key, name })))

// What a reader sees of these cases: whoever manages the process all of it, anyone else what the steps of their groups or their own part may read.
const seenBy = (user: AuthUser, managers: string[]) => async (h: BoardInstance) => manages(user.roles, managers) ? null
  : shown.forPerson(h.processDefinitionId!, { username: user.username, roles: user.roles, vars: varsOf(h.variables) })
const openOf = (svc: string, key: string, { variables }: { variables: boolean }) => Promise.all([
  gw<FlowablePage<BoardInstance>>(svc, '/workflow/query/historic-process-instances',
    { method: 'POST', body: { processDefinitionKey: key, finished: false, ...(variables && { includeProcessVariables: true }), size: QUERY_LIMIT } }),
  gw<FlowablePage<BoardTask>>(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, size: QUERY_LIMIT } }),
])
const variablesOf = async (svc: string, ids: string[]): Promise<Map<string, FlowableVariable[]>> => new Map(!ids.length ? [] : (await gw<FlowablePage<BoardInstance>>(svc, '/workflow/query/historic-process-instances',
  { method: 'POST', body: { processInstanceIds: ids, includeProcessVariables: true, size: ids.length } })).data.map((h) => [h.id, h.variables ?? []]))
const cut = (...pages: FlowablePage<unknown>[]): boolean => pages.some((p) => (p.total ?? 0) > QUERY_LIMIT)

const readOnce = (svc: string) => {
  const docs = new Map<string, Promise<Document | null>>()
  return (id: string) => { if (!docs.has(id)) docs.set(id, definitionXml(svc, id).catch(() => null)); return docs.get(id)! }
}

// Who has these open steps, as this reader may know it: a step that left its group is told to its sender, to whoever manages the process
// and to the leadership, who follow every case without reading it (D59, D65).
type OpenStep = { task: BoardTask; vars: Record<string, unknown>; doc: Document | null; managed: boolean; canRead: (id: string) => boolean }
async function holdersFor(req: Pick<FastifyRequest, 'user' | 'log'>, svc: string, open: (OpenStep | null)[]): Promise<(Holder | null)[]> {
  const { username, roles } = req.user
  const holderOf = await readHolders(gw, svc, open.flatMap((x) => x?.task ?? []), req.log)
  return open.map((x) => x && x.doc && holderOf({ task: x.task, vars: x.vars, canRead: x.canRead, ...stepIn(x.doc, x.task.taskDefinitionKey),
    named: roles.includes(LEADERS) || x.managed || x.vars.initiator === username }))
}

// Every open request of the processes the viewer watches (watchable, as the board), the longest wait first, fifty at a time.
// loc narrows it: qua-han, nguoi-gui (waits for its sender). The counts are those of the process and step asked for. The variables of a
// case are read for the rows of the page only, and where a step held by one person may be its sender's.
app.get('/api/progress', async (req): Promise<ProgressResponse> => {
  const query = req.query as Record<string, unknown>
  const asked = (name: string): string => { const v = query[name] ?? ''; if (typeof v !== 'string' || v.length > 200) throw new HttpError(400, `Tham số ${name} không hợp lệ`); return v }
  const [key, step, only, at] = [asked('quyTrinh'), asked('buoc'), asked('loc'), asked('trang') || '1']
  if (!['', 'qua-han', 'nguoi-gui'].includes(only)) throw new HttpError(400, 'Tham số loc không hợp lệ')
  if (!/^[1-9]\d{0,4}$/.test(at)) throw new HttpError(400, 'Tham số trang không hợp lệ')
  const { user } = req
  const svc = await bffToken()
  const watched = await watchable(svc, user.roles)
  if (key && !watched.some((p) => p.key === key)) throw new HttpError(403, `Bạn không theo dõi ${await w('quyTrinh')} này`)
  const now = Date.now()
  let limited = false
  const everything = (await Promise.all(watched.filter((p) => !key || p.key === key).map(async (p) => {
    const [hist, tasks] = await openOf(svc, p.key, { variables: false })
    if (cut(hist, tasks)) limited = true
    const supplement = new Set(boardColumns(flowGraph(p.doc)).filter((c) => c.kind === 'supplement').map((c) => c.id))
    const stand = standing({ instances: hist.data, tasks: tasks.data, now })
    const held = await variablesOf(svc, stand.filter((s) => s.task?.assignee && !supplement.has(s.task.taskDefinitionKey)).map((s) => s.instance.id))
    return stand.map((s) => {
      const back = !!s.task && (supplement.has(s.task.taskDefinitionKey) || (!!s.task.assignee && s.task.assignee === varsOf(held.get(s.instance.id)).initiator))
      return { ...s, p, startTime: s.instance.startTime ?? null, waitsFor: !s.task ? 'system' as const : back ? 'sender' as const : 'group' as const }
    })
  }))).flat().sort(byWait)
  // The longest wait comes first, so the first case of a process stands at its slowest step. Within the limit nothing is slow.
  const slowest = [...Map.groupBy(everything.filter((s) => s.waitsFor === 'group'), (s) => s.p.key).values()].filter((list) => list[0]!.late).map((list): SlowestStep => {
    const { p, task } = list[0]!, step = task!.taskDefinitionKey
    return { key: p.key, process: p.name, step, name: task!.name, waiting: list.filter((s) => s.task!.taskDefinitionKey === step).length, since: task!.createTime }
  })
  const found = everything.filter((s) => !step || s.task?.taskDefinitionKey === step)
  const kept = found.filter((s) => (only === 'qua-han' ? s.late : only === 'nguoi-gui' ? s.waitsFor === 'sender' : true))
  const page = Math.min(Number(at), Math.max(1, Math.ceil(kept.length / PROGRESS_PAGE)))
  const shownRows = kept.slice((page - 1) * PROGRESS_PAGE, page * PROGRESS_PAGE)
  const read = await variablesOf(svc, shownRows.map((s) => s.instance.id))
  const part = shownRows.map((s) => { const variables = read.get(s.instance.id) ?? []; return { ...s, instance: { ...s.instance, variables }, vars: varsOf(variables) } })
  const [links, names, sources] = await Promise.all([
    // The list is told without addresses rather than not at all.
    app.caseLinks(user, part.map((s) => s.instance.id)).catch((err: unknown) => { req.log.warn({ err }, 'addresses of the open requests unavailable'); return null }),
    staffNames(gw, svc, part.map((s) => s.vars.initiator)),
    labelledSources(svc).catch(() => ({}) as SourceRegistry),
  ])
  const docOf = readOnce(svc)
  const may = await Promise.all(part.map(async ({ instance, p }) => {
    const [seen, doc] = await Promise.all([seenBy(user, p.managers)(instance), instance.processDefinitionId ? docOf(instance.processDefinitionId) : p.doc])
    return { seen, doc, canRead: seen ? seen.canRead : () => true }
  }))
  const holders = await holdersFor(req, svc, part.map(({ task, vars, p, waitsFor }, i) => (waitsFor === 'group' ? { task: task!, vars, managed: manages(user.roles, p.managers), ...may[i]! } : null)))
  const rows = part.map(({ instance, task, vars, p, hours, late, startTime, waitsFor }, i): ProgressRow => {
    const { seen, doc, canRead } = may[i]!
    const mine = !!task && !!links?.tasks.has(task.id)
    const initiator = (vars.initiator as string | null) ?? null
    return { id: instance.id, processKey: p.key, process: p.name, title: ((seen ? seen.title(vars.title, instance.id) : vars.title) as string | null) ?? null,
      initiator, initiatorName: names.get(initiator ?? '') ?? (doc ? recordedName(dataObjects(doc), vars, sources, canRead) : null),
      step: task?.name ?? null, waitsFor, holder: holders[i]!,
      startTime, since: task?.createTime ?? null, hours, overdue: late,
      taskId: mine && (waitsFor === 'sender' || initiator !== user.username) ? task!.id : null, href: links?.cases.get(instance.id) ?? null,
      // As the bulletin (ekg/ban-tin.ts): the leadership reminds whoever holds a late step that waits for a group. One's own work is done, not reminded.
      remind: user.roles.includes(LEADERS) && late && !mine && !task!.assignee && !task!.category && task!.processDefinitionId
        ? overdueKey({ processDefinitionId: task!.processDefinitionId, taskDefinitionKey: task!.taskDefinitionKey }) : null }
  })
  return { slowest, processes: watched.map(({ key: k, name }) => ({ key: k, name })).sort((a, b) => a.name.localeCompare(b.name, 'vi')),
    counts: { open: found.length, overdue: found.filter((s) => s.late).length, sender: found.filter((s) => s.waitsFor === 'sender').length },
    step: step ? found.find((s) => s.task)?.task!.name ?? step : null, rows, total: kept.length, page, size: PROGRESS_PAGE, limited }
})

app.get('/api/operations/:key', async (req): Promise<OperationsBoardResponse> => {
  const svc = await bffToken()
  const p = (await watchable(svc, req.user.roles)).find((x) => x.key === (req.params as { key: string }).key)
  if (!p) throw new HttpError(403, `Bạn không theo dõi ${await w('quyTrinh')} này`)
  const [hist, tasks] = await openOf(svc, p.key, { variables: true })
  const { username } = req.user, read = seenBy(req.user, p.managers)
  const readable = await Promise.all(hist.data.map(read))
  const seen = hist.data.map((h, i) => { const may = readable[i]; return may ? { ...h, variables: shownVariables(may, h.id, h.variables) } : h })
  // The assistant's opinion of a case never reaches its sender.
  const instances = seen.map((h) => (varsOf(h.variables).initiator === username ? { ...h, variables: h.variables?.filter((x) => x.name !== 'aiVerdict') } : h))
  const board = operationsBoard({ graph: flowGraph(p.doc), instances, tasks: tasks.data, now: Date.now() })
  const [links, names, sources] = await Promise.all([
    app.caseLinks(req.user, instances.map((h) => h.id)).catch((err: unknown) => { req.log.warn({ err }, 'addresses of the board unavailable'); return null }),
    staffNames(gw, svc, instances.map((h) => varsOf(h.variables).initiator)),
    labelledSources(svc).catch(() => ({}) as SourceRegistry),
  ])
  const docOf = readOnce(svc)
  const docs = await Promise.all(hist.data.map((h) => (h.processDefinitionId ? docOf(h.processDefinitionId) : p.doc)))
  const canRead = (i: number) => readable[i] ? readable[i].canRead : () => true
  // Who has no staff record is named as in the list of open requests: by the case's own record, as far as the reader may read it.
  const recorded = new Map(hist.data.map((h, i): [string, string | null] => {
    const v = varsOf(h.variables), doc = docs[i]
    return [h.id, names.has(v.initiator as string) || !doc ? null : recordedName(dataObjects(doc), v, sources, canRead(i))]
  }))
  const at = new Map(standing({ instances: hist.data, tasks: tasks.data, now: Date.now() }).map((s) => [s.instance.id, s.task]))
  const held = await holdersFor(req, svc, hist.data.map((h, i) => { const task = at.get(h.id), vars = varsOf(h.variables); return task && task.assignee !== vars.initiator ? { task, vars, doc: docs[i]!, managed: manages(req.user.roles, p.managers), canRead: canRead(i) } : null }))
  const holders = new Map(hist.data.map((h, i) => [h.id, held[i]!]))
  return { key: p.key, name: p.name, limited: cut(hist, tasks), ...board, columns: board.columns.map((c) => ({ ...c, cases: c.cases.map((x) => ({ ...x, initiatorName: names.get(x.initiator ?? '') ?? recorded.get(x.id) ?? null, href: links?.cases.get(x.id) ?? null, holder: holders.get(x.id) ?? null })) })) }
})

// This year's budgets this person may read (D72). The leadership follows all of them. For anybody else the database answers with their own
// token which ones: the rule by which the assistant tells them the budget of one unit (sql/011, ekg.readable). Whoever may read none gets
// null, never an empty table, and so does everybody else while that rule cannot be asked.
async function budgetsFor(req: FastifyRequest, svc: string, all: boolean): Promise<OverviewQuotaRow[] | null> {
  const read = () => gw<OverviewQuotaRow[]>(svc, '/data/dinh_muc_con_lai')
  if (all) return read()
  try {
    const mine = await gw<{ unit: string }[] | null>(req.user.token, '/data/rpc/ekg_hoi_ngan_sach', { method: 'POST', body: { p: { year: Number(vnDay(new Date())!.slice(0, 4)) } } })
    if (!mine?.length) return null
    const units = new Set(mine.map((b) => b.unit)), rows = (await read()).filter((q) => units.has(q.don_vi))
    return rows.length ? rows : null
  } catch (err) {
    req.log.warn({ err }, 'budgets this person may read are unavailable')
    return null
  }
}

// Overview by role (spec §5.3, §9.2, §9.3): the BFF reads the history, open tasks and documents of the user's scope
// and filters them to that scope before summarize counts them. The lineage route reads the same, without the
// requester's per-request progress reads.
async function loadOverview(req: FastifyRequest, { progress: withProgress = true } = {}): Promise<OverviewInput> {
  const days = DAYS.find((d) => String(d) === String((req.query as { days?: string }).days ?? '30'))
  if (!days) throw new HttpError(400, `Kỳ thống kê chỉ nhận ${DAYS.join(', ')} ngày`)
  const { username, roles } = req.user
  const svc = await bffToken()
  const { terms } = await loadConfig(gw, svc, req.log)
  const now = new Date()
  const since = periodBounds(now, days).prevFrom.toISOString()
  let limited = false
  const capped = <T>(res: { total?: number; data?: T[] } | null | undefined): T[] => { if ((res?.total ?? 0) > QUERY_LIMIT) limited = true; return res?.data ?? [] }
  const xml = new Map<string, Promise<Document>>()
  const xmlOf = (definitionId: string): Promise<Document> => { if (!xml.has(definitionId)) xml.set(definitionId, definitionXml(svc, definitionId)); return xml.get(definitionId)! }

  const defs = (await definitionsInUse(gw, svc, await newestDefinitions(gw, svc), req.log)).filter((d) => !isSystemProcess(d.key))
  const catalog = await Promise.all(defs.map(async (d) => {
    const doc = await xmlOf(d.id)
    return { key: d.key, name: processName(d)!, managers: managersOf(await xmlOf(managersFrom(d))), groups: d.managedBy ? [] : fixedReviewGroups(doc) }
  }))
  const nameOf = new Map(catalog.map((p) => [p.key, p.name]))

  const varsById = new Map<string, Record<string, unknown>>()
  const instanceOf = (h: FlowableHistoricInstance): OverviewInstance => {
    const v = varsOf(h.variables)
    varsById.set(h.id!, v)
    return { id: h.id!, processKey: h.processDefinitionKey ?? keyOf(h.processDefinitionId)!, processDefinitionId: h.processDefinitionId,
      process: h.processDefinitionName || null, startTime: h.startTime ?? null, endTime: h.endTime ?? null, endActivityId: h.endActivityId ?? null, deleteReason: h.deleteReason ?? null,
      title: (v.title as string | null) ?? null, aiVerdict: (v.aiVerdict as string | null) ?? null, initiator: (v.initiator as string | null) ?? null, approvers: (v.approvers as string) ?? '',
      trail: parseTrail(v.approvalTrail), reviewed: reviewed(v), revisions: parseRevisions(v.revisionHistory, terms) }
  }
  const taskOf = async (t: FlowableTask): Promise<OverviewTask> => {
    const v = varsOf(t.variables)
    const { restricted } = await shown.atStep(t.processDefinitionId, t.taskDefinitionKey)
    return { id: t.id, name: t.name, taskDefinitionKey: t.taskDefinitionKey, processInstanceId: t.processInstanceId, processKey: keyOf(t.processDefinitionId)!, process: nameOf.get(keyOf(t.processDefinitionId)!) ?? null,
      createTime: t.createTime, aiVerdict: restricted || v.initiator === username ? null : (v.aiVerdict as string | null) ?? null, review: !(t.assignee && t.assignee === v.initiator),
      own: !t.assignee && v.initiator === username, title: t.assignee === username && v.initiator === username ? (v.title as string | null) ?? null : null }
  }
  const unique = <T extends { id?: string }>(lists: T[][]): T[] => [...new Map(lists.flat().map((x): [string | undefined, T] => [x.id, x])).values()]
  // One request shape for every history read; figures go through capped, the approver probe does not.
  // A case undone because sending it failed was never sent: it is in no figure and no list.
  const historicPage = async (body: Record<string, unknown>) => {
    const page = await gw<FlowablePage<FlowableHistoricInstance & { deleteReason?: string | null }>>(svc, '/workflow/query/historic-process-instances',
      { method: 'POST', body: { ...body, includeProcessVariables: true, size: QUERY_LIMIT } })
    return { ...page, data: (page?.data ?? []).filter((h) => h.deleteReason !== UNDONE) }
  }
  const historic = async (body: Record<string, unknown>) => capped(await historicPage(body))
  // Started or finished since the previous period began, plus every request still open whenever it started.
  const instancesWhere = async (filter: Record<string, unknown>): Promise<OverviewInstance[]> => unique(await Promise.all([{ startedAfter: since }, { finishedAfter: since }, { finished: false }]
    .map((q) => historic({ ...filter, ...q })))).map(instanceOf)
  const taskQuery = async (body: Record<string, unknown>) => capped(await gw<FlowablePage<FlowableTask>>(svc, '/workflow/query/tasks', { method: 'POST', body: { ...body, includeProcessVariables: true, size: QUERY_LIMIT } }))
  const perProcess = async <T>(scope: AnalyzableProcess[], read: (filter: { processDefinitionKey: string }) => Promise<T[]>): Promise<T[]> => (await Promise.all(scope.map((p) => read({ processDefinitionKey: p.key })))).flat()

  let view = chooseView(roles, 0)
  // Open requests on a budget of a unit this person heads that went to the next level without asking them. They may not read those (D69), so
  // the page tells only how many are missing from its figures. An outage costs only that sentence.
  const pastHead = async (seen: OverviewInstance[]): Promise<number> => {
    const headed = new Set((await gw<{ ma_dv: string; nhom_truong: string | null }[]>(svc, '/data/ns_don_vi?select=ma_dv,nhom_truong')).filter((u) => u.nhom_truong && roles.includes(u.nhom_truong)).map((u) => u.ma_dv))
    if (!headed.size) return 0
    const known = new Set(seen.map((i) => i.id))
    const { data } = await historicPage({ finished: false, variables: [{ name: 'lyDoChuyenCap', value: '_%', operation: 'like', type: 'string' }] })
    const past = await Promise.all(data.map(async (h) => {
      const v = varsOf(h.variables)
      if (known.has(h.id!) || !v.lyDoChuyenCap || v.initiator === username || levelUps(v).length || !headed.has(String(v[String(v.ledgerUnit ?? 'cb_don_vi')]))) return false
      const [doc, open] = await Promise.all([xmlOf(h.processDefinitionId!), gw<FlowablePage<FlowableTask>>(svc, `/workflow/runtime/tasks?processInstanceId=${enc(h.id!)}`)])
      const graph = flowGraph(doc), at = open.data[0]?.taskDefinitionKey
      // With its sender again it stands where it was sent back from.
      return passedOver(graph, planSteps(graph, { trail: parseTrail(v.approvalTrail), current: at && graph.nodes.get(at)?.review ? at : null })).length > 0
    }))
    return past.filter(Boolean).length
  }

  let scope: AnalyzableProcess[] = [], instances: OverviewInstance[], tasks: OverviewTask[], dues: Notice[] = [], missing = 0
  if (view === 'admin' || view === 'leader') {
    scope = view === 'admin' ? catalog.filter((p) => manages(roles, p.managers)) : catalog
    ;[instances, tasks] = await Promise.all([perProcess(scope, instancesWhere), perProcess(scope, taskQuery).then((list) => Promise.all(list.map(taskOf)))])
  } else {
    // Tasks waiting on the user, as in /api/tasks; only review tasks (not their own supplement step) make them a reviewer.
    const [byGroup, mine, handedOver, approved] = await Promise.all([
      roles.length ? taskQuery({ candidateGroupIn: roles, withoutCategory: true }) : [],
      taskQuery({ assignee: username, withoutCategory: true }),
      taskQuery({ candidateUser: username, withoutCategory: true }),
      // A scope probe, not a figure: it only finds which processes the user approved in, so its size does not set `limited`.
      historicPage({ variables: [{ name: 'approvers', value: `%,${username},%`, operation: 'like', type: 'string' }] }).then((r) => r?.data ?? []),
    ])
    tasks = await Promise.all(unique([byGroup, mine, handedOver]).map(taskOf))
    const reviews = tasks.filter((t) => t.review)
    const waitingOn = new Set(reviews.map((t) => t.processInstanceId))
    // A fixed review group shows the whole process; a process reached only through a dynamic group or approvers shows
    // just the requests the user approved or that wait on them (spec §9.2).
    const whole = new Set(catalog.filter((p) => p.groups.some((g) => roles.includes(g))).map((p) => p.key))
    const keys = new Set([...whole, ...reviews.map((t) => t.processKey),
      ...approved.map(instanceOf).filter((i) => hasApprover(i.approvers, username)).map((i) => i.processKey)].filter(Boolean))
    view = chooseView(roles, keys.size)
    if (view === 'reviewer') {
      const [found, due] = await Promise.all([perProcess([...keys].map((key) => ({ key, name: '' })), instancesWhere), noticesFor(gw, svc, req.user)
        .catch((err: unknown) => { req.log.warn({ err }, 'register rows that are due are unavailable'); return [] })])
      dues = due
      // The platform's own process is read for what they settled of it (their handled cases), and stands in no table. One that is in use
      // no more has the name its cases kept.
      scope = [...keys].filter((key) => !isSystemProcess(key)).map((key) => ({ key, name: nameOf.get(key) ?? found.find((i) => i.processKey === key)?.process ?? `${T(terms, 'quyTrinh')} không còn dùng` }))
      // Their own requests too, as the application lists them.
      instances = found.filter((i) => whole.has(i.processKey) || hasApprover(i.approvers, username) || waitingOn.has(i.id) || i.initiator === username)
      missing = await pastHead(instances).catch((err: unknown) => { req.log.warn({ err }, 'requests that went past this head are unavailable'); return 0 })
    } else {
      // The requester's own requests: initiator is set by the BFF at start, as /api/requests and the timeline rely on.
      // Re-checked here as well: another person's request must never reach a requester's overview.
      instances = (await instancesWhere({ variables: [{ name: 'initiator', value: username, operation: 'equals', type: 'string' }] }))
        .filter((i) => i.initiator === username)
    }
  }
  // Read rules: a manager's processes and a requester's own requests are shown whole. A reviewer or a leader reads a case as the
  // steps they completed, hold or are named for may read it, with the version it runs on.
  if (view === 'reviewer' || view === 'leader') {
    const held = new Map<string, string[]>()
    if (view === 'reviewer') for (const x of tasks) held.set(x.processInstanceId!, [...(held.get(x.processInstanceId!) ?? []), x.taskDefinitionKey!])
    instances = await Promise.all(instances.map(async (i) => {
      const seen = await shown.forPerson(i.processDefinitionId!, { username, roles, vars: varsById.get(i.id)!, current: held.get(i.id) })
      return { ...i, title: seen.title(i.title, i.id) as string | null, ...(seen.restricted && { aiVerdict: null, aiHidden: true }),
        trail: seen.canRead('approvalTrail') ? i.trail : i.trail?.filter((r) => r.by === username) }
    }))
  }
  // What the assistant thinks of the viewer's own request is not theirs to read, whatever else they are here.
  if (view !== 'requester') instances = instances.map((i) => (i.initiator === username ? { ...i, aiVerdict: null, aiHidden: true } : i))
  // Every view's table in Vietnamese name order: Flowable's sort=name follows the database collation.
  scope = [...scope].sort((a, b) => a.name.localeCompare(b.name, 'vi'))
  const scopeKeys = new Set(scope.map((p) => p.key))

  let progress: OverviewProgressItem[] | null = null
  if (view === 'requester' && withProgress) {
    const open = instances.filter((i) => !i.endTime).sort((a, b) => Date.parse(b.startTime!) - Date.parse(a.startTime!))
    const at = await Promise.all(open.map(async (i) => {
      const [task, doc] = await Promise.all([
        gw<FlowablePage<FlowableTask>>(svc, `/workflow/runtime/tasks?processInstanceId=${enc(i.id)}`).then((r) => r.data[0] ?? null),
        xmlOf(i.processDefinitionId!),
      ])
      return { task, doc }
    }))
    const holders = await holdersFor(req, svc, at.map(({ task, doc }, n) => (task && !task.assignee ? { task: task as BoardTask, vars: varsById.get(open[n]!.id)!, doc, managed: false, canRead: () => true } : null)))
    progress = open.map((i, n) => {
      const { task, doc } = at[n]!
      const graph = flowGraph(doc)
      // No open task (an automated step is running): no current step, so no "bước a/b" and nulls rather than a guess.
      const p = progressOf(planSteps(graph, { trail: i.trail as ApprovalTrailRow[], current: task?.taskDefinitionKey ?? null }), graph)
      return { processInstanceId: i.id, title: i.title as string | null, process: i.process ?? nameOf.get(i.processKey) ?? i.processKey,
        current: task?.name ?? null, holder: holders[n]!, at: p?.at ?? null, of: p?.of ?? null }
    })
  }

  // Requesters count all their documents, whenever issued, with the status the ledger view computes. The other views
  // read the documents issued since the previous period began, plus older ones issued or revoked in that time (so a
  // revocation shows in activity; summarize counts as issued only what was issued in a period). Rows from before the
  // ledger had these columns default as api.document_list does.
  const columns = 'id,process_key,issuer_group,holder_id,issued_at,doc_type,template'
  const events = await gw<OverviewDocEvent[]>(svc, `/data/document_events?select=document_id,kind,at&at=gt.${enc(since)}`)
  let documents: OverviewDocument[]
  if (view === 'requester') {
    documents = await gw<OverviewDocument[]>(req.user.token, `/data/document_list?select=${columns},status&holder_id=eq.${enc(username)}`)
  } else {
    const ids = [...new Set(events.map((e) => e.document_id))].filter((id) => UUID.test(String(id)))
    // Documents issued in the time, plus the older ones an event names, read in id lists short enough for a URL.
    const read = (filter: string) => gw<OverviewDocument[]>(svc, `/data/documents?select=${columns},process_instance_id&${filter}`)
    const chunks = Array.from({ length: Math.ceil(ids.length / ID_CHUNK) }, (_, i) => ids.slice(i * ID_CHUNK, (i + 1) * ID_CHUNK))
    const pages = [await read(`issued_at=gt.${enc(since)}`)]
    // At most ID_READS id lists in flight at a time.
    for (let i = 0; i < chunks.length; i += ID_READS) pages.push(...await Promise.all(chunks.slice(i, i + ID_READS).map((c) => read(`id=in.(${c.join(',')})`))))
    documents = [...new Map(pages.flat().map((d) => [d.id, d])).values()]
      .map((d) => ({ ...d, process_key: d.process_key ?? 'xac-nhan-sinh-vien', issuer_group: d.issuer_group ?? 'ctsv' }))
      .filter((d) => (view === 'reviewer' ? roles.includes(d.issuer_group) : scopeKeys.has(d.process_key)))
  }
  // The budgets per unit, each unit named as the linked-data registry labels it (as on the review card).
  const quotas = await budgetsFor(req, svc, view === 'leader')
  const [labels, sources] = await Promise.all([
    docLabels(svc, documents.map((d) => d.process_key)),
    // As on the review card: an unreachable registry must not hide the budgets; the units then show their codes.
    quotas ? labelledSources(svc).catch((e: unknown) => { req.log.warn({ err: e }, 'unit labels unavailable'); return null }) : null,
  ])
  documents = documents.map((d) => ({ ...d, doc_type_label: labelOf(labels, d as { process_key: string; doc_type: string }) }))
  const ids = new Set(documents.map((d) => d.id))

  return { terms, view, username, roles, days, now, limited, processes: scope.map(({ key, name }) => ({ key, name })),
    instances, tasks, dues, documents, docEvents: events.filter((e) => ids.has(e.document_id)), quotas,
    unitLabels: sources?.dinh_muc_con_lai?.cot?.don_vi?.gia_tri as Record<string, string> | undefined, progress, passedOver: missing }
}

// Behind a figure of open cases: who has each now, and since when. An outage costs only that.
const OPEN_FIGURES = new Set(['running', 'stale', 'process.running', 'process.overdue'])
async function openSteps(req: FastifyRequest, { instances = [], view }: OverviewInput, ids: string[]): Promise<Map<string, Pick<LineageMember, 'holder' | 'since' | 'with'>>> {
  try {
    const svc = await bffToken(), { username, roles } = req.user, docOf = readOnce(svc)
    const cases = instances.filter((i) => ids.includes(i.id))
    const [read, ...pages] = await Promise.all([variablesOf(svc, cases.map((i) => i.id)),
      ...[...new Set(cases.map((i) => i.processKey))].map((key) => gw<FlowablePage<BoardTask>>(svc, '/workflow/query/tasks', { method: 'POST', body: { processDefinitionKey: key, size: QUERY_LIMIT } }))])
    const at = standing({ instances: cases.map(({ id }) => ({ id })), tasks: pages.flatMap((p) => p.data), now: Date.now() })
    const supplement = (task: BoardTask | null, n: number) => !!task?.assignee && task.assignee === varsOf(read.get(cases[n]!.id)).initiator
    const holders = await holdersFor(req, svc, await Promise.all(at.map(async ({ task }, n) => {
      const vars = varsOf(read.get(cases[n]!.id)), definition = cases[n]!.processDefinitionId!
      if (!task || supplement(task, n)) return null
      const [doc, seen] = await Promise.all([docOf(definition), shown.forPerson(definition, { username, roles, vars })])
      return { task, vars, doc, managed: view === 'admin', canRead: seen.canRead }
    })))
    return new Map(at.map(({ task }, n) => [cases[n]!.id, { holder: holders[n]!, since: task?.createTime ?? null, ...(!task ? { with: 'system' as const } : supplement(task, n) && { with: 'sender' as const }) }]))
  } catch (err) {
    req.log.warn({ err }, 'who has the cases of a figure is unavailable')
    return new Map()
  }
}

app.get('/api/overview', async (req): Promise<OverviewResponse> => summarize(await loadOverview(req)))

// The records behind one overview figure (spec 7): the same reads and scope as the overview, one figure kept.
// shortcut: reads the whole overview for one figure; cache the input per user and period if this gets slow.
app.get('/api/overview/nguon-goc', async (req): Promise<LineageResponse> => {
  const input = await loadOverview(req, { progress: false })
  const found = lineageOf(input, String((req.query as { so?: string }).so ?? ''), { process: (req.query as { quyTrinh?: string }).quyTrinh ?? null, unit: (req.query as { donVi?: string }).donVi ?? null })
  if (!found) throw new HttpError(404, 'Không có số liệu này trên trang tổng quan của bạn')
  let members: LineageResult['members'] = found.members, check: { sum: number; matches: boolean } | null = null, total = members.length
  if (found.metric === 'quota.used') {
    const r = await gw<{ phieu: { issued_at: string; so_tien: number }[]; so_chi_cu: { ma: string; loai_chi?: string | null; ngay: string; so_tien: number }[]; phieu_so: number; so_chi_cu_so: number; total: number }>(await bffToken(), '/data/rpc/dinh_muc_nguon', { method: 'POST', body: { p: { don_vi: (req.query as { donVi?: string }).donVi } } })
    members = [...r.phieu.map((x): LineageMember => ({ kind: 'phieu', id: null, title: 'Phiếu phê duyệt', at: x.issued_at, note: vnd(x.so_tien), href: null })),
      ...r.so_chi_cu.map((x): LineageMember => ({ kind: 'soChiCu', id: x.ma, title: x.loai_chi ? `${x.ma} · ${x.loai_chi}` : x.ma, at: x.ngay, note: vnd(x.so_tien), href: null }))]
      .sort((a, b) => Date.parse(b.at!) - Date.parse(a.at!))
    total = r.phieu_so + r.so_chi_cu_so // the lists are capped at 200 rows each; the counts are the real ones
    check = { sum: r.total, matches: r.total === found.value }
  }
  const { members: _, ...figure } = found
  const shownMembers = members.slice(0, LINEAGE_ITEMS)
  // The figure is told without addresses rather than not at all.
  const links = await app.caseLinks(req.user, shownMembers.flatMap((m) => m.caseId ? [m.caseId] : []))
    .catch((err: unknown) => { req.log.warn({ err }, 'addresses of a figure unavailable'); return null })
  const open = OPEN_FIGURES.has(found.metric) ? await openSteps(req, input, shownMembers.flatMap((m) => m.caseId ?? m.id ?? [])) : null
  const items = shownMembers.map(({ caseId, ...m }): LineageMember => {
    const href = m.href ?? (caseId && links ? (m.kind === 'viec' && links.tasks.has(m.id!) ? `#/viec/${enc(m.id!)}` : links.cases.get(caseId) ?? null) : null)
    return { ...m, href, ...(caseId && links && !href && { locked: true as const }), ...open?.get(caseId ?? m.id!) }
  })
  const more = Math.max(0, total - LINEAGE_ITEMS)
  return { ...figure, computedAt: input.now.toISOString(), items, more, check }
})
}
