// SPDX-License-Identifier: Apache-2.0
// Figures and administration of a released application follow the release in use, not the engine's newest definition: the newest
// may belong to a release that was rolled back, or to one that never finished.
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'
import { buildApp, type AppDeps } from '../../index.ts'
import { HttpError } from '../../errors.ts'
import { clearConfigCache } from '../../org/config.ts'
import { defaultWorkspace } from '../../studio/workspace.ts'

const key = 'pfapp-1234567812344321'
const [one, two] = [key + ':1:a', key + ':2:b']
const workspace = { ...defaultWorkspace(), pages: [{ id: 'bao-cao', kind: 'custom', title: 'Báo cáo', audience: [], nav: true, blocks: [] }] }
const xml = (step: string, group: string, managers: string) => `<definitions xmlns="http://www.omg.org/spec/BPMN/20100524/MODEL" xmlns:flowable="http://flowable.org/bpmn" targetNamespace="x">
<process id="${key}"><dataObject id="quanLyNhom" name="quanLyNhom"><extensionElements><flowable:value>${managers}</flowable:value></extensionElements></dataObject>${step === 'buocMot' ? `<dataObject id="giaoDien"><extensionElements><flowable:value>${JSON.stringify(workspace).replaceAll('"', '&quot;')}</flowable:value></extensionElements></dataObject>` : ''}<startEvent id="s"/><sequenceFlow id="f1" sourceRef="s" targetRef="${step}"/>
<userTask id="${step}" name="${step}" flowable:candidateGroups="${group}"><extensionElements><flowable:formProperty id="decision" type="enum"/></extensionElements></userTask>
<sequenceFlow id="f2" sourceRef="${step}" targetRef="end"/><endEvent id="end"/></process></definitions>`

async function fixture(t: TestContext, roles: string[]) {
  const state = { active: one as string | null, gone: false, down: false, asked: [] as string[] }
  const def = (id: string) => ({ id, key, name: id === one ? 'Bản một' : 'Bản hai', version: id === one ? 1 : 2, deploymentId: 'dep-' + (id === one ? 1 : 2) })
  const app = await buildApp({ logger: false, verifyUser: async () => ({ id: 'u', username: 'an', name: 'An', roles, token: 'user' }), bffToken: async () => 'svc',
    gw: async (_: string, path: string, opts: { raw?: boolean } = {}) => {
      state.asked.push(path)
      if (/^\/data\/rpc\/studio_(active|in_use)$/.test(path)) {
        if (state.down) throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
        return state.active ? [{ app: 'a', revision: 1, key, definition: state.active }] : []
      }
      if (opts.raw) return path.includes(encodeURIComponent(one)) ? xml('buocMot', 'duyet-mot', 'nhom-mot') : xml('buocHai', 'duyet-hai', 'nhom-hai')
      if (path.startsWith('/workflow/repository/process-definitions/')) {
        if (state.gone) throw new HttpError(404, 'gone')
        return def(decodeURIComponent(path.split('/').at(-1)!))
      }
      if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: path.includes('latest=true') ? [def(two)] : [def(two), def(one)] }
      if (path.startsWith('/workflow/repository/deployments/')) return { deploymentTime: '2026-10-01T00:00:00.000Z' }
      if (path.startsWith('/data/studio_app?owner=')) return [{ id: 'x', active: null, revision: 1, name: 'Nháp', kind: 'app', pages: workspace.pages }, { id: 'y', active: 1, revision: 1, name: 'Cũ', kind: null, pages: null }]
      if (path.startsWith('/data/')) return []
      return { total: 0, data: [] }
    } } as unknown as AppDeps)
  t.after(async () => { await app.close(); clearConfigCache() })
  const call = async (url: string) => {
    const res = await app.inject({ url, headers: { authorization: 'Bearer x' } })
    return { status: res.statusCode, body: res.json() }
  }
  return { state, call }
}
const ADMIN = 'quan-tri-quy-trinh'

test('the operations board has the steps of the release in use, for the reviewers of that release', async (t) => {
  const { state, call } = await fixture(t, ['duyet-mot'])
  assert.deepEqual((await call('/api/operations')).body, [{ key, name: 'Bản một' }])
  assert.deepEqual((await call('/api/insights/processes')).body, [{ key, name: 'Bản một' }])
  assert.deepEqual((await call(`/api/operations/${key}`)).body.columns.map((c: { id: string }) => c.id), ['buocMot', 'auto'])
  state.active = two
  assert.deepEqual((await call('/api/operations')).body, [], 'a reviewer of a release no longer in use follows nothing')
})

test('the overview counts an application for the managers of the release in use', async (t) => {
  const { state, call } = await fixture(t, [ADMIN, 'nhom-mot'])
  const rows = async () => (await call('/api/overview')).body.table.map((r: { name: string }) => r.name)
  assert.deepEqual(await rows(), ['Bản một'])
  state.active = two
  assert.deepEqual(await rows(), [])
})

test('administration lists the version in use, and only its managers reach the stuck steps', async (t) => {
  const mine = await fixture(t, [ADMIN, 'nhom-mot']), other = await fixture(t, [ADMIN, 'nhom-hai'])
  const [row] = (await mine.call('/api/admin/processes')).body
  assert.deepEqual([row.version, row.name, row.managers], [1, 'Bản một', ['nhom-mot']])
  assert.equal((await mine.call(`/api/admin/processes/${key}/deadletters`)).status, 200)
  assert.deepEqual((await other.call('/api/admin/processes')).body, [])
  assert.equal((await other.call(`/api/admin/processes/${key}/deadletters`)).status, 403, 'managers of a rolled back release')
  mine.state.down = true
  assert.equal((await mine.call(`/api/admin/processes/${key}/deadletters`)).status, 502, 'no answer about the release in use gives no access')
})

test('sealed decisions open for the managers of the release in use only', async (t) => {
  const reads = async (roles: string[], active: string) => {
    const { state, call } = await fixture(t, roles)
    state.active = active
    assert.equal((await call('/api/hop-den')).status, 200)
    return state.asked.some((p) => p.startsWith('/data/hop_den?') && decodeURIComponent(p).includes(key))
  }
  assert.equal(await reads([ADMIN, 'nhom-mot'], one), true)
  assert.equal(await reads([ADMIN, 'nhom-hai'], one), false, 'managers of a rolled back release')
  assert.equal(await reads([ADMIN, 'nhom-hai'], two), true)
})

test('administration says which processes are applications and how many pages were arranged by hand', async (t) => {
  const { state, call } = await fixture(t, [ADMIN, 'nhom-mot', 'nhom-hai'])
  const row = async () => (await call('/api/admin/processes')).body[0]
  assert.deepEqual((await row()).app, { pages: 1 })
  state.active = two
  assert.equal('app' in await row(), false, 'a process that declares no pages is not an application')
  assert.deepEqual((await call('/api/admin/studio')).body, [{ id: 'x', active: null, revision: 1, name: 'Nháp', kind: 'app', pages: 1, way: null, edited: false }, { id: 'y', active: 1, revision: 1, name: 'Cũ', kind: 'enrollment', pages: 0, way: null, edited: false }])
})

test('without an active release the newest definition stands in; one the engine lost is left out', async (t) => {
  const { state, call } = await fixture(t, [ADMIN, 'nhom-hai'])
  const versions = async () => (await call('/api/admin/processes')).body.map((r: { version: number }) => r.version)
  state.active = null
  assert.deepEqual(await versions(), [2], 'an application of the earlier Studio stays listed')
  state.active = one
  state.gone = true
  assert.deepEqual(await versions(), [])
})
