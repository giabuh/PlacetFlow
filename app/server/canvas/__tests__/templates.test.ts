// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import Fastify from 'fastify'
import { canvasRoutes } from '../routes.ts'
import { buildApp } from '../../index.ts'
import { listTemplates, readTemplate } from '../templates.ts'
import { checkGraphShape } from '../check.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'
import type { CanvasOpenResponse, CanvasTemplateItem } from '../types.ts'

const DIR = fileURLToPath(new URL('../../../processes/doanh-nghiep', import.meta.url))
const ADMIN = { username: 'quan.tri', name: 'Quản Trị Viên', roles: ['quan-tri-quy-trinh', 'ctsv'], token: 'user' } as AuthUser
const NOT_ADMIN = { username: 'nv', roles: ['nhan-vien'], token: 'u' } as AuthUser

test('listTemplates: the enterprise samples, each with a name', () => {
  const list = listTemplates(DIR)
  assert.deepEqual(list.map((t) => t.id).sort(), ['dang-ky-nha-cung-cap', 'duyet-truyen-thong', 'mua-sam', 'tam-ung', 'thanh-toan', 'tu-van-khach-hang'])
  for (const t of list) assert.ok(t.name && typeof t.description === 'string')
})

test('readTemplate: only an id from the listing resolves; paths and file names do not', () => {
  const ok = readTemplate(DIR, 'mua-sam')!
  assert.ok(ok.bpmn.includes('<process'))
  assert.deepEqual(ok.dmns.map((d) => d.name).sort(), ['mua-sam.cap-duyet.dmn', 'mua-sam.dieu-kien.dmn'])
  for (const bad of ['../processes/x', '../doanh-nghiep/mua-sam', 'mua-sam.bpmn20.xml', '/etc/passwd', 'khong-co', '', 'specs', undefined, ['mua-sam']]) {
    assert.equal(readTemplate(DIR, bad), null, String(bad))
  }
})

async function harness(t: TestContext, user: AuthUser = ADMIN, { deployed = false } = {}) {
  const gw = async (_token: string, path: string) => {
    if (deployed && path.startsWith('/workflow/repository/process-definitions?')) return { total: 1, data: [{ id: 'mua-sam:1:1', key: 'mua-sam', version: 1 }] }
    if (deployed && path.startsWith('/workflow/repository/process-definitions/')) return readFileSync(join(DIR, 'mua-sam.bpmn20.xml'), 'utf8')
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return ['ctsv', 'nhan-vien', 'ban-giam-doc'].map((ma) => ({ ma, ten: ma, phong_ban: '' }))
    if (path.startsWith('/data/ns_don_vi') || path.startsWith('/data/ns_can_bo')) return []
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 0, data: [] }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp = async () => ({ status: 200, body: [] })
  const app = await buildApp({ logger: false, gw, idp, bffToken: async () => 'service', verifyUser: async () => user, templatesDir: DIR } as unknown as AppDeps)
  t.after(() => app.close())
  return (url: string) => app.inject({ method: 'GET', url, headers: { authorization: 'Bearer t' } })
}

test('GET templates: admin lists, non-admin is refused', async (t) => {
  const res = await (await harness(t))('/api/admin/canvas/templates')
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual((res.json() as CanvasTemplateItem[]).map((x) => x.id).sort(), ['dang-ky-nha-cung-cap', 'duyet-truyen-thong', 'mua-sam', 'tam-ung', 'thanh-toan', 'tu-van-khach-hang'])
  for (const url of ['/api/admin/canvas/templates', '/api/admin/canvas/templates/mua-sam']) {
    assert.equal((await (await harness(t, NOT_ADMIN))(url)).statusCode, 403, url)
  }
})

test('GET templates/:id: a graph with an empty key; unknown and path-like ids are 404', async (t) => {
  const get = await harness(t)
  const res = await get('/api/admin/canvas/templates/mua-sam')
  assert.equal(res.statusCode, 200, res.body)
  const { graph, diagram } = res.json() as CanvasOpenResponse
  assert.equal(graph.process.key, '')
  assert.equal(graph.process.keySource, 'name')
  assert.ok(checkGraphShape(graph).ok)
  assert.ok(diagram.nodes.length > 0)
  for (const id of ['khong-co', '..%2Fprocesses%2Fx', 'mua-sam.bpmn20.xml']) {
    const gone = await get(`/api/admin/canvas/templates/${id}`)
    assert.equal(gone.statusCode, 404, id)
    assert.equal((gone.json() as { message: string }).message, 'Không tìm thấy mẫu')
  }
})

test('GET templates/:id: a template of a process another group manages inherits no key state', async (t) => {
  const res = await (await harness(t, ADMIN, { deployed: true }))('/api/admin/canvas/templates/mua-sam')
  assert.equal(res.statusCode, 200, res.body)
  const { graph } = res.json() as CanvasOpenResponse
  assert.equal(graph.process.key, '')
  assert.equal(graph.process.keySource, 'name')
  assert.deepEqual((graph.imports?.unresolved ?? []).filter((u) => u.kind === 'key'), [])
})

test('readTemplate: a dotted stem does not take another template\'s tables', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tpl-'))
  const bpmn = readFileSync(join(DIR, 'mua-sam.bpmn20.xml'), 'utf8')
  for (const f of ['a.bpmn20.xml', 'a.b.bpmn20.xml']) writeFileSync(join(dir, f), bpmn)
  for (const f of ['a.x.dmn', 'a.b.x.dmn']) writeFileSync(join(dir, f), '<d/>')
  assert.deepEqual(readTemplate(dir, 'a')!.dmns.map((d) => d.name), ['a.x.dmn'])
  assert.deepEqual(readTemplate(dir, 'a.b')!.dmns.map((d) => d.name), ['a.b.x.dmn'])
})

test('canvasRoutes without a templates directory: empty list, 404 on open', async (t) => {
  const app = Fastify()
  app.addHook('preHandler', async (req) => { req.user = ADMIN })
  canvasRoutes(app, { gw: async () => [], bffToken: async () => 's', idp: async () => ({ status: 200, body: [] }) })
  t.after(() => app.close())
  const list = await app.inject({ method: 'GET', url: '/api/admin/canvas/templates' })
  assert.equal(list.statusCode, 200)
  assert.deepEqual(list.json(), [])
  assert.equal((await app.inject({ method: 'GET', url: '/api/admin/canvas/templates/mua-sam' })).statusCode, 404)
})
