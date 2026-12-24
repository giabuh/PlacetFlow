// SPDX-License-Identifier: Apache-2.0
// A process that was stopped (D51) through the real routes: nobody starts a case, by any way there is, the open ones go on, and it can be undone.
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import type { ProcessCatalogResponse } from '../server/requests/types.ts'
import type { AdminProcessesResponse } from '../server/workflow/types.ts'
import { applicationTemplates } from '../server/studio/templates.ts'
import { studioKey } from '../server/studio/workspace.ts'
import { organization, type User } from './support/organization.ts'

const manager: User = { name: 'quan-tri', roles: ['quan-tri-quy-trinh', 'quan-ly'] }
const sender: User = { name: 'nguoi-gui', roles: ['nhan-vien'] }
const approver: User = { name: 'nguoi-duyet', roles: ['hcns'] }
const values = { title: 'Việc nhà', fromDate: '2026-12-28', toDate: '2026-12-29', days: 2, handover: 'Lan' }

async function inUse(t: TestContext) {
  const org = await organization(t, { roles: ['quan-ly', 'nhan-vien', 'hcns'] })
  const ok = async <T>(who: User, path: string, body?: object): Promise<T> => { const r = await org.call<T>(who, path, body); assert.equal(r.status, 200, path + ' ' + r.text.slice(0, 400)); return r.body }
  const graph = applicationTemplates.find((m) => m.id === 'nghi-phep')!.create({ manager: 'quan-ly', starter: 'nhan-vien', steps: ['hcns', 'hcns'] })
  const { id } = await ok<{ id: string }>(manager, '/admin/studio', { graph, slug: 'nghi-phep', version: '1.0.0' })
  const publish = (revision: number, base: number | null) => ok<{ definition: string }>(manager, '/admin/studio/' + id + '/publish', { revision, base, scope: 'all' })
  const { definition } = await publish(1, null)
  const intake = (who: User, open: unknown) => org.call<{ message: string }>(who, '/admin/processes/' + studioKey(id) + '/intake', { open } as object)
  const catalog = async () => (await ok<ProcessCatalogResponse>(sender, '/processes')).map((p) => p.id)
  const send = (processId: string) => org.call<{ message: string; code: string }>(sender, '/requests', { processId, values })
  const row = async () => (await ok<AdminProcessesResponse>(manager, '/admin/processes')).find((p) => p.key === studioKey(id))!
  return { org, ok, id, graph, publish, definition, intake, catalog, send, row }
}

test('a stopped process leaves the catalog and refuses a form that was already open; the open case goes on', async (t) => {
  const s = await inUse(t)
  assert.equal((await s.send(s.definition)).status, 200)
  assert.deepEqual([(await s.row()).stopped, (await s.row()).way], [false, 'nhan-vien gửi → hcns duyệt → hcns điền thông tin'])
  assert.deepEqual(await s.intake(manager, false).then((r) => [r.status, r.body]), [200, { open: false }])
  assert.equal((await s.row()).stopped, true)
  assert.deepEqual(await s.catalog(), [])
  const late = await s.send(s.definition)
  assert.deepEqual([late.status, late.body.code], [409, 'ngung-nhan'])
  assert.match(late.body.message, /đã ngừng nhận hồ sơ mới. Hồ sơ đã gửi vẫn được xử lý tiếp/)
  for (const way of ['/agent/preflight', '/agent/draft']) assert.equal((await s.org.call(sender, way, { processId: s.definition, values, text: 'xin nghỉ hai ngày' })).status, 409, way)
  assert.equal(s.org.state.cases.length, 1)
  await s.ok(approver, '/tasks/t-' + s.org.state.cases[0]!.id, { values: { decision: 'duyet' } })
  assert.equal(s.org.state.cases[0]!.task!.step, 'record')
  // Done twice, as by a second press, it stays done.
  assert.equal((await s.intake(manager, false)).status, 200)
  assert.equal((await s.intake(manager, true)).status, 200)
  assert.deepEqual([await s.catalog(), (await s.send(s.definition)).status, (await s.row()).stopped], [[s.definition], 200, false])
})

test('only whoever can put a version into use can stop it', async (t) => {
  const s = await inUse(t)
  assert.equal((await s.intake(sender, false)).status, 403)
  assert.equal((await s.intake({ name: 'khac', roles: ['quan-tri-quy-trinh', 'hcns'] }, false)).status, 403)
  const colleague = await s.intake({ name: 'dong-nghiep', roles: manager.roles }, false)
  assert.deepEqual([colleague.status, colleague.body.message], [403, 'Chỉ người tạo quy trình này được ngừng hoặc mở lại'])
  assert.equal((await s.intake(manager, 'x')).status, 400)
  assert.equal((await s.org.call(manager, '/admin/processes/khong-co/intake', { open: false })).status, 404)
  assert.equal((await s.org.call(manager, '/admin/processes/xac-nhan-lien-thong/intake', { open: false })).status, 404)
  assert.deepEqual(await s.catalog(), [s.definition])
})

test('a new version takes cases again, and so does an earlier one put back in use after the newer was stopped', async (t) => {
  const s = await inUse(t)
  await s.intake(manager, false)
  const { source } = await s.ok<{ source: { graph: typeof s.graph } }>(manager, '/admin/studio/' + s.id)
  source.graph.process.name = 'Nghỉ phép năm'
  await s.ok(manager, '/admin/studio/' + s.id + '/save', { revision: 1, base: 1, source })
  const second = await s.publish(2, 1)
  assert.deepEqual(await s.catalog(), [second.definition])
  await s.intake(manager, false)
  assert.deepEqual(await s.catalog(), [])
  await s.ok(manager, '/admin/studio/' + s.id + '/rollback', { revision: 2, base: 2, target: 1 })
  assert.deepEqual(await s.catalog(), [s.definition], 'the newest version is still suspended, and is not the one in use')
  assert.equal((await s.send(s.definition)).status, 200)
})

test('every version of an ordinary process stops: an older one cannot be started by its id either', async (t) => {
  const s = await inUse(t), key = 'nghi-phep-cu'
  const xml = s.org.state.xml[s.definition]!.replaceAll(studioKey(s.id), key)
  for (const version of [1, 2]) {
    const id = key + ':' + version + ':x'
    s.org.state.deployed.push({ id, key, version, name: 'Nghỉ phép cũ', deploymentId: 'd' + version, suspended: false })
    Object.assign(s.org.state.xml, { [id]: xml })
    Object.assign(s.org.state.starters, { [id]: ['nhan-vien'] })
  }
  const intake = (open: boolean) => s.ok(manager, '/admin/processes/' + key + '/intake', { open })
  const stopped = () => s.org.state.deployed.filter((d) => d.key === key).map((d) => d.suspended)
  assert.ok((await s.catalog()).includes(key + ':2:x'))
  await intake(false)
  assert.deepEqual([stopped(), (await s.catalog()).some((id) => id.startsWith(key))], [[true, true], false])
  for (const version of [1, 2]) assert.deepEqual(await s.send(key + ':' + version + ':x').then((r) => [r.status, r.body.code]), [409, 'ngung-nhan'])
  await intake(true)
  assert.deepEqual(stopped(), [false, false])
})
