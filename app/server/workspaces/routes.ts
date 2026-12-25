// SPDX-License-Identifier: Apache-2.0
// The applications generated from the deployed workflows, for the signed-in person: which ones they have, the pages they may
// open and the cases they may see. Read only. Everything is decided here, before it is sent (access.ts holds the rules).
// Someone with no part in an application or a case gets the 404 an unknown one gets.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify'
import { phieuEvents } from '../ekg/phieu.ts'
import { papersOf, paperEvents, type Paper } from '../documents/papers.ts'
import { HttpError } from '../errors.ts'
import type { Ctx } from '../index.ts'
import type { AuthUser } from '../infra/platform.ts'
import { sendStored } from '../infra/stored-file.ts'
import { AUTO } from '../insights/operations.ts'
import { decisionVerb, trailLine, vnDay } from '../insights/overview.ts'
import { t, T } from '../org/terms.ts'
import type { Terms } from '../org/types.ts'
import { covers, type Grant } from '../registers/link.ts'
import { access as registerAccess, controlled, type Book } from '../registers/model.ts'
import { asReader, staffList } from '../registers/service.ts'
import { parseRevisions } from '../requests/assistance.ts'
import { COMPLETER_VAR, UNDONE } from '../requests/access.ts'
import { canStart } from '../requests/catalog.ts'
import { hasApprover, parseTrail, varsOf } from '../requests/instances.ts'
import type { FlowableHistoricInstance, FlowableHistoricVarItem, FlowableTask, IdentityLink } from '../requests/types.ts'
import { createLabel, resolveApp, type App, type ResolvedBlock } from '../studio/app.ts'
import { defaultWorkspace, scopes, type Scope } from '../studio/workspace.ts'
import { dataObjects, parseXml } from '../workflow/bpmn.ts'
import { HANG_CHO } from '../workflow/cong-khai.ts'
import { ADMIN_ROLE, manages } from '../workflow/ownership.ts'
import { endWord, outcomeOf } from '../workflow/progress.ts'
import { showDay } from '../workflow/day.ts'
import { newestDefinitions } from '../workflow/newest.ts'
import { isStudioKey, isSystemProcess, keyOf } from '../workflow/system.ts'
import { fieldAccess } from '../workflow/task-fields.ts'
import type { FlowableProcessDefinition } from '../workflow/types.ts'
import { tallyOf } from './tally.ts'
import { caseSteps, type FinishedStep } from './steps.ts'
import { readHolders } from '../requests/holders.ts'
import { recordedName, staffNames } from '../requests/people.ts'
import { loadSources } from '../sources/lookup.ts'
import { registrations, supplierByNumber, supplierNames } from '../sources/suppliers.ts'
import { flowableDate } from '../ekg/dates.ts'
import { canAct, caseAddress, fieldsOf, fileOf, isNumeric, pagesFor, project, readable, rolesOn, toldEnds, TOLD_DAYS, type Grants } from './access.ts'
import { readDefinition, type Definition } from './definition.ts'
import type { CaseLinks, MeasureGroup, MeasurePage, RecordDetail, RecordPage, RecordRow, ToldCase, WorkspaceSummary, WorkspaceView } from './types.ts'

const enc = encodeURIComponent
// One query never reads more cases or tasks than this. Beyond it the answer says truncated.
const CAP = 2000
const ID_CHUNK = 100
const KEY = /^[A-Za-z_][\w.-]{0,199}$/
const CASE = /^[\w.:-]{1,100}$/
const STAGE = /^[A-Za-z_][\w.-]{0,79}$/
const FIELD = /^[A-Za-z_]\w{0,63}$/
// A measure by field names this many values. The others share one group, whose key no trimmed value can have.
const GROUPS = 20
const REST = ' rest'
// A group holds cases that were approved and cases nobody had to approve, so its name says the part they share.
const OUTCOME = { approved: 'Hoàn thành', rejected: 'Từ chối', cancelled: 'Đã hủy', withdrawn: 'Đã rút lại' }

// The definition new cases of an application start on: every application, or the one named. A release store plugs in here.
// closed: this version still describes the application to people with cases, but takes no new one. A newer version of the process is
// suspended, or it is itself. For a released application only the release store says so (currentDefinitions).
// lost: it stands in for a release the engine no longer has and may never have gone live, so it gives nobody the manager's right.
export type CurrentDefinition = FlowableProcessDefinition & { closed?: true; lost?: true }
export type CurrentDefinitions = (svc: string, key?: string) => Promise<CurrentDefinition[]>
// The newest version of each key that is not suspended, or the newest one when all are.
export const latestDefinitions = (gw: Ctx['gw']): CurrentDefinitions => async (svc, key) => {
  const read = (query: string) => gw<{ data: FlowableProcessDefinition[]; total?: number }>(svc, '/workflow/repository/process-definitions?' + query)
  // latest names the newest version even when it is suspended; then the one before it that is not takes its place, if there is one.
  const usable = (newest: FlowableProcessDefinition[]): Promise<CurrentDefinition[]> => Promise.all(newest.map(async (d) => {
    if (!d.suspended) return d
    const [open = d] = (await read(`key=${enc(d.key)}&suspended=false&sort=version&order=desc&size=1`)).data
    return { ...open, ...(!isStudioKey(d.key) && { closed: true as const }) }
  }))
  if (key !== undefined) return usable((await read(`key=${enc(key)}&latest=true`)).data)
  // By key: applications of one name keep their places from one read to the next.
  return usable((await newestDefinitions(gw, svc)).sort((a, b) => (a.key < b.key ? -1 : 1)))
}
// Default: the engine does not know which release of the Studio store is active, so those keys are left out until the store answers.
const withoutReleases = (latest: CurrentDefinitions): CurrentDefinitions => async (svc, key) => (await latest(svc, key)).filter((d) => !isStudioKey(d.key))

type Case = { id: string; key: string | null; definition: string; start: string; end: string | null; endId: string | null; why?: string | null; vars: Record<string, unknown>
  did: string[] } // steps the viewer completed, by the engine's finished tasks
type FinishedTask = Pick<FlowableTask, 'id' | 'name' | 'taskDefinitionKey' | 'processInstanceId' | 'variables'> & { endTime: string | null; deleteReason?: string | null }
// Open tasks by case.
type Tasks = Map<string, FlowableTask[]>
type Found<T> = { rows: T[]; truncated: boolean }
type Access = { def: Definition; manager: boolean; grants: Grants }

const iso = (at: string | null | undefined): string | null => { const ms = Date.parse(at ?? ''); return Number.isFinite(ms) ? new Date(ms).toISOString() : null }
const caseOf = (h: FlowableHistoricInstance, id = h.id!): Case => ({ id, key: h.processDefinitionKey ?? keyOf(h.processDefinitionId), definition: h.processDefinitionId,
  start: iso(h.startTime) ?? '', end: iso(h.endTime), endId: h.endActivityId ?? null, why: h.deleteReason, vars: varsOf(h.variables), did: [] })
// A case removed because sending it failed halfway (UNDONE): its sender was told so, and nobody was ever asked to act on it.
const undone = (h: FlowableHistoricInstance & { deleteReason?: string | null }): boolean => h.deleteReason === UNDONE
const byCase = (rows: FlowableTask[]): Tasks => Map.groupBy(rows, (x) => x.processInstanceId)
const statusOf = (e: unknown): number | undefined => (e as { status?: number } | null)?.status
const invalid = (name: string) => new HttpError(400, `Tham số ${name} không hợp lệ`)
const fold = (s: string): string => s.normalize('NFC').toLocaleLowerCase('vi')

function recordQuery(req: FastifyRequest): { scope: Scope; stages: string[]; q: string; limit: number; offset: number } {
  const query = req.query as Record<string, unknown>
  const text = (name: string, fallback: string): string => {
    const v = query[name] ?? fallback
    if (typeof v !== 'string') throw invalid(name)
    return v
  }
  const count = (name: string, fallback: number, min: number): number => {
    const v = text(name, String(fallback))
    if (!/^\d{1,4}$/.test(v) || Number(v) < min || Number(v) > CAP) throw invalid(name)
    return Number(v)
  }
  const scope = text('scope', 'all') as Scope
  if (!scopes.includes(scope)) throw invalid('scope')
  // Repeated (stage=a&stage=b) or separated by commas.
  const stages = [query.stage ?? []].flat().flatMap((s) => typeof s === 'string' ? s.split(',') : [s]).filter((s) => s !== '')
  if (stages.length > 40 || !stages.every((s): s is string => typeof s === 'string' && STAGE.test(s))) throw invalid('stage')
  const q = text('q', '').trim()
  if (q.length > 200) throw invalid('q')
  return { scope, stages, q: fold(q), limit: count('limit', 50, 1), offset: count('offset', 0, 0) }
}

const MEASURES = ['stage', 'month', 'field'] as const
function measureQuery(req: FastifyRequest): { by?: typeof MEASURES[number]; field?: string; sum?: string } {
  const { by, field, sum } = req.query as Record<string, unknown>
  if (by !== undefined && !MEASURES.some((m) => m === by)) throw invalid('by')
  for (const [name, id] of Object.entries({ field, sum })) if (id !== undefined && !(typeof id === 'string' && FIELD.test(id))) throw invalid(name)
  if ((by === 'field') !== (field !== undefined)) throw invalid('field')
  return { by, field, sum } as ReturnType<typeof measureQuery>
}
const inScope = (r: RecordRow, scope: Scope): boolean => scope === 'all' || (scope === 'mine' ? r.mine : scope === 'waiting' ? r.taskId !== null : (r.outcome === 'open') === (scope === 'open'))
const stageOf = (r: RecordRow): string => r.step?.id ?? r.outcome

export function workspaceRoutes(app: FastifyInstance, ctx: Ctx, current: CurrentDefinitions = withoutReleases(latestDefinitions(ctx.gw))): void {
const { gw, bffToken, getFile, rawXml, words } = ctx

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
  // In one answer. The engine sorts by one column and leaves rows that share its value in any order, so a second page could repeat one
  // and skip another without a sign.
  const { data, total = 0 } = await gw<{ data: R[]; total?: number }>(svc, path, { method: 'POST', body: { ...body, start: 0, size: CAP } })
  return { rows: [...new Map(data.filter((r) => r.id).map((r) => [r.id, r])).values()], truncated: total > CAP }
}
async function cases(svc: string, body: Record<string, unknown>): Promise<Found<Case>> {
  const found = await collect<FlowableHistoricInstance>(svc, '/workflow/query/historic-process-instances', { ...body, includeProcessVariables: true, sort: 'startTime', order: 'desc' })
  return { rows: found.rows.filter((h) => !undone(h)).map((h) => caseOf(h)), truncated: found.truncated }
}
// Cases a person may have sent or worked on. Completing any step writes their name into <step>_by and sending writes initiator, so
// one search by value finds both; approvers also keeps an approval a later round overwrote. The search is wider than the
// right (a name typed into a field matches): every row is checked against rolesOn before use.
async function partOf(svc: string, user: AuthUser, key?: string): Promise<Found<Case>> {
  const scope = key === undefined ? {} : { processDefinitionKey: key }
  const [did, ...found] = await Promise.all([completed(svc, user, scope), ...[{ value: user.username, operation: 'equals', type: 'string' }, { name: 'approvers', value: `%,${user.username},%`, operation: 'like', type: 'string' }]
    .map((v) => cases(svc, { ...scope, variables: [v] }))])
  const rows = new Map(found.flatMap((f) => f.rows).map((c) => [c.id, c]))
  for (const c of await byId(svc, [...did.steps.keys()].filter((id) => !rows.has(id)))) rows.set(c.id, c)
  return { rows: did.mark([...rows.values()]), truncated: did.truncated || found.some((f) => f.truncated) }
}
// Every step a person completed, by case, also when someone did the step again after them. Tasks finished before completeTask
// wrote the name into them do not answer.
async function completed(svc: string, user: AuthUser, scope: Record<string, unknown>): Promise<{ steps: Map<string, string[]>; tasks: string[]; truncated: boolean; mark: (rows: Case[]) => Case[] }> {
  const { rows, truncated } = await collect<FinishedTask>(svc, '/workflow/query/historic-task-instances', { ...scope, finished: true,
    taskVariables: [{ name: COMPLETER_VAR, value: user.username, operation: 'equals', type: 'string' }], includeTaskLocalVariables: true, sort: 'endTime', order: 'desc' })
  // Checked again here: an engine that ignored the filter would give every case away.
  const theirs = rows.filter((x) => !x.deleteReason && x.variables?.some((v) => v.name === COMPLETER_VAR && v.value === user.username))
  const steps = new Map([...Map.groupBy(theirs, (x) => x.processInstanceId)].map(([id, list]) => [id, [...new Set(list.map((x) => x.taskDefinitionKey))]]))
  return { steps, tasks: theirs.filter((x) => !scope.processInstanceId || x.processInstanceId === scope.processInstanceId).map((x) => x.id), truncated, mark: (list) => list.map((c) => ({ ...c, did: steps.get(c.id) ?? [] })) }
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
const isStarter = async (svc: string, d: CurrentDefinition, user: AuthUser): Promise<boolean> => !d.closed &&
  canStart(await gw<IdentityLink[]>(svc, `/workflow/repository/process-definitions/${enc(d.id)}/identitylinks`), user.roles)

async function single(svc: string, id: string): Promise<Case | null> {
  const gone = (e: unknown) => { if (statusOf(e) === 404) return null; throw e }
  const [h, vars] = await Promise.all([
    gw<FlowableHistoricInstance>(svc, `/workflow/history/historic-process-instances/${enc(id)}`).catch(gone),
    gw<{ data: FlowableHistoricVarItem[] }>(svc, `/workflow/history/historic-variable-instances?processInstanceId=${enc(id)}&size=1000`).catch(gone),
  ])
  return h && !undone(h) && vars ? caseOf({ ...h, variables: vars.data.map((x) => x.variable) }, id) : null
}
const tasksOf = (svc: string, id: string): Promise<FlowableTask[]> => gw<{ data: FlowableTask[] }>(svc, `/workflow/runtime/tasks?processInstanceId=${enc(id)}`).then((r) => r.data)
// Cases by id in batches. An engine that ignores the filter or leaves variables out is asked again, for the missing ones only.
async function byId(svc: string, ids: string[]): Promise<Case[]> {
  const out: Case[] = []
  for (let i = 0; i < ids.length; i += ID_CHUNK) {
    const wanted = new Set(ids.slice(i, i + ID_CHUNK))
    const page = await gw<{ data: FlowableHistoricInstance[] }>(svc, '/workflow/query/historic-process-instances',
      { method: 'POST', body: { processInstanceIds: [...wanted], includeProcessVariables: true, size: wanted.size } })
    for (const h of page.data) if (Array.isArray(h.variables) && Object.hasOwn(h, 'endTime') && wanted.delete(h.id!) && !undone(h)) out.push(caseOf(h))
    for (const c of await Promise.all([...wanted].map((id) => single(svc, id)))) if (c) out.push(c)
  }
  return out
}

// latest: the version in use now, given where one case is opened: only there may somebody who is told of its result read it.
const accessTo = (def: Definition, c: Case, user: AuthUser, manager: boolean, mine: Tasks, latest?: Definition | null): Access => ({ def, manager,
  // A case that ended while the tasks were read is no longer waiting on anyone.
  grants: { manager, ...rolesOn(def, c.vars, user.username, c.did, latest ? { ...c, roles: user.roles, latest } : undefined), current: c.end ? [] : (mine.get(c.id) ?? []).map((x) => x.taskDefinitionKey) } })
// Enough to tell someone their case cannot be read right now, when its definition is what cannot be read.
const tookPart = (c: Case, user: AuthUser): boolean => c.vars.initiator === user.username || c.did.length > 0 || hasApprover(c.vars.approvers, user.username)
const works = ({ grants: g }: Pick<Access, 'grants'>): boolean => g.manager || g.starter || g.current.length > 0 || g.past.length > 0
const sees = (a: Access): boolean => works(a) || !!a.grants.told

// The open step a row tells of: the reader's own, else the one that waits longest.
function openTask(c: Case, { def }: Access, user: AuthUser, tasks: Tasks, mine: Tasks): { own?: FlowableTask; task?: FlowableTask } {
  const waiting = c.end ? [] : (tasks.get(c.id) ?? []).toSorted((a, b) => Date.parse(a.createTime ?? '') - Date.parse(b.createTime ?? ''))
  const own = c.end ? undefined : mine.get(c.id)?.find((x) => canAct(def, x.taskDefinitionKey, c.vars.initiator, user.username))
  return { own, task: own ?? waiting[0] }
}
function rowOf(c: Case, access: Access, { own, task }: ReturnType<typeof openTask>): RecordRow {
  const { def, grants } = access
  const values = project(def, readable(def, grants), c.vars)
  return {
    id: c.id, title: values.title ? String(values.title) : def.workspace?.subject || def.flow.name || def.flow.key,
    // An open case with no task is in an automatic step, named as on the operations board.
    step: c.end ? null : task ? { id: task.taskDefinitionKey, name: task.name || task.taskDefinitionKey } : { id: AUTO, name: 'Hệ thống đang xử lý' },
    outcome: c.end ? outcomeOf(c.endId, c.why) : 'open', ending: c.end ? endWord(c.endId, c.vars, c.why) : null,
    holder: null, startedAt: c.start, since: iso(task?.createTime), endedAt: c.end, mine: grants.starter, taskId: own?.id ?? null, values,
  }
}

const summaryOf = (d: FlowableProcessDefinition, def: Definition, facts: Pick<WorkspaceSummary, 'waiting' | 'canStart' | 'manage'>): WorkspaceSummary => {
  const w = def.workspace ?? defaultWorkspace()
  const name = def.flow.name || d.name || d.key
  return { key: d.key, name, subject: w.subject || name, create: createLabel(def.flow, w), palette: w.palette, ...facts }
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
// What someone may read of an application as a whole, by its current definition: what their part in any case would show them.
function standing(def: Definition, user: AuthUser, manager: boolean, starts: boolean, tasks: FlowableTask[], taken: Pick<Grants, 'starter' | 'past'>[]): Grants {
  const starter = (starts && !def.public) || taken.some((r) => r.starter)
  const live = new Set(tasks.map((x) => x.taskDefinitionKey))
  const current = def.flow.steps.filter((s) => live.has(s.id) || (s.kind === 'revise' ? starter : def.groups.get(s.id)!.some((g) => user.roles.includes(g)))).map((s) => s.id)
  return { manager, starter, current, past: taken.flatMap((r) => r.past) }
}
// The register each application keeps its cases in, by key. null when sending would be refused (startLinked): the register is gone,
// its owner has not opened it to this process and these columns, or the code cannot name a row.
async function linksOf(svc: string, apps: { d: CurrentDefinition; def: Definition }[]): Promise<Map<string, NonNullable<WorkspaceView['record']> | null>> {
  const linked = apps.flatMap(({ d, def }) => def.workspace?.record ? [{ key: d.key, def, link: def.workspace.record }] : [])
  if (!linked.length) return new Map()
  const ids = [...new Set(linked.map((x) => x.link.register))].join(',')
  const [books, grants] = await Promise.all([gw<Book[]>(svc, `/data/register_book?id=in.(${ids})`),
    gw<(Grant & { book: string; process_key: string })[]>(svc, `/data/register_workflow?select=book,process_key,owner,columns&book=in.(${ids})`)])
  return new Map(linked.map(({ key, def, link }) => {
    const book = books.find((b) => b.id === link.register), start = new Set(def.flow.start.fields.map((f) => f.id))
    const open = book && covers(book, grants.filter((g) => g.book === book.id && g.process_key === key), link)
      && Object.keys(link.columns).every((i) => book.fields[Number(i)] && !controlled(book.fields[Number(i)])) && start.has(link.code) && !def.personal.has(link.code)
    return [key, open ? { register: link.register, code: link.code, fields: [...new Set(Object.values(link.columns))].filter((id) => start.has(id)) } : null]
  }))
}
// Naming a register on a page gives no right to it: only those the viewer opens on the register screen are kept.
async function registersOf(svc: string, resolved: App, user: AuthUser): Promise<Set<string>> {
  const named = (list: ResolvedBlock[]): string[] => list.flatMap((b) => [...(b.type === 'register' && b.register ? [b.register] : []), ...named(b.children ?? [])])
  const ids = [...new Set(resolved.pages.flatMap((p) => named(p.blocks)))]
  const books = ids.length ? await gw<Book[]>(svc, `/data/register_book?id=in.(${ids.join(',')})`) : []
  const reader = await asReader(user, books, staffList(gw, svc))
  return new Set(books.filter((b) => registerAccess(b, reader)).map((b) => b.id))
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
    return def ? [{ d, def, starts: starts[i], manage: !d.lost && manages(user.roles, def.managers) }] : []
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
  const mineToSee = apps.filter((a) => a.starts || a.manage || holds.has(a.d.key) || took.has(a.d.key))
  const links = await linksOf(svc, mineToSee.filter((a) => a.starts))
  return mineToSee
    // A public service gives a ticket number on its own page, so the create form cannot start it.
    .map((a) => summaryOf(a.d, a.def, { waiting: waiting.get(a.d.key) ?? 0, canStart: a.starts && !a.def.public && links.get(a.d.key) !== null, manage: a.manage }))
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
  const taken = part.rows.flatMap((c) => { const def = versions.get(c.definition); return c.key === key && def ? [rolesOn(def, c.vars, user.username, c.did)] : [] })
    .filter((r) => r.starter || r.past.length)
  const known = starts || tasks.length > 0 || taken.length > 0 || part.rows.some((c) => c.key === key && tookPart(c, user))
  const def = await definitionOf(svc, d.id).catch((e) => { throw statusOf(e) !== 503 || known || maybeManager(user) ? e : noApp() })
  const manager = !d.lost && manages(user.roles, def.managers)
  // Whoever is only told of results opens one case at a time, from the home page.
  const told = !known && !manager && !d.lost && toldEnds(def, user.roles).length > 0
  if (!known && !manager && !told) throw noApp()
  const link = starts ? (await linksOf(svc, [{ d, def }])).get(key) : undefined
  const start = starts && !def.public && link !== null
  const resolved = resolveApp(def.flow, def.workspace)
  const facts = { waiting: (await waitingIn(svc, user, tasks)).get(key) ?? 0, canStart: start, manage: manager }
  return { ...summaryOf(d, def, facts), definition: d.id, open: (def.workspace ?? defaultWorkspace()).open,
    steps: def.flow.steps.map(({ id, name, kind }) => ({ id, name, kind })),
    pages: pagesFor(told ? { ...resolved, pages: resolved.pages.filter((p) => p.kind === 'record') } : resolved, def, { ...standing(def, user, manager, starts, tasks, taken), ...(told && { told: true as const }), roles: user.roles, canStart: start, registers: await registersOf(svc, resolved, user) }),
    ...(start && link && { record: link }), ...(d.closed && { stopped: true as const }) }
})

// Every case of an application the viewer may see, newest first, or a 404 for someone with no part in it. The list and the figures
// read this one function, so they can never disagree on what is visible.
type Seen = { row: RecordRow; access: Access; c: Case; task?: FlowableTask }
async function seenIn(svc: string, user: AuthUser, key: string): Promise<{ def: Definition; seen: Seen[]; truncated: boolean; readsAnywhere: () => Promise<Set<string>> }> {
  const d = await currentOf(svc, key)
  if (!d) throw noApp()
  const def = await definitionOf(svc, d.id).catch((e) => { if (statusOf(e) !== 503) throw e; return e as HttpError })
  const manager = !(def instanceof Error) && !d.lost && manages(user.roles, def.managers)
  const scope = { processDefinitionKey: key }
  const [found, mine, tasks] = await Promise.all([manager ? Promise.all([cases(svc, scope), completed(svc, user, scope)]).then(([f, did]) => ({ rows: did.mark(f.rows), truncated: f.truncated || did.truncated })) : partOf(svc, user, key), held(svc, user, scope),
    collect<FlowableTask>(svc, '/workflow/query/tasks', { ...scope, sort: 'createTime', order: 'desc' })])
  const have = new Set(found.rows.map((c) => c.id))
  const waiting = [...new Set(mine.rows.map((x) => x.processInstanceId))].filter((id) => !have.has(id))
  const all = [...found.rows, ...await byId(svc, waiting)].filter((c) => c.key === key)
  const versions = await definitionsOf(svc, all.map((c) => c.definition))
  const [open, holding] = [byCase(tasks.rows), byCase(mine.rows)]
  let truncated = found.truncated || mine.truncated
  // Built only for cases the viewer may see: every count, total and search below works on these rows alone.
  const visible = all.flatMap((c): { c: Case; access: Access }[] => {
    const own = versions.get(c.definition)
    if (!own) { truncated = true; return [] }
    const access = accessTo(own, c, user, manager, holding)
    return sees(access) ? [{ c, access }] : []
  })
  // More open tasks than one answer reads: the oldest are missing, so those of the viewer's own cases are read case by case. A manager
  // sees every case, and is told the answer is not whole.
  if (tasks.truncated && manager) truncated = true
  else if (tasks.truncated) {
    const running = visible.filter((x) => !x.c.end).map((x) => x.c.id)
    for (let i = 0; i < running.length; i += ID_CHUNK) await Promise.all(running.slice(i, i + ID_CHUNK).map(async (id) => { open.set(id, await tasksOf(svc, id)) }))
  }
  const seen = visible.map(({ c, access }): Seen => { const at = openTask(c, access, user, open, holding); return { access, c, task: at.task, row: rowOf(c, access, at) } })
    .sort(({ row: a }, { row: b }) => b.startedAt.localeCompare(a.startedAt) || a.id.localeCompare(b.id))
  if (!manager && !seen.length && !await isStarter(svc, d, user)) throw def instanceof Error && maybeManager(user) ? def : noApp()
  if (def instanceof Error) throw def
  return { def, seen, truncated, readsAnywhere: async () => readable(def, standing(def, user, manager, await isStarter(svc, d, user), mine.rows.filter((x) => keyOf(x.processDefinitionId) === key), seen.map((x) => x.access.grants))) }
}

// The same rows with who has each open step. A step that left its group names a person: the sender and the managers read who (D59).
async function withHolders(svc: string, list: Seen[]): Promise<RecordRow[]> {
  const [holderOf, terms] = await Promise.all([readHolders(gw, svc, list.flatMap((x) => x.task ?? []), app.log), words()])
  return list.map(({ row, access: { def, grants }, c, task }) => {
    if (!task) return row
    const id = task.taskDefinitionKey, kind = def.flow.steps.find((s) => s.id === id)?.kind
    if (kind === 'revise') return { ...row, holder: { name: T(terms, 'nguoiGui'), work: true } }
    const reads = [...grants.current, ...grants.past.flat()].map((step) => fieldAccess(def.policy, step))
    return { ...row, holder: holderOf({ task, vars: c.vars, offered: def.offered.get(id) ?? '', review: kind === 'review', named: grants.starter || grants.manager, canRead: (f) => reads.some((r) => r.canRead(f)) }) }
  })
}

app.get('/api/workspaces/:key/records', async (req): Promise<RecordPage> => {
  const query = recordQuery(req)
  const svc = await bffToken()
  const { def, seen, truncated } = await seenIn(svc, req.user, keyParam(req))
  const rows = seen.map((x) => x.row), scoped = rows.filter((r) => inScope(r, query.scope))
  if (query.scope === 'waiting') scoped.sort((a, b) => (a.since ?? '').localeCompare(b.since ?? ''))
  const counts: Record<string, number> = Object.fromEntries([...def.flow.steps.map((s) => s.id), ...Object.keys(OUTCOME)].map((id) => [id, 0]))
  for (const r of scoped) counts[stageOf(r)] = (counts[stageOf(r)] ?? 0) + 1
  const hits = scoped.filter((r) => (!query.stages.length || query.stages.includes(stageOf(r)))
    && (!query.q || Object.values(r.values).some((v) => v !== null && [v, showDay(v)].some((x) => fold(String(x)).includes(query.q)))))
  const shown = new Set(hits.slice(query.offset, query.offset + query.limit).map((r) => r.id))
  const held = new Map((await withHolders(svc, seen.filter((x) => shown.has(x.row.id)))).map((r) => [r.id, r]))
  return { rows: [...shown].map((id) => held.get(id)!), total: hits.length, counts, tally: tallyOf(rows), truncated }
})

// Figures over the same cases. A case where a field asked for is not the viewer's to read, or is not a number to add up, is left out
// whole: counting it would tell that it exists in a group. A field that can never be theirs is refused like an unknown one.
app.get('/api/workspaces/:key/measure', async (req): Promise<MeasurePage> => {
  const { scope, stages } = recordQuery(req)
  const { by, field, sum } = measureQuery(req)
  const { def, seen, truncated, readsAnywhere } = await seenIn(await bffToken(), req.user, keyParam(req))
  const adds = (of: Definition) => sum === undefined || isNumeric(fieldsOf(of).get(sum)?.type)
  const kinds = new Map([def, ...seen.map((x) => x.access.def)].map((of) => [of, adds(of)]))
  for (const [name, id] of Object.entries({ field, sum })) {
    if (id === undefined || seen.some((x) => Object.hasOwn(x.row.values, id) && (name === 'field' || kinds.get(x.access.def)))) continue
    if (!(await readsAnywhere()).has(id) || (name === 'sum' && !kinds.get(def))) throw invalid(name)
  }
  const rows = seen.filter((x) => kinds.get(x.access.def) && [field, sum].every((id) => id === undefined || Object.hasOwn(x.row.values, id)))
    .map((x) => x.row).filter((r) => inScope(r, scope) && (!stages.length || stages.includes(stageOf(r))))

  const groups = new Map<string, MeasureGroup>()
  const group = (key: string, name: string): MeasureGroup => {
    if (!groups.has(key)) groups.set(key, { key, name, count: 0, sum: sum === undefined ? null : 0 })
    return groups.get(key)!
  }
  const add = (to: { count: number; sum: number | null }, more: { count: number; sum: number | null }) => { to.count += more.count; if (to.sum !== null) to.sum += more.sum ?? 0 }
  if (by === 'stage') for (const x of [...def.flow.steps, ...Object.entries(OUTCOME).map(([id, name]) => ({ id, name }))]) if (!stages.length || stages.includes(x.id)) group(x.id, x.name)
  const total = { count: 0, sum: sum === undefined ? null : 0 }
  for (const r of rows) {
    const n = sum === undefined ? 0 : Number(r.values[sum])
    const one = { count: 1, sum: Number.isFinite(n) ? n : 0 }
    add(total, one)
    if (by === 'stage') add(group(stageOf(r), r.step?.name ?? OUTCOME[r.outcome as keyof typeof OUTCOME]), one)
    // Months as the rest of the server counts them; the organisation settings hold no time zone.
    if (by === 'month') { const month = vnDay(r.startedAt)?.slice(0, 7) ?? ''; add(group(month, month.split('-').reverse().join('/')), one) }
    if (by === 'field') { const value = String(r.values[field!] ?? '').trim(); add(group(value, String(showDay(value)) || 'Chưa điền'), one) }
  }
  let list = [...groups.values()]
  if (by === 'stage') list = [...list.filter((g) => !Object.hasOwn(OUTCOME, g.key)), ...list.filter((g) => Object.hasOwn(OUTCOME, g.key))]
  if (by === 'month') list.sort((a, b) => a.key.localeCompare(b.key))
  if (by === 'field') {
    const ranked = list.filter((g) => g.key).sort((a, b) => (b.sum ?? b.count) - (a.sum ?? a.count) || a.key.localeCompare(b.key, 'vi'))
    const rest: MeasureGroup = { key: REST, name: 'Các giá trị khác', count: 0, sum: sum === undefined ? null : 0 }
    for (const g of ranked.slice(GROUPS)) add(rest, g)
    list = [...ranked.slice(0, GROUPS), ...(rest.count ? [rest] : []), ...list.filter((g) => !g.key)]
  }
  return { groups: list, ...total, truncated }
})

// One case for one person, by its own definition. One answer for a case that is not there and one that is not theirs, or the difference
// would tell which ids exist: absent, which whatever is refused inside a case answers too.
async function openCase(svc: string, req: FastifyRequest): Promise<{ c: Case; access: Access; holding: Tasks; done: string[]; absent: () => Promise<HttpError> }> {
  const { user } = req
  const key = keyParam(req), { id } = req.params as { id: string }
  const d = CASE.test(id) ? await currentOf(svc, key) : null
  if (!d) throw await noCase()
  const [latest, found, did] = await Promise.all([definitionOf(svc, d.id).catch((e) => { if (statusOf(e) !== 503) throw e; return e as HttpError }),
    single(svc, id), completed(svc, user, { processInstanceId: id })])
  const absent = async () => latest instanceof Error && maybeManager(user) ? latest : noCase()
  const [c] = found ? did.mark([found]) : []
  if (!c || c.key !== key) throw await absent()
  const own = (await held(svc, user, { processInstanceId: id })).rows.filter((x) => x.processInstanceId === id)
  const manager = !(latest instanceof Error) && !d.lost && manages(user.roles, latest.managers)
  const def = await definitionOf(svc, c.definition).catch(async (e) => {
    const part = manager || own.length > 0 || tookPart(c, user)
    throw statusOf(e) !== 503 || part ? e : await absent()
  })
  const holding = byCase(own)
  const access = accessTo(def, c, user, manager, holding, latest instanceof Error || d.lost ? null : latest)
  if (!sees(access)) throw await absent()
  return { c, access, holding, done: did.tasks, absent }
}

// Where this person reads each of these cases, for a screen that only names them (a figure, a device): the rule of openCase for many
// at once. A case that is not theirs to read, or cannot be read right now, has no address.
app.caseLinks = async (user, ids): Promise<CaseLinks> => {
  const wanted = [...new Set(ids)].filter((id) => CASE.test(id))
  if (!wanted.length) return { cases: new Map(), tasks: new Set() }
  const svc = await bffToken()
  const [found, did, mine] = await Promise.all([byId(svc, wanted), completed(svc, user, {}), held(svc, user)])
  const defs = new Map(await Promise.all([...new Set(found.map((c) => c.key ?? ''))].map(async (key) => [key, await currentOf(svc, key)] as const)))
  const read = await definitionsOf(svc, [...found.map((c) => c.definition), ...[...defs.values()].flatMap((d) => d ? [d.id] : [])])
  const holding = byCase(mine.rows)
  return { tasks: new Set(mine.rows.map((x) => x.id)), cases: new Map(did.mark(found).flatMap((c): [string, string][] => {
    const d = defs.get(c.key ?? ''), def = read.get(c.definition), latest = d && read.get(d.id)
    if (!d || !def || !sees(accessTo(def, c, user, !d.lost && !!latest && manages(user.roles, latest.managers), holding, d.lost ? null : latest))) return []
    // A sender has a page of their own for what they sent.
    return [[c.id, c.vars.initiator === user.username ? '#/de-nghi/' + enc(c.id) : caseAddress(c.key!, c.id)]]
  })) }
}

app.get('/api/workspaces/:key/records/:id', async (req): Promise<RecordDetail> => {
  const { user } = req
  const svc = await bffToken()
  const { c, access, holding, done } = await openCase(svc, req)
  const [tasks, terms, names] = await Promise.all([c.end ? [] : tasksOf(svc, c.id), words(), namesOf(svc, c, access)])
  if (!works(access)) return { row: rowOf(c, access, {}), ...names, done, steps: [], events: [
    { at: c.start, text: access.def.workspace?.create || `Gửi ${t(terms, 'deNghi')}` }, { at: c.end!, text: endWord(c.endId, c.vars, c.why) }],
    told: { sender: (await sendersOf(svc, [{ c, def: access.def }])).get(c.id) ?? null, read: (await marked(svc, user)).has(c.id) } }
  const at = openTask(c, access, user, byCase(tasks), holding)
  const [row] = await withHolders(svc, [{ c, access, task: at.task, row: rowOf(c, access, at) }])
  const current = row!.step && row!.step.id !== AUTO ? row!.step.id : null
  const [history, paper, sender] = await Promise.all([historyOf(svc, c, access, user, terms, current, done), paperOf(svc, c, user), row!.mine ? null : senderOf(svc, c, access)])
  return { row: row!, ...names, ...(sender && { sender }), ...(paper && { paper }), ...history, done }
})

// Whether this person reads a value the case looked up, by the steps they have a part in.
function reads({ def, grants }: Pick<Access, 'def' | 'grants'>): (id: string) => boolean {
  const at = (step: string) => fieldAccess(def.policy, step).canRead
  return (id) => grants.manager || grants.starter || grants.current.some((step) => at(step)(id)) || grants.past.some((steps) => steps.length > 0 && steps.every((step) => at(step)(id)))
    || (!!grants.told && ['', ...def.flow.steps.map((s) => s.id)].every((step) => at(step)(id)))
}

// The sender by name as the screen of a step names them: the staff list, else what the case looked up and this person may read. Never a login.
async function senderOf(svc: string, c: Case, access: Access): Promise<string | null> {
  const by = c.vars.initiator
  if (typeof by !== 'string' || !by) return null
  try {
    return (await staffNames(gw, svc, [by])).get(by) ?? recordedName(dataObjects(parseXml(await rawXml(svc, c.definition))), c.vars, await loadSources(gw, svc), reads(access))
  } catch (err) { app.log.warn({ err, pid: c.id }, 'sender of a case not named'); return null }
}

// The suppliers this person reads by number, by name as well: from the look-up of the case, as far as their steps show it.
async function namesOf(svc: string, c: Case, { def, grants }: Access): Promise<{ names?: Record<string, string> }> {
  // The sender opens the case before it has looked anything up.
  const early = !Object.keys(c.vars).some((id) => id.endsWith('_found'))
  if (early && (!grants.starter || c.end)) return {}
  const may = reads({ def, grants }), read = readable(def, grants)
  try {
    const found = await supplierNames(dataObjects(parseXml(await rawXml(svc, c.definition))), def.flow.start.fields.map((f) => ({ id: f.id, type: f.type, writable: !f.readOnly })), c.vars, () => registrations(gw, svc), may, early ? (s, number) => supplierByNumber(gw, svc, s, number) : undefined)
    const names = [...found].filter(([id]) => read.has(id))
    return names.length ? { names: Object.fromEntries(names) } : {}
  } catch (err) { app.log.warn({ err, pid: c.id }, 'suppliers of a case not named'); return {} }
}

// Asked with the person's own token: api.document_list says who may open a paper, here as on the page of the papers.
async function paperOf(svc: string, c: Case, user: AuthUser): Promise<RecordDetail['paper'] | undefined> {
  if (!c.vars.documentId) return
  try {
    const newest = (await papersOf(gw, svc, [c.id])).get(c.id)?.at(-1)
    if (!newest) return
    const [seen] = await gw<{ id: string }[]>(user.token, `/data/document_list?id=eq.${enc(newest.id)}&select=id`)
    return seen && { id: newest.id, issuedAt: newest.issuedAt, revoked: !!newest.revoked }
  } catch (err) { app.log.warn({ err, pid: c.id }, 'paper of a case unavailable') }
}

// "Để bạn biết" (D62): the results a group of this person is told of, newest first, until they mark them as read. What they sent or
// worked on is not news to them. The right is rolesOn's, asked again for every case.
const TOLD = 200
const marked = async (svc: string, user: AuthUser): Promise<Set<string>> =>
  new Set((await gw<{ case_id: string }[]>(svc, `/data/told_read?select=case_id&username=eq.${enc(user.username)}`)).map((r) => r.case_id))
// The sender by name: the staff list, then what the case itself looked up about them, then the login.
async function sendersOf(svc: string, list: { c: Case; def: Definition }[]): Promise<Map<string, string>> {
  const names = await staffNames(gw, svc, list.map((x) => x.c.vars.initiator))
  const unknown = list.filter((x) => typeof x.c.vars.initiator === 'string' && !names.has(x.c.vars.initiator))
  const sources = unknown.length ? await loadSources(gw, svc).catch(() => null) : null
  const recorded = new Map(sources ? await Promise.all(unknown.map(async ({ c, def }) => [c.id, await rawXml(svc, c.definition)
    .then((xml) => recordedName(dataObjects(parseXml(xml)), c.vars, sources, fieldAccess(def.policy, '').canRead), () => null)] as const)) : [])
  return new Map(list.flatMap(({ c }) => { const by = c.vars.initiator; return typeof by === 'string' && by ? [[c.id, names.get(by) ?? recorded.get(c.id) ?? by] as const] : [] }))
}
app.get('/api/told', async (req): Promise<ToldCase[]> => {
  const { user } = req
  const svc = await bffToken()
  const defs = (await current(svc)).filter((d) => !d.lost && !isSystemProcess(d.key))
  const read = await definitionsOf(svc, defs.map((d) => d.id))
  const telling = defs.flatMap((d) => { const latest = read.get(d.id), ends = latest ? toldEnds(latest, user.roles) : []; return ends.length ? [{ d, latest: latest!, ends }] : [] })
  if (!telling.length) return []
  const since = flowableDate(Date.now() - TOLD_DAYS * 86_400_000)
  const [seen, did, ...ended] = await Promise.all([marked(svc, user), completed(svc, user, {}), ...telling.map(async ({ d, ends }) =>
    (await collect<FlowableHistoricInstance>(svc, '/workflow/query/historic-process-instances', { processDefinitionKey: d.key, finished: true, finishedAfter: since, sort: 'endTime', order: 'desc' }))
      .rows.filter((h) => ends.includes(h.endActivityId ?? '')))])
  const news = ended.flat().filter((h) => !seen.has(h.id!)).sort((a, b) => Date.parse(b.endTime!) - Date.parse(a.endTime!)).slice(0, TOLD).map((h) => h.id!)
  const cases = did.mark(await byId(svc, news)), versions = await definitionsOf(svc, cases.map((c) => c.definition))
  const latestOf = new Map(telling.map((x) => [x.d.key, x.latest]))
  const mine = cases.flatMap((c) => {
    const def = versions.get(c.definition)
    if (!def) return []
    const access = accessTo(def, c, user, false, new Map(), latestOf.get(c.key!))
    return access.grants.told && !works(access) ? [{ c, def, row: rowOf(c, access, {}) }] : []
  })
  const senders = await sendersOf(svc, mine)
  return mine.map(({ c, def, row }) => ({ id: c.id, key: c.key!, title: row.title, process: def.flow.name || c.key!, sender: senders.get(c.id) ?? null,
    outcome: row.outcome as ToldCase['outcome'], ending: row.ending!, endedAt: c.end! })).sort((a, b) => b.endedAt.localeCompare(a.endedAt))
})
// "Đã đọc". For a case this person is told of, and for no other: the answer must not say which cases exist.
app.post('/api/told/:id/read', async (req): Promise<{ ok: true }> => {
  const { user } = req, { id } = req.params as { id: string }
  const svc = await bffToken()
  const c = CASE.test(id) ? await single(svc, id) : null, d = c?.key ? await currentOf(svc, c.key) : null
  const read = await definitionsOf(svc, [...(c ? [c.definition] : []), ...(d ? [d.id] : [])])
  const def = c && read.get(c.definition)
  if (!c || !d || !def || !accessTo(def, c, user, false, new Map(), d.lost ? null : read.get(d.id)).grants.told) throw await noCase()
  await gw(svc, '/data/told_read', { method: 'POST', prefer: 'resolution=ignore-duplicates,return=minimal', body: { case_id: c.id, username: user.username } })
  // Marks whose result is on nobody's page any more: a mark is made after its case ended.
  await gw(svc, `/data/told_read?read_at=lt.${new Date(Date.now() - TOLD_DAYS * 86_400_000).toISOString()}`, { method: 'DELETE' })
    .catch((err) => app.log.warn({ err }, 'old marks not swept'))
  return { ok: true }
})

// The file of one field of a case, for who reads that field on that case (readable). The address names the field, never the key: a caller
// cannot ask for a file the case does not hold.
app.get('/api/workspaces/:key/records/:id/files/:field', sendFile)
app.get('/api/workspaces/:key/records/:id/files/:field/:at', sendFile)
async function sendFile(req: FastifyRequest, reply: FastifyReply): Promise<FastifyReply> {
  const { field, at = '0' } = req.params as { field: string; at?: string }
  const svc = await bffToken()
  const { c, access: { def, grants }, absent } = await openCase(svc, req)
  const key = /^\d$/.test(at) ? fileOf(def, readable(def, grants), c.vars, field, Number(at)) : null
  if (!key) throw await absent()
  const res = await getFile(key.split('/').map(enc).join('/')).catch(async (e) => { throw statusOf(e) === 404 ? await absent() : e })
  return sendStored(reply, res, key)
}

// The timeline of GET /api/requests/:pid/timeline. The sender reads it there with the names of who decided, and a manager reads the
// same lines in the overview, so both get it whole. The task screen shows a handler no trail: they get what happened at each step
// without the names of others, without the decision when one of their steps has read rules, and nothing about papers or data tickets.
// Steps that leave no line there (staff steps, and decisions older than the trail keeps) come from the engine's finished tasks. They name
// nobody: the engine only knows the service account that completed them, and no other screen says who did a staff step.
// The steps follow the same rules; own: the finished tasks of this person, by id.
async function historyOf(svc: string, c: Case, { def, grants }: Access, user: AuthUser, terms: Terms, current: string | null, own: string[]): Promise<Pick<RecordDetail, 'events' | 'steps'>> {
  const whole = grants.starter || grants.manager
  const limited = [...grants.current, ...grants.past.flat()].some((step) => fieldAccess(def.policy, step).restricted)
  const tickets = whole ? await gw<Parameters<typeof phieuEvents>[0]>(svc, `/data/phieu_du_lieu?ho_so=eq.${enc(c.id)}&select=phong_ban,trang_thai,tao_luc,doi_luc,khop_luc&order=id`)
    .catch((err) => { app.log.warn({ err, pid: c.id }, 'tickets unreadable for the timeline'); return [] }) : []
  const papers = whole && c.vars.documentId ? (await papersOf(gw, svc, [c.id]).catch((err) => { app.log.warn({ err, pid: c.id }, 'papers unreadable for the timeline'); return new Map<string, Paper[]>() })).get(c.id) ?? [] : []
  const trail = parseTrail(c.vars.approvalTrail), revisions = parseRevisions(c.vars.revisionHistory, terms)
  // Newest first, as is what the trail keeps: a finished task whose line is already there is not told twice.
  const told = new Map<string, number>()
  for (const name of trail.map((r) => r.step)) told.set(name, (told.get(name) ?? 0) + 1)
  let supplements = revisions.length
  const finished = (await collect<FinishedTask>(svc, '/workflow/query/historic-task-instances', { processInstanceId: c.id, finished: true, sort: 'endTime', order: 'desc' })).rows
    // A timer or a stopped case ends a task with a reason: nobody completed it.
    .filter((x) => x.processInstanceId === c.id && x.endTime && !x.deleteReason)
    .toSorted((a, b) => Date.parse(b.endTime!) - Date.parse(a.endTime!))
  const untold: FinishedStep[] = []
  const steps = finished.flatMap((x) => {
    const step = def.flow.steps.find((s) => s.id === x.taskDefinitionKey)
    const name = x.name || step?.name || x.taskDefinitionKey
    const keep = () => { untold.push({ id: x.id, step: x.taskDefinitionKey, name, at: iso(x.endTime)! }) }
    if (step?.kind === 'revise') return supplements-- > 0 ? [] : [{ at: x.endTime, text: `Bổ sung ${t(terms, 'hoSo')}` }]
    if (step?.kind !== 'review') { keep(); return [{ at: x.endTime, text: `${name}: đã hoàn thành` }] }
    const left = told.get(name) ?? 0
    told.set(name, left - 1)
    if (left > 0) return []
    keep()
    return [{ at: x.endTime, text: `${name}: đã xử lý` }]
  })
  const events: { at: string | null | undefined; text: string }[] = [
    { at: c.start, text: def.workspace?.create || `Gửi ${t(terms, 'deNghi')}` },
    ...revisions.map((r) => ({ at: r.at, text: `Bổ sung ${t(terms, 'hoSo')}` })),
    ...trail.map((r) => ({ at: r.at, text: whole || r.by === user.username ? trailLine(r) : `${r.step}: ${limited ? 'đã xử lý' : decisionVerb(r.decision)}` })),
    ...steps,
    ...(c.end && outcomeOf(c.endId, c.why) === 'withdrawn' ? [{ at: c.end, text: `Rút lại ${t(terms, 'deNghi')}` }] : []),
    ...(whole && c.vars.documentId && c.end ? [{ at: c.end, text: `Đã cấp ${t(terms, 'vanBan')}` }] : []),
    ...paperEvents(papers, terms, grants.starter),
    ...phieuEvents(tickets),
  ]
  return { events: events.flatMap((e) => { const at = iso(e.at); return at ? [{ at, text: e.text }] : [] }).sort((a, b) => a.at.localeCompare(b.at)),
    steps: caseSteps(def.graph, { trail, finished: untold, answers: revisions, current, ended: !!c.end, approved: !!c.end && outcomeOf(c.endId, c.why) === 'approved' },
      { username: user.username, whole, limited, sender: grants.starter, own: new Set(own) }) }
}
}
