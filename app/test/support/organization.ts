// SPDX-License-Identifier: Apache-2.0
// One organization in memory with the whole server on top. The release store (studio/__tests__/platform.ts) and the queries of the
// applications (workspaces/__tests__/engine.ts) are the fakes their own tests use; this file adds what neither has: it runs a deployed
// definition from step to step, by reading its BPMN. It knows no process, step, field or group.
import type { TestContext } from 'node:test'
import { HttpError } from '../../server/errors.ts'
import type { GwOptions } from '../../server/infra/platform.ts'
import { clearConfigCache } from '../../server/org/config.ts'
import type { Book } from '../../server/registers/model.ts'
import { platform } from '../../server/studio/__tests__/platform.ts'
import { engine, type FakeCase, type Person } from '../../server/workspaces/__tests__/engine.ts'
import { byTag, NS, parseXml } from '../../server/workflow/bpmn.ts'

export type User = { name: string; roles: string[] }
type Variable = { name: string; value: unknown; scope?: string }
type Entry = { id: string; book: string; code: string; values: Record<string, unknown> }
const flowable = (e: Element, name: string) => e.getAttributeNS(NS.flowable, name) || ''
const list = (s: string) => s.split(',').filter(Boolean)

// ${name op literal}, joined by &&: what a branch and a decision compile to. Anything else stops the test instead of being guessed.
function holds(expression: string, vars: Record<string, unknown>): boolean {
  return expression.trim().replace(/^\$\{([\s\S]*)\}$/, '$1').split('&&').every((part) => {
    const m = /^\s*(\w+)\s*(==|!=|>=|<=|>|<)\s*('[^']*'|-?[\d.]+|true|false)\s*$/.exec(part)
    if (!m) throw new Error('condition this engine cannot read: ' + expression)
    const [a, b] = [vars[m[1]], m[3].startsWith("'") ? m[3].slice(1, -1) : JSON.parse(m[3])]
    if (a === undefined) throw new Error('condition on a variable nobody wrote: ' + expression)
    return m[2] === '==' ? a === b : m[2] === '!=' ? a !== b : typeof a === 'number' && (m[2] === '>' ? a > b : m[2] === '<' ? a < b : m[2] === '>=' ? a >= b : a <= b)
  })
}

export async function organization(t: TestContext, { roles, books = [] }: { roles: string[]; books?: Book[] }) {
  clearConfigCache()
  const store = platform()
  store.state.roles = roles
  const rows: Entry[] = []
  const links = new Map<string, { row: Entry; run?: string }>()
  let clock = Date.now() - 3_600_000
  const now = () => new Date(clock += 1000).toISOString()

  const elements = (definition: string) => {
    const doc = parseXml(app.state.xml[definition])
    return { flows: byTag(doc, NS.bpmn, 'sequenceFlow'), node: (id: string) => ['startEvent', 'userTask', 'exclusiveGateway', 'endEvent'].flatMap((k) => byTag(doc, NS.bpmn, k)).find((e) => e.getAttribute('id') === id),
      start: byTag(doc, NS.bpmn, 'startEvent')[0] }
  }
  const form = (e: Element) => byTag(e, NS.flowable, 'formProperty').map((p) => ({ id: p.getAttribute('id'), name: p.getAttribute('name'), type: p.getAttribute('type') || 'string', required: p.getAttribute('required') === 'true',
    readable: p.getAttribute('readable') !== 'false', writable: p.getAttribute('writable') !== 'false', value: null,
    enumValues: byTag(p, NS.flowable, 'value').map((v) => ({ id: v.getAttribute('id'), name: v.getAttribute('name') })) }))
  // From the end of one step to the next step a person does, or to an end.
  function advance(c: FakeCase, from: string): void {
    const { flows, node } = elements(c.def)
    for (let at = from; ;) {
      const out = flows.filter((f) => f.getAttribute('sourceRef') === at)
      const usual = node(at)!.getAttribute('default')
      const chosen = out.length === 1 ? out[0] : out.find((f) => f.getAttribute('id') !== usual && holds(byTag(f, NS.bpmn, 'conditionExpression')[0]?.textContent ?? '', c.vars)) ?? out.find((f) => f.getAttribute('id') === usual)
      if (!chosen) throw new Error('no way on from ' + at)
      at = chosen.getAttribute('targetRef')!
      const e = node(at)
      if (!e) throw new Error('element this engine cannot run: ' + at)
      if (e.localName === 'userTask') { c.task = { step: at, name: e.getAttribute('name') ?? '', groups: list(flowable(e, 'candidateGroups')) }; return }
      if (e.localName === 'endEvent') { c.end = now(); c.endId = at; return }
    }
  }
  const write = (c: FakeCase, variables: Variable[]) => { for (const v of variables) if (v.scope !== 'local') c.vars[v.name] = v.value }

  async function first(path: string, options: GwOptions): Promise<unknown> {
    const url = new URL(path, 'http://x'), { method } = options, body = (options.body ?? {}) as Record<string, never>
    const [, area, part, kind, id = '', sub] = url.pathname.split('/').map(decodeURIComponent)
    if (area === 'data' && (/^studio_(app|release)$/.test(part) || part === 'vai_tro' || ['studio_switch', 'studio_active', 'studio_in_use', 'register_allow'].includes(kind))) return store.gw('svc', path, options as never)
    if (area === 'workflow-dmn') return store.gw('svc', path, options as never)
    if (part === 'repository' && (kind === 'deployments' || url.searchParams.has('deploymentId'))) {
      const answer = await store.gw('svc', path, options as never)
      for (const d of store.deployments) if (!(d.def.id in app.state.xml)) {
        const process = byTag(parseXml(d.xml), NS.bpmn, 'process')[0]
        app.state.xml[d.def.id] = d.xml
        app.state.starters[d.def.id] = list(flowable(process, 'candidateStarterGroups'))
        app.state.deployed.push(Object.assign(d.def, { name: process.getAttribute('name')! })) // one object: both fakes see it suspended
      }
      return answer
    }
    if (part === 'repository' && kind === 'process-definitions' && method === 'PUT') { app.state.deployed.find((d) => d.id === id)!.suspended = (body as unknown as { action: string }).action === 'suspend'; return {} }
    if (path.startsWith('/workflow/form/form-data?')) {
      const task = url.searchParams.get('taskId')
      if (!task) return { formProperties: form(elements(url.searchParams.get('processDefinitionId')!).start) }
      const c = open(task)
      return { processDefinitionId: c.def, formProperties: form(elements(c.def).node(c.task!.step)!) }
    }
    if (part === 'runtime' && kind === 'process-instances') {
      if (method === 'POST') {
        const def = app.state.deployed.find((d) => d.id === body.processDefinitionId)
        if (!def || def.suspended) throw new HttpError(404, 'no definition')
        const c: FakeCase = { id: crypto.randomUUID(), def: def.id, at: now(), vars: {}, done: [] }
        write(c, body.variables)
        advance(c, elements(c.def).start.getAttribute('id')!)
        app.state.cases.push(c)
        return { id: c.id, processDefinitionId: c.def, processDefinitionKey: def.key, processDefinitionName: def.name, businessKey: body.businessKey ?? null }
      }
      const of = url.searchParams.get('processDefinitionKey')
      if (of) return { total: app.state.cases.filter((x) => !x.end && x.def.split(':')[0] === of).length, data: [] }
      const c = app.state.cases.find((x) => x.id === id && !x.end)
      if (!c) throw new HttpError(404, 'no case')
      if (sub === 'variables') return Object.entries(c.vars).map(([name, value]) => ({ name, value }))
      return { id: c.id, processDefinitionId: c.def }
    }
    if (part === 'runtime' && kind === 'tasks' && id) {
      const c = open(id)
      if (sub === 'identitylinks') return c.task!.groups.map((group) => ({ type: 'candidate', group }))
      if (method === 'POST') {
        const { step, name } = c.task!, variables = body.variables as Variable[]
        write(c, variables)
        c.done!.push({ step, name, at: now(), by: variables.find((v) => v.scope === 'local' && v.name === 'lastCompleter')?.value as string | undefined })
        c.task = undefined
        advance(c, step)
        return null
      }
      return { id, name: c.task!.name, taskDefinitionKey: c.task!.step, processInstanceId: c.id, processDefinitionId: c.def, assignee: null, category: null, createTime: c.at }
    }
    if (kind === 'register_reserve') {
      let row = rows.find((r) => r.book === body.p_book && r.code === body.p_code)
      const created = !row
      if (!row) rows.push(row = { id: crypto.randomUUID(), book: body.p_book, code: body.p_code, values: body.p_columns })
      const link = crypto.randomUUID()
      links.set(link, { row })
      return { state: 'reserved', id: link, code: row.code, created, differences: [] }
    }
    if (kind === 'register_attach') { links.get(body.p_id)!.run = body.p_run; return { id: 1, process_instance_id: body.p_run, title: body.p_title } }
    if (path === '/data/requests' && method === 'POST') return [{ id: 1, ...(body as object) }]
    return undefined
  }
  const open = (task: string) => { const c = app.state.cases.find((x) => x.task && 't-' + x.id === task); if (!c) throw new HttpError(404, 'no task'); return c }

  const app = await engine(t, { first, deps: { live: { publish() {} }, idp: async () => ({ status: 200, body: [] }) } })
  Object.assign(app.state, { cases: [], deployed: [], xml: {}, starters: {}, books, grants: store.state.grants })
  store.state.books = books
  t.after(() => clearConfigCache())

  async function call<T>(user: User, path: string, payload?: object): Promise<{ status: number; body: T; text: string }> {
    Object.assign(app.state, { as: user.name as Person, roles: user.roles })
    const res = await app.app.inject({ method: payload ? 'POST' : 'GET', url: '/api' + path, headers: { authorization: 'Bearer x' }, ...(payload && { payload }) })
    return { status: res.statusCode, text: res.body, body: res.json() as T }
  }
  return { call, rows, links, deployments: store.deployments, state: app.state }
}
export type Organization = Awaited<ReturnType<typeof organization>>
