// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import Fastify from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { buildApp } from './index.js'
import { HttpError } from './forms.js'
import { canvasRoutes } from './canvas-routes.js'
import { clearOrgCache } from './canvas-org.js'
import { canonGraph, packageToGraph } from './canvas-codec.js'
import { build, packageFiles } from './builder.js'
import { normalizeSpec } from './spec-normalize.js'
import { parseXml } from './definition.js'
import { validatePackage } from './validate.js'
import { availableTemplates } from './templates.js'
import { SOURCES } from './test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const ADMIN = { username: 'quan.tri', name: 'Quản Trị Viên', roles: ['quan-tri-quy-trinh', 'ctsv'], token: 'user' }
const NOT_ADMIN = { username: 'nv', roles: ['nhan-vien'], token: 'u' }
const builtOf = (key) => {
  const spec = normalizeSpec(JSON.parse(readFileSync(new URL(`../processes/specs/${key}.json`, import.meta.url), 'utf8')))
  return { spec, built: build(spec, SOURCES) }
}
const dmnsOf = (key, built) => packageFiles(key, built).filter((f) => f.name.endsWith('.dmn'))
const graphOf = (key) => {
  const { built } = builtOf(key)
  return canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: dmnsOf(key, built) }, ctx).graph, { sources: SOURCES })
}
const deployedOf = (key, version, over = {}) => {
  const { spec, built } = builtOf(key)
  return { version, name: spec.name, xml: built.bpmn, dmns: dmnsOf(key, built), ...over }
}
const zipNames = (buf) => {
  const names = []
  for (let p = 0; buf.readUInt32LE(p) === 0x04034b50;) {
    const size = buf.readUInt32LE(p + 18)
    const n = buf.readUInt16LE(p + 26)
    const extra = buf.readUInt16LE(p + 28)
    names.push(buf.subarray(p + 30, p + 30 + n).toString())
    p += 30 + n + extra + size
  }
  return names
}

// Flowable, PostgREST and Keycloak in small: `deployed` maps a key to { version, name, xml, dmns: [{ name, xml }] }.
async function harness(t, { user = ADMIN, deployed = {}, missingDmn = [], orgDown = false } = {}) {
  const calls = []
  const lines = []
  const deps = []
  const gw = async (_token, path, opts = {}) => {
    calls.push({ path, method: opts.method ?? 'GET' })
    const q = new URLSearchParams(path.split('?')[1] ?? '')
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return ['ctsv', 'phong-dao-tao', 'sinh-vien', 'giang-vien', 'trong'].map((ma) => ({ ma, ten: `Nhóm ${ma}`, phong_ban: '' }))
    if (path.startsWith('/data/ns_don_vi')) {
      if (orgDown) throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'GET /data/ns_don_vi -> 500' })
      return [{ ma_dv: 'dv1', ten: 'Đơn vị 1', nhom_truong: 'ctsv' }, { ma_dv: 'dv2', ten: 'Đơn vị 2', nhom_truong: null }]
    }
    if (path.startsWith('/data/ns_can_bo')) return [{ ma_cb: 'alice', don_vi: 'dv1' }]
    if (path.startsWith('/workflow/repository/process-definitions?')) {
      const d = deployed[q.get('key')]
      return d ? { total: 1, data: [{ id: `${q.get('key')}:${d.version}:1`, key: q.get('key'), name: d.name, version: d.version }] } : { total: 0, data: [] }
    }
    if (path.startsWith('/workflow/repository/process-definitions/')) return deployed[decodeURIComponent(path.split('/')[4]).split(':')[0]].xml
    if (path.startsWith('/workflow/runtime/process-instances?')) return { total: 2, data: [] }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) {
      const key = q.get('key')
      for (const [pk, d] of Object.entries(deployed)) {
        const file = d.dmns?.find((f) => f.xml.includes(`id="${key}"`))
        if (file && !missingDmn.includes(key)) return { total: 1, data: [{ key, deploymentId: `dep-${pk}`, resourceName: file.name }] }
      }
      return { total: 0, data: [] }
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/')) {
      const [, , , , dep, , name] = path.split('/')
      return deployed[dep.slice(4)].dmns.find((f) => f.name === decodeURIComponent(name)).xml
    }
    if (path === '/workflow-dmn/dmn-repository/deployments') return { id: `dmn${calls.length}` }
    if (path.startsWith('/workflow/repository/deployments?deploymentName=')) {
      const key = decodeURIComponent(q.get('deploymentName')).split('@')[0]
      deps.push(key)
      deployed[key] = { ...deployed[key], version: (deployed[key]?.version ?? 0) + 1 }
      return { id: 'dep1' }
    }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp = async (path) => {
    if (path.startsWith('/users')) return { status: 200, body: [{ id: 'kc-1111', username: 'alice', email: 'alice@x.vn', firstName: 'Alice' }, { id: 'kc-2222', username: 'bob', email: 'bob@x.vn' }] }
    if (path.startsWith('/roles/trong/')) return { status: 200, body: [] }
    return { status: 200, body: [{ id: 'kc-1111', username: 'alice' }] }
  }
  const logger = { level: 'info', stream: { write: (l) => lines.push(JSON.parse(l)) } }
  const app = await buildApp({ logger, gw, idp, bffToken: async () => 'service', verifyUser: async () => user })
  t.after(() => app.close())
  const call = (url, payload, method = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload }) })
  return { call, calls, lines, deployed, deps }
}

const errors = (findings) => findings.filter((f) => f.severity === 'error')

test('every canvas route needs the administrator role', async (t) => {
  const { call } = await harness(t, { user: NOT_ADMIN })
  for (const [url, method] of [['/api/admin/canvas/process/x', 'GET'], ['/api/admin/canvas/check', 'POST'], ['/api/admin/canvas/deploy', 'POST'],
    ['/api/admin/canvas/export', 'POST'], ['/api/admin/canvas-readiness', 'GET']]) {
    const res = await call(url, method === 'POST' ? { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null } : undefined, method)
    assert.equal(res.statusCode, 403, url)
    assert.equal(res.json().message, 'Chỉ quản trị quy trình được dùng chức năng này')
  }
})

test('open: the deployed graph with its version and running count; 404; 403', async (t) => {
  const { call } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': deployedOf('xac-nhan-sinh-vien', 3), 'duyet-de-cuong': deployedOf('duyet-de-cuong', 1) } })
  const res = await call('/api/admin/canvas/process/xac-nhan-sinh-vien', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.graph.process.keySource, 'deployed')
  assert.equal(body.graph.process.key, 'xac-nhan-sinh-vien')
  assert.equal(body.graph.viewOnly, null)
  assert.ok(body.graph.tables.length > 0, 'the DMN tables were read')
  assert.equal(body.version, 3)
  assert.equal(body.running, 2)
  assert.ok(body.diagram.nodes.length > 0)
  assert.equal(res.headers['x-ratelimit-limit'], undefined, 'open has no rate limit')
  const gone = await call('/api/admin/canvas/process/khong-co', undefined, 'GET')
  assert.equal(gone.statusCode, 404)
  assert.equal(gone.json().message, 'Không tìm thấy quy trình')
  const other = await call('/api/admin/canvas/process/duyet-de-cuong', undefined, 'GET')
  assert.equal(other.statusCode, 403)
  assert.equal(other.json().message, 'Quy trình này do nhóm khác quản lý')
})

test('open: a DMN the platform cannot give opens view-only with its reason and a diagram', async (t) => {
  const { call } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': deployedOf('xac-nhan-sinh-vien', 1) }, missingDmn: ['xacNhanSinhVien_dieuKien'] })
  const res = await call('/api/admin/canvas/process/xac-nhan-sinh-vien', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const { graph, diagram } = res.json()
  assert.equal(graph.viewOnly.reasons[0], 'Không đọc được bảng quyết định "xacNhanSinhVien_dieuKien" trên nền tảng')
  assert.ok(diagram.nodes.length > 0)
})

test('check: a clean bundled graph has no error and keyStatus new; nothing is written', async (t) => {
  const { call, calls } = await harness(t)
  const res = await call('/api/admin/canvas/check', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null })
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(errors(body.findings), [])
  assert.equal(body.keyStatus, 'new')
  assert.equal(body.replaces, null)
  assert.equal(body.renamed, null)
  assert.equal(body.graph.process.key, 'xac-nhan-sinh-vien')
  assert.equal(typeof body.dataMap, 'object')
  assert.equal(res.headers['x-ratelimit-limit'], '120')
  assert.equal(calls.some((c) => c.method !== 'GET'), false)
})

test('check: yours gives replaces and renamed; a fixed key keeps it', async (t) => {
  const { call } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': deployedOf('xac-nhan-sinh-vien', 4, { name: 'Tên cũ' }) } })
  const graph = graphOf('xac-nhan-sinh-vien')
  const body = (await call('/api/admin/canvas/check', { graph, baseVersion: 4 })).json()
  assert.equal(body.keyStatus, 'yours')
  assert.deepEqual(body.replaces, { version: 4, running: 2 })
  assert.deepEqual(body.renamed, { from: 'Tên cũ', to: graph.process.name })
  assert.equal(body.graph.process.keySource, 'deployed')
  assert.deepEqual(errors(body.findings), [])
})

test('check: org warnings name an empty role', async (t) => {
  const { call } = await harness(t)
  const graph = graphOf('xac-nhan-sinh-vien')
  graph.process.starters = ['trong']
  const body = (await call('/api/admin/canvas/check', { graph, baseVersion: null })).json()
  assert.ok(body.findings.some((f) => f.code === 'org-role-no-holder' && f.message.includes('Nhóm trong')), JSON.stringify(body.findings))
})

test('check: key-taken when creating over an existing key, by name or over another group', async (t) => {
  const { call } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': deployedOf('xac-nhan-sinh-vien', 1), 'duyet-de-cuong': deployedOf('duyet-de-cuong', 1) } })
  const named = graphOf('xac-nhan-sinh-vien')
  named.process.keySource = 'name'
  named.process.name = 'Xác nhận sinh viên'
  const mine = (await call('/api/admin/canvas/check', { graph: named, baseVersion: null })).json()
  assert.equal(mine.graph.process.key, 'xac-nhan-sinh-vien')
  assert.equal(mine.keyStatus, 'yours')
  assert.deepEqual(errors(mine.findings).filter((f) => f.code === 'key-taken'), [{ severity: 'error', code: 'key-taken', message: 'Tên này trùng một quy trình đã có' }])
  const imported = (await call('/api/admin/canvas/check', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null })).json()
  assert.equal(imported.findings.some((f) => f.code === 'key-taken'), false, 'an imported key of yours replaces')
  const other = (await call('/api/admin/canvas/check', { graph: graphOf('duyet-de-cuong'), baseVersion: null })).json()
  assert.equal(other.keyStatus, 'other')
  assert.equal(other.replaces, null)
  assert.ok(other.findings.some((f) => f.code === 'key-taken'))
  const unresolved = graphOf('duyet-de-cuong')
  unresolved.imports = { unresolved: [{ id: 'u1', kind: 'key', value: 'duyet-de-cuong', lookup: null, uses: [{ node: null, path: 'process.key' }], mappedTo: null }] }
  const skipped = (await call('/api/admin/canvas/check', { graph: unresolved, baseVersion: null })).json()
  assert.equal(skipped.findings.some((f) => f.code === 'key-taken'), false)
  assert.ok(skipped.findings.some((f) => f.code === 'unresolved'))
})

test('check: a bad shape or base version is a 400', async (t) => {
  const { call } = await harness(t)
  const shape = await call('/api/admin/canvas/check', { graph: { format: 'x' }, baseVersion: null })
  assert.equal(shape.statusCode, 400)
  assert.equal(shape.json().message, 'Bản thiết kế không đúng định dạng khung vẽ')
  assert.ok(shape.json().findings.length > 0 && shape.json().findings.every((f) => f.severity === 'error' && f.code === 'shape'))
  const base = await call('/api/admin/canvas/check', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: '1' })
  assert.equal(base.statusCode, 400)
  assert.deepEqual(base.json(), { message: 'Thiếu phiên bản gốc của bản thiết kế' })
})

test('check: with the organization unreadable the check still answers and logs why', async (t) => {
  const { call, lines } = await harness(t, { orgDown: true })
  const res = await call('/api/admin/canvas/check', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(errors(res.json().findings), [])
  assert.equal(res.json().findings.some((f) => f.code.startsWith('org-')), false)
  const warn = lines.find((l) => l.msg === 'organization unavailable for canvas check')
  assert.ok(warn && warn.level === 40 && warn.detail === 'GET /data/ns_don_vi -> 500')
})

test('deploy: deploys the generated files and logs from canvas', async (t) => {
  const { call, lines, deps } = await harness(t)
  const res = await call('/api/admin/canvas/deploy', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { key: 'xac-nhan-sinh-vien', version: 1 })
  assert.equal(res.headers['x-ratelimit-limit'], '10')
  assert.deepEqual(deps, ['xac-nhan-sinh-vien'])
  const line = lines.find((l) => l.msg === 'process deployed')
  assert.deepEqual([line.key, line.by, line.version, line.from], ['xac-nhan-sinh-vien', 'quan.tri', 1, 'canvas'])
})

test('deploy: error findings are a 400 and nothing is deployed', async (t) => {
  const { call, deps } = await harness(t)
  const graph = graphOf('xac-nhan-sinh-vien')
  graph.process.managers = ['phong-dao-tao']
  const res = await call('/api/admin/canvas/deploy', { graph, baseVersion: null })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().message, 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại')
  assert.ok(errors(res.json().findings).length > 0)
  assert.deepEqual(deps, [])
})

test('deploy: ownership refusal is a 403', async (t) => {
  const { call, deps } = await harness(t, { deployed: { 'duyet-de-cuong': deployedOf('duyet-de-cuong', 2) } })
  const graph = graphOf('duyet-de-cuong')
  graph.process.managers = ['ctsv']
  const res = await call('/api/admin/canvas/deploy', { graph, baseVersion: 2 })
  assert.equal(res.statusCode, 403, res.body)
  assert.deepEqual(res.json(), { message: 'Quy trình duyet-de-cuong do nhóm Nhóm phong-dao-tao quản lý' })
  assert.deepEqual(deps, [])
})

test('deploy: the three conflicts answer 409 with deployChecked\'s messages', async (t) => {
  const { call, deps } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': deployedOf('xac-nhan-sinh-vien', 2) } })
  const gone = graphOf('xac-nhan-sinh-vien')
  gone.process.key = 'da-xoa'
  const a = await call('/api/admin/canvas/deploy', { graph: gone, baseVersion: 3 })
  assert.equal(a.statusCode, 409, a.body)
  assert.deepEqual(a.json(), { message: 'Quy trình đã bị xóa khỏi nền tảng', version: null })
  const b = await call('/api/admin/canvas/deploy', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null })
  assert.equal(b.statusCode, 409, b.body)
  assert.deepEqual(b.json(), { message: 'Quy trình đã có phiên bản 2 mới hơn bản bạn đang sửa', version: 2 })
  const c = await call('/api/admin/canvas/deploy', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: 5 })
  assert.equal(c.statusCode, 409, c.body)
  assert.deepEqual(c.json(), { message: 'Không có phiên bản 5 của quy trình này; phiên bản mới nhất là 2', version: 2 })
  assert.deepEqual(deps, [])
})

test('export: a zip of the package files, logged', async (t) => {
  const { call, lines } = await harness(t)
  const graph = graphOf('xac-nhan-sinh-vien')
  const res = await call('/api/admin/canvas/export', { graph })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.headers['content-type'], 'application/zip')
  assert.equal(res.headers['content-disposition'], 'attachment; filename="xac-nhan-sinh-vien.zip"')
  assert.equal(res.headers['x-ratelimit-limit'], '30')
  const buf = res.rawPayload
  assert.deepEqual([...buf.subarray(0, 4)], [0x50, 0x4b, 0x03, 0x04])
  const { built } = builtOf('xac-nhan-sinh-vien')
  assert.deepEqual(zipNames(buf), packageFiles('xac-nhan-sinh-vien', built).map((f) => f.name))
  const line = lines.find((l) => l.msg === 'canvas export')
  assert.deepEqual([line.by, line.key], ['quan.tri', 'xac-nhan-sinh-vien'])
  const bad = graphOf('xac-nhan-sinh-vien')
  bad.process.managers = []
  const refused = await call('/api/admin/canvas/export', { graph: bad })
  assert.equal(refused.statusCode, 400)
  assert.equal(refused.json().message, 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại')
})

test('readiness: six count-only fields, no personal data, rate limited', async (t) => {
  const { call, lines } = await harness(t)
  const res = await call('/api/admin/canvas-readiness', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(Object.keys(body).sort(), ['canManageOrg', 'myGroups', 'rolesWithoutHolder', 'units', 'unitsWithoutHead', 'usersWithoutUnit'])
  assert.equal(body.units, 2)
  assert.deepEqual(body.unitsWithoutHead, [{ ma: 'dv2', ten: 'Đơn vị 2' }])
  assert.equal(body.usersWithoutUnit, 1)
  assert.deepEqual(body.myGroups, ['ctsv'])
  assert.equal(body.canManageOrg, false)
  const text = JSON.stringify(body)
  for (const s of ['alice', 'bob', 'Alice', 'alice@x.vn', 'kc-1111', 'kc-2222', 'quan.tri', 'Quản Trị Viên']) assert.ok(!text.includes(s), s)
  assert.equal(res.headers['x-ratelimit-limit'], '30')
  assert.ok(lines.some((l) => l.msg === 'canvas readiness' && l.by === 'quan.tri'))
})

// The codec seam is not reachable through buildApp: a small app with index.js's user hook and error handler.
test('a codec failure is a 500 with the builder-bug message and a log line without the graph', async (t) => {
  const lines = []
  const app = Fastify({ logger: { level: 'info', stream: { write: (l) => lines.push(l) } } })
  clearOrgCache()
  await app.register(rateLimit, { global: false })
  app.setErrorHandler((err, req, reply) => {
    const status = err.status ?? err.statusCode ?? 500
    reply.code(status).send({ message: err instanceof HttpError || status < 500 ? err.message : 'x' })
  })
  app.addHook('preHandler', async (req) => { req.user = ADMIN })
  const gw = async (_s, path) => {
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 0, data: [] }
    throw new Error('organization down')
  }
  canvasRoutes(app, { gw, bffToken: async () => 's', idp: async () => ({ status: 200, body: [] }), definitionXml: async () => parseXml('<x/>'),
    managersOf: () => [], ownershipRefusal: async () => null, codec: { graphToPackage: () => { throw new Error('x') }, validatePackage } })
  t.after(() => app.close())
  const graph = graphOf('xac-nhan-sinh-vien')
  for (const url of ['/api/admin/canvas/check', '/api/admin/canvas/deploy', '/api/admin/canvas/export']) {
    const res = await app.inject({ method: 'POST', url, payload: { graph, baseVersion: null } })
    assert.equal(res.statusCode, 500, url)
    assert.deepEqual(res.json(), { message: 'Không tạo được quy trình từ bản thiết kế này. Hãy báo quản trị hệ thống.' })
  }
  const failed = lines.filter((l) => JSON.parse(l).msg === 'canvas codec failed')
  assert.equal(failed.length, 3)
  for (const l of failed) {
    assert.equal(JSON.parse(l).level, 50)
    assert.ok(!l.includes(graph.process.name) && !l.includes('xac-nhan-sinh-vien'), l)
  }
})
