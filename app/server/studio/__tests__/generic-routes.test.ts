// SPDX-License-Identifier: Apache-2.0
// The release routes with a generic draft, against an in-memory data service and engine.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import Fastify from 'fastify'
import type { Ctx } from '../../index.ts'
import { imported } from '../enrollment/application.ts'
import { example } from '../enrollment/manifest.ts'
import type { AppDraft } from '../generic.ts'
import { studioRoutes } from '../routes.ts'
import { instantiate } from '../solution.ts'
import { templates } from '../templates.ts'
import { branching } from './generic-fixtures.ts'
import { platform } from './platform.ts'

type Finding = { level: string; code: string; page?: string; column?: number }
const graphOf = () => instantiate(templates.find((m) => m.id === 'nhap-kho')!, 'quan-ly', 'nhan-vien', ['kho', 'kho'])
const body = (graph: unknown) => ({ graph, slug: 'ung-dung', version: '1.0.0' })

async function studio() {
  const p = platform()
  const app = Fastify()
  app.decorate('dichVu', { list: async () => [], byMa: async () => null, configOf: async () => ({}), reset() {} })
  app.addHook('preHandler', async (req) => { req.user = p.state.user as typeof req.user })
  app.setErrorHandler((err: Error & { status?: number }, _req, reply) => { reply.code(err.status ?? 500).send({ message: err.message }) })
  studioRoutes(app, { gw: p.gw, bffToken: async () => 'svc', idp: async () => ({ status: 200, body: [] }), recordName: async () => p.state.user.name, deps: {}, aiLimit: {} } as unknown as Ctx)
  const call = async (url: string, payload?: object) => {
    const res = await app.inject({ method: payload ? 'POST' : 'GET', url: '/api/admin/studio' + url, ...(payload && { payload }) })
    return { status: res.statusCode, body: res.json() }
  }
  const drop = async (id: string, revision: number) => { const res = await app.inject({ method: 'DELETE', url: '/api/admin/studio/' + id + '?revision=' + revision }); return { status: res.statusCode, body: res.json() } }
  const create = async (graph: unknown = graphOf()) => (await call('', body(graph))).body as { id: string; revision: number; source: AppDraft }
  return { ...p, call, create, drop }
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

test('a first save sent again with its id finds the application it made, and nobody reaches another by an id', async () => {
  const s = await studio(), id = '12345678-1234-4321-a000-00000000000F'
  const post = (more: object = {}) => s.call('', { ...body(graphOf()), id, ...more })
  const [first, twin] = await Promise.all([post(), post()])
  assert.deepEqual([first.status, twin.body, s.apps.length], [200, first.body, 1])
  // Edited since: what is stored answers, and the person saves over it as usual.
  const edited = graphOf()
  edited.process.name = 'Nhập hàng'
  assert.deepEqual((await post({ graph: edited })).body, first.body)
  assert.equal((await s.call('/' + first.body.id + '/save', { revision: 1, base: null, source: { ...first.body.source, graph: edited } })).body.revision, 2)
  assert.equal((await post()).body.revision, 2)
  // The key of the process comes from the id, so nobody may choose one: an id sent is never the id given.
  assert.notEqual(first.body.id.slice(0, 18), id.slice(0, 18))
  assert.match(first.body.id, /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  s.state.user = { ...s.state.user, id: 'u2' }
  for (const other of [id, first.body.id]) {
    const theirs = await post({ id: other })
    assert.deepEqual([theirs.status, theirs.body.revision, theirs.body.id === first.body.id], [200, 1, false])
  }
  assert.deepEqual(s.apps.map((a) => a.owner), ['u1', 'u2', 'u2'])
  for (const wrong of ['', 'x', 7, null, "1' or '1"]) assert.equal((await post({ id: wrong })).status, 400)
  assert.equal(s.apps.length, 3)
})

test('a workflow with rules, a branch and an approval is published, updated by page, compared and rolled back', async () => {
  const s = await studio()
  const { id, source } = await s.create(branching())
  const impact = await s.call('/' + id + '/impact', { revision: 1, base: null, source, scope: 'auto' })
  assert.deepEqual([impact.status, impact.body.blocked, impact.body.scope], [200, false, 'all'])
  assert.deepEqual(impact.body.groups.steps.map((x: { node: string }) => x.node), ['approval1', 'staff1'])
  assert.equal(impact.body.cau, null, 'nothing to compare with')
  const first = await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })
  assert.deepEqual([first.status, first.body.active], [200, 1], JSON.stringify(first.body))
  assert.equal(s.state.decisions.length, 1)
  assert.ok(s.deployments[0].xml.includes(s.state.decisions[0]), 'the workflow calls the pinned decision')
  assert.deepEqual(s.state.switched[0].p_groups, ['kho', 'kiem-soat', 'quan-ly'])

  source.graph.process.workspace!.palette = 'teal'
  source.graph.process.name = 'Chưa phát hành'
  await s.call('/' + id + '/save', { revision: 1, base: 1, source })
  const renamed = structuredClone(source), step = renamed.graph.nodes.find((n) => n.id === 'staff1')!
  step.name = 'Giao tận tay'
  await s.call('/' + id + '/save', { revision: 2, base: 1, source: renamed })
  const { cau } = (await s.call('/' + id + '/impact', { revision: 3, base: 1, source: renamed, scope: 'all' })).body as { cau: { id: string; name: string; before: string; after: string }[] }
  assert.ok(cau.some((c) => c.id === 'staff1' && c.name === 'Giao tận tay' && c.before !== c.after), JSON.stringify(cau))
  await s.call('/' + id + '/save', { revision: 3, base: 1, source })
  const second = await s.call('/' + id + '/publish', { revision: 4, base: 1, scope: 'page' })
  assert.equal(second.body.active, 4, JSON.stringify(second.body))
  assert.deepEqual([s.releases[1].source.graph.process.workspace!.palette, s.releases[1].source.graph.process.name], ['teal', 'Mượn thiết bị'])
  const history = (await s.call('/' + id + '/releases')).body
  assert.deepEqual(history.releases.map((r: { revision: number; scope: string; steps: string[] }) => [r.revision, r.scope, r.steps]), [[4, 'page', ['Kiểm soát duyệt', 'Giao thiết bị']], [1, 'all', ['Kiểm soát duyệt', 'Giao thiết bị']]])
  assert.deepEqual(history.releases.map((r: { so: number; khac: string[] | null }) => [r.so, r.khac]), [[2, ['đổi giao diện']], [1, null]])
  // A release from before the store kept them has neither.
  Object.assign(s.releases[0], { published_at: null, published_by: null })
  assert.deepEqual((await s.call('/' + id + '/releases')).body.releases.map((r: { published_at: string | null; published_by: string | null }) => [r.published_at, r.published_by]),
    [['2026-12-23T02:00:00+00:00', 'Quản lý Một'], [null, null]])

  s.state.tasks = ['staff1']
  assert.deepEqual((await s.call('/' + id + '/migration-preview', { revision: 4, base: 4, target: 1 })).body.rows.map((r: { name: string; reason: string | null }) => [r.name, r.reason]), [['Giao thiết bị', null]])
  const back = await s.call('/' + id + '/rollback', { revision: 4, base: 4, target: 1 })
  assert.deepEqual([back.body.active, back.body.revision, back.body.definition], [1, 5, s.releases[0].definition])
  assert.equal(s.deployments.length, 2, 'a rollback deploys nothing')
})

test('the list says a draft holds unpublished edits by its content, not by its revision number', async () => {
  const s = await studio()
  const { id, source } = await s.create()
  const edited = async () => (await s.call('')).body.map((r: { edited: boolean }) => r.edited)
  assert.deepEqual(await edited(), [false], 'nothing published yet')
  await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })
  assert.deepEqual(await edited(), [false])
  source.graph.process.workspace!.palette = 'teal'
  await s.call('/' + id + '/save', { revision: 1, base: 1, source })
  assert.deepEqual(await edited(), [true])
  await s.call('/' + id + '/publish', { revision: 2, base: 1, scope: 'page' })
  assert.deepEqual(await edited(), [false])
  assert.equal((await s.call('/' + id + '/rollback', { revision: 2, base: 2, target: 1 })).body.revision, 3)
  assert.deepEqual(await edited(), [false], 'a rollback edits nothing')
  source.graph.process.name = 'Tên mới'
  source.graph.process.workspace!.palette = 'indigo'
  await s.call('/' + id + '/save', { revision: 3, base: 1, source })
  await s.call('/' + id + '/publish', { revision: 4, base: 1, scope: 'page' })
  assert.deepEqual(await edited(), [true], 'the new name stayed behind when only the pages were published')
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
  s.state.user = { id: 'u2', username: 'khac', name: 'Khác', roles: s.state.user.roles }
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
  s.state.grants = [{ book: register.id, process_key: 'pfapp-' + id.replaceAll('-', '').slice(0, 16), owner: 'someone', columns: [0] }]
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

  const broken = structuredClone(source), kept = s.apps[0].source
  broken.graph.process.workspace!.record!.columns = {}
  // What is published is the stored draft, so nothing else is reported on. The order of the keys says nothing.
  assert.equal((await s.call('/' + id + '/impact', { revision: 1, base: 1, source: broken })).status, 409)
  assert.equal((await s.call('/' + id + '/impact', { revision: 1, base: 1, source: Object.fromEntries(Object.entries(source).reverse()) })).status, 200)
  s.apps[0].source = broken
  const findings = (await s.call('/' + id + '/impact', { revision: 1, base: 1, source: broken })).body.findings
  s.apps[0].source = kept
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

test('an old release that no longer passes the checks is not put back in use, and the answer says what to do instead', async () => {
  const s = await studio()
  const { id, source } = await s.create()
  await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })
  source.graph.process.name = 'Nhập hàng'
  await s.call('/' + id + '/save', { revision: 1, base: 1, source })
  await s.call('/' + id + '/publish', { revision: 2, base: 1, scope: 'all' })
  // As if released before a rule that it breaks.
  s.releases[0].source.graph.edges = s.releases[0].source.graph.edges.slice(1)
  const back = await s.call('/' + id + '/rollback', { revision: 2, base: 2, target: 1 })
  assert.equal(back.status, 400)
  assert.match(back.body.message, /^Bản này không dùng lại được.*Hãy sửa trong bản nháp rồi đưa bản mới vào sử dụng\.$/)
  assert.equal(s.apps[0].active, 2)
})

test('a draft nobody used is deleted by its owner only, with what a cancelled publication left in the engine', async () => {
  const s = await studio()
  const { id, source } = await s.create(), other = await s.create()
  s.state.loseAnswer = true
  assert.equal((await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })).status, 502)
  assert.deepEqual([(await s.drop(id, 1)).status, s.apps.length], [409, 2], 'a publication under way may still go live')
  await s.call('/' + id + '/cancel', { revision: 1, token: s.apps[0].pending!.token })
  assert.equal(s.deployments.length, 1)
  s.state.user = { ...s.state.user, id: 'u2' }
  assert.equal((await s.drop(id, 2)).status, 404)
  s.state.user = { ...s.state.user, id: 'u1' }
  assert.equal((await s.drop(id, 1)).status, 409, 'saved again elsewhere since the list was read')
  assert.equal((await s.drop(id, 2)).status, 200)
  assert.deepEqual([s.apps.map((a) => a.id), s.deployments.length], [[other.id], 0])
  assert.equal((await s.call('/' + id + '/save', { revision: 2, base: null, source })).status, 404)
})

test('what has been in use is not deleted, and the answer names what to do instead', async () => {
  const s = await studio(), { id } = await s.create()
  await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })
  const kept = await s.drop(id, 1)
  assert.equal(kept.status, 409)
  assert.match(kept.body.message, /Ngừng nhận hồ sơ mới/)
  assert.equal(s.apps.length, 1)
})

test('a release that was stopped is said so before the next one, and takes cases again when it is put back in use', async () => {
  const s = await studio(), { id, source } = await s.create()
  await s.call('/' + id + '/publish', { revision: 1, base: null, scope: 'all' })
  const impact = async (revision: number, base: number) => (await s.call('/' + id + '/impact', { revision, base, source: s.apps[0].source, scope: 'all' })).body
  assert.equal('stopped' in await impact(1, 1), false)
  s.deployments[0].def.suspended = true
  assert.equal((await impact(1, 1)).stopped, true)
  source.graph.process.name = 'Nhập hàng'
  await s.call('/' + id + '/save', { revision: 1, base: 1, source })
  assert.equal((await s.call('/' + id + '/publish', { revision: 2, base: 1, scope: 'all' })).body.active, 2)
  assert.equal((await s.call('/' + id + '/rollback', { revision: 2, base: 2, target: 1 })).status, 200)
  assert.equal(s.deployments[0].def.suspended, false)
})
