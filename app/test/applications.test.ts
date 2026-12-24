// SPDX-License-Identifier: Apache-2.0
// Every application template, and one application that exists only here, live the same life through the real routes: draft, impact,
// publication, cases, roles, figures, a changed workflow, a rollback, and a second organization with other groups. The steps below know
// no business. What to expect is computed from the workflow graph alone, so a rule written for one step, field or template fails here.
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { CanvasField, CanvasGraph, CanvasNode } from '../server/canvas/types.ts'
import type { Book } from '../server/registers/model.ts'
import type { Finding, Impact } from '../server/studio/generic.ts'
import { pack, readPackage, unpack, type Package } from '../server/studio/package.ts'
import { applicationTemplates } from '../server/studio/templates.ts'
import type { MeasurePage, RecordDetail, RecordPage, WorkspaceSummary, WorkspaceView } from '../server/workspaces/types.ts'
import { instrumentRepair, instruments } from './support/instrument-repair.ts'
import { organization, type Organization, type User } from './support/organization.ts'

type Scenario = { id: string; steps: number; create: (groups: { manager: string; starter: string; steps: string[] }) => CanvasGraph; books?: Omit<Book, 'owner'>[] }
const scenarios: Scenario[] = [...applicationTemplates.map(({ id, steps, create }) => ({ id, steps: steps.length, create })),
  { id: 'chi-co-trong-bai-thu', steps: 4, create: instrumentRepair, books: [instruments] }]

// ---- What the graph says, without the server's own readers.
type Step = Extract<CanvasNode, { kind: 'staff' | 'approval' }>
const isStep = (n: CanvasNode): n is Step => n.kind === 'staff' || n.kind === 'approval'
const nodeOf = (g: CanvasGraph, id: string) => g.nodes.find((n) => n.id === id)!
const startOf = (g: CanvasGraph) => g.nodes.find((n) => n.kind === 'start')!
const fieldsOf = (n: CanvasNode): CanvasField[] => (n.props as { fields?: CanvasField[] }).fields ?? []
const groupOf = (n: Step) => n.props.groups![0]
const ids = (fields: CanvasField[]) => fields.map((f) => f.id)
const sorted = (list: Iterable<string>) => [...new Set(list)].sort()
type Values = Record<string, string | number>

// The way a case takes: the steps in order and the end it reaches.
function route(g: CanvasGraph, values: Values, decision: string): { steps: Step[]; outcome: string } {
  const steps: Step[] = []
  for (let n: CanvasNode = startOf(g); ;) {
    let port = 'out'
    if (n.kind === 'end') return { steps, outcome: n.props.outcome }
    if (isStep(n)) steps.push(n)
    if (n.kind === 'approval') port = decision
    if (n.kind === 'branch') port = n.props.rows.find((r) => r.when.every((c) => { const v = values[c.var]; return c.op === '>' ? v > c.value! : c.op === '<' ? v < c.value! : c.op === '==' ? v === c.value : assert.fail('operator ' + c.op) }))?.id ?? 'otherwise'
    n = nodeOf(g, g.edges.find((e) => e.source === n.id && e.port === port)!.target)
  }
}
function reaches(g: CanvasGraph, from: string, to: string, seen = new Set<string>()): boolean {
  return g.edges.some((e) => e.source === from && !seen.has(e.target) && (e.target === to || reaches(g, e.target, to, seen.add(e.target))))
}
// The fields a step may read. live: while it is open it also sees what a later step wrote, had the case come back.
function readsAt(g: CanvasGraph, step: Step, live: boolean): string[] {
  const reads = (step.props as { reads?: string[] }).reads
  const before = g.nodes.filter((n) => isStep(n) && (live || reaches(g, n.id, step.id)))
  const offered = ids([...fieldsOf(startOf(g)), ...before.flatMap(fieldsOf)])
  return sorted([...(reads ? offered.filter((id) => reads.includes(id)) : offered), ...ids(fieldsOf(step))])
}
const valueFor = (f: CanvasField, size: number): string | number => f.type === 'long' ? size : f.type === 'enum' ? f.values![size % f.values!.length].id : f.type === 'date' ? '2026-12-0' + (1 + size % 9) : f.type === 'string' ? f.id + ' ' + size : assert.fail('type ' + f.type)
function fill(fields: CanvasField[], size: number): Values {
  const values: Values = Object.fromEntries(fields.map((f) => [f.id, valueFor(f, size)]))
  // Counted by the server from two dates: both days belong to it.
  for (const { id, count } of fields) if (count) {
    values[count.to] = '2026-12-2' + size % 9
    values[id] = (Date.parse(String(values[count.to])) - Date.parse(String(values[count.from]))) / 86_400_000 + 1
  }
  return values
}
const everything = (g: CanvasGraph, size: number) => fill(g.nodes.flatMap(fieldsOf), size)

// ---- People of one organization, named after what the graph asks of them.
const people = (g: CanvasGraph) => {
  const manager: User = { name: 'nguoi-quan-ly', roles: ['quan-tri-quy-trinh', g.process.managers[0]] }
  const sender: User = { name: 'nguoi-gui', roles: g.process.starters!.slice(0, 1) }
  return { manager, sender, other: { name: 'nguoi-gui-khac', roles: sender.roles } as User, stranger: { name: 'nguoi-la', roles: ['nhom-la'] } as User,
    handler: (s: Step): User => ({ name: 'xu-ly-' + s.id, roles: [groupOf(s)] }), left: (s: Step): User => ({ name: 'xu-ly-' + s.id, roles: [] }) }
}
type Draft = { id: string; revision: number; active: number | null; source: { graph: CanvasGraph; version: string } }
const ok = <T>(r: { status: number; body: T; text: string }, why = ''): T => { assert.equal(r.status, 200, why + ' ' + r.text.slice(0, 600)); return r.body }
const blocks = (findings: Finding[]) => findings.filter((f) => f.level === 'block')

async function publish(org: Organization, who: User, app: Draft, scope = 'all'): Promise<{ active: number; definition: string }> {
  return ok(await org.call(who, '/admin/studio/' + app.id + '/publish', { revision: app.revision, base: app.active, scope }), 'publish')
}
const impactOf = async (org: Organization, who: User, app: Draft, graph: CanvasGraph) =>
  ok(await org.call<Impact & { scope: string }>(who, '/admin/studio/' + app.id + '/impact', { revision: app.revision, base: app.active, source: { ...app.source, graph }, scope: 'auto' }), 'impact')

// Creates and publishes a graph. Answers the draft as it now stands and the key of the application.
async function install(org: Organization, graph: CanvasGraph) {
  const { manager } = people(graph)
  const app = ok(await org.call<Draft>(manager, '/admin/studio', { graph, slug: 'ung-dung', version: '1.0.0' }), 'create')
  const impact = await impactOf(org, manager, app, graph)
  assert.deepEqual([impact.blocked, impact.scope, blocks(impact.findings)], [false, 'all', []])
  assert.equal(org.deployments.length, 0, 'looking at the effects deploys nothing')
  const { active, definition } = await publish(org, manager, app)
  return { app: { ...app, active }, key: 'pfapp-' + app.id.replaceAll('-', '').slice(0, 16), definition }
}

let sent = 0
async function send(org: Organization, who: User, definition: string, graph: CanvasGraph, size: number): Promise<{ id: string; values: Values }> {
  // The first text field differs from case to case, so a register gets a row for each.
  const values = Object.fromEntries(Object.entries(fill(fieldsOf(startOf(graph)), size)).map(([k, v]) => [k, typeof v === 'string' && v.includes(' ') ? v + '-' + ++sent : v]))
  const row = ok(await org.call<{ process_instance_id: string }>(who, '/requests', { processId: definition, values }), 'send')
  return { id: row.process_instance_id, values }
}
const record = (org: Organization, who: User, key: string, id: string) => org.call<RecordDetail>(who, '/workspaces/' + key + '/records/' + id)

// Takes a case through steps it is at. At each one: who sees it, with which fields, and who may act. current: the released workflow, which
// the pages follow; a step it no longer has is done from the task itself.
async function work(org: Organization, graph: CanvasGraph, key: string, id: string, steps: Step[], size: number, decision: string, current = graph): Promise<void> {
  const { manager, sender, stranger, handler, left } = people(graph)
  for (const step of steps) {
    const me = handler(step), at = step.id
    const seen = ok(await record(org, me, key, id), at).row
    assert.deepEqual([seen.step, seen.taskId !== null, seen.mine], [{ id: at, name: step.name }, true, false])
    assert.deepEqual(Object.keys(seen.values).sort(), readsAt(graph, step, true), 'what ' + at + ' reads while it is open')
    assert.equal(ok(await org.call<WorkspaceSummary[]>(me, '/workspaces')).find((a) => a.key === key)?.waiting, 1)
    const pages = ok(await org.call<WorkspaceView>(me, '/workspaces/' + key)).pages
    assert.deepEqual(pages.filter((p) => p.kind === 'step').map((p) => p.step), current.nodes.some((n) => n.id === at) ? [at] : [], 'a handler has the page of the open step and no other')
    const task = '/tasks/' + seen.taskId
    const form = ok(await org.call<{ form: { id: string; writable: boolean }[] }>(me, task)).form.filter((f) => f.writable).map((f) => f.id)
    const values = step.kind === 'approval' ? { decision, ...(decision === 'tu-choi' && { comment: 'Chưa cần đến' }) } : fill(fieldsOf(step), size)
    for (const name of Object.keys(values)) assert.ok(form.includes(name), at + ' asks for ' + name)
    for (const who of [sender, stranger]) assert.equal((await org.call(who, task, { values })).status, 403, who.name)
    for (const who of [sender, manager]) assert.equal(ok(await record(org, who, key, id)).row.taskId, null, who.name + ' is told of no task')
    ok(await org.call(me, task, { values }), at)
    // The right to look back comes from the work done, not from the group: it stays when the group is left.
    const past = ok(await record(org, left(step), key, id), 'past ' + at).row
    assert.deepEqual([past.taskId, Object.keys(past.values).sort()], [null, readsAt(graph, step, false)], 'what ' + at + ' may look back at')
  }
}

async function life(t: TestContext, { create, steps: count, books = [] }: Scenario): Promise<void> {
  const groups = { manager: 'a-quan-ly', starter: 'a-nguoi-gui', steps: Array.from({ length: count }, (_, i) => 'a-nhom-' + i) }
  const graph = create(groups)
  const roles = [groups.manager, groups.starter, ...groups.steps]
  const org = await organization(t, { roles, books: books.map((b) => ({ ...b, owner: 'id-nguoi-quan-ly' })) })
  const { manager, sender, other, stranger, handler } = people(graph)
  const all = graph.nodes.filter(isStep)
  const { app, key, definition } = await install(org, graph)
  const at = '/workspaces/' + key

  await t.test('before any case, the application belongs to its senders and managers', async () => {
    for (const [who, can] of [[sender, [true, false]], [manager, [false, true]]] as const) {
      assert.deepEqual(ok(await org.call<WorkspaceSummary[]>(who, '/workspaces')).map((a) => [a.key, a.name, a.canStart, a.manage]), [[key, graph.process.name, ...can]])
      const view = ok(await org.call<WorkspaceView>(who, at))
      assert.deepEqual([view.definition, view.steps.map((s) => s.id).sort()], [definition, sorted(ids(all as never))])
      const form = view.pages.find((p) => p.kind === 'create')?.blocks.find((b) => b.type === 'form')?.fields?.map((f) => f.id)
      if (who === sender) assert.deepEqual(form, ids(fieldsOf(startOf(graph))))
      for (const page of graph.process.workspace!.pages.filter((p) => p.kind === 'custom')) assert.ok(view.pages.some((p) => p.title === page.title), page.title)
    }
    for (const who of [stranger, ...all.map(handler)]) {
      assert.deepEqual(ok(await org.call<WorkspaceSummary[]>(who, '/workspaces')), [], who.name)
      for (const path of ['', '/records', '/measure?by=stage']) assert.equal((await org.call(who, at + path)).status, 404, who.name + path)
    }
  })

  // Small and large numbers, approved and refused: together they take every way through the workflow.
  const ways = [[1, 'duyet'], [9_000_000, 'duyet'], [9_000_000, 'tu-choi']] as const
  const cases: { id: string; values: Values; steps: Step[]; outcome: string; size: number }[] = []
  await t.test('cases go every way through the workflow, and each person sees their part', async () => {
    for (const [size, decision] of ways) {
      const { id, values } = await send(org, sender, definition, graph, size)
      const way = route(graph, everything(graph, size), decision)
      cases.push({ id, values, ...way, size })
      await work(org, graph, key, id, way.steps, size, decision)
      const { row, events } = ok(await record(org, sender, key, id))
      assert.deepEqual([row.outcome, row.step, row.mine, row.title], [way.outcome, null, true, String(values.title)])
      assert.deepEqual(Object.keys(row.values).sort(), sorted(ids(fieldsOf(startOf(graph)))), 'the sender reads what they sent')
      for (const f of fieldsOf(startOf(graph)).filter((f) => f.type === 'date')) assert.equal(row.values[f.id], values[f.id], 'a date comes back as it was sent')
      for (const s of all) assert.equal(events.some((e) => e.text.startsWith(s.name + ':')), way.steps.includes(s), 'history and ' + s.id)
      assert.deepEqual(Object.keys(ok(await record(org, manager, key, id)).row.values).sort(), sorted(ids(graph.nodes.flatMap(fieldsOf))), 'a manager reads every field')
      for (const who of [stranger, other]) assert.equal((await record(org, who, key, id)).status, 404, who.name)
      for (const s of all.filter((s) => !way.steps.includes(s))) assert.equal((await record(org, handler(s), key, id)).status, 404, s.id + ' never had this case')
    }
    for (const s of all) assert.ok(cases.some((c) => c.steps.includes(s)), s.id + ' is on a way')
  })

  await t.test('lists and figures count the same cases', async () => {
    const page = ok(await org.call<RecordPage>(manager, at + '/records'))
    assert.deepEqual([page.total, page.truncated], [cases.length, false])
    const number = fieldsOf(startOf(graph)).find((f) => f.type === 'long')
    const figures = ok(await org.call<MeasurePage>(manager, at + '/measure?by=stage' + (number ? '&sum=' + number.id : '')))
    for (const outcome of ['approved', 'rejected']) {
      const mine = cases.filter((c) => c.outcome === outcome)
      assert.equal(page.counts[outcome], mine.length)
      const group = figures.groups.find((g) => g.key === outcome)!
      assert.deepEqual([group.count, group.sum], [mine.length, number ? mine.reduce((n, c) => n + Number(c.values[number.id]), 0) : null])
    }
    const byTitle = ok(await org.call<MeasurePage>(sender, at + '/measure?by=field&field=title'))
    assert.deepEqual(byTitle.groups.map((g) => g.key).sort(), cases.map((c) => String(c.values.title)).sort())
    const past = all.find((s) => cases.some((c) => !c.steps.includes(s)))
    if (past) assert.equal(ok(await org.call<RecordPage>(handler(past), at + '/records')).total, cases.filter((c) => c.steps.includes(past)).length, 'a handler lists only what they worked on')
  })

  const link = graph.process.workspace!.record
  if (link) await t.test('every case has its row in the register', () => {
    assert.deepEqual(org.rows.map((r) => [r.code, r.values]), cases.map((c) => [c.values[link.code], Object.fromEntries(Object.entries(link.columns).map(([i, id]) => [i, c.values[id]]))]))
    assert.deepEqual([...org.links.values()].map((l) => l.run), cases.map((c) => c.id))
  })

  // The last step goes and the first form asks one thing more.
  const last = all.find((s) => s.kind === 'staff' && nodeOf(graph, graph.edges.find((e) => e.source === s.id)!.target).kind === 'end')!
  const extra: CanvasField = { id: 'mucThem' + sent, name: 'Mục hỏi thêm', type: 'string', required: true }
  const broken = structuredClone(graph)
  fieldsOf(startOf(broken)).push(extra)
  broken.nodes = broken.nodes.filter((n) => n.id !== last.id)
  broken.edges = broken.edges.filter((e) => e.source !== last.id && e.target !== last.id)
  const repaired = structuredClone(broken)
  repaired.edges = graph.edges.filter((e) => e.source !== last.id).map((e) => (e.target === last.id ? { ...e, target: graph.edges.find((x) => x.source === last.id)!.target } : e))
  repaired.process.workspace!.pages = repaired.process.workspace!.pages.filter((p) => p.step !== last.id)
  const parked = await send(org, sender, definition, graph, 1)
  const way = route(graph, everything(graph, 1), 'duyet').steps
  let next = definition

  await t.test('a workflow left broken by a change cannot be published until it is repaired', async () => {
    await work(org, graph, key, parked.id, way.slice(0, -1), 1, 'duyet')
    let draft = app
    const save = async (g: CanvasGraph) => { draft = { ...ok(await org.call<Draft>(manager, '/admin/studio/' + app.id + '/save', { revision: draft.revision, base: draft.active, source: { ...draft.source, graph: g } }), 'save'), active: draft.active } }
    await save(broken)
    const impact = await impactOf(org, manager, draft, broken)
    assert.equal(impact.blocked, true)
    const page = graph.process.workspace!.pages.find((p) => p.step === last.id)
    if (page) assert.ok(blocks(impact.findings).some((f) => f.page === page.id), 'the page of the removed step is named')
    const deployed = org.deployments.length
    assert.equal((await org.call(manager, '/admin/studio/' + app.id + '/publish', { revision: draft.revision, base: draft.active, scope: 'all' })).status, 400)
    assert.equal(org.deployments.length, deployed)
    await save(repaired)
    const after = await impactOf(org, manager, draft, repaired)
    assert.deepEqual([after.blocked, blocks(after.findings)], [false, []])
    assert.ok(after.findings.some((f) => f.code === 'field-new' && f.field === extra.id) && after.findings.some((f) => f.code === 'step-removed' && f.node === last.id), JSON.stringify(after.findings))
    const released = await publish(org, manager, draft)
    Object.assign(app, { revision: draft.revision, active: released.active })
    next = released.definition
    assert.notEqual(next, definition)
  })

  await t.test('new cases follow the new workflow, the open one ends on its own', async () => {
    const view = ok(await org.call<WorkspaceView>(sender, at))
    assert.deepEqual([view.definition, view.steps.some((s) => s.id === last.id)], [next, false])
    assert.ok(view.pages.find((p) => p.kind === 'create')!.blocks.find((b) => b.type === 'form')!.fields!.some((f) => f.id === extra.id))
    const { id } = await send(org, sender, next, repaired, 1)
    await work(org, repaired, key, id, route(repaired, everything(repaired, 1), 'duyet').steps, 1, 'duyet')
    assert.equal(ok(await record(org, sender, key, id)).row.outcome, 'approved')
    await work(org, graph, key, parked.id, way.slice(-1), 1, 'duyet', repaired)
    const old = ok(await record(org, sender, key, parked.id)).row
    assert.deepEqual([old.outcome, Object.keys(old.values).includes(extra.id)], ['approved', false])
    assert.equal(ok(await org.call<RecordPage>(manager, at + '/records')).total, cases.length + 2, 'both workflows are one application')
  })

  await t.test('a rollback starts the first workflow again and only that one', async () => {
    const back = ok(await org.call<{ active: number; definition: string }>(manager, '/admin/studio/' + app.id + '/rollback', { revision: app.revision, base: app.active, target: 1 }), 'rollback')
    assert.deepEqual([back.active, back.definition, ok(await org.call<WorkspaceView>(sender, at)).definition], [1, definition, definition])
    assert.equal((await org.call(sender, '/requests', { processId: next, values: fill(fieldsOf(startOf(repaired)), 1) })).status, 409)
    const { id } = await send(org, sender, definition, graph, 1)
    await work(org, graph, key, id, way, 1, 'duyet')
  })

  await t.test('another organization installs the package with its own groups and register', async (t) => {
    const packed = pack(repaired, { id: 'goi-chia-se', version: '1.0.0', registers: books })
    const read = readPackage(JSON.stringify(packed)) as Package
    assert.ok(!('problems' in read), JSON.stringify(read))
    for (const local of [...roles, ...books.map((b) => b.id)]) assert.ok(!JSON.stringify(read).includes(local), local + ' stays at home')
    const theirs = Object.fromEntries(read.slots.map((s, i) => [s.id, 'b-to-' + (read.slots.length - i)]))
    const shelves = read.registers.map((r, i): Book => ({ id: `0000000${i}-aaaa-4aaa-8aaa-aaaaaaaaaaaa`, owner: 'id-nguoi-quan-ly', name: r.name, fields: r.fields, parent: null, reader: null, editor: null, revision: 1 }))
    const copy = unpack(read, { slots: theirs, registers: Object.fromEntries(read.registers.map((r, i) => [r.id, shelves[i].id])) })
    const second = await organization(t, { roles: Object.values(theirs), books: shelves })
    const installed = await install(second, copy)
    const { sender } = people(copy)
    for (const [size, decision] of ways) {
      const { id } = await send(second, sender, installed.definition, copy, size)
      const way = route(copy, everything(copy, size), decision)
      await work(second, copy, installed.key, id, way.steps, size, decision)
      assert.equal(ok(await record(second, sender, installed.key, id)).row.outcome, way.outcome)
    }
    assert.equal(second.rows.length, shelves.length && ways.length)
  })
}

for (const scenario of scenarios) test('the life of an application: ' + scenario.id, (t) => life(t, scenario))
