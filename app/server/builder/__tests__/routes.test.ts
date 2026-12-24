// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import type { InjectOptions } from 'fastify'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser, GwOptions } from '../../infra/platform.ts'
import { HttpError } from '../../errors.ts'
import { checkUploadedSpec, deployChecked, buildChecked } from '../routes.ts'
import { build, packageFiles } from '../build.ts'
import { parseXml, byTag, NS } from '../../workflow/bpmn.ts'
import { normalizeSpec } from '../spec-normalize.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { PackageFile } from '../types.ts'

type CallEntry = { path: string; method: string; body: unknown }
type DeployedEntry = { version: number; xml: string }

const load = (path: string) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const company = () => load('../../../examples/specs/company.json')
const ADMIN = { username: 'quan.tri', name: 'Q', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'user' }

// A small Flowable and PostgREST: `deployed` maps a key to { version, xml }.
async function harness(t: TestContext, { user = ADMIN, roles = ['ban-giam-doc'], deployed = {}, canvas = {} }: { user?: Partial<AuthUser> | (() => Partial<AuthUser>); roles?: string[]; deployed?: Record<string, DeployedEntry>; canvas?: Partial<AppDeps> } = {}) {
  const calls: CallEntry[] = []
  const gw = async (_token: string, path: string, opts: GwOptions = {}) => {
    calls.push({ path, method: opts.method ?? 'GET', body: opts.body })
    const q = new URLSearchParams(path.split('?')[1] ?? '')
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return roles.map((ma) => ({ ma, ten: ma === 'ban-giam-doc' ? 'Ban Giám đốc' : ma, phong_ban: '', ten_mau: 'x' }))
    if (path.startsWith('/workflow/repository/process-definitions?')) {
      const d = deployed[q.get('key')!]
      return d ? { total: 1, data: [{ id: `${q.get('key')}:${d.version}:1`, key: q.get('key'), version: d.version }] } : { total: 0, data: [] }
    }
    if (opts.raw) return deployed[decodeURIComponent(path.split('/')[4]).split(':')[0]].xml
    if (path.startsWith('/workflow/runtime/process-instances?')) return { total: 2, data: [] }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: 0, data: [] }
    if (path === '/workflow-dmn/dmn-repository/deployments') return { id: `dmn${calls.length}` }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/')) return null
    if (path.startsWith('/workflow/repository/deployments?deploymentName=')) {
      const key = decodeURIComponent(q.get('deploymentName')!).split('@')[0]
      deployed[key] = { version: (deployed[key]?.version ?? 0) + 1, xml: deployed[key]?.xml ?? '' }
      return { id: 'dep1' }
    }
    if (path === '/workflow-dmn/dmn-rule/execute') return { resultVariables: (opts.body as { decisionKey: string }).decisionKey.endsWith('_capDuyet') ? [[{ name: 'capDuyet', value: 'truong-phong' }, { name: 'lyDoChuyenCap', value: '' }]] : [] }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, ...canvas, gw, bffToken: async () => 'service', verifyUser: async () => (typeof user === 'function' ? user() : user) } as unknown as AppDeps)
  t.after(() => app.close())
  const call = (url: string, payload?: InjectOptions['payload'], method: InjectOptions['method'] = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload }) })
  return { call, calls, deployed }
}

test('every builder route needs the administrator role', async (t) => {
  const { call } = await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } })
  assert.equal((await call('/api/admin/builder/catalog', undefined, 'GET')).statusCode, 403)
})

test('the removed builder routes answer 404, the catalog and suggest stay', async (t) => {
  const { call } = await harness(t)
  for (const route of ['spec', 'preview', 'deploy', 'try']) {
    const res = await call(`/api/admin/builder/${route}`, {})
    assert.equal(res.statusCode, 404, route)
  }
  assert.equal((await call('/api/admin/builder/catalog', undefined, 'GET')).statusCode, 200)
})

test('catalog: sources with flags, roles without markers, templates', async (t) => {
  const { call } = await harness(t)
  const res = await call('/api/admin/builder/catalog', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.roles, [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '' }])
  const can = body.sources.find((s: { view: string }) => s.view === 'can_bo')
  assert.equal(can.ca_nhan, true)
  assert.deepEqual(can.cot_nhom_duyet, ['nhom_truong_don_vi'])
  assert.equal(body.sources.find((s: { view: string }) => s.view === 'hoc_phan').ca_nhan, false)
  assert.ok(body.templates.every((x: Record<string, unknown>) => typeof x.code === 'string' && typeof x.label === 'string' && typeof x.title === 'string'))
})


const filesOf = (spec: Record<string, unknown>) => packageFiles(spec.key as string, build(normalizeSpec(spec), SOURCES))
const specText = (files: PackageFile[]) => byTag(parseXml(files[0].xml), NS.spec, 'spec')[0]?.textContent

test('upload check: a file the builder would write keeps its spec, in any order of the DMN files', () => {
  const files = filesOf(load('../../../processes/specs/duyet-to-trinh.json'))
  const out = checkUploadedSpec([files[0], files[2], files[1]], SOURCES)
  assert.equal(out.specStripped, null)
  assert.equal(out.files[0].xml, files[0].xml)
})

for (const [name, change, reason] of [
  ['a changed BPMN', (f) => { f[0].xml = f[0].xml.replace('Ban Giám đốc duyệt" flowable', 'Ban Giám đốc xem" flowable') }, /Tệp BPMN khác/],
  // Review Focus 5: saved on Windows, or opened and saved by a modeler.
  ['line ends rewritten by an editor', (f) => { f[0].xml = f[0].xml.replace(/\n/g, '\r\n') }, /Tệp BPMN khác/],
  ['a changed DMN', (f) => { f[1].xml = f[1].xml.replace('Số tiền phải lớn hơn 0', 'Khác') }, /Tệp DMN khác/],
  ['an extra DMN', (f) => { f.push({ name: 'x.dmn', xml: f[1].xml }) }, /Tệp DMN khác/],
  ['a missing DMN', (f) => { f.pop() }, /Tệp DMN khác/],
  ['a spec that is not JSON', (f) => { f[0].xml = f[0].xml.replace(/<placetflow:spec>[\s\S]*<\/placetflow:spec>/, '<placetflow:spec>{</placetflow:spec>') }, /không đọc được/],
  ['a spec the schema refuses', (f) => { f[0].xml = f[0].xml.replace(/<placetflow:spec>[\s\S]*<\/placetflow:spec>/, '<placetflow:spec>{"specVersion":1}</placetflow:spec>') }, /không hợp lệ/],
  ['a spec of another version', (f) => { f[0].xml = f[0].xml.replace(/<placetflow:spec>[\s\S]*<\/placetflow:spec>/, '<placetflow:spec>{"specVersion":9}</placetflow:spec>') }, /không hợp lệ/],
] as Array<[string, (f: PackageFile[]) => void, RegExp]>) {
  test(`upload check: ${name} deploys without the spec and says why`, () => {
    const files = filesOf(company())
    change(files)
    const out = checkUploadedSpec(files, SOURCES)
    assert.match(out.specStripped!, reason)
    assert.equal(specText(out.files), undefined)
    assert.equal(byTag(parseXml(out.files[0].xml), NS.bpmn, 'process')[0].getAttribute('id'), 'de-nghi-cong-ty', 'the process itself is still there')
  })
}

// Removing a misplaced spec, and the parent it empties, would deploy a process that differs from the file.
test('upload check: a spec outside the process extensions is left for the validator to refuse, and nothing around it is removed', () => {
  const files = filesOf(company())
  const spec = /<placetflow:spec>[\s\S]*<\/placetflow:spec>/.exec(files[0].xml)![0]
  files[0].xml = files[0].xml.replace(`<extensionElements>${spec}</extensionElements>`, '').replace(/<sequenceFlow ([^>]*)\/>/, (_, attrs) => `<sequenceFlow ${attrs}>${spec}</sequenceFlow>`)
  const out = checkUploadedSpec(files, SOURCES)
  assert.equal(out.specStripped, null)
  assert.equal(out.files[0].xml, files[0].xml)
  assert.throws(() => validatePackage({ bpmn: out.files[0].xml, dmns: [out.files[1].xml] }, SOURCES), /Phần tử không được phép: <spec>/)
})

test('upload check: a spec as the root of the file is the validator\'s, not a failure', () => {
  const xml = '<placetflow:spec xmlns:placetflow="https://placetflow.local/spec">{</placetflow:spec>'
  assert.deepEqual(checkUploadedSpec([{ name: 'x.bpmn20.xml', xml }], SOURCES), { files: [{ name: 'x.bpmn20.xml', xml }], specStripped: null })
})

test('upload route: a mismatched spec deploys without it and answers specStripped; a clean file answers null', async (t) => {
  const payload = (list: PackageFile[]) => ({ files: list.map((f) => ({ name: f.name, content: f.xml })) })
  const files = filesOf(company())
  const first = await harness(t)
  const clean = await first.call('/api/admin/processes', payload(files))
  assert.equal(clean.statusCode, 200, clean.body)
  assert.equal(clean.json().specStripped, null)
  files[0].xml = files[0].xml.replace('Ban Giám đốc duyệt" flowable', 'Ban Giám đốc xem" flowable')
  const second = await harness(t)
  const res = await second.call('/api/admin/processes', payload(files))
  assert.equal(res.statusCode, 200, res.body)
  assert.match(res.json().specStripped, /Tệp BPMN khác/)
  assert.ok(second.calls.some((c) => c.path.startsWith('/workflow/repository/deployments?deploymentName=')))
})

const deploysOf = (calls: CallEntry[]) => calls.filter((c) => c.method === 'POST' && c.path.includes('/deployments'))
const OTHER_ADMIN = { username: 'pk', name: 'P', roles: ['quan-tri-quy-trinh', 'phong-khac'], token: 'user' }
const payloadOf = (list: PackageFile[]) => ({ files: list.map((f) => ({ name: f.name, content: f.xml })) })
// The generated spec moved after the real quanLyNhom, with `inner` as its content: the data objects are read last wins.
const managersFaked = (inner: string) => {
  const files = filesOf(company())
  const process = files[0].xml.replace(/<extensionElements><placetflow:spec>[\s\S]*?<\/placetflow:spec><\/extensionElements>/, '')
  files[0].xml = process.replace(/(<dataObject id="quanLyNhom"[\s\S]*?<\/dataObject>)/, (real) => `${real}<extensionElements><placetflow:spec>${inner}</placetflow:spec></extensionElements>`)
  return files
}

test('upload route: a data object hidden in a spec does not give a new key to a group the uploader is not in', async (t) => {
  const fake = '<dataObject id="quanLyNhom" name="quanLyNhom" itemSubjectRef="xsd:string"><extensionElements><flowable:value>phong-khac</flowable:value></extensionElements></dataObject>'
  const { call, calls, deployed } = await harness(t, { user: OTHER_ADMIN })
  const res = await call('/api/admin/processes', payloadOf(managersFaked(`${fake}{`)))
  assert.equal(res.statusCode, 400, res.body)
  assert.match(res.json().message, /không nhận phần tử con/)
  assert.deepEqual(deploysOf(calls), [])
  assert.deepEqual(deployed, {})
  const plain = await call('/api/admin/processes', payloadOf(managersFaked('{')))
  assert.equal(plain.statusCode, 403, plain.body)
  assert.deepEqual(deploysOf(calls), [])
})

for (const [name, open, inner, why] of [
  ['an attribute', '<placetflow:spec evil="1">', '{', /không nhận thuộc tính/],
  ['a child element', '<placetflow:spec>', '<a/>{', /không nhận phần tử con/],
] as Array<[string, string, string, RegExp]>) {
  test(`upload check: a spec with ${name} is left for the validator to refuse`, () => {
    const files = filesOf(company())
    files[0].xml = files[0].xml.replace(/<placetflow:spec>[\s\S]*<\/placetflow:spec>/, () => `${open}${inner}</placetflow:spec>`)
    const out = checkUploadedSpec(files, SOURCES)
    assert.equal(out.specStripped, null)
    assert.equal(out.files[0].xml, files[0].xml)
    assert.throws(() => validatePackage({ bpmn: out.files[0].xml, dmns: [out.files[1].xml] }, SOURCES), why)
  })
}

test('upload check: a namespace declared on the spec element is not an attribute to refuse', () => {
  const files = filesOf(company())
  files[0].xml = files[0].xml.replace(/<placetflow:spec>[\s\S]*<\/placetflow:spec>/, '<placetflow:spec xmlns:placetflow="https://placetflow.local/spec">{</placetflow:spec>')
  assert.match(checkUploadedSpec(files, SOURCES).specStripped!, /không đọc được/)
})

const PREVIEW = '/api/admin/processes/preview'
const generic = () => [
  { name: 'de-nghi-chung.bpmn20.xml', content: readFileSync(new URL('../../../examples/de-nghi-chung/de-nghi-chung.bpmn20.xml', import.meta.url), 'utf8') },
  { name: 'de-nghi-chung.dieu-kien.dmn', content: readFileSync(new URL('../../../examples/de-nghi-chung/de-nghi-chung.dieu-kien.dmn', import.meta.url), 'utf8') }]
const writes = (calls: CallEntry[]) => calls.filter((c) => c.method !== 'GET')

test('upload preview: six steps, new or replacing, and nothing written', async (t) => {
  const { call, calls } = await harness(t)
  const res = await call(PREVIEW, { files: generic() })
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.ok, true); assert.equal(body.key, 'de-nghi-chung'); assert.equal(body.replaces, null)
  assert.equal(body.specStripped, null)
  assert.deepEqual(Object.keys(body.steps).sort(), ['ai', 'approvals', 'document', 'fields', 'info', 'lookups', 'rules', 'timers'])
  assert.ok(body.graph.nodes.length > 0)
  const again = await (await harness(t, { deployed: { 'de-nghi-chung': { version: 3, xml: generic()[0].content } } })).call(PREVIEW, { files: generic() })
  assert.deepEqual(again.json().replaces, { version: 3, running: 2 })
  assert.deepEqual(writes(calls), [])
})

test('upload preview: a refused package lists its problems', async (t) => {
  const { call, calls } = await harness(t)
  const [bpmn, dmn] = generic()
  const script = { ...bpmn, content: bpmn.content.replace('</process>', '<scriptTask id="s1"/></process>') }
  const bad = (await call(PREVIEW, { files: [script, dmn] })).json()
  assert.equal(bad.ok, false); assert.ok(bad.problems.some((p: string) => p.includes('<scriptTask id="s1">')), bad.problems.join('\n')); assert.ok(bad.graph)
  const garbled = (await call(PREVIEW, { files: [{ ...bpmn, content: 'not xml' }, dmn] })).json()
  assert.equal(garbled.ok, false); assert.equal(garbled.graph, null)
  assert.deepEqual(writes(calls), [])
})

test('upload preview: same refusals as the upload route', async (t) => {
  assert.equal((await (await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } })).call(PREVIEW, { files: generic() })).statusCode, 403)
  const other = await (await harness(t, { user: { username: 'qt', roles: ['quan-tri-quy-trinh'], token: 'u' } })).call(PREVIEW, { files: generic() })
  assert.equal(other.statusCode, 403); assert.match(other.json().message, /chỉ được giao cho nhóm bạn thuộc về/)
  // Ownership is checked before validation: a non-owner must not learn why a package is invalid.
  const [bpmn, dmn] = generic()
  const script = { ...bpmn, content: bpmn.content.replace('</process>', '<scriptTask id="s1"/></process>') }
  assert.equal((await (await harness(t, { user: { username: 'qt', roles: ['quan-tri-quy-trinh'], token: 'u' } })).call(PREVIEW, { files: [script, dmn] })).statusCode, 403)
  const { call } = await harness(t)
  assert.equal((await call(PREVIEW, { files: [{ name: '../evil.sh', content: 'x' }] })).statusCode, 400)
})

test('deployChecked: ownership first, then the base version, then the deploy', async () => {
  const calls: string[] = []
  const gw = async (_svc: string, path: string, opts: GwOptions = {}) => {
    calls.push(`${opts.method ?? 'GET'} ${path}`)
    if (path.startsWith('/workflow/repository/process-definitions?key=')) return { data: [{ id: 'k:3:1', key: 'k', version: 3 }] }
    return { id: 'dep1' }
  }
  const log = { info: (o: Record<string, unknown>, m?: string) => calls.push(`log ${m} ${JSON.stringify(o)}`), warn: () => {} }
  const files = [{ name: 'k.bpmn20.xml', xml: '<x/>' }]
  const user = { username: 'qt1', roles: ['quan-tri-quy-trinh'] }
  const current = { id: 'k:2:1', key: 'k', version: 2 }
  const base = { gw, svc: 's', user, key: 'k', files, sources: {}, current, log }

  await assert.rejects(deployChecked({ ...base, baseVersion: 2, ownershipRefusal: async () => 'Quy trình k do nhóm x quản lý' }), (e: { status?: number }) => e.status === 403)
  assert.deepEqual(calls, [])

  assert.deepEqual(await deployChecked({ ...base, baseVersion: 1, ownershipRefusal: async () => null }),
    { conflict: { message: 'Quy trình đã có phiên bản 2 mới hơn bản bạn đang sửa', version: 2 } })
  assert.deepEqual(await deployChecked({ ...base, baseVersion: 9, ownershipRefusal: async () => null }),
    { conflict: { message: 'Không có phiên bản 9 của quy trình này; phiên bản mới nhất là 2', version: 2 } })
  assert.deepEqual(await deployChecked({ ...base, current: null, baseVersion: 2, ownershipRefusal: async () => null }),
    { conflict: { message: 'Quy trình đã bị xóa khỏi hệ thống', version: null } })
  assert.deepEqual(calls, [])
})

test('deployChecked: a matching base version deploys and logs the origin', async () => {
  const calls: string[] = []
  const gw = async (_svc: string, path: string, opts: GwOptions = {}) => {
    calls.push(`${opts.method ?? 'GET'} ${path.split('?')[0]}`)
    if (path.startsWith('/workflow/repository/process-definitions?key=')) return { data: [{ id: 'k:3:1', key: 'de-nghi-cong-ty', version: 3 }] }
    return { id: 'dep1' }
  }
  const lines: Array<Record<string, unknown>> = []
  const log = { info: (o: Record<string, unknown>, m?: string) => lines.push({ ...o, msg: m }), warn: () => {} }
  const user = { username: 'qt1', roles: ['quan-tri-quy-trinh'] }
  const out = await deployChecked({ gw, svc: 's', user, key: 'de-nghi-cong-ty', files: packageFiles('de-nghi-cong-ty', build(normalizeSpec(company()), SOURCES)), sources: SOURCES, current: { version: 2 }, baseVersion: 2, ownershipRefusal: async () => null, log })
  assert.deepEqual(out, { key: 'de-nghi-cong-ty', version: 3 })
  assert.ok(calls.includes('POST /workflow/repository/deployments'))
  assert.deepEqual(lines, [{ key: 'de-nghi-cong-ty', by: 'qt1', version: 3, from: 'designer', msg: 'process deployed' }])
})

test('the helpers the canvas routes reuse are exported', async () => {
  const m = await import('../routes.ts')
  for (const k of ['BODY_LIMIT', 'TRY_LIMIT', 'HAS_ERRORS', 'BUILDER_BUG', 'requireAdmin', 'keyStatus'] as const) assert.ok(m[k] !== undefined, k)
  assert.equal(m.BODY_LIMIT, 524288)
  assert.equal(m.TRY_LIMIT.max, 10)
  assert.throws(() => m.requireAdmin({ roles: ['nhan-vien'] }), (e) => e instanceof HttpError && e.status === 403)
})

test('keyStatus: new, yours, other', async () => {
  const { keyStatus } = await import('../routes.ts')
  const gw = async (svc: string, path: string) => ({ data: path.includes('key=mine') || path.includes('key=theirs') ? [{ id: 'd1' }] : [] })
  const deps = { gw, definitionXml: async () => '' }
  const run = (key: string, managers: string[] | null) => keyStatus({ ...deps, managersOf: () => managers! }, 's', ['quan-tri-quy-trinh', 'phong-a'], key)
  assert.equal((await run('none', null)).status, 'new')
  assert.equal((await run('mine', ['phong-a'])).status, 'yours')
  assert.equal((await run('theirs', ['phong-b'])).status, 'other')
})

const bundled = () => ['xac-nhan-sinh-vien.bpmn20.xml', 'xac-nhan-sinh-vien.dieu-kien.dmn']
  .map((name) => ({ name, content: readFileSync(new URL(`../../../processes/${name}`, import.meta.url), 'utf8') }))
const WARNINGS = [
  'Khi không tìm thấy dữ liệu "Giấy xác nhận còn hiệu lực trong học kỳ", hồ sơ vẫn đi tiếp qua bước "Kiểm tra lại điều kiện" mà không ai được báo: hãy thêm một quy tắc cho trường hợp này',
  'Khi không tìm thấy dữ liệu "Giấy xác nhận còn hiệu lực trong học kỳ", hồ sơ vẫn đi tiếp qua bước "Kiểm tra điều kiện" mà không ai được báo: hãy thêm một quy tắc cho trường hợp này',
]
const CTSV = { ...ADMIN, roles: [...ADMIN.roles, 'ctsv'] }

test('upload preview: says whether the canvas opens the package, with its warnings', async (t) => {
  const { call } = await harness(t, { user: CTSV, roles: ['ban-giam-doc', 'ctsv', 'sinh-vien'] })
  const body = (await call(PREVIEW, { files: bundled() })).json()
  assert.equal(body.ok, true, JSON.stringify(body)); assert.equal(body.opensInCanvas, true)
  assert.deepEqual(body.warnings, WARNINGS)
})

test('upload preview: a package the canvas reads view-only says so and lists no warnings', async (t) => {
  const [bpmn, dmn] = bundled()
  // A requester step that also names a group: valid for the platform, not a block the canvas has.
  const viewOnly = { ...bpmn, content: bpmn.content.replace('flowable:assignee="${initiator}"', 'flowable:assignee="${initiator}" flowable:candidateGroups="ctsv"') }
  const { call } = await harness(t, { user: CTSV, roles: ['ban-giam-doc', 'ctsv', 'sinh-vien'] })
  const body = (await call(PREVIEW, { files: [viewOnly, dmn] })).json()
  assert.equal(body.ok, true, JSON.stringify(body)); assert.equal(body.opensInCanvas, false); assert.deepEqual(body.warnings, [])
})

test('upload preview: an end the platform cannot read as approved or rejected is a warning, never a refusal', async (t) => {
  const [bpmn, dmn] = bundled(), odd = { ...bpmn, content: bpmn.content.replaceAll('"end-rejected"', '"khong-cap"') }
  const { call } = await harness(t, { user: CTSV, roles: ['ban-giam-doc', 'ctsv', 'sinh-vien'] })
  const res = await call(PREVIEW, { files: [odd, dmn] })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().ok, true)
  assert.equal(res.json().warnings.filter((m: string) => m.includes('“Đã hủy”')).length, 1)
})

test('upload preview: a canvas read or check that throws still answers, as not opening in the canvas', async (t) => {
  const boom = () => { throw new Error('boom') }
  for (const canvas of [{ canvasRead: boom }, { canvasCheck: boom }]) {
    const { call } = await harness(t, { user: CTSV, roles: ['ban-giam-doc', 'ctsv', 'sinh-vien'], canvas })
    const res = await call(PREVIEW, { files: bundled() })
    assert.equal(res.statusCode, 200, res.body)
    const body = res.json()
    assert.equal(body.ok, true); assert.equal(body.opensInCanvas, false); assert.deepEqual(body.warnings, [])
  }
})

test('deployChecked: a version read that fails after the deploy still answers success, with no version', async () => {
  const gw = async (_svc: string, path: string) => {
    if (path.startsWith('/workflow/repository/process-definitions?key=')) throw new Error('gateway down')
    return { id: 'dep1' }
  }
  const warns: Array<{ key: unknown; msg?: string }> = []
  const log = { info: () => {}, warn: (o: Record<string, unknown>, m?: string) => warns.push({ key: o.key, msg: m }) }
  const user = { username: 'qt1', roles: ['quan-tri-quy-trinh'] }
  const out = await deployChecked({ gw, svc: 's', user, key: 'de-nghi-cong-ty', files: packageFiles('de-nghi-cong-ty', build(normalizeSpec(company()), SOURCES)), sources: SOURCES, current: { version: 2 }, baseVersion: 2, ownershipRefusal: async () => null, log })
  assert.deepEqual(out, { key: 'de-nghi-cong-ty', version: null })
  assert.deepEqual(warns, [{ key: 'de-nghi-cong-ty', msg: 'deployed version unavailable' }])
})

test('buildChecked: a package over the 256 KB file limit is an error to show, not a builder bug', () => {
  const spec = normalizeSpec({ ...company(), description: 'x'.repeat(300 * 1024) })
  const { built, errors } = buildChecked(spec, SOURCES)
  assert.equal(built, null)
  assert.equal(errors[0].field, 'name')
})
