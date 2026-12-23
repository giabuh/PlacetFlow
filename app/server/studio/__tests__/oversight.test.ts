// SPDX-License-Identifier: Apache-2.0
// Who oversees an application after a publication that named other managers was cancelled, with real drafts of both kinds published
// through the routes: the managers of the release in use, never those of the version nobody activated.
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { buildApp, type AppDeps } from '../../index.ts'
import { clearConfigCache } from '../../org/config.ts'
import type { CanvasGraph } from '../../canvas/types.ts'
import { imported } from '../enrollment/application.ts'
import { example, requirementsFor } from '../enrollment/manifest.ts'
import { cashier, paymentPage } from '../enrollment/payment.ts'
import { instantiate } from '../solution.ts'
import { templates } from '../templates.ts'
import { usedByDefinitions } from '../../plugins/routes.ts'
import { platform } from './platform.ts'

const ADMIN = 'quan-tri-quy-trinh'
type Source = { graph: CanvasGraph }
const generic = () => ({ graph: instantiate(templates.find((m) => m.id === 'nhap-kho')!, 'quan-ly', 'nhan-vien', ['kho', 'kho']), slug: 'ung-dung', version: '1.0.0' })
// The kind of draft made before applications came from any workflow. child: the release holds a second process, called by the first.
function earlier(child: boolean) {
  const m = example()
  if (child) { m.payment = { ...paymentPage(), child: true }; m.requirements = requirementsFor(m.page, m.payment) }
  const source = imported(m)
  Object.assign(source.graph.process, { managers: ['quan-ly'], starters: ['nhan-vien'] })
  source.connection = 'local'
  for (const n of source.graph.nodes) if (n.kind === 'staff') n.props.groups = ['kho']
  if (child) cashier(source.graph)!.props.groups = ['kiem-soat']
  return source
}

async function studio(t: TestContext) {
  const p = platform()
  p.state.roles.push('ke-toan')
  let roles = [ADMIN, 'quan-ly']
  const app = await buildApp({ logger: false, bffToken: async () => 'svc', verifyUser: async () => ({ id: 'u1', username: 'ql', name: 'QL', roles, token: 'user' }),
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    gw: async (svc: string, path: string, opts: { raw?: boolean } = {}) => {
      if (/^\/data\/(studio_|vai_tro|rpc\/studio_)/.test(path) || /^\/workflow\/repository\/(deployments|process-definitions)(?!\/dep)/.test(path)) return p.gw(svc, path, opts)
      if (path.startsWith('/workflow/repository/deployments/')) return { deploymentTime: '2026-10-01T00:00:00.000Z' }
      return path.startsWith('/data/') ? [] : { total: 0, data: [], formProperties: [] }
    } } as unknown as AppDeps)
  t.after(async () => { await app.close(); clearConfigCache() })
  const call = async (url: string, payload?: object, as = roles) => {
    roles = as
    const res = await app.inject({ method: payload ? 'POST' : 'GET', url: '/api' + url, headers: { authorization: 'Bearer x' }, ...(payload && { payload }) })
    return { status: res.statusCode, body: String(res.headers['content-type']).includes('json') ? res.json() : null }
  }
  const BOTH = [ADMIN, 'quan-ly', 'ke-toan'], ok = async (url: string, payload: object) => { const r = await call(url, payload, BOTH); assert.equal(r.status, 200, url + JSON.stringify(r.body)); return r.body }
  // Release 1 in use under 'quan-ly'; release 2, under 'ke-toan', reached the engine and was cancelled.
  async function handedOver(made: { id: string }, source: Source) {
    const at = '/admin/studio/' + made.id
    await ok(at + '/publish', { revision: 1, base: null, scope: 'all' })
    source.graph.process.managers = ['ke-toan']
    await ok(at + '/save', { revision: 1, base: 1, source })
    p.state.loseAnswer = true
    assert.equal((await call(at + '/publish', { revision: 2, base: 1, scope: 'all' }, BOTH)).status, 502)
    p.state.loseAnswer = false
    await ok(at + '/cancel', { revision: 2, token: p.apps[0].pending!.token })
    assert.equal(p.apps[0].active, 1)
    return at
  }
  return { ...p, call, ok, handedOver }
}

async function drafted(s: Awaited<ReturnType<typeof studio>>, kind: 'generic' | 'earlier' | 'child') {
  if (kind === 'generic') { const row = await s.ok('/admin/studio', generic()); return s.handedOver(row, row.source) }
  const row = await s.ok('/admin/studio', {}), source = earlier(kind === 'child')
  s.apps[0].source = structuredClone(source) as never
  return s.handedOver(row, source)
}

for (const kind of ['generic', 'earlier', 'child'] as const) test('oversight stays with the managers of the release in use: ' + kind, async (t) => {
  const s = await studio(t)
  const at = await drafted(s, kind)
  const keys = [...new Set(s.deployments.map((d) => d.def.key))]
  assert.equal(keys.length, kind === 'child' ? 2 : 1)
  assert.equal(s.deployments.length, 2 * keys.length, 'both versions are in the engine')
  for (const key of keys) {
    const reads = [`/thay-doi/${key}/duong-di`, '/bai-hoc?quyTrinh=' + key, `/admin/processes/${key}/deadletters`, '/admin/canvas/process/' + key, '/quy-che/ung-vien?quyTrinh=' + key]
    const real = [ADMIN, 'quan-ly'], never = [ADMIN, 'ke-toan']
    for (const url of reads) {
      assert.ok(![403, 404].includes((await s.call(url, undefined, real)).status), 'managers in use: ' + url)
      assert.ok([403, 404].includes((await s.call(url, undefined, never)).status), 'managers of the cancelled version: ' + url)
    }
    assert.equal((await s.call(`/thay-doi/${key}/duong-di`, undefined, real)).body.phienBan, 1)
    // Hiding a lesson writes. Past the check, the lesson itself is what is missing.
    const hide = async (as: string[]) => (await s.call('/bai-hoc/an', { quyTrinh: key, ma: 'x', an: true }, as)).body.message
    assert.deepEqual([await hide(real), await hide(never)], ['Không tìm thấy bài học này', 'Không tìm thấy quy trình này'])
    for (const [as, seen] of [[real, true], [never, false]] as const) {
      assert.equal((await s.call('/admin/processes', undefined, [...as])).body.some((r: { key: string }) => r.key === key), seen)
      assert.equal((await s.call('/thay-doi', undefined, [...as])).body.processes.some((r: { key: string }) => r.key === key), seen)
    }
  }
  // Published for good, the second version hands the application over; rolled back, it comes home.
  const page = '/bai-hoc?quyTrinh=' + keys[0], status = async (group: string) => (await s.call(page, undefined, [ADMIN, group])).status
  await s.ok(at + '/publish', { revision: 3, base: 1, scope: 'all' })
  assert.deepEqual([await status('quan-ly'), await status('ke-toan')], [404, 200])
  await s.ok(at + '/rollback', { revision: 3, base: 3, target: 1 })
  assert.deepEqual([await status('quan-ly'), await status('ke-toan')], [200, 404])
})

test('a release the engine lost gives nobody oversight, the managers of the newer version included', async (t) => {
  const s = await studio(t)
  await drafted(s, 'child')
  s.deployments.splice(0, 2)
  for (const { def: { key } } of s.deployments) for (const group of ['quan-ly', 'ke-toan'])
    for (const url of [`/thay-doi/${key}/duong-di`, '/bai-hoc?quyTrinh=' + key, `/admin/processes/${key}/deadletters`, '/admin/canvas/process/' + key, '/quy-che/ung-vien?quyTrinh=' + key])
      assert.ok([403, 404].includes((await s.call(url, undefined, [ADMIN, group])).status), group + ' ' + url)
})

test('cases of a process the release in use no longer holds stay with the managers of that release', async (t) => {
  const s = await studio(t)
  const { id } = await s.ok('/admin/studio', {}), at = '/admin/studio/' + id
  s.apps[0].source = earlier(true) as never
  await s.ok(at + '/publish', { revision: 1, base: null, scope: 'all' })
  const child = s.deployments.find((d) => d.def.key.startsWith('pfsub-'))!.def.key
  const next = earlier(false)
  next.graph.process.managers = ['ke-toan']
  await s.ok(at + '/save', { revision: 1, base: 1, source: next })
  await s.ok(at + '/publish', { revision: 2, base: 1, scope: 'all' })
  const reads = [`/thay-doi/${child}/duong-di`, '/bai-hoc?quyTrinh=' + child, `/admin/processes/${child}/deadletters`, '/admin/canvas/process/' + child, '/quy-che/ung-vien?quyTrinh=' + child, '/operations/' + child]
  const check = async (group: string, may: boolean) => {
    const as = [ADMIN, group]
    for (const url of reads) assert.equal([403, 404].includes((await s.call(url, undefined, as)).status), !may, group + ' ' + url)
    for (const url of ['/admin/processes', '/operations']) assert.equal((await s.call(url, undefined, as)).body.some((r: { key: string }) => r.key === child), may, group + ' ' + url)
    assert.equal((await s.call('/thay-doi', undefined, as)).body.processes.some((r: { key: string }) => r.key === child), may)
  }
  await check('ke-toan', true)
  await check('quan-ly', false)
  // A version of it that nobody activated describes nothing.
  const [first] = s.deployments.filter((d) => d.def.key === child)
  s.deployments.push({ ...first, id: 'dep9', name: 'x', def: { ...first.def, id: child + ':9:x', version: 9, deploymentId: 'dep9' } })
  assert.equal((await s.call(`/thay-doi/${child}/duong-di`, undefined, [ADMIN, 'ke-toan'])).body.phienBan, 1)
})

test('a plugin the release in use calls counts as used, though a cancelled version no longer calls it', async (t) => {
  const s = await studio(t)
  await drafted(s, 'generic')
  s.deployments[0].xml = s.deployments[0].xml.replace('</process>', '<serviceTask id="g" flowable:type="external-worker" flowable:topic="plugin.gui.v1"/></process>')
  const used = usedByDefinitions({ gw: s.gw as never, bffToken: async () => 'svc' })
  assert.deepEqual((await used('plugin.gui.v1')).map((p) => p.key), [s.deployments[0].def.key])
  assert.deepEqual(await used('plugin.khac.v1'), [])
})

test('a version nobody put in use is given to nobody, as a file or on the canvas', async (t) => {
  const s = await studio(t)
  const { id } = await s.ok('/admin/studio', generic()), at = '/admin/studio/' + id
  s.state.loseAnswer = true
  assert.equal((await s.call(at + '/publish', { revision: 1, base: null, scope: 'all' })).status, 502)
  s.state.loseAnswer = false
  await s.ok(at + '/cancel', { revision: 1, token: s.apps[0].pending!.token })
  const key = s.deployments[0]!.def.key, reads = [`/admin/processes/${key}/file`, '/admin/canvas/process/' + key]
  const status = async () => Promise.all(reads.map(async (url) => (await s.call(url)).status))
  assert.equal(s.apps[0].active, null)
  assert.deepEqual(await status(), [404, 404])
  await s.ok(at + '/publish', { revision: s.apps[0].revision, base: null, scope: 'all' })
  assert.deepEqual(await status(), [200, 200])
})
