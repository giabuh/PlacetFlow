// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import { createServer } from 'node:http'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import Fastify from 'fastify'
import rateLimit from '@fastify/rate-limit'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import { HttpError } from '../../errors.ts'
import type { AuthUser } from '../../infra/platform.ts'
import type { BuildResult, ProcessSpec } from '../../builder/types.ts'
import { canvasRoutes, blockOf } from '../routes.ts'
import { clearOrgCache } from '../org.ts'
import { clearConfigCache } from '../../org/config.ts'
import { configFrom } from '../../org/terms.ts'
import { canonGraph, packageToGraph, graphToPackage } from '../codec.ts'
import { build, packageFiles } from '../../builder/build.ts'
import { pinDecisions } from '../../workflow/deploy.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { parseXml } from '../../workflow/bpmn.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { Terms } from '../../org/types.ts'
import type {
  ApprovalNode,
  CanvasCheckResponse,
  CanvasDmnFile,
  CanvasFinding,
  CanvasFromSpecResponse,
  CanvasGraph,
  CanvasOpenResponse,
  CanvasProcessResponse,
  CanvasReadinessResponse,
  CanvasRemapResponse,
  CanvasTryBatchResponse,
  CanvasTryResponse,
  StartNode,
} from '../types.ts'

type DeployedEntry = { version: number; name?: string; xml?: string; dmns?: CanvasDmnFile[] }
type LogLine = Record<string, unknown>
type FindingsBody = { message: string; findings: CanvasFinding[] }

const ctx = { sources: SOURCES, templates: availableTemplates() }
const ADMIN = { username: 'quan.tri', name: 'Quản Trị Viên', roles: ['quan-tri-quy-trinh', 'ctsv'], token: 'user' } as AuthUser
const NOT_ADMIN = { username: 'nv', roles: ['nhan-vien'], token: 'u' } as AuthUser
const builtOf = (key: string) => {
  const spec = normalizeSpec(JSON.parse(readFileSync(new URL(`../../../processes/specs/${key}.json`, import.meta.url), 'utf8')))
  return { spec, built: build(spec, SOURCES) }
}
const dmnsOf = (key: string, built: BuildResult) => packageFiles(key, built).filter((f) => f.name.endsWith('.dmn'))
const graphOf = (key: string): CanvasGraph => {
  const { built } = builtOf(key)
  return canonGraph(packageToGraph({ bpmn: built.bpmn, dmns: dmnsOf(key, built) }, ctx).graph, { sources: SOURCES })
}
const deployedOf = (key: string, version: number, over: Partial<DeployedEntry> = {}): DeployedEntry => {
  const { spec, built } = builtOf(key)
  return { version, name: spec.name, xml: built.bpmn, dmns: dmnsOf(key, built), ...over }
}
const zipNames = (buf: Buffer) => {
  const names: string[] = []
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
async function harness(t: TestContext, { testReceiver, user = ADMIN, deployed = {}, missingDmn = [], failDmn = null, orgDown = false, rows = {}, pluginRows = [], bundledKeys, executeOk = Infinity, dichVu }: {
  testReceiver?: string
  user?: AuthUser
  deployed?: Record<string, DeployedEntry>
  missingDmn?: string[]
  failDmn?: string | null
  orgDown?: boolean
  rows?: Record<string, unknown[]>
  pluginRows?: Record<string, unknown>[]
  bundledKeys?: Set<string>
  executeOk?: number
  dichVu?: unknown
} = {}) {
  let executed = 0
  const calls: { path: string; method: string }[] = []
  const lines: LogLine[] = []
  const deps: string[] = []
  const added: { ma_dv: unknown; ten: unknown; nhom_truong: null }[] = [] // units created through the BFF
  const gw = async (_token: string, path: string, opts: { method?: string; body?: Record<string, unknown> } = {}) => {
    calls.push({ path, method: opts.method ?? 'GET' })
    const q = new URLSearchParams(path.split('?')[1] ?? '')
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return ['ctsv', 'phong-dao-tao', 'sinh-vien', 'giang-vien', 'trong'].map((ma) => ({ ma, ten: `Nhóm ${ma}`, phong_ban: '' }))
    if (path.startsWith('/data/ns_don_vi')) {
      if (orgDown) throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'GET /data/ns_don_vi -> 500' })
      if (opts.method === 'POST') { added.push({ ma_dv: opts.body!.ma_dv, ten: opts.body!.ten, nhom_truong: null }); return null }
      return [{ ma_dv: 'dv1', ten: 'Đơn vị 1', nhom_truong: 'ctsv' }, { ma_dv: 'dv2', ten: 'Đơn vị 2', nhom_truong: null }, ...added]
    }
    if (path.startsWith('/data/plugin?')) return pluginRows
    if (path.startsWith('/data/ns_can_bo')) return [{ ma_cb: 'alice', don_vi: 'dv1' }]
    const view = /^\/data\/(\w+)\?/.exec(path)?.[1]
    if (view && Object.hasOwn(SOURCES, view)) return rows[view] ?? []
    if (opts.method === 'DELETE' && path.startsWith('/workflow-dmn/dmn-repository/deployments/')) return {}
    if (path === '/workflow-dmn/dmn-rule/execute') {
      if (++executed > executeOk) throw Object.assign(new HttpError(502, 'Nền tảng từ chối yêu cầu'), { detail: 'POST /workflow-dmn/dmn-rule/execute -> 400 No decision found for key: nhap_x' })
      return { resultVariables: [] }
    }
    if (path.startsWith('/workflow/repository/process-definitions?')) {
      const d = deployed[q.get('key')!]
      return d ? { total: 1, data: [{ id: `${q.get('key')}:${d.version}:1`, key: q.get('key'), name: d.name, version: d.version }] } : { total: 0, data: [] }
    }
    if (path.startsWith('/workflow/repository/process-definitions/')) return deployed[decodeURIComponent(path.split('/')[4]).split(':')[0]].xml
    if (path.startsWith('/workflow/runtime/process-instances?')) return { total: 2, data: [] }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) {
      if (failDmn === 'lookup') throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
      const key = q.get('key')!
      for (const [pk, d] of Object.entries(deployed)) {
        const file = d.dmns?.find((f) => f.xml.includes(`id="${key}"`))
        if (file && !missingDmn.includes(key)) return { total: 1, data: [{ key, deploymentId: `dep-${pk}`, resourceName: file.name }] }
      }
      return { total: 0, data: [] }
    }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/')) {
      if (failDmn === 'resource') throw new HttpError(502, 'Nền tảng từ chối yêu cầu')
      const [, , , , dep, , name] = path.split('/')
      return deployed[dep.slice(4)].dmns!.find((f) => f.name === decodeURIComponent(name))!.xml
    }
    if (path === '/workflow-dmn/dmn-repository/deployments') return { id: `dmn${calls.length}` }
    if (path.startsWith('/workflow/repository/deployments?deploymentName=')) {
      const key = decodeURIComponent(q.get('deploymentName')!).split('@')[0]
      deps.push(key)
      deployed[key] = { ...deployed[key], version: (deployed[key]?.version ?? 0) + 1 }
      return { id: 'dep1' }
    }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const idp = async (path: string) => {
    if (path.startsWith('/users')) return { status: 200, body: [{ id: 'kc-1111', username: 'alice', email: 'alice@x.vn', firstName: 'Alice' }, { id: 'kc-2222', username: 'bob', email: 'bob@x.vn' }] }
    if (path.startsWith('/roles/trong/')) return { status: 200, body: [] }
    return { status: 200, body: [{ id: 'kc-1111', username: 'alice' }] }
  }
  const logger = { level: 'info', stream: { write: (l: string) => lines.push(JSON.parse(l)) } }
  const app = await buildApp({ logger, gw, idp, ...(testReceiver && { env: { CANVAS_TEST_RECEIVER: testReceiver } }), bffToken: async () => 'service', verifyUser: async () => user, ...(bundledKeys && { bundledKeys }), ...(dichVu !== undefined && { dichVu }) } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (url: string, payload?: unknown, method: 'GET' | 'POST' = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload } as { payload: Record<string, unknown> }) })
  return { call, calls, lines, deployed, deps }
}

const errors = (findings: CanvasFinding[]) => findings.filter((f) => f.severity === 'error')

test('every canvas route needs the administrator role', async (t) => {
  const { call } = await harness(t, { user: NOT_ADMIN })
  for (const [url, method] of [['/api/admin/canvas/process/x', 'GET'], ['/api/admin/canvas/check', 'POST'], ['/api/admin/canvas/deploy', 'POST'],
    ['/api/admin/canvas/export', 'POST'], ['/api/admin/canvas-readiness', 'GET'], ['/api/admin/canvas/try', 'POST'], ['/api/admin/canvas/try-batch', 'POST'], ['/api/admin/canvas/import', 'POST'],
    ['/api/admin/canvas/remap', 'POST'], ['/api/admin/canvas/from-spec', 'POST']] as const) {
    const res = await call(url, method === 'POST' ? { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null } : undefined, method)
    assert.equal(res.statusCode, 403, url)
    assert.equal(res.json().message, 'Chỉ quản trị quy trình được dùng chức năng này')
  }
})

test('open: bundled is true only for a key the system ships', async (t) => {
  const deployed = { 'xac-nhan-sinh-vien': deployedOf('xac-nhan-sinh-vien', 3) }
  const yes = await harness(t, { deployed, bundledKeys: new Set(['xac-nhan-sinh-vien']) })
  assert.equal((await yes.call('/api/admin/canvas/process/xac-nhan-sinh-vien', undefined, 'GET')).json().bundled, true)
  const no = await harness(t, { deployed, bundledKeys: new Set(['khac']) })
  assert.equal((await no.call('/api/admin/canvas/process/xac-nhan-sinh-vien', undefined, 'GET')).json().bundled, false)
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
  const { graph, diagram } = res.json<CanvasProcessResponse>()
  assert.equal(graph.viewOnly!.reasons[0], 'Không đọc được bảng quyết định "xacNhanSinhVien_dieuKien" trên nền tảng')
  assert.ok(diagram.nodes.length > 0)
})

test('open: a pinned decision key shows its base key in the view-only reason', async (t) => {
  const { spec, built } = builtOf('xac-nhan-sinh-vien')
  const pinned = pinDecisions(built.bpmn, dmnsOf('xac-nhan-sinh-vien', built))
  const pin = [...pinned.pinned.values()].find((k) => k.startsWith('xacNhanSinhVien_dieuKien__'))
  assert.ok(pin)
  const { call } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': { version: 1, name: spec.name, xml: pinned.bpmn, dmns: pinned.dmns } }, missingDmn: [pin] })
  const res = await call('/api/admin/canvas/process/xac-nhan-sinh-vien', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json<CanvasProcessResponse>().graph.viewOnly!.reasons[0], 'Không đọc được bảng quyết định "xacNhanSinhVien_dieuKien" trên nền tảng')
})

test('open: a failed decision lookup or resource read opens view-only with that key\'s reason', async (t) => {
  for (const failDmn of ['lookup', 'resource']) {
    const { call } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': deployedOf('xac-nhan-sinh-vien', 1) }, failDmn })
    const res = await call('/api/admin/canvas/process/xac-nhan-sinh-vien', undefined, 'GET')
    assert.equal(res.statusCode, 200, `${failDmn} ${res.body}`)
    assert.equal(res.json<CanvasProcessResponse>().graph.viewOnly!.reasons[0], 'Không đọc được bảng quyết định "xacNhanSinhVien_dieuKien" trên nền tảng', failDmn)
  }
})

test('open: a read graph over the canvas limits is a 400 TOO_BIG', async (t) => {
  const d = deployedOf('xac-nhan-sinh-vien', 1)
  const field = (k: string) => `<flowable:field name="decisionTableReferenceKey"><flowable:string>${k}</flowable:string></flowable:field>`
  const extra = Array.from({ length: 25 }, (_, i) => field(`thieu${i}`)).join('')
  d.xml = d.xml!.replace('<flowable:string>xacNhanSinhVien_dieuKien</flowable:string></flowable:field>', (m) => m + extra)
  const { call } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': d } })
  const res = await call('/api/admin/canvas/process/xac-nhan-sinh-vien', undefined, 'GET')
  assert.equal(res.statusCode, 400, res.body)
  assert.equal(res.json().message, 'Quy trình này vượt giới hạn của khung vẽ')
})

test('check: a clean bundled graph has no error and keyStatus new; nothing is written', async (t) => {
  const { call, calls } = await harness(t)
  const res = await call('/api/admin/canvas/check', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null })
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json<CanvasCheckResponse>()
  assert.deepEqual(errors(body.findings), [])
  assert.equal(body.keyStatus, 'new')
  assert.equal(body.replaces, null)
  assert.equal(body.renamed, null)
  assert.equal(body.graph.process.key, 'xac-nhan-sinh-vien')
  assert.equal(typeof body.dataMap, 'object')
  assert.equal(res.headers['x-ratelimit-limit'], '120')
  assert.equal(calls.some((c) => c.method !== 'GET'), false)
})

// A graph whose approval step names a group a pack has not created yet.
const pendingGraph = () => {
  const g = graphOf('xac-nhan-sinh-vien');
  (g.nodes.find((n) => n.kind === 'approval') as ApprovalNode).props.groups = ['truong-kho']
  return g
}
const PENDING = [{ ma: 'truong-kho', ten: 'Trưởng Kho' }]
test('check: pendingRoles clear group-unknown; deploy and export ignore them', async (t) => {
  const { call } = await harness(t)
  const graph = pendingGraph()
  const without = (await call('/api/admin/canvas/check', { graph, baseVersion: null })).json<CanvasCheckResponse>()
  assert.ok(without.findings.some((f) => f.code === 'group-unknown'))
  const withIt = (await call('/api/admin/canvas/check', { graph, baseVersion: null, pendingRoles: PENDING })).json<CanvasCheckResponse>()
  assert.ok(!withIt.findings.some((f) => f.code === 'group-unknown'), JSON.stringify(withIt.findings))
  assert.equal((await call('/api/admin/canvas/check', { graph, baseVersion: null, pendingRoles: [{ ma: 'admin', ten: 'A' }] })).statusCode, 400)
  for (const url of ['/api/admin/canvas/deploy', '/api/admin/canvas/export']) {
    const res = await call(url, { graph, baseVersion: null, pendingRoles: PENDING })
    assert.equal(res.statusCode, 400, url)
    assert.ok(res.json<FindingsBody>().findings.some((f) => f.code === 'group-unknown'), url)
  }
})

test('check: yours gives replaces and renamed; a fixed key keeps it', async (t) => {
  const { call } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': deployedOf('xac-nhan-sinh-vien', 4, { name: 'Tên cũ' }) } })
  const graph = graphOf('xac-nhan-sinh-vien')
  const body = (await call('/api/admin/canvas/check', { graph, baseVersion: 4 })).json<CanvasCheckResponse>()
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
  const body = (await call('/api/admin/canvas/check', { graph, baseVersion: null })).json<CanvasCheckResponse>()
  assert.ok(body.findings.some((f) => f.code === 'org-role-no-holder' && f.message.includes('Nhóm trong')), JSON.stringify(body.findings))
})

test('check: key-taken when creating over an existing key, by name or over another group', async (t) => {
  const { call } = await harness(t, { deployed: { 'xac-nhan-sinh-vien': deployedOf('xac-nhan-sinh-vien', 1), 'duyet-de-cuong': deployedOf('duyet-de-cuong', 1) } })
  const named = graphOf('xac-nhan-sinh-vien')
  named.process.keySource = 'name'
  named.process.name = 'Xác nhận sinh viên'
  const mine = (await call('/api/admin/canvas/check', { graph: named, baseVersion: null })).json<CanvasCheckResponse>()
  assert.equal(mine.graph.process.key, 'xac-nhan-sinh-vien')
  assert.equal(mine.keyStatus, 'yours')
  assert.deepEqual(errors(mine.findings).filter((f) => f.code === 'key-taken'), [{ severity: 'error', code: 'key-taken', message: 'Tên này trùng một quy trình đã có' }])
  const imported = (await call('/api/admin/canvas/check', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null })).json<CanvasCheckResponse>()
  assert.equal(imported.findings.some((f) => f.code === 'key-taken'), false, 'an imported key of yours replaces')
  const other = (await call('/api/admin/canvas/check', { graph: graphOf('duyet-de-cuong'), baseVersion: null })).json<CanvasCheckResponse>()
  assert.equal(other.keyStatus, 'other')
  assert.equal(other.replaces, null)
  assert.ok(other.findings.some((f) => f.code === 'key-taken'))
  const unresolved = graphOf('duyet-de-cuong')
  unresolved.imports = { unresolved: [{ id: 'u1', kind: 'key', value: 'duyet-de-cuong', lookup: null, uses: [{ node: null, path: 'process.key' }], mappedTo: null }] }
  const skipped = (await call('/api/admin/canvas/check', { graph: unresolved, baseVersion: null })).json<CanvasCheckResponse>()
  assert.equal(skipped.findings.some((f) => f.code === 'key-taken'), false)
  assert.ok(skipped.findings.some((f) => f.code === 'unresolved'))
})

test('a key over 22 characters is an error finding on check and a 400 on deploy, new or existing, never a codec bug', async (t) => {
  const { call } = await harness(t)
  const graph = graphOf('xac-nhan-sinh-vien')
  graph.process.key = 'de-nghi-thue-dich-vu-ngoai'
  graph.process.keySource = 'imported'
  for (const baseVersion of [null, 1]) {
    const checked = (await call('/api/admin/canvas/check', { graph, baseVersion })).json<CanvasCheckResponse>()
    assert.ok(errors(checked.findings).some((f) => f.code === 'key-too-long' && /22 ký tự/.test(f.message)), JSON.stringify(checked.findings))
    assert.equal((await call('/api/admin/canvas/deploy', { graph, baseVersion })).statusCode, 400)
  }
})

test('a graph keyed like a system process is refused with a finding, on check and on deploy, never as a codec bug', async (t) => {
  const { call } = await harness(t)
  const graph = graphOf('xac-nhan-sinh-vien')
  graph.process.key = 'xac-nhan-lien-thong'
  const checked = (await call('/api/admin/canvas/check', { graph, baseVersion: null })).json<CanvasCheckResponse>()
  assert.ok(errors(checked.findings).some((f) => f.code === 'system-key' && f.message.includes('dành cho quy trình của hệ thống')), JSON.stringify(checked.findings))
  const res = await call('/api/admin/canvas/deploy', { graph, baseVersion: null })
  assert.equal(res.statusCode, 400, res.body)
  assert.match(res.body, /dành cho quy trình của hệ thống/)
})

test('a service code held by another process is an error finding that blocks the publish; the process itself may keep it', async (t) => {
  const graph = graphOf('xac-nhan-sinh-vien')
  graph.process.congKhai = { ma: 'ho-tich', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }
  const holder = (key: string) => ({ list: async () => [], byMa: async (ma: string) => ({ ma, key, ten: 'Hộ tịch', definitionId: `${key}:1:a`, cfg: graph.process.congKhai, config: {} }), reset: () => {} })
  const taken = await harness(t, { dichVu: holder('ho-tich-cu') })
  const checked = (await taken.call('/api/admin/canvas/check', { graph, baseVersion: null })).json<CanvasCheckResponse>()
  assert.ok(errors(checked.findings).some((f) => f.code === 'cong-khai-ma-trung' && f.message === 'Mã dịch vụ "ho-tich" đang được quy trình "Hộ tịch" dùng'), JSON.stringify(checked.findings))
  assert.equal((await taken.call('/api/admin/canvas/deploy', { graph, baseVersion: null })).statusCode, 400)
  const own = await harness(t, { dichVu: holder(graph.process.key) })
  const again = (await own.call('/api/admin/canvas/check', { graph, baseVersion: null })).json<CanvasCheckResponse>()
  assert.equal(again.findings.some((f) => f.code === 'cong-khai-ma-trung'), false, JSON.stringify(again.findings))
})

test('a prefix another public service uses is a warning that does not block; the process itself may keep its own', async (t) => {
  const graph = graphOf('xac-nhan-sinh-vien')
  graph.process.congKhai = { ma: 'tu-phap', tienTo: 'A', gioMo: '07:30', gioDong: '17:00', tranTuXa: 100, xenKe: 2 }
  const khac = { ma: 'ho-tich', key: 'ho-tich', ten: 'Hộ tịch', definitionId: 'ho-tich:1:a', cfg: { ...graph.process.congKhai, ma: 'ho-tich' }, config: {} }
  const so = (list: unknown[]) => ({ byMa: async () => null, list: async () => list, reset: () => {} })
  const taken = await harness(t, { dichVu: so([khac]) })
  const f = (await taken.call('/api/admin/canvas/check', { graph, baseVersion: null })).json<CanvasCheckResponse>().findings.find((x) => x.code === 'cong-khai-tien-to-trung')
  assert.equal(f?.severity, 'warning')
  assert.ok(f?.message.includes('Hộ tịch'))
  const own = await harness(t, { dichVu: so([{ ...khac, key: graph.process.key }]) })
  assert.equal((await own.call('/api/admin/canvas/check', { graph, baseVersion: null })).json<CanvasCheckResponse>().findings.some((x) => x.code === 'cong-khai-tien-to-trung'), false)
})

test('check: a bad shape or base version is a 400', async (t) => {
  const { call } = await harness(t)
  const shape = await call('/api/admin/canvas/check', { graph: { format: 'x' }, baseVersion: null })
  assert.equal(shape.statusCode, 400)
  assert.equal(shape.json().message, 'Bản thiết kế không đúng định dạng khung vẽ')
  assert.ok(shape.json<FindingsBody>().findings.length > 0 && shape.json<FindingsBody>().findings.every((f) => f.severity === 'error' && f.code === 'shape'))
  const base = await call('/api/admin/canvas/check', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: '1' })
  assert.equal(base.statusCode, 400)
  assert.deepEqual(base.json(), { message: 'Thiếu phiên bản gốc của bản thiết kế' })
})

test('check: with the organization unreadable the check still answers and logs why', async (t) => {
  const { call, lines } = await harness(t, { orgDown: true })
  const res = await call('/api/admin/canvas/check', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(errors(res.json<CanvasCheckResponse>().findings), [])
  assert.equal(res.json<CanvasCheckResponse>().findings.some((f) => f.code.startsWith('org-')), false)
  const warn = lines.find((l) => l.msg === 'organization unavailable for canvas check')
  assert.ok(warn && warn.level === 40 && warn.detail === 'GET /data/ns_don_vi -> 500')
})

test('check: with the organization unreadable roles is null, so a group unknown to the org is not flagged', async (t) => {
  const graph = graphOf('xac-nhan-sinh-vien')
  graph.process.managers = ['nhom-la']
  const unknown = (res: { json: <T>() => T }) => res.json<CanvasCheckResponse>().findings.some((f) => f.code === 'managers-unknown')
  const up = await harness(t)
  assert.equal(unknown(await up.call('/api/admin/canvas/check', { graph, baseVersion: null })), true, 'org readable: flagged')
  clearOrgCache()
  const down = await harness(t, { orgDown: true })
  assert.equal(unknown(await down.call('/api/admin/canvas/check', { graph, baseVersion: null })), false, 'org unreadable: not flagged')
})

test('deploy: deploys the generated files and logs from canvas', async (t) => {
  const { call, lines, deps } = await harness(t)
  const res = await call('/api/admin/canvas/deploy', { graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { key: 'xac-nhan-sinh-vien', version: 1 })
  assert.equal(res.headers['x-ratelimit-limit'], '10')
  assert.deepEqual(deps, ['xac-nhan-sinh-vien'])
  const line = lines.find((l) => l.msg === 'process deployed')!
  assert.deepEqual([line.key, line.by, line.version, line.from], ['xac-nhan-sinh-vien', 'quan.tri', 1, 'canvas'])
})

test('deploy: error findings are a 400 and nothing is deployed', async (t) => {
  const { call, deps } = await harness(t)
  const graph = graphOf('xac-nhan-sinh-vien')
  graph.process.managers = ['phong-dao-tao']
  const res = await call('/api/admin/canvas/deploy', { graph, baseVersion: null })
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().message, 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại')
  assert.ok(errors(res.json<FindingsBody>().findings).length > 0)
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
  const line = lines.find((l) => l.msg === 'canvas export')!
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
  const body = res.json<CanvasReadinessResponse>()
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

test('an organization write through the BFF drops the cached organization at once', async (t) => {
  const { call } = await harness(t, { user: { ...ADMIN, roles: ['quan-tri-he-thong', 'quan-tri-quy-trinh', 'ctsv'] } })
  const units = async () => (await call('/api/admin/canvas-readiness', undefined, 'GET')).json<CanvasReadinessResponse>().units
  assert.equal(await units(), 2)
  assert.equal((await call('/api/units', { approvers: [] })).statusCode, 400) // refused: nothing written, nothing dropped
  assert.equal(await units(), 2)
  assert.equal((await call('/api/units', { ten: 'X', approvers: [] })).statusCode, 200)
  assert.equal(await units(), 3)
})

// The codec seam is not reachable through buildApp: a small app with index.ts's user hook and error handler.
test('a codec failure is a 500 with the builder-bug message and a log line without the graph', async (t) => {
  await codecFails(t, { graphToPackage: () => { throw new Error('x') }, validatePackage })
})

test('a validatePackage failure on a graph with no error findings is the same 500 BUILDER_BUG', async (t) => {
  await codecFails(t, { graphToPackage: undefined, validatePackage: () => { throw new Error('x') } })
})

async function codecFails(t: TestContext, codec: { graphToPackage?: typeof graphToPackage; validatePackage: typeof validatePackage }) {
  const lines: string[] = []
  const app = Fastify({ logger: { level: 'info', stream: { write: (l: string) => lines.push(l) } } })
  clearOrgCache()
  await app.register(rateLimit, { global: false })
  app.setErrorHandler((err: Error & { status?: number; statusCode?: number }, req, reply) => {
    const status = err.status ?? err.statusCode ?? 500
    reply.code(status).send({ message: err instanceof HttpError || status < 500 ? err.message : 'x' })
  })
  app.addHook('preHandler', async (req) => { req.user = ADMIN })
  const gw = async (_s: string, path: string) => {
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 0, data: [] }
    throw new Error('organization down')
  }
  canvasRoutes(app, { gw, bffToken: async () => 's', idp: async () => ({ status: 200, body: [] }), definitionXml: async () => parseXml('<x/>'),
    managersOf: () => [], ownershipRefusal: async () => null, codec: { graphToPackage: codec.graphToPackage ?? graphToPackage, validatePackage: codec.validatePackage } })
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
}

// The dry-run (§8.3). A body that would run xac-nhan-sinh-vien through to the end with typed values.
const TRY = (over: Record<string, unknown> = {}) => ({
  graph: graphOf('xac-nhan-sinh-vien'),
  values: { docType: 'vay-von', title: 'muc-dich-bi-mat' },
  looked: { sv: { found: true, columns: { status: 'dang-hoc', disciplined: false } }, hm: { found: true, columns: { so_giay_vay_von: 0, so_giay_nvqs: 0 } } },
  choices: { ctsvReview: 'duyet' },
  ...over,
})
const reads = (calls: { path: string; method: string }[]) => calls.filter((c) => /^\/data\/(students|han_muc_giay|can_bo|hoc_phan|dinh_muc_con_lai)\?/.test(c.path))
const tryLine = (lines: LogLine[]) => lines.filter((l) => l.msg === 'canvas try').at(-1)!

test('try: the happy path walks to the end, deletes every draft and audits without values', async (t) => {
  const { call, calls, lines } = await harness(t)
  const res = await call('/api/admin/canvas/try', TRY())
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json<CanvasTryResponse>()
  assert.deepEqual(Object.keys(body).sort(), ['defaults', 'outcome', 'path', 'reasons', 'stoppedAt'])
  assert.equal(body.outcome, 'approved')
  assert.equal(body.stoppedAt, null)
  assert.match(body.path.find((p) => p.node === 'ctsvReview')!.why, /^Duyệt\. Chỉ có một người duyệt được bước này; khi chính người đó gửi, .* duyệt thay$|không gửi được/)
  assert.equal(res.headers['x-ratelimit-limit'], '10')
  const posted = calls.filter((c) => c.path === '/workflow-dmn/dmn-repository/deployments' && c.method === 'POST')
  const deleted = calls.filter((c) => c.method === 'DELETE')
  assert.ok(posted.length > 0)
  assert.equal(deleted.length, posted.length)
  assert.deepEqual(reads(calls), [])
  const line = tryLine(lines)
  assert.deepEqual([line.by, line.key, line.outcome, line.views], ['quan.tri', 'xac-nhan-sinh-vien', 'ok', []])
  assert.ok(!JSON.stringify(line).includes('muc-dich-bi-mat'))
})

test('try: no read before every check has passed (an error, an unmapped entry)', async (t) => {
  const { call, calls, lines } = await harness(t, { rows: { students: [{ student_id: 'quan.tri', status: 'dang-hoc' }] } })
  const bad = TRY({ useOwnRecord: true })
  bad.graph.process.managers = ['phong-dao-tao']
  const a = await call('/api/admin/canvas/try', bad)
  assert.equal(a.statusCode, 400, a.body)
  assert.equal(a.json().message, 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại')
  assert.ok(errors(a.json<FindingsBody>().findings).length > 0)
  assert.equal(tryLine(lines).outcome, 'has-errors')
  const open = TRY({ useOwnRecord: true })
  open.graph.imports = { unresolved: [{ id: 'u1', kind: 'template', value: 'mau-la', lookup: null, uses: [{ node: null, path: 'document.template' }], mappedTo: null }] }
  const b = await call('/api/admin/canvas/try', open)
  assert.equal(b.statusCode, 400, b.body)
  assert.ok(b.json<FindingsBody>().findings.some((f) => f.code === 'unresolved'))
  const shape = await call('/api/admin/canvas/try', { graph: { format: 'x' }, useOwnRecord: true })
  assert.equal(shape.statusCode, 400)
  assert.equal(tryLine(lines).outcome, 'invalid-graph')
  assert.deepEqual(reads(calls), [])
})

test('try: a typed key for a personal source is refused and nothing is read', async (t) => {
  const { call, calls, lines } = await harness(t)
  const res = await call('/api/admin/canvas/try', TRY({ readKeys: { sv: 'sv-khac' } }))
  assert.equal(res.statusCode, 400)
  assert.deepEqual(res.json(), { message: 'Nguồn "Hồ sơ sinh viên" chứa dữ liệu cá nhân: không đọc được theo mã nhập tay' })
  assert.deepEqual(reads(calls), [])
  const line = tryLine(lines)
  assert.equal(line.outcome, 'personal-key')
  assert.ok(!JSON.stringify(line).includes('sv-khac'))
})

test('try: every typed key is checked before any own-record row is read', async (t) => {
  const { call, calls, lines } = await harness(t)
  const personal = await call('/api/admin/canvas/try', TRY({ useOwnRecord: true, readKeys: { hm: 'sv-khac' } }))
  assert.equal(personal.statusCode, 400)
  assert.match(personal.json().message, /chứa dữ liệu cá nhân/)
  assert.deepEqual(reads(calls), [])
  const line = tryLine(lines)
  assert.equal(line.outcome, 'personal-key')
  assert.deepEqual(line.views, [])
})

test('try: useOwnRecord reads only initiator-keyed lookups; a typed key reads a non-personal source', async (t) => {
  const { call, calls, lines } = await harness(t, { rows: { can_bo: [{ ma_cb: 'quan.tri', ho_ten: 'Bí Mật', don_vi: 'pdt', bo_mon: 'cntt', chuc_vu: 'gv', nhom_truong_don_vi: 'tbm-cntt' }], hoc_phan: [] } })
  const graph = graphOf('duyet-de-cuong')
  graph.process.managers = ['ctsv']
  const body = { graph, values: { maHocPhan: 'IT1', namHoc: (graph.nodes.find((n) => n.kind === 'start') as StartNode).props.fields.find((f) => f.id === 'namHoc')!.values![0].id, soTinChi: 3, title: 'x' },
    looked: { hp: { found: false, columns: {} } }, useOwnRecord: true }
  const res = await call('/api/admin/canvas/try', body)
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(reads(calls).map((c) => c.path.split('?')[0]), ['/data/can_bo'])
  assert.deepEqual(tryLine(lines).views, ['can_bo'])
  assert.ok(!JSON.stringify(tryLine(lines)).includes('Bí Mật'))
  const typed = await call('/api/admin/canvas/try', { ...body, looked: { ...body.looked, cb: { found: false, columns: {} } }, useOwnRecord: false, readKeys: { hp: 'IT1' } })
  assert.equal(typed.statusCode, 200, typed.body)
  assert.deepEqual(reads(calls).map((c) => c.path.split('?')[0]), ['/data/can_bo', '/data/hoc_phan'])
  assert.deepEqual(tryLine(lines).views, ['hoc_phan'])
  const badKey = await call('/api/admin/canvas/try', { ...body, readKeys: { hp: { x: 1 } } })
  assert.deepEqual(badKey.json(), { message: 'Mã tra không hợp lệ' })
  assert.equal(tryLine(lines).outcome, 'bad-key')
})

test('try: bad run input is a 400 before any read', async (t) => {
  const { call, calls, lines } = await harness(t)
  for (const over of [{ choices: { ctsvReview: 'bat-ky' } }, { choices: { khongCo: 'duyet' } }, { choices: ['duyet'] }, { timeouts: ['ctsvReview'] }, { timeouts: 'screen' },
    { staffValues: { ctsvReview: {} } }, { staffValues: [] }, { issueFails: 'yes' }, { useOwnRecord: 1 }] as Record<string, unknown>[]) {
    const res = await call('/api/admin/canvas/try', TRY({ ...over, useOwnRecord: over.useOwnRecord ?? true }))
    assert.equal(res.statusCode, 400, JSON.stringify(over))
    assert.deepEqual(res.json(), { message: 'Lựa chọn không hợp lệ' }, JSON.stringify(over))
    assert.equal(tryLine(lines).outcome, 'bad-input')
  }
  assert.deepEqual(reads(calls), [])
})

test('try: choices may be a list of 1-3 decisions per visit, each in the block\'s decisions', async (t) => {
  const { call } = await harness(t)
  const ok = await call('/api/admin/canvas/try', TRY({ choices: { ctsvReview: ['bo-sung', 'duyet'] } }))
  assert.equal(ok.statusCode, 200, ok.body)
  for (const bad of [[], ['duyet', 'duyet', 'duyet', 'duyet'], ['duyet', 'bat-ky'], [1]]) {
    const res = await call('/api/admin/canvas/try', TRY({ choices: { ctsvReview: bad } }))
    assert.equal(res.statusCode, 400, JSON.stringify(bad))
  }
})

const BATCH = (runs: unknown, over: Record<string, unknown> = {}) => ({ graph: graphOf('xac-nhan-sinh-vien'), baseVersion: null, runs, ...over })
const RUN = (over: Record<string, unknown> = {}) => { const { graph, ...run } = TRY(over); return run }
const batchLine = (lines: LogLine[]) => lines.filter((l) => l.msg === 'canvas try batch').at(-1)!

test('try-batch: runs in order, one draft per table, all deleted, one audit line without values', async (t) => {
  const { call, calls, lines } = await harness(t)
  const res = await call('/api/admin/canvas/try-batch', BATCH([RUN(), RUN({ choices: { ctsvReview: 'tu-choi' } }), RUN({ choices: { ctsvReview: ['bo-sung', 'duyet'] } })]))
  assert.equal(res.statusCode, 200, res.body)
  const { results } = res.json<{ results: CanvasTryResponse[] }>()
  assert.deepEqual(Object.keys(res.json()), ['results'])
  assert.equal(results.length, 3)
  for (const r of results) assert.deepEqual(Object.keys(r).sort(), ['defaults', 'outcome', 'path', 'reasons', 'stoppedAt'])
  assert.equal(results[0].outcome, 'approved')
  assert.equal(results[1].outcome, 'rejected')
  assert.equal(results[2].path.filter((p) => p.node === 'ctsvReview').length, 2)
  assert.equal(results[2].outcome, 'approved')
  assert.equal(res.headers['x-ratelimit-limit'], '10')
  const posted = calls.filter((c) => c.path === '/workflow-dmn/dmn-repository/deployments' && c.method === 'POST')
  const single = await harness(t)
  await single.call('/api/admin/canvas/try', TRY())
  assert.equal(posted.length, single.calls.filter((c) => c.path === '/workflow-dmn/dmn-repository/deployments' && c.method === 'POST').length, 'as many drafts as one run')
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, posted.length)
  assert.deepEqual(reads(calls), [])
  const batch = lines.filter((l) => l.msg === 'canvas try batch')
  assert.equal(batch.length, 1)
  assert.deepEqual([batch[0].by, batch[0].key, batch[0].outcome, batch[0].runs], ['quan.tri', 'xac-nhan-sinh-vien', 'ok', 3])
  assert.ok(!JSON.stringify(batch[0]).includes('muc-dich-bi-mat'))
})

test('try-batch: an own record, a typed key, 0 or 13 runs and a bad run each refuse the whole batch before any read', async (t) => {
  const { call, calls, lines } = await harness(t)
  const cases = [
    BATCH([RUN(), RUN({ useOwnRecord: false })]), BATCH([RUN({ readKeys: { sv: 'x' } })]), BATCH([RUN()], { useOwnRecord: true }), BATCH([RUN()], { readKeys: {} }),
    BATCH([]), BATCH(Array.from({ length: 13 }, () => RUN())), BATCH([RUN(), RUN({ choices: { ctsvReview: 'bat-ky' } })]), BATCH([RUN(), null]), BATCH('x'),
  ]
  for (const body of cases) {
    const res = await call('/api/admin/canvas/try-batch', body)
    assert.equal(res.statusCode, 400, JSON.stringify(body).slice(0, 80))
  }
  assert.deepEqual(reads(calls), [])
  assert.equal(calls.filter((c) => c.path === '/workflow-dmn/dmn-repository/deployments').length, 0)
  assert.ok(lines.filter((l) => l.msg === 'canvas try batch').every((l) => l.outcome === 'reads-row' || l.outcome === 'bad-input'))
  assert.equal((await call('/api/admin/canvas/try-batch', BATCH(Array.from({ length: 12 }, () => RUN())))).statusCode, 200)
})

test('try-batch: null fields and a prototype key are refused like the single try, and a 4th visit choice is too long', async (t) => {
  const { call, calls } = await harness(t)
  for (const over of [{ choices: null }, { timeouts: null }, { staffValues: null }, { choices: { constructor: 'duyet' } }, { choices: { ctsvReview: ['duyet', 'duyet', 'duyet', 'duyet'] } }]) {
    const res = await call('/api/admin/canvas/try-batch', BATCH([RUN(over)]))
    assert.equal(res.statusCode, 400, JSON.stringify(over))
  }
  assert.equal(calls.filter((c) => c.path === '/workflow-dmn/dmn-repository/deployments').length, 0)
})

test('try-batch: the checks run before the runs (graph error, other group)', async (t) => {
  const { call, lines } = await harness(t, { deployed: { 'duyet-de-cuong': deployedOf('duyet-de-cuong', 2) } })
  const bad = BATCH([RUN({ choices: { khongCo: 'x' } })])
  bad.graph.process.managers = ['phong-dao-tao']
  assert.equal((await call('/api/admin/canvas/try-batch', bad)).json().message, 'Bản thiết kế còn lỗi, hãy sửa rồi thử lại')
  assert.equal(batchLine(lines).outcome, 'has-errors')
  const other = await call('/api/admin/canvas/try-batch', { graph: graphOf('duyet-de-cuong'), baseVersion: 2, runs: [{}] })
  assert.equal(other.statusCode, 403)
  assert.equal(batchLine(lines).outcome, 'other-group')
  const shape = await call('/api/admin/canvas/try-batch', { graph: { format: 'x' }, runs: [{}] })
  assert.equal(shape.statusCode, 400)
  assert.equal(batchLine(lines).outcome, 'invalid-graph')
})

test('try-batch: a run missing a value answers its own error and the others still run', async (t) => {
  const { call } = await harness(t)
  const res = await call('/api/admin/canvas/try-batch', BATCH([RUN(), RUN({ values: { docType: 'vay-von' } }), RUN()]))
  assert.equal(res.statusCode, 200, res.body)
  const { results } = res.json<{ results: [CanvasTryResponse, { error: FindingsBody }, CanvasTryResponse] }>()
  assert.equal(results[0].outcome, 'approved')
  assert.equal(results[2].outcome, 'approved')
  assert.equal(results[1].error.message, 'Hãy điền đủ giá trị để chạy thử')
  assert.ok(results[1].error.findings.length && results[1].error.findings.every((f) => f.code === 'try-input' && typeof f.field === 'string'))
  const all = await call('/api/admin/canvas/try-batch', BATCH([RUN({ values: {} })]))
  assert.equal(all.statusCode, 200)
  assert.ok(all.json<{ results: { error?: FindingsBody }[] }>().results[0].error)
})

test('try-batch: a draft removed mid-batch is a 409 for the whole batch and every draft is still deleted', async (t) => {
  const { call, calls, lines } = await harness(t, { executeOk: 1 })
  const res = await call('/api/admin/canvas/try-batch', BATCH([RUN(), RUN()]))
  assert.equal(res.statusCode, 409, res.body)
  assert.equal(res.json().message, 'Bản chạy thử vừa bị dọn, hãy chạy thử lại')
  const posted = calls.filter((c) => c.path === '/workflow-dmn/dmn-repository/deployments' && c.method === 'POST').length
  assert.ok(posted > 0)
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, posted)
  assert.equal(batchLine(lines).outcome, 'failed')
})

test('try-batch: the limit is counted once per call, not per run', async (t) => {
  const { call } = await harness(t)
  for (let i = 0; i < 9; i++) assert.equal((await call('/api/admin/canvas/try-batch', BATCH(Array.from({ length: 12 }, () => RUN())))).statusCode, 200)
  assert.equal((await call('/api/admin/canvas/try-batch', BATCH([RUN()]))).statusCode, 200)
  assert.equal((await call('/api/admin/canvas/try-batch', BATCH([RUN()]))).statusCode, 429)
})

test('try: a missing value is a 400 with try-input findings', async (t) => {
  const { call, lines } = await harness(t)
  const res = await call('/api/admin/canvas/try', TRY({ values: { docType: 'vay-von' } }))
  assert.equal(res.statusCode, 400)
  assert.equal(res.json().message, 'Hãy điền đủ giá trị để chạy thử')
  assert.ok(res.json<FindingsBody>().findings.length && res.json<FindingsBody>().findings.every((f) => f.severity === 'error' && f.code === 'try-input' && typeof f.field === 'string'))
  assert.equal(tryLine(lines).outcome, 'missing-input')
})

test('try: another group\'s process is a 403; the 11th call is a 429', async (t) => {
  const { call, lines } = await harness(t, { deployed: { 'duyet-de-cuong': deployedOf('duyet-de-cuong', 2) } })
  const res = await call('/api/admin/canvas/try', { graph: graphOf('duyet-de-cuong'), baseVersion: 2 })
  assert.equal(res.statusCode, 403, res.body)
  assert.deepEqual(res.json(), { message: 'Quy trình này do nhóm khác quản lý' })
  assert.equal(tryLine(lines).outcome, 'other-group')
  for (let i = 0; i < 9; i++) await call('/api/admin/canvas/try', { graph: { format: 'x' } })
  const limited = await call('/api/admin/canvas/try', { graph: { format: 'x' } })
  assert.equal(limited.statusCode, 429)
})

test('try: the limit is per person, so someone else\'s refused calls on the same address do not lock out an administrator', async (t) => {
  const person = { ...NOT_ADMIN }
  const { call } = await harness(t, { user: person })
  const codes: number[] = []
  for (let i = 0; i < 11; i++) codes.push((await call('/api/admin/canvas/try', {})).statusCode)
  assert.equal(codes.at(-1), 429)
  Object.assign(person, ADMIN)
  assert.notEqual((await call('/api/admin/canvas/try', { graph: { format: 'x' } })).statusCode, 429)
})

test('export / import keep block groups in a view file beside the package, which stays the deploy files', async (t) => {
  const { call } = await harness(t)
  const graph = { ...graphOf('xac-nhan-sinh-vien'), groups: [{ id: 'auto:recheckLookup', name: 'Kiểm tra lại', nodes: ['recheckLookup', 'recheckRule'], collapsed: false, auto: true }], ungrouped: [] }
  const res = await call('/api/admin/canvas/export', { graph })
  assert.equal(res.statusCode, 200, res.body)
  const { built } = builtOf('xac-nhan-sinh-vien')
  const pkg = packageFiles('xac-nhan-sinh-vien', built)
  assert.deepEqual(zipNames(res.rawPayload), [...pkg.map((f) => f.name), 'canvas-view.json'])
  const files = [...pkg.map((f) => ({ name: f.name, content: f.xml })), { name: 'canvas-view.json', content: JSON.stringify({ groups: graph.groups, ungrouped: [] }) }]
  const back = await call('/api/admin/canvas/import', { files })
  assert.equal(back.statusCode, 200, back.body)
  assert.deepEqual(back.json().graph.groups, graph.groups)
  const plain = await call('/api/admin/canvas/import', { files: files.slice(0, -1) })
  assert.equal(plain.json().graph.groups, undefined)
  const huge = await call('/api/admin/canvas/import', { files: [...files.slice(0, -1), { name: 'canvas-view.json', content: files.at(-1)!.content + ' '.repeat(262144) }] })
  assert.equal(huge.statusCode, 200, huge.body)
  assert.equal(huge.json().graph.groups, undefined)
})

// Import (§5.9): xac-nhan-sinh-vien with its student source renamed to one this install does not have.
const importFiles = () => {
  const { built } = builtOf('xac-nhan-sinh-vien')
  return packageFiles('xac-nhan-sinh-vien', built).map((f) => ({ name: f.name, content: f.xml.replaceAll('<flowable:value>students:', '<flowable:value>sinh_vien_cu:') }))
}

test('import → remap → deploy: an unregistered source is one entry, remapped, then deployed', async (t) => {
  const { call, lines, deps } = await harness(t)
  const files = importFiles()
  const res = await call('/api/admin/canvas/import', { files })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.headers['x-ratelimit-limit'], '10')
  const { graph, diagram } = res.json<CanvasOpenResponse>()
  assert.ok(diagram.nodes.length > 0)
  for (const x of graph.nodes) assert.ok(diagram.nodes.some((d) => d.id === x.id), x.id)
  assert.deepEqual(graph.imports!.unresolved.map((u) => [u.kind, u.value]), [['source', 'sinh_vien_cu']])
  const line = lines.find((l) => l.msg === 'canvas import')!
  assert.equal(line.by, 'quan.tri')
  assert.equal(line.key, 'xac-nhan-sinh-vien')
  assert.equal(line.unresolved, 1)
  const { createHash } = await import('node:crypto')
  assert.deepEqual(line.files, files.map((f) => ({ name: f.name, sha256: createHash('sha256').update(f.content).digest('hex') })))
  assert.ok(!JSON.stringify(line).includes('flowable'))
  const remapped = await call('/api/admin/canvas/remap', { graph, mapping: { [graph.imports!.unresolved[0].id]: 'students' } })
  assert.equal(remapped.statusCode, 200, remapped.body)
  assert.equal(remapped.headers['x-ratelimit-limit'], '60')
  const next = remapped.json<CanvasRemapResponse>().graph
  assert.equal(next.imports, null)
  assert.ok(next.lookups.some((l) => l.view === 'students'))
  const deployed = await call('/api/admin/canvas/deploy', { graph: next, baseVersion: null })
  assert.equal(deployed.statusCode, 200, deployed.body)
  assert.deepEqual(deps, ['xac-nhan-sinh-vien'])
})

test('import: the diagram follows the end renames prepareGraph makes', async (t) => {
  const { call } = await harness(t)
  const files = importFiles().map((f) => ({ ...f, content: f.content.replaceAll('"end-rejected"', '"EndEvent_1"') }))
  assert.ok(files[0].content.includes('"EndEvent_1"'))
  const res = await call('/api/admin/canvas/import', { files })
  assert.equal(res.statusCode, 200, res.body)
  const { graph, diagram } = res.json<CanvasOpenResponse>()
  assert.ok(graph.nodes.some((x) => x.id === 'end-rejected'))
  const ids = new Set(diagram.nodes.map((d) => d.id))
  const ends = new Set(diagram.edges.flatMap((e) => [e.from, e.to]))
  assert.equal(ids.has('EndEvent_1') || ends.has('EndEvent_1'), false)
  for (const x of graph.nodes) assert.ok(ids.has(x.id), x.id)
  for (const e of graph.edges) assert.ok(ends.has(e.source) && ends.has(e.target), e.id)
  assert.ok(ids.has(diagram.start!))
})

test('import: a file over 256 KB and 11 files are 400s', async (t) => {
  const { call } = await harness(t)
  const files = importFiles()
  files[0].content += `<!-- ${'x'.repeat(257 * 1024)} -->`
  const big = await call('/api/admin/canvas/import', { files })
  assert.equal(big.statusCode, 400, big.body)
  assert.equal(big.json().message, 'Tệp vượt quá 256 KB')
  assert.ok(big.json().findings.length > 0)
  const many = await call('/api/admin/canvas/import', { files: Array.from({ length: 11 }, (_, i) => ({ name: `a${i}.dmn`, content: '<x/>' })) })
  assert.equal(many.statusCode, 400)
  assert.deepEqual(many.json(), { message: 'Gửi 1 tệp .bpmn20.xml và tối đa 9 tệp .dmn' })
})

test('import: the body limit is 3 MB, over it is a 413 and just under it is not refused for size', async (t) => {
  const { call } = await harness(t)
  const body = (bytes: number) => ({ files: [], pad: 'x'.repeat(bytes) })
  const over = await call('/api/admin/canvas/import', body(3 * 1024 * 1024 + 100 * 1024))
  assert.equal(over.statusCode, 413, over.body)
  const under = await call('/api/admin/canvas/import', body(3 * 1024 * 1024 - 100 * 1024))
  assert.notEqual(under.statusCode, 413)
})

test('remap: a bad graph or mapping is a 400', async (t) => {
  const { call } = await harness(t)
  const shape = await call('/api/admin/canvas/remap', { graph: { format: 'x' }, mapping: {} })
  assert.equal(shape.statusCode, 400)
  assert.equal(shape.json().message, 'Bản thiết kế không đúng định dạng khung vẽ')
  const none = await call('/api/admin/canvas/remap', { graph: graphOf('xac-nhan-sinh-vien'), mapping: { u1: 'x' } })
  assert.equal(none.statusCode, 400)
  assert.deepEqual(none.json(), { message: 'Mục cần thay không có trong gói đã nạp' })
})

// from-spec (§8.2).
const specOf = (key: string): ProcessSpec => JSON.parse(readFileSync(new URL(`../../../processes/specs/${key}.json`, import.meta.url), 'utf8'))

test('from-spec: a bundled spec gives a shape-valid graph and notes mapped to blocks', async (t) => {
  const { call } = await harness(t)
  const n = (step: number, code: string, params: Record<string, unknown> = {}) => ({ step, code, params })
  const notes = [n(1, 'name_blanked'), n(2, 'field_type', { field: 'soTinChi' }), n(3, 'source_unknown', { source: 'x' }), n(4, 'rule_dropped', { count: 1 }),
    n(5, 'approver_missing', { name: 'Phòng Đào tạo duyệt' }), n(5, 'approver_missing', { name: 'Không có' }), n(5, 'no_approvals'), n(6, 'no_template'),
    n(6, 'criteria_dropped', { count: 2, ids: [1, 2] }), n(2, 'khong_co'), n(7, 'cut'), n(2, 'cut', { a: { b: 1 } }), n(2, 'cut', { a: 'x'.repeat(201) })]
  const res = await call('/api/admin/canvas/from-spec', { spec: specOf('duyet-de-cuong'), notes, aiCriteria: ['Tiêu chí một'] })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.headers['x-ratelimit-limit'], '10')
  const body = res.json<CanvasFromSpecResponse>()
  const { checkGraphShape } = await import('../check.ts')
  assert.equal(checkGraphShape(body.graph).ok, true)
  const pdt = body.graph.nodes.find((x) => x.name === 'Phòng Đào tạo duyệt')!.id
  const reasons = body.graph.tables.find((x) => x.role === 'reasons')!.key
  assert.ok(body.graph.nodes.filter((x) => x.kind === 'rule' && x.props.table === reasons).length > 1, 'a re-check shares the reasons table')
  assert.deepEqual(body.notes.map((x) => x.node), [null, 'start', 'lookup', 'rule', pdt, null, null, 'issue', 'screen'])
  assert.deepEqual(body.notes[1], { node: 'start', code: 'field_type', params: { field: 'soTinChi' } })
  assert.deepEqual(body.aiCriteria, ['Tiêu chí một'])
})

test('from-spec: an approval with an empty group is accepted and the check reports it', async (t) => {
  const { call } = await harness(t)
  const spec = specOf('duyet-de-cuong')
  spec.approvals!.find((a) => !a.groupFrom)!.group = []
  const res = await call('/api/admin/canvas/from-spec', { spec })
  assert.equal(res.statusCode, 200, res.body)
  const { graph } = res.json<CanvasFromSpecResponse>()
  const checked = (await call('/api/admin/canvas/check', { graph, baseVersion: null })).json<CanvasCheckResponse>()
  assert.ok(checked.findings.some((f) => f.code === 'approval-group-missing'), JSON.stringify(checked.findings.map((f) => f.code)))
})

test('from-spec: a failed part 3 leaves approvals out with the note; bad input is a 400', async (t) => {
  const { call } = await harness(t)
  const res = await call('/api/admin/canvas/from-spec', { spec: specOf('duyet-de-cuong'), notes: [{ step: 5, code: 'part_failed', params: { part: 3 } }] })
  assert.equal(res.statusCode, 200, res.body)
  const { graph, notes, aiCriteria } = res.json<CanvasFromSpecResponse>()
  assert.equal(graph.nodes.some((x) => x.kind === 'approval' || x.kind === 'approvalTask'), false)
  assert.ok(graph.notes.some((x) => x.text.startsWith('Chưa vẽ được phần')))
  assert.deepEqual(notes, [{ node: null, code: 'part_failed', params: { part: 3 } }])
  assert.deepEqual(aiCriteria, [])
})

test('from-spec: part 2 fails leave the tables out; a string part or null notes skip nothing', async (t) => {
  const { call } = await harness(t)
  const two = (await call('/api/admin/canvas/from-spec', { spec: specOf('duyet-de-cuong'), notes: [{ step: 4, code: 'part_failed', params: { part: 2 } }] })).json<CanvasFromSpecResponse>()
  assert.equal(two.graph.nodes.some((x) => x.kind === 'rule'), false)
  assert.ok(two.graph.nodes.some((x) => x.kind === 'approval' || x.kind === 'approvalTask'))
  assert.ok(two.graph.notes.some((x) => x.text.startsWith('Chưa vẽ được phần')))
  const str = (await call('/api/admin/canvas/from-spec', { spec: specOf('duyet-de-cuong'), notes: [{ step: 5, code: 'part_failed', params: { part: '3' } }] })).json<CanvasFromSpecResponse>()
  assert.ok(str.graph.nodes.some((x) => x.kind === 'approval' || x.kind === 'approvalTask'))
  assert.deepEqual(str.notes, [{ node: null, code: 'part_failed', params: { part: '3' } }])
  const none = await call('/api/admin/canvas/from-spec', { spec: specOf('duyet-de-cuong'), notes: null, aiCriteria: null })
  assert.equal(none.statusCode, 200, none.body)
  assert.deepEqual([none.json<CanvasFromSpecResponse>().notes, none.json<CanvasFromSpecResponse>().aiCriteria], [[], []])
})

test('from-spec: bad aiCriteria or spec is a 400', async (t) => {
  const { call } = await harness(t)
  for (const aiCriteria of ['x', ['a\u0007'], ['${x}'], ['#{x}'], ['x'.repeat(2001)], Array(51).fill('x'), [1]]) {
    const bad = await call('/api/admin/canvas/from-spec', { spec: specOf('duyet-de-cuong'), aiCriteria })
    assert.equal(bad.statusCode, 400, JSON.stringify(aiCriteria))
    assert.deepEqual(bad.json(), { message: 'Gợi ý tiêu chí không hợp lệ' })
  }
  const again = await harness(t)
  for (const payload of [{ spec: 'x' }, { spec: null }, { spec: [] }, {}, { spec: {}, notes: 'x' }]) {
    const bad = await again.call('/api/admin/canvas/from-spec', payload)
    assert.equal(bad.statusCode, 400, JSON.stringify(payload))
    assert.deepEqual(bad.json(), { message: 'Bản đặc tả không đọc được' })
  }
})

test('blockOf: a no_template note lands on an issueTask block when the graph has no issue block', () => {
  const note = { step: 6, code: 'no_template', params: {} }
  const g = (...kinds: string[]) => ({ nodes: kinds.map((kind, i) => ({ id: `n${i}`, kind, props: {} })), edges: [], tables: [] }) as unknown as CanvasGraph
  assert.equal(blockOf(g('start', 'issueTask'), note), 'n1')
  assert.equal(blockOf(g('issueTask', 'issue'), note), 'n0', 'the first of either kind')
  assert.equal(blockOf(g('start', 'screening'), note), null)
})

test('open: the refusals say the org word for a process', async (t) => {
  const { call } = await harness(t, {})
  clearConfigCache({ ...configFrom(null, ''), terms: { quyTrinh: 'thủ tục' } as Terms })
  t.after(() => clearConfigCache())
  const gone = await call('/api/admin/canvas/process/khong-co', undefined, 'GET')
  assert.equal(gone.statusCode, 404)
  assert.equal(gone.json().message, 'Không tìm thấy thủ tục')
})

test('from-spec: proposed writes are drawn before the approved result; a bad list is a 400', async (t) => {
  const { call } = await harness(t)
  const ghi = [{ view: 'hoc_phan', op: 'sua', key: { column: 'ma_hp', from: 'title' }, fields: [{ column: 'ten_hp', from: null, value: 'x' }] }]
  const res = await call('/api/admin/canvas/from-spec', { spec: specOf('duyet-de-cuong'), ghi })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json<CanvasFromSpecResponse>().graph.nodes.filter((x) => x.kind === 'write').map((x) => x.props), ghi)
  for (const bad of ['x', [1], Array(4).fill(ghi[0]), [{ ...ghi[0], op: 'xoa' }], [{ ...ghi[0], key: null }]]) {
    const r = await call('/api/admin/canvas/from-spec', { spec: specOf('duyet-de-cuong'), ghi: bad })
    assert.equal(r.statusCode, 400, JSON.stringify(bad))
    assert.deepEqual(r.json(), { message: 'Khối ghi đề xuất không hợp lệ' })
  }
})

// A plugin block's try: the enabled plugin passes the validator on single and batch try; a disabled one is refused.
const PLUGIN = JSON.parse(readFileSync(new URL('../../plugins/__tests__/fixtures/mst-check.json', import.meta.url), 'utf8'))
function pluginGraph(): CanvasGraph {
  const g = JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8')) as CanvasGraph
  g.process.managers = ['ctsv'];
  (g.nodes.find((n) => n.id === 'approval1') as ApprovalNode).props.groups = ['ctsv'];
  (g.nodes[0] as StartNode).props.fields.push({ id: 'mst', name: 'Mã số thuế', type: 'string', required: true })
  g.nodes.push({ id: 'plugin1', kind: 'plugin', name: 'Kiểm tra mã số thuế', position: { x: 0, y: 200 }, size: { w: 240, h: 96 }, doc: '',
    props: { plugin: 'mst-check', major: 1, config: { allowBranch: 'yes' }, inputs: { taxCode: 'mst' } },
    parts: { gateway: 'plugin1Gw', toFlow: 'plugin1Done', ports: ['valid', 'invalid'] }, timer: null })
  g.edges.find((e) => e.id === 'f5')!.target = 'plugin1'
  g.edges.push({ id: 'fp1', source: 'plugin1', port: 'valid', target: 'approval1', label: '' }, { id: 'fp2', source: 'plugin1', port: 'invalid', target: 'end-rejected', label: '' })
  return g
}
test('try and try-batch accept a plugin block of an enabled plugin and refuse a disabled one', async (t) => {
  const on = await harness(t, { pluginRows: [{ id: PLUGIN.id, manifest: PLUGIN, enabled: true }] })
  const body = { graph: pluginGraph(), values: { mst: '0123456789', title: 'x', soTien: 1 }, looked: { cb: { found: false, columns: {} } }, choices: { approval1: 'duyet' } }
  const one = await on.call('/api/admin/canvas/try', body)
  assert.equal(one.statusCode, 200, one.body)
  assert.doesNotMatch(one.body, /chưa được cài hoặc đang tắt/)
  const batch = await on.call('/api/admin/canvas/try-batch', { graph: body.graph, baseVersion: null, runs: [{ values: body.values, looked: body.looked, choices: body.choices }] })
  assert.equal(batch.statusCode, 200, batch.body)
  assert.doesNotMatch(batch.body, /chưa được cài hoặc đang tắt/)
  const off = await harness(t)
  const refused = await off.call('/api/admin/canvas/try', body)
  assert.equal(refused.statusCode >= 400, true)
}) 

const samplePlugin = () => ({ graph: pluginGraph(), inspect: true, values: { mst: '123456', title: 'Private title', soTien: 1 },
  looked: { cb: { found: false, columns: {} } }, choices: { approval1: 'duyet' } })
const canvasTry = '/api/admin/canvas/try'
const testPlugin = '/api/admin/canvas/test-plugin'
const installed = [{ id: PLUGIN.id, manifest: PLUGIN, enabled: true }]
test('simulation and replay never send a job, load a record or accept caller checkpoints', async (t) => {
  const { call, calls } = await harness(t, { pluginRows: installed })
  const body = samplePlugin()
  const res = await call(canvasTry, body)
  assert.equal(res.statusCode, 200, res.body)
  const trace = res.json<CanvasTryResponse>().trace!
  const index = trace.frames.findIndex(f => f.node === 'plugin1')
  assert.ok(index > 0)
  assert.deepEqual(trace.frames[index].input.map(v => v.value), ['123456'])
  assert.deepEqual(trace.frames[index].output.map(v => v.value), ['0101234567'])
  assert.equal(trace.frames[index].test, undefined)
  const replay = { graph: body.graph, id: trace.id, index, port: 'invalid' }
  const one = await call(canvasTry, { ...replay, mode: 'step' })
  assert.equal(one.statusCode, 200, one.body)
  assert.equal(one.json().trace.paused, true)
  assert.equal(one.json().trace.frames.length, index + 1)
  assert.equal(one.json().path.at(-1).port, 'invalid')
  const rest = await call(canvasTry, { ...replay, mode: 'continue', variables: [{ name: 'mst', value: 'fake' }] })
  assert.equal(rest.json().outcome, 'rejected')
  assert.deepEqual(rest.json().trace.frames[index].input, trace.frames[index].input)
  assert.equal((await call(canvasTry, { ...replay, index: 400, mode: 'step' })).statusCode, 400)
  assert.equal((await call(canvasTry, { ...replay, port: 'fake', mode: 'step' })).statusCode, 400)
  assert.equal((await call(canvasTry, { ...body, useOwnRecord: true })).statusCode, 400)
  assert.equal((await call(canvasTry, { ...body, readKeys: { cb: 'x' } })).statusCode, 400)
  assert.equal((await call(testPlugin, { ...replay, confirm: true, url: 'https://example.invalid' })).statusCode, 403)
  body.graph.nodes[0].name = 'Đổi tên'
  assert.equal((await call(canvasTry, { ...replay, mode: 'step' })).statusCode, 409)
  assert.deepEqual(reads(calls), [])
  assert.deepEqual(calls.filter(c => c.path.startsWith('/workflow/runtime/') || c.path.includes('external-worker') || c.path.includes('plugin_run')), [])
})

test('integration test sends once to the pinned test receiver with fresh authorization, even across replay', async t => {
  const requests: { auth?: string; body: string }[] = []
  const server = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    requests.push({ auth: req.headers.authorization, body })
    res.writeHead(requests.length === 1 ? 200 : 503).end('private-receiver-details')
  })
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => { server.close() })
  const address = server.address()
  assert.ok(address && typeof address === 'object')
  const testReceiver = JSON.stringify({ url: 'http://127.0.0.1:' + address.port + '/sink', label: 'Test only',
    token: 'receiver-secret', role: 'tester', plugin: PLUGIN.id, version: PLUGIN.version })
  const user = { ...ADMIN, id: 'a', roles: [...ADMIN.roles, 'tester'] }
  const { call, lines } = await harness(t, { user, pluginRows: installed, testReceiver })
  const body = samplePlugin()
  const res = await call(canvasTry, body)
  const trace = res.json<CanvasTryResponse>().trace!
  const index = trace.frames.findIndex(f => f.node === 'plugin1')
  assert.equal(trace.frames[index].test?.label, 'Test only')
  assert.doesNotMatch(res.body, /receiver-secret|127.0.0.1/)
  const target = { graph: body.graph, id: trace.id, index, confirm: true }
  const retry = await call(canvasTry, { ...target, mode: 'continue' })
  assert.equal((await call(testPlugin, { ...target, confirm: false })).statusCode, 403)
  user.id = 'b'
  assert.equal((await call(testPlugin, target)).statusCode, 409)
  user.id = 'a'
  user.roles.pop()
  assert.equal((await call(testPlugin, target)).statusCode, 403)
  user.roles.push('tester')
  assert.equal(requests.length, 0)
  const results = await Promise.all([call(testPlugin, target), call(testPlugin, { ...target, id: retry.json().trace.id })])
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 409])
  assert.equal(requests.length, 1)
  assert.equal(requests[0].auth, 'Bearer receiver-secret')
  assert.deepEqual(JSON.parse(requests[0].body).inputs, { taxCode: '123456' })
  assert.doesNotMatch(requests[0].body, /Private title|allowBranch|receiver-secret/)
  const fresh = { ...target, id: (await call(canvasTry, body)).json().trace.id }
  const uncertain = await call(testPlugin, fresh)
  assert.equal(uncertain.statusCode, 502)
  assert.doesNotMatch(uncertain.body, /private-receiver-details/)
  assert.equal((await call(testPlugin, fresh)).statusCode, 409)
  assert.equal(requests.length, 2)
  assert.doesNotMatch(JSON.stringify(lines.filter(l => l.msg === 'canvas integration test')), /123456|receiver-secret/)
})

test('replaying a later visit never executes the rule tables in its prefix again', async t => {
  const { call, calls } = await harness(t)
  const body = TRY({ inspect: true })
  const result = await call(canvasTry, body)
  const trace = result.json<CanvasTryResponse>().trace!
  const index = trace.frames.length - 1
  assert.ok(calls.some(c => c.path.includes('dmn-rule/execute')))
  calls.length = 0
  const again = await call(canvasTry, { graph: body.graph, id: trace.id, index, mode: 'continue' })
  assert.equal(again.statusCode, 200, again.body)
  assert.deepEqual(again.json().path, result.json().path)
  assert.ok(!calls.some(c => c.path.includes('dmn-rule/execute')))
})
