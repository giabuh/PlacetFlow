// SPDX-License-Identifier: Apache-2.0
// The applications generated from the deployed workflows, for the signed-in person: which ones they have, the pages they may
// open and the cases they may see. Read only. Everything is decided here, before it is sent (access.ts holds the rules).
// Someone with no part in an application or a case gets the 404 an unknown one gets.
import type { FastifyInstance, FastifyRequest } from 'fastify'
import { phieuEvents } from '../ekg/phieu.ts'
import { HttpError } from '../errors.ts'
import type { Ctx } from '../index.ts'
import type { AuthUser } from '../infra/platform.ts'
import { AUTO } from '../insights/operations.ts'
import { decisionVerb, trailLine } from '../insights/overview.ts'
import { t } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import { parseRevisions } from '../requests/assistance.ts'
import { canStart } from '../requests/catalog.ts'
import { hasApprover, parseTrail, varsOf } from '../requests/instances.ts'
import type { FlowableHistoricInstance, FlowableHistoricVarItem, FlowableTask, IdentityLink } from '../requests/types.ts'
import { resolveApp } from '../studio/app.ts'
import { defaultWorkspace, scopes, type Scope } from '../studio/workspace.ts'
import { parseXml } from '../workflow/bpmn.ts'
import { HANG_CHO } from '../workflow/cong-khai.ts'
import { ADMIN_ROLE, manages } from '../workflow/ownership.ts'
import { outcomeOf } from '../workflow/progress.ts'
import { isStudioKey, isSystemProcess, keyOf } from '../workflow/system.ts'
import { fieldAccess } from '../workflow/task-fields.ts'
import type { FlowableProcessDefinition } from '../workflow/types.ts'
import { canAct, pagesFor, project, readable, rolesOn, type Grants } from './access.ts'
import { readDefinition, type Definition } from './definition.ts'
import type { RecordDetail, RecordPage, RecordRow, WorkspaceSummary, WorkspaceView } from './types.ts'

const enc = encodeURIComponent
// One query never reads more cases or tasks than this. Beyond it the answer says truncated.
const CAP = 2000
const PAGE = 500
const ID_CHUNK = 100
const KEY = /^[A-Za-z_][\w.-]{0,199}$/
const CASE = /^[\w.:-]{1,100}$/
const STAGE = /^[A-Za-z_][\w.-]{0,79}$/

// The definition new cases of an application start on: every application, or the one named. A release store plugs in here.
// closed: a newer version exists and is suspended, so this one still describes the application but takes no new case.
export type CurrentDefinition = FlowableProcessDefinition & { closed?: true }
export type CurrentDefinitions = (svc: string, key?: string) => Promise<CurrentDefinition[]>
// The newest version of each key that is not suspended.
export const latestDefinitions = (gw: Ctx['gw']): CurrentDefinitions => async (svc, key) => {
  const read = (query: string) => gw<{ data: FlowableProcessDefinition[]; total?: number }>(svc, '/workflow/repository/process-definitions?' + query)
  // latest names the newest version even when it is suspended; then the one before it that is not takes its place.
  const usable = async (newest: FlowableProcessDefinition[]): Promise<CurrentDefinition[]> => (await Promise.all(newest.map(async (d) => !d.suspended ? [d]
    : (await read(`key=${enc(d.key)}&suspended=false&sort=version&order=desc&size=1`)).data.map((x) => ({ ...x, closed: true as const }))))).flat()
  if (key !== undefined) return usable((await read(`key=${enc(key)}&latest=true`)).data)
  const out: FlowableProcessDefinition[] = []
  for (let start = 0; start < CAP;) {
    const page = await read(`latest=true&size=100&sort=name${start ? '&start=' + start : ''}`)
    out.push(...page.data)
    start += page.data.length
    if (!page.data.length || start >= (page.total ?? 0)) break
  }
  return usable(out)
}
// Default: the engine does not know which release of the Studio store is active, so those keys are left out until the store answers.
const withoutReleases = (latest: CurrentDefinitions): CurrentDefinitions => async (svc, key) => (await latest(svc, key)).filter((d) => !isStudioKey(d.key))

type Case = { id: string; key: string | null; definition: string; start: string; end: string | null; endId: string | null; vars: Record<string, unknown> }
type FinishedTask = Pick<FlowableTask, 'id' | 'name' | 'taskDefinitionKey' | 'processInstanceId'> & { endTime: string | null; deleteReason?: string | null }
// Open tasks by case.
type Tasks = Map<string, FlowableTask[]>
type Found<T> = { rows: T[]; truncated: boolean }
type Access = { def: Definition; manager: boolean; grants: Grants }

const iso = (at: string | null | undefined): string | null => { const ms = Date.parse(at ?? ''); return Number.isFinite(ms) ? new Date(ms).toISOString() : null }
const caseOf = (h: FlowableHistoricInstance, id = h.id!): Case => ({ id, key: h.processDefinitionKey ?? keyOf(h.processDefinitionId), definition: h.processDefinitionId,
  start: iso(h.startTime) ?? '', end: iso(h.endTime), endId: h.endActivityId ?? null, vars: varsOf(h.variables) })
const byCase = (rows: FlowableTask[]): Tasks => Map.groupBy(rows, (x) => x.processInstanceId)
const statusOf = (e: unknown): number | undefined => (e as { status?: number } | null)?.status
const fold = (s: string): string => s.normalize('NFC').toLocaleLowerCase('vi')

function recordQuery(req: FastifyRequest): { scope: Scope; stages: string[]; q: string; limit: number; offset: number } {
  const query = req.query as Record<string, unknown>
  const bad = (name: string) => new HttpError(400, `Tham số ${name} không hợp lệ`)
  const text = (name: string, fallback: string): string => {
    const v = query[name] ?? fallback
    if (typeof v !== 'string') throw bad(name)
    return v
  }
  const count = (name: string, fallback: number, min: number): number => {
    const v = text(name, String(fallback))
    if (!/^\d{1,4}$/.test(v) || Number(v) < min || Number(v) > CAP) throw bad(name)
    return Number(v)
  }
  const scope = text('scope', 'all') as Scope
  if (!scopes.includes(scope)) throw bad('scope')
  // Repeated (stage=a&stage=b) or separated by commas.
  const stages = [query.stage ?? []].flat().flatMap((s) => typeof s === 'string' ? s.split(',') : [s]).filter((s) => s !== '')
  if (stages.length > 40 || !stages.every((s): s is string => typeof s === 'string' && STAGE.test(s))) throw bad('stage')
  const q = text('q', '').trim()
  if (q.length > 200) throw bad('q')
  return { scope, stages, q: fold(q), limit: count('limit', 50, 1), offset: count('offset', 0, 0) }
}

export function workspaceRoutes(app: FastifyInstance, ctx: Ctx, current: CurrentDefinitions = withoutReleases(latestDefinitions(ctx.gw))): void {
const { gw, bffToken, rawXml, words } = ctx

const noApp = () => new HttpError(404, 'Không tìm thấy ứng dụng')
const noCase = async () => new HttpError(404, `Không tìm thấy ${t(await words(), 'hoSo')}`)

// The XML of a definition never changes, so it is parsed once per id. deviceInfoOf keeps its own part of the same XML but answers
// 503 for an outage too, which a list would then skip; here only a definition that cannot be read is a 503.
const parsed = new Map<string, Promise<Definition>>()
function definitionOf(svc: string, id: string): Promise<Definition> {
  let found = parsed.get(id)
  if (!found) {
    const unreadable = () => new HttpError(503, 'Chưa đọc được định nghĩa quy trình, thử lại sau.')
    found = rawXml(svc, id).then((xml) => { try { return readDefinition(parseXml(xml)) } catch { throw unreadable() } },
      (e) => { throw statusOf(e) === 404 ? unreadable() : e })
    parsed.set(id, found)
    found.catch(() => parsed.delete(id))
  }
  return found
}
// The definitions of many cases at once; null for one that cannot be read.
async function definitionsOf(svc: string, ids: Iterable<string>): Promise<Map<string, Definition | null>> {
  return new Map(await Promise.all([...new Set(ids)].map(async (id): Promise<[string, Definition | null]> => [id, await definitionOf(svc, id).catch((err) => {
    if (statusOf(err) !== 503) throw err
    app.log.warn({ err, definition: id }, 'definition skipped in the applications')
    return null
  })])))
}

async function collect<R extends { id?: string }>(svc: string, path: string, body: Record<string, unknown>): Promise<Found<R>> {
  const rows = new Map<string, R>()
  let start = 0, total = 0
  do {
    const page = await gw<{ data: R[]; total?: number }>(svc, path, { method: 'POST', body: { ...body, start, size: PAGE } })
    for (const r of page.data) if (r.id) rows.set(r.id, r)
    start += page.data.length
    total = page.total ?? start
    if (!page.data.length) break
  } while (start < total && start < CAP)
  return { rows: [...rows.values()], truncated: total > CAP }
}
async function cases(svc: string, body: Record<string, unknown>): Promise<Found<Case>> {
  const found = await collect<FlowableHistoricInstance>(svc, '/workflow/query/historic-process-instances', { ...body, includeProcessVariables: true, sort: 'startTime', order: 'desc' })
  return { rows: found.rows.map((h) => caseOf(h)), truncated: found.truncated }
}
// Cases a person may have sent or worked on. Completing any step writes their name into <step>_by and sending writes initiator, so
// one search by value finds both; approvers also keeps an approval a later round overwrote. The search is wider than the
// right (a name typed into a field matches): every row is checked against rolesOn before use.
async function partOf(svc: string, user: AuthUser, key?: string): Promise<Found<Case>> {
  const scope = key === undefined ? {} : { processDefinitionKey: key }
  const found = await Promise.all([{ value: user.username, operation: 'equals', type: 'string' }, { name: 'approvers', value: `%,${user.username},%`, operation: 'like', type: 'string' }]
    .map((v) => cases(svc, { ...scope, variables: [v] })))
  return { rows: [...new Map(found.flatMap((f) => f.rows).map((c) => [c.id, c])).values()], truncated: found.some((f) => f.truncated) }
}
// Open tasks a person may open, by the rule of the inbox: their groups, handed to them, or assigned to them. A task called in
// line belongs to its caller only. No group query without a group: an empty filter would match every task.
async function held(svc: string, user: AuthUser, scope: Record<string, unknown> = {}): Promise<Found<FlowableTask>> {
  const query = (body: Record<string, unknown>) => collect<FlowableTask>(svc, '/workflow/query/tasks', { ...scope, ...body, sort: 'createTime', order: 'desc' })
  const [mine, ...offered] = await Promise.all([
    query({ assignee: user.username }),
    query({ candidateUser: user.username, withoutCategory: true }),
    ...(user.roles.length ? [query({ candidateGroupIn: user.roles, withoutCategory: true })] : []),
  ])
  const rows = [...mine.rows.filter((x) => x.assignee === user.username), ...offered.flatMap((f) => f.rows).filter((x) => x.category !== HANG_CHO)]
  return { rows: [...new Map(rows.map((x) => [x.id, x])).values()], truncated: [mine, ...offered].some((f) => f.truncated) }
}
// Whether POST /api/requests lets this person start this definition. It takes only the newest version of a process, or the active
// release of a released application, which stays open whatever was deployed after it.
const isStarter = async (svc: string, d: CurrentDefinition, user: AuthUser): Promise<boolean> => !(d.closed && !isStudioKey(d.key)) &&
  canStart(await gw<IdentityLink[]>(svc, `/workflow/repository/process-definitions/${enc(d.id)}/identitylinks`), user.roles)

async function single(svc: string, id: string): Promise<Case | null> {
  const gone = (e: unknown) => { if (statusOf(e) === 404) return null; throw e }
  const [h, vars] = await Promise.all([
    gw<FlowableHistoricInstance>(svc, `/workflow/history/historic-process-instances/${enc(id)}`).catch(gone),
    gw<{ data: FlowableHistoricVarItem[] }>(svc, `/workflow/history/historic-variable-instances?processInstanceId=${enc(id)}&size=1000`).catch(gone),
  ])
  return h && vars && caseOf({ ...h, variables: vars.data.map((x) => x.variable) }, id)
}
// Cases by id in batches. An engine that ignores the filter or leaves variables out is asked again, for the missing ones only.
async function byId(svc: string, ids: string[]): Promise<Case[]> {
  const out: Case[] = []
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const wanted = new Set(ids.slice(i, i + ID_CHUNK))
    const page = await gw<{ data: FlowableHistoricInstance[] }>(svc, '/workflow/query/historic-process-instances',
      { method: 'POST', body: { processInstanceIds: [...wanted], includeProcessVariables: true, size: wanted.size } })
    for (const h of page.data) if (Array.isArray(h.variables) && Object.hasOwn(h, 'endTime') && wanted.delete(h.id!)) out.push(caseOf(h))
    for (const c of await Promise.all([...wanted].map((id) => single(svc, id)))) if (c) out.push(c)
  }
  return out
}

const accessTo = (def: Definition, c: Case, user: AuthUser, manager: boolean, mine: Tasks): Access => ({ def, manager,
  // A case that ended while the tasks were read is no longer waiting on anyone.
  grants: { manager, ...rolesOn(def, c.vars, user.username), current: c.end ? [] : (mine.get(c.id) ?? []).map((x) => x.taskDefinitionKey) } })
// Enough to tell someone their case cannot be read right now, when its definition is what cannot be read.
const tookPart = (c: Case, user: AuthUser): boolean => c.vars.initiator === user.username || hasApprover(c.vars.approvers, user.username)
const sees = ({ grants: g }: Access): boolean => g.manager || g.starter || g.current.length > 0 || g.past.length > 0

function rowOf(c: Case, { def, grants }: Access, user: AuthUser, tasks: Tasks, mine: Tasks): RecordRow {
  const may = readable(def, grants)
  const values = project(def, may, c.vars)
  const waiting = c.end ? [] : (tasks.get(c.id) ?? []).toSorted((a, b) => Date.parse(a.createTime ?? '') - Date.parse(b.createTime ?? ''))
  const own = c.end ? undefined : mine.get(c.id)?.find((x) => canAct(def, x.taskDefinitionKey, c.vars.initiator, user.username))
  const task = own ?? waiting[0]
  return {
    id: c.id, title: values.title ? String(values.title) : def.workspace?.subject || def.flow.name || def.flow.key,
    // An open case with no task is in an automatic step, named as on the operations board.
    step: c.end ? null : task ? { id: task.taskDefinitionKey, name: task.name || task.taskDefinitionKey } : { id: AUTO, name: 'Hệ thống đang xử lý' },
    outcome: !c.end ? 'open' : outcomeOf(c.endId) === 'approved' ? 'approved' : 'rejected',
    startedAt: c.start, since: iso(task?.createTime), endedAt: c.end, mine: grants.starter, taskId: own?.id ?? null, values,
  }
}

const summaryOf = (d: FlowableProcessDefinition, def: Definition, facts: Pick<WorkspaceSummary, 'waiting' | 'canStart' | 'manage'>): WorkspaceSummary => {
  const w = def.workspace ?? defaultWorkspace()
  const name = def.flow.name || d.name || d.key
  return { key: d.key, name, subject: w.subject || name, create: w.create || def.flow.start.name || name, palette: w.palette, ...facts }
}
const initiatorOf = (x: FlowableTask) => x.variables?.find((v) => v.name === 'initiator')?.value
async function waitingIn(svc: string, user: AuthUser, tasks: FlowableTask[]): Promise<Map<string, number>> {
  const defs = await definitionsOf(svc, tasks.map((x) => x.processDefinitionId))
  const out = new Map<string, number>()
  for (const x of tasks) {
    const def = defs.get(x.processDefinitionId), key = keyOf(x.processDefinitionId)
    if (def && key && canAct(def, x.taskDefinitionKey, initiatorOf(x), user.username)) out.set(key, (out.get(key) ?? 0) + 1)
  }
  return out
}

// The application named, or a 404. An unreadable definition is a 503 only for someone who has a part in it.
async function currentOf(svc: string, key: string): Promise<CurrentDefinition | null> {
  if (!KEY.test(key) || isSystemProcess(key)) return null
  return (await current(svc, key)).find((d) => d.key === key) ?? null
}
const keyParam = (req: FastifyRequest) => (req.params as { key: string }).key
const maybeManager = (user: AuthUser) => user.roles.includes(ADMIN_ROLE)

app.get('/api/workspaces', async (req): Promise<WorkspaceSummary[]> => {
  const { user } = req
  const svc = await bffToken()
  const [all, mine] = await Promise.all([current(svc), held(svc, user, { includeProcessVariables: true })])
  const defs = all.filter((d) => !isSystemProcess(d.key))
  const [read, waiting, starts] = await Promise.all([definitionsOf(svc, defs.map((d) => d.id)), waitingIn(svc, user, mine.rows),
    Promise.all(defs.map((d) => isStarter(svc, d, user)))])
  const holds = new Set(mine.rows.map((x) => keyOf(x.processDefinitionId)))
  const apps = defs.flatMap((d, i) => {
    const def = read.get(d.id)
    return def ? [{ d, def, starts: starts[i], manage: manages(user.roles, def.managers) }] : []
  })
  const undecided = apps.filter((a) => !a.starts && !a.manage && !holds.has(a.d.key)).map((a) => a.d.key)
  const took = new Set<string>()
  const takeFrom = async (found: Found<Case>) => {
    const versions = await definitionsOf(svc, found.rows.filter((c) => undecided.includes(c.key!)).map((c) => c.definition))
    for (const c of found.rows) {
      const def = versions.get(c.definition)
      if (def && sees(accessTo(def, c, user, false, new Map()))) took.add(c.key!)
    }
    return found.truncated
  }
  // One search answers for every application; only someone with more cases than it reads is searched per application.
  if (undecided.length && await takeFrom(await partOf(svc, user)))
    for (const key of undecided) if (!took.has(key)) await takeFrom(await partOf(svc, user, key))
  return apps.filter((a) => a.starts || a.manage || holds.has(a.d.key) || took.has(a.d.key))
    // A public service gives a ticket number on its own page, so the create form cannot start it.
    .map((a) => summaryOf(a.d, a.def, { waiting: waiting.get(a.d.key) ?? 0, canStart: a.starts && !a.def.public, manage: a.manage }))
    .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
})

app.get('/api/workspaces/:key', async (req): Promise<WorkspaceView> => {
  const { user } = req
  const key = keyParam(req)
  const svc = await bffToken()
  const d = await currentOf(svc, key)
  if (!d) throw noApp()
  const [starts, mine, part] = await Promise.all([isStarter(svc, d, user), held(svc, user, { processDefinitionKey: key, includeProcessVariables: true }), partOf(svc, user, key)])
  const tasks = mine.rows.filter((x) => keyOf(x.processDefinitionId) === key)
  const versions = await definitionsOf(svc, part.rows.filter((c) => c.key === key).map((c) => c.definition))
  const taken = part.rows.flatMap((c) => { const def = versions.get(c.definition); return c.key === key && def ? [rolesOn(def, c.vars, user.username)] : [] })
    .filter((r) => r.starter || r.past.length)
  const known = starts || tasks.length > 0 || taken.length > 0 || part.rows.some((c) => c.key === key && tookPart(c, user))
  const def = await definitionOf(svc, d.id).catch((e) => { throw statusOf(e) !== 503 || known || maybeManager(user) ? e : noApp() })
  const manager = manages(user.roles, def.managers)
  if (!known && !manager) throw noApp()
  const start = starts && !def.public
  const starter = start || taken.some((r) => r.starter)
  const live = new Set(tasks.map((x) => x.taskDefinitionKey))
  const acts = def.flow.steps.filter((s) => live.has(s.id) || (s.kind === 'revise' ? starter : def.groups.get(s.id)!.some((g) => user.roles.includes(g)))).map((s) => s.id)
  const resolved = resolveApp(def.flow, def.workspace)
  const facts = { waiting: (await waitingIn(svc, user, tasks)).get(key) ?? 0, canStart: start, manage: manager }
  return { ...summaryOf(d, def, facts), definition: d.id, open: (def.workspace ?? defaultWorkspace()).open,
    steps: def.flow.steps.map(({ id, name, kind }) => ({ id, name, kind })),
    pages: pagesFor(resolved, def, { manager, starter, current: acts, past: taken.flatMap((r) => r.past), roles: user.roles, canStart: start }) }
})

app.get('/api/workspaces/:key/records', async (req): Promise<RecordPage> => {
  const { user } = req
  const key = keyParam(req)
  const query = recordQuery(req)
  const svc = await bffToken()
  const d = await currentOf(svc, key)
  if (!d) throw noApp()
  const def = await definitionOf(svc, d.id).catch((e) => { if (statusOf(e) !== 503) throw e; return e as HttpError })
  const manager = !(def instanceof Error) && manages(user.roles, def.managers)
  const scope = { processDefinitionKey: key }
  const [found, mine, tasks] = await Promise.all([manager ? cases(svc, scope) : partOf(svc, user, key), held(svc, user, scope),
    collect<FlowableTask>(svc, '/workflow/query/tasks', { ...scope, sort: 'createTime', order: 'desc' })])
  const have = new Set(found.rows.map((c) => c.id))
  const waiting = [...new Set(mine.rows.map((x) => x.processInstanceId))].filter((id) => !have.has(id))
  const all = [...found.rows, ...await byId(svc, waiting)].filter((c) => c.key === key)
  const versions = await definitionsOf(svc, all.map((c) => c.definition))
  const [open, holding] = [byCase(tasks.rows), byCase(mine.rows)]
  let truncated = found.truncated || mine.truncated || tasks.truncated
  // Built only for cases the viewer may see: every count, total and search below works on these rows alone.
  const rows = all.flatMap((c) => {
    const own = versions.get(c.definition)
    if (!own) { truncated = true; return [] }
    const access = accessTo(own, c, user, manager, holding)
    return sees(access) ? [rowOf(c, access, user, open, holding)] : []
  }).sort((a, b) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id))
  if (!manager && !rows.length && !await isStarter(svc, d, user)) throw def instanceof Error && maybeManager(user) ? def : noApp()
  if (def instanceof Error) throw def

  const inScope = rows.filter((r) => query.scope === 'all' || (query.scope === 'mine' ? r.mine : query.scope === 'waiting' ? r.taskId !== null : r.outcome !== 'open'))
  const stageOf = (r: RecordRow) => r.step?.id ?? r.outcome
  const counts: Record<string, number> = Object.fromEntries([...def.flow.steps.map((s) => s.id), 'approved', 'rejected'].map((id) => [id, 0]))
  for (const r of inScope) counts[stageOf(r)] = (counts[stageOf(r)] ?? 0) + 1
  const hits = inScope.filter((r) => (!query.stages.length || query.stages.includes(stageOf(r)))
    && (!query.q || Object.values(r.values).some((v) => v !== null && fold(String(v)).includes(query.q))))
  return { rows: hits.slice(query.offset, query.offset + query.limit), total: hits.length, counts, truncated }
})

app.get('/api/workspaces/:key/records/:id', async (req): Promise<RecordDetail> => {
  const { user } = req
  const key = keyParam(req), { id } = req.params as { id: string }
  const svc = await bffToken()
  const d = CASE.test(id) ? await currentOf(svc, key) : null
  const c = d && await single(svc, id)
  if (!c || c.key !== key) throw await noCase()
  const [mine, tasks, latest] = await Promise.all([
    held(svc, user, { processInstanceId: id }),
    c.end ? [] : gw<{ data: FlowableTask[] }>(svc, `/workflow/runtime/tasks?processInstanceId=${enc(id)}`).then((r) => r.data),
    definitionOf(svc, d!.id).catch((e) => { if (statusOf(e) !== 503) throw e; return e as HttpError }),
  ])
  const own = mine.rows.filter((x) => x.processInstanceId === id)
  const manager = !(latest instanceof Error) && manages(user.roles, latest.managers)
  const def = await definitionOf(svc, c.definition).catch(async (e) => {
    const part = manager || own.length > 0 || tookPart(c, user)
    throw statusOf(e) !== 503 || part ? e : await noCase()
  })
  const holding = byCase(own)
  const access = accessTo(def, c, user, manager, holding)
  if (!sees(access)) throw latest instanceof Error && maybeManager(user) ? latest : await noCase()
  return { row: rowOf(c, access, user, byCase(tasks), holding), events: await eventsOf(svc, c, access, user, await words()) }
})

// The timeline of GET /api/requests/:pid/timeline. The sender reads it there with the names of who decided, and a manager reads the
// same lines in the overview, so both get it whole. The task screen shows a handler no trail: they get what happened at each step
// without the names of others, without the decision when one of their steps has read rules, and nothing about papers or data tickets.
// Steps that leave no line there (staff steps, and decisions older than the trail keeps) come from the engine's finished tasks. They name
// nobody: the engine only knows the service account that completed them, and no other screen says who did a staff step.
async function eventsOf(svc: string, c: Case, { def, grants }: Access, user: AuthUser, terms: Terms): Promise<RecordDetail['events']> {
  const whole = grants.starter || grants.manager
  const limited = [...grants.current, ...grants.past.flat()].some((step) => fieldAccess(def.policy, step).restricted)
  const tickets = whole ? await gw<Parameters<typeof phieuEvents>[0]>(svc, `/data/phieu_du_lieu?ho_so=eq.${enc(c.id)}&select=phong_ban,trang_thai,tao_luc,doi_luc,khop_luc&order=id`)
    .catch((err) => { app.log.warn({ err, pid: c.id }, 'tickets unreadable for the timeline'); return [] }) : []
  const trail = parseTrail(c.vars.approvalTrail), revisions = parseRevisions(c.vars.revisionHistory, terms)
  // Newest first, as is what the trail keeps: a finished task whose line is already there is not told twice.
  const told = new Map<string, number>()
  for (const name of trail.map((r) => r.step)) told.set(name, (told.get(name) ?? 0) + 1)
  let supplements = revisions.length
  const finished = (await collect<FinishedTask>(svc, '/workflow/query/historic-task-instances', { processInstanceId: c.id, finished: true, sort: 'endTime', order: 'desc' })).rows
    // A timer or a stopped case ends a task with a reason: nobody completed it.
    .filter((x) => x.processInstanceId === c.id && x.endTime && !x.deleteReason)
    .toSorted((a, b) => Date.parse(b.endTime!) - Date.parse(a.endTime!))
  const steps = finished.flatMap((x) => {
    const step = def.flow.steps.find((s) => s.id === x.taskDefinitionKey)
    const name = x.name || step?.name || x.taskDefinitionKey
    if (step?.kind === 'revise') return supplements-- > 0 ? [] : [{ at: x.endTime, text: `Bổ sung ${t(terms, 'hoSo')}` }]
    if (step?.kind !== 'review') return [{ at: x.endTime, text: `${name}: đã hoàn thành` }]
    const left = told.get(name) ?? 0
    told.set(name, left - 1)
    return left > 0 ? [] : [{ at: x.endTime, text: `${name}: đã xử lý` }]
  })
  const events: { at: string | null | undefined; text: string }[] = [
    { at: c.start, text: `Gửi ${t(terms, 'deNghi')}` },
    ...revisions.map((r) => ({ at: r.at, text: `Bổ sung ${t(terms, 'hoSo')}` })),
    ...trail.map((r) => ({ at: r.at, text: whole || r.by === user.username ? trailLine(r) : `${r.step}: ${limited ? 'đã xử lý' : decisionVerb(r.decision)}` })),
    ...steps,
    ...(whole && c.vars.documentId && c.end ? [{ at: c.end, text: `Đã cấp ${t(terms, 'vanBan')}` }] : []),
    ...phieuEvents(tickets),
  ]
  return events.flatMap((e) => { const at = iso(e.at); return at ? [{ at, text: e.text }] : [] }).sort((a, b) => a.at.localeCompare(b.at))
}
}
