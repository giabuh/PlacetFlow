// SPDX-License-Identifier: Apache-2.0
// The release routes with a generic draft, against an in-memory data service and engine.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import Fastify from 'fastify'
import type { Ctx } from '../../index.ts'
import { HttpError } from '../../errors.ts'
import { imported } from '../enrollment/application.ts'
import { example } from '../enrollment/manifest.ts'
import type { AppDraft } from '../generic.ts'
import { studioRoutes } from '../routes.ts'
import { instantiate } from '../solution.ts'
import { templates } from '../templates.ts'
import { branching } from './generic-fixtures.ts'

type Pending = { token: string; base: number | null; scope: string; source: AppDraft; artifact: string }
type Row = { id: string; owner: string; revision: number; active: number | null; source: AppDraft; pending: Pending | null }
type Switch = { p_app: string; p_revision: number; p_base: number | null; p_target: number; p_token: string | null; p_groups: string[]; p_definition: string; p_deployment: string }
type Body = Row & Switch & { p_book: string; p_actor: string; p_process: string }
type Book = { id: string; owner: string }
type Grant = { book: string; process_key: string; owner: string }
type Finding = { level: string; code: string; page?: string; column?: number }
type Frozen = { app_id: string; revision: number; source: AppDraft; definition: string; deployment: string; artifact: string; scope: string }
const graphOf = () => instantiate(templates.find((m) => m.id === 'nhap-kho')!, 'quan-ly', 'nhan-vien', ['kho', 'kho'])
const body = (graph: unknown) => ({ graph, slug: 'ung-dung', version: '1.0.0' })

// What jsonb gives back: object keys by length, then by bytes. A release must compile to the same bytes after a round trip.
const jsonb = <T>(v: T): T => JSON.parse(JSON.stringify(v, (_, x) => x && typeof x === 'object' && !Array.isArray(x)
  ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.length - b.length || (a < b ? -1 : 1))) : x))

function platform() {
  const apps: Row[] = []
  const releases: Frozen[] = []
  const deployments: { id: string; name: string; def: { id: string; key: string; deploymentId: string; suspended: boolean }; xml: string }[] = []
  const state = { user: { id: 'u1', username: 'ql', roles: ['quan-tri-quy-trinh', 'quan-ly'] }, roles: ['quan-ly', 'nhan-vien', 'kho', 'kiem-soat'],
    decisions: [] as string[], loseAnswer: false, tasks: [] as string[], switched: [] as Switch[], books: [] as Book[], grants: [] as Grant[], closed: false, beforePatch: () => {} }
  async function gw(_: string, path: string, opts: { method?: string; body?: Body; form?: FormData; raw?: boolean } = {}): Promise<unknown> {
    const url = new URL('http://x' + path)
    const eq = (k: string) => url.searchParams.get(k)?.replace(/^eq\./, '')
    if (url.pathname === '/data/studio_app') {
      if (opts.method === 'POST') { const { owner, source } = jsonb(opts.body!); const row: Row = { id: crypto.randomUUID(), revision: 1, active: null, pending: null, owner, source }; apps.push(row); return [row] }
      if (opts.method === 'PATCH') state.beforePatch()
      const found = apps.filter((a) => (!eq('id') || a.id === eq('id')) && a.owner === eq('owner') && (!eq('revision') || a.revision === Number(eq('revision'))) &&
        (url.searchParams.get('pending') !== 'is.null' || !a.pending) && (!eq('pending->>token') || a.pending?.token === eq('pending->>token')))
      if (opts.method === 'PATCH') for (const a of found) Object.assign(a, jsonb(opts.body!))
      return found.map((a) => structuredClone({ ...a, ...(url.searchParams.get('select')?.includes('kind:') && { kind: a.source.kind ?? null }) }))
    }
    if (url.pathname === '/data/studio_release') return structuredClone(releases.filter((r) => (!eq('app_id') || r.app_id === eq('app_id')) &&
      (!eq('revision') || r.revision === Number(eq('revision')))).sort((a, b) => b.revision - a.revision))
    if (url.pathname === '/data/rpc/studio_switch') {
      const p = opts.body!
      state.switched.push(p)
      const a = apps.find((x) => x.id === p.p_app)!
      if (a.revision !== p.p_revision || a.active !== p.p_base || !p.p_groups.length || p.p_groups.some((g) => !state.roles.includes(g))) return false
      if (p.p_token) {
        if (a.pending?.token !== p.p_token) return false
        releases.push({ app_id: a.id, revision: a.revision, source: a.pending.source, definition: p.p_definition, deployment: p.p_deployment, artifact: a.pending.artifact, scope: a.pending.scope })
        a.pending = null
      } else a.revision++
      a.active = p.p_target
      return true
    }
    if (url.pathname === '/data/register_book') return state.books.filter((b) => b.id === eq('id'))
    if (url.pathname === '/data/register_workflow') return state.grants.filter((g) => g.book === eq('book') && g.process_key === eq('process_key') && g.owner === eq('owner'))
    if (url.pathname === '/data/rpc/register_allow') {
      const { p_book: book, p_actor: owner, p_process: process_key } = opts.body!
      if (state.closed) return false
      if (state.books.some((b) => b.id === book && b.owner === owner)) { state.grants.push({ book, process_key, owner }); return true }
      return state.grants.some((g) => g.book === book && g.process_key === process_key)
    }
    if (url.pathname === '/data/vai_tro') return state.roles.map((ma) => ({ ma, ten: ma }))
    if (['/data/nguon_du_lieu', '/data/plugin', '/data/cau_hinh', '/data/ns_don_vi', '/data/ns_can_bo'].includes(url.pathname)) return []
    if (url.pathname === '/workflow-dmn/dmn-repository/decisions') return { total: state.decisions.includes(url.searchParams.get('key')!) ? 1 : 0 }
    if (url.pathname === '/workflow-dmn/dmn-repository/deployments') { state.decisions.push(...[...(await (opts.form!.get('file') as File).text()).matchAll(/<decision id="([^"]+)"/g)].map((m) => m[1])); return {} }
    if (url.pathname === '/workflow/repository/deployments') {
      if (opts.method !== 'POST') { const data = deployments.filter((d) => d.name === url.searchParams.get('name')); return { total: data.length, data } }
      const id = 'dep' + (deployments.length + 1)
      const file = opts.form!.get('file') as File
      const key = file.name.split('.')[0]
      deployments.push({ id, name: url.searchParams.get('deploymentName')!, xml: await file.text(), def: { id: key + ':' + (deployments.length + 1) + ':x', key, deploymentId: id, suspended: false } })
      if (state.loseAnswer) throw new HttpError(502, 'down')
      return { id }
    }
    if (url.pathname === '/workflow/repository/process-definitions') { const data = deployments.filter((d) => d.id === url.searchParams.get('deploymentId')).map((d) => d.def); return { total: data.length, data } }
    if (url.pathname.endsWith('/resourcedata')) return deployments.find((d) => url.pathname.includes(encodeURIComponent(d.def.id)))!.xml
    if (url.pathname === '/workflow/runtime/tasks') { const id = url.searchParams.get('processDefinitionId'); return { total: state.tasks.length, data: state.tasks.map((taskDefinitionKey) => ({ processDefinitionId: id, taskDefinitionKey })) } }
    throw new Error('Unexpected gateway request: ' + path)
  }
  return { apps, releases, deployments, state, gw }
}

async function studio() {
  const p = platform()
  const app = Fastify()
  app.decorate('dichVu', { list: async () => [], byMa: async () => null, configOf: async () => ({}), reset() {} })
  app.addHook('preHandler', async (req) => { req.user = p.state.user as typeof req.user })
  app.setErrorHandler((err: Error & { status?: number }, _req, reply) => { reply.code(err.status ?? 500).send({ message: err.message }) })
  studioRoutes(app, { gw: p.gw, bffToken: async () => 'svc', idp: async () => ({ status: 200, body: [] }), deps: {}, aiLimit: {} } as unknown as Ctx)
  const call = async (url: string, payload?: object) => {
    const res = await app.inject({ method: payload ? 'POST' : 'GET', url: '/api/admin/studio' + url, ...(payload && { payload }) })
    return { status: res.statusCode, body: res.json() }
  }
  const create = async (graph: unknown = graphOf()) => (await call('', body(graph))).body as { id: string; revision: number; source: AppDraft }
  return { ...p, call, create }
}

test('any workflow can be created, saved with a revision check and listed with its kind', async () => {
  const s = await studio()
  const app = await s.create()
  assert.equal(app.source.kind, 'app')
  await s.call('', { manifest: example() })
  assert.deepEqual((await s.call('')).body.map((r: { kind: string }) => r.kind), ['app', 'enrollment'])
  app.source.graph.process.name = 'Nhập hàng'
  const saved = await s.call('/' + app.id + '/save', { revision: 1, base: null, source: app.source })
  assert.equal(saved.body.revision, 2)
  assert.equal((await s.call('/' + app.id + '/save', { revision: 1, base: null, source: app.source })).status, 409)
  // A draft never changes kind.
  assert.equal((await s.call('/' + app.id + '/save', { revision: 2, base: null, source: imported(example()) })).status, 400)
  assert.equal((await s.call('', body({ nodes: [] }))).status, 400)
})

test('a workflow with rules, a branch and an approval is published, updated by page, compared and rolled back', async () => {
  const s = await studio()
  const { id, source } = await s.create(branching())
  const impact = await s.call('/' + id + '/impact', { revision: 1, base: null, source, scope: 'auto' })
  assert.deepEqual([impact.status, impact.body.blocked, impact.body.scope], [200, false, 'all'])
  assert.deepEqual(impact.body.groups.steps.map((x: { node: string }) => x.node), ['approval1', 'staff1'])
  const first = await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })
  assert.deepEqual([first.status, first.body.active], [200, 1], JSON.stringify(first.body))
  assert.equal(s.state.decisions.length, 1)
  assert.ok(s.deployments[0].xml.includes(s.state.decisions[0]), 'the workflow calls the pinned decision')
  assert.deepEqual(s.state.switched[0].p_groups, ['kho', 'kiem-soat', 'quan-ly'])

  source.graph.process.workspace!.palette = 'teal'
  source.graph.process.name = 'Chưa phát hành'
  await s.call('/' + id + '/save', { revision: 1, base: 1, source })
  const second = await s.call('/' + id + '/publish', { revision: 2, base: 1, scope: 'page' })
  assert.equal(second.body.active, 2, JSON.stringify(second.body))
  assert.deepEqual([s.releases[1].source.graph.process.workspace!.palette, s.releases[1].source.graph.process.name], ['teal', 'Mượn thiết bị'])
  const history = (await s.call('/' + id + '/releases')).body
  assert.deepEqual(history.releases.map((r: { revision: number; scope: string; steps: string[] }) => [r.revision, r.scope, r.steps]), [[2, 'page', ['Kiểm soát duyệt', 'Giao thiết bị']], [1, 'all', ['Kiểm soát duyệt', 'Giao thiết bị']]])

  s.state.tasks = ['staff1']
  assert.deepEqual((await s.call('/' + id + '/migration-preview', { revision: 2, base: 2, target: 1 })).body.rows.map((r: { name: string; reason: string | null }) => [r.name, r.reason]), [['Giao thiết bị', null]])
  const back = await s.call('/' + id + '/rollback', { revision: 2, base: 2, target: 1 })
  assert.deepEqual([back.body.active, back.body.revision, back.body.definition], [1, 3, s.releases[0].definition])
  assert.equal(s.deployments.length, 2, 'a rollback deploys nothing')
})

test('a lost deployment answer is recovered once, and a changed artifact or group is refused', async () => {
  const s = await studio()
  const { id } = await s.create()
  s.state.loseAnswer = true
  assert.equal((await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })).status, 502)
  const { pending, active } = (await s.call('/' + id + '/releases')).body
  assert.equal(active, null)
  assert.equal((await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })).status, 409)
  const recover = () => s.call('/' + id + '/recover', { revision: 1, base: null, token: pending.token })
  const { artifact } = s.apps[0].pending!
  s.apps[0].pending!.artifact = artifact.replace('Nhập kho', 'Khác')
  assert.equal((await recover()).status, 409)
  s.apps[0].pending!.artifact = artifact
  s.state.roles = ['quan-ly', 'nhan-vien']
  assert.equal((await recover()).status, 400)
  s.state.roles.push('kho')
  s.deployments[0].xml += ' '
  assert.equal((await recover()).status, 409)
  s.deployments[0].xml = s.deployments[0].xml.slice(0, -1)
  assert.equal((await recover()).body.active, 1)
  assert.equal(s.deployments.length, 1)
})

test('publication stops when the draft, the group, the manager or another publisher changed meanwhile', async () => {
  const s = await studio()
  const { id } = await s.create()
  const publish = (revision = 1) => s.call('/' + id + '/publish', { revision, base: null, scope: 'all' })
  assert.equal((await publish(9)).status, 409)
  s.state.user.roles = ['quan-tri-quy-trinh']
  assert.equal((await publish()).status, 403)
  s.state.user.roles.push('quan-ly')
  s.state.roles = ['quan-ly', 'nhan-vien']
  assert.equal((await publish()).status, 400)
  s.state.roles.push('kho')
  s.state.beforePatch = () => { s.apps[0].pending ??= { token: 'another', scope: 'all', base: null, source: s.apps[0].source, artifact: '' } }
  assert.equal((await publish()).status, 409)
  assert.equal(s.deployments.length, 0)
  s.state.user = { id: 'u2', username: 'khac', roles: s.state.user.roles }
  assert.equal((await publish()).status, 404)
})

test('a blocking page finding is reported and never published', async () => {
  const s = await studio()
  const graph = graphOf()
  graph.process.workspace!.pages.push({ id: 'old', kind: 'step', step: 'gone', title: 'Bước cũ', audience: [], nav: false, blocks: [{ id: 'form', type: 'form' }] })
  const { id, source } = await s.create(graph)
  const impact = (await s.call('/' + id + '/impact', { revision: 1, base: null, source })).body
  assert.equal(impact.blocked, true)
  assert.ok(impact.findings.some((f: Finding) => f.level === 'block' && f.page === 'old'))
  assert.equal((await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })).status, 400)
  assert.equal(s.apps[0].pending, null)
})

const register = { id: '00000000-0000-4000-8000-000000000101', owner: 'u1', name: 'Sổ hàng', parent: null, reader: null, editor: null, revision: 1,
  fields: [{ name: 'Tên hàng', type: 'text', required: true }] }
const linked = () => {
  const graph = graphOf()
  Object.assign(graph.process.workspace!, { registers: [register.id], record: { register: register.id, code: 'sku', columns: { 0: 'title' } } })
  return graph
}

test('an application that writes to a register its publisher does not own is refused and nothing is deployed', async () => {
  const s = await studio()
  s.state.books = [{ ...register, owner: 'someone' }]
  const { id, source } = await s.create(linked())
  const impact = (await s.call('/' + id + '/impact', { revision: 1, base: null, source })).body
  assert.deepEqual(impact.findings.filter((f: Finding) => f.level === 'block').map((f: Finding) => [f.code, f.page]), [['register-missing', 'create']])
  assert.equal((await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })).status, 400)
  assert.deepEqual([s.deployments.length, s.apps[0].pending, s.state.grants.length], [0, null, 0])
  // The owner allowed this very application before, so the same administrator may publish it again.
  s.state.grants = [{ book: register.id, process_key: 'pfapp-' + id.replaceAll('-', '').slice(0, 16), owner: 'someone' }]
  assert.equal((await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })).status, 200)
})

test('a register link is checked against the columns, allowed at every activation and refused when the owner withdrew', async () => {
  const s = await studio()
  s.state.books = [register]
  const { id, source } = await s.create(linked())
  const publish = (revision: number, base: number | null) => s.call('/' + id + '/publish', { revision, base, scope: 'all' })
  s.state.closed = true
  assert.equal((await publish(1, null)).status, 403)
  assert.deepEqual([s.deployments.length, s.apps[0].pending], [0, null])
  s.state.closed = false
  assert.equal((await publish(1, null)).status, 200)
  assert.deepEqual(s.state.grants.map((g) => g.process_key), ['pfapp-' + id.replaceAll('-', '').slice(0, 16)])

  const broken = structuredClone(source)
  broken.graph.process.workspace!.record!.columns = {}
  const findings = (await s.call('/' + id + '/impact', { revision: 1, base: 1, source: broken })).body.findings
  assert.deepEqual(findings.filter((f: Finding) => f.level === 'block').map((f: Finding) => [f.code, f.column]), [['required-unmapped', 0]])

  source.graph.process.name = 'Nhập hàng'
  await s.call('/' + id + '/save', { revision: 1, base: 1, source })
  s.state.loseAnswer = true
  assert.equal((await publish(2, 1)).status, 502)
  s.state.closed = true
  const recover = () => s.call('/' + id + '/recover', { revision: 2, base: 1, token: s.apps[0].pending!.token })
  assert.equal((await recover()).status, 403)
  s.state.closed = false
  assert.equal((await recover()).body.active, 2)
  s.state.closed = true
  assert.equal((await s.call('/' + id + '/rollback', { revision: 2, base: 2, target: 1 })).status, 403)
  assert.equal(s.apps[0].active, 2)
})

test('enrollment pages, the guest form and the enrollment assistant do not open on another application', async () => {
  const s = await studio()
  const { id, source } = await s.create()
  await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })
  assert.equal((await s.call('/' + id + '/guest')).status, 404)
  assert.equal((await s.call('/' + id + '/guest', { revision: 1, base: 1, previous: null, page: null })).status, 404)
  assert.equal((await s.call('/' + id + '/suggest', { revision: 1, base: 1, source, goal: 'x' })).status, 404)
  assert.equal((await s.call('/' + id + '/export')).body.format, 'placetflow-application/2')
})
