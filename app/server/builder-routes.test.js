// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from './index.js'
import { HttpError } from './forms.js'
import { build } from './builder.js'
import { normalizeSpec } from './spec-normalize.js'
import { SOURCES } from './test-sources.js'

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const company = () => load('../examples/specs/company.json')
const syllabus = () => load('../processes/specs/duyet-de-cuong.json')
const ADMIN = { username: 'quan.tri', name: 'Q', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'user' }
const xmlOf = (spec) => build(normalizeSpec(spec), SOURCES).bpmn

// A small Flowable and PostgREST: `deployed` maps a key to { version, xml }.
async function harness(t, { user = ADMIN, deployed = {}, rows = {} } = {}) {
  const calls = []
  const gw = async (_token, path, opts = {}) => {
    calls.push({ path, method: opts.method ?? 'GET', body: opts.body })
    const q = new URLSearchParams(path.split('?')[1] ?? '')
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '', ten_mau: 'x' }]
    if (path.startsWith('/workflow/repository/process-definitions?')) {
      const d = deployed[q.get('key')]
      return d ? { total: 1, data: [{ id: `${q.get('key')}:${d.version}:1`, key: q.get('key'), version: d.version }] } : { total: 0, data: [] }
    }
    if (opts.raw) return deployed[decodeURIComponent(path.split('/')[4]).split(':')[0]].xml
    if (path.startsWith('/workflow/runtime/process-instances?')) return { total: 2, data: [] }
    if (path.startsWith('/workflow-dmn/dmn-repository/decisions?')) return { total: 0, data: [] }
    if (path === '/workflow-dmn/dmn-repository/deployments') return { id: `dmn${calls.length}` }
    if (path.startsWith('/workflow-dmn/dmn-repository/deployments/')) return null
    if (path.startsWith('/workflow/repository/deployments?deploymentName=')) {
      const key = decodeURIComponent(q.get('deploymentName')).split('@')[0]
      deployed[key] = { version: (deployed[key]?.version ?? 0) + 1, xml: deployed[key]?.xml ?? '' }
      return { id: 'dep1' }
    }
    if (path === '/workflow-dmn/dmn-rule/execute') return { resultVariables: opts.body.decisionKey.endsWith('_capDuyet') ? [[{ name: 'capDuyet', value: 'truong-phong' }, { name: 'lyDoChuyenCap', value: '' }]] : [] }
    for (const [view, row] of Object.entries(rows)) if (path.startsWith(`/data/${view}?`)) return row ? [row] : []
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, bffToken: async () => 'service', verifyUser: async () => user })
  t.after(() => app.close())
  const call = (url, payload, method = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload }) })
  return { call, calls, deployed }
}

test('every builder route needs the administrator role', async (t) => {
  const { call } = await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } })
  for (const [url, method] of [['/api/admin/builder/catalog', 'GET'], ['/api/admin/builder/spec/x', 'GET'], ['/api/admin/builder/preview', 'POST']]) {
    assert.equal((await call(url, method === 'POST' ? {} : undefined, method)).statusCode, 403, url)
  }
})

test('catalog: sources with flags, roles without markers, templates', async (t) => {
  const { call } = await harness(t)
  const res = await call('/api/admin/builder/catalog', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.roles, [{ ma: 'ban-giam-doc', ten: 'Ban Giám đốc', phong_ban: '' }])
  const can = body.sources.find((s) => s.view === 'can_bo')
  assert.equal(can.ca_nhan, true)
  assert.deepEqual(can.cot_nhom_duyet, ['nhom_truong_don_vi'])
  assert.equal(body.sources.find((s) => s.view === 'hoc_phan').ca_nhan, false)
  assert.ok(body.templates.every((x) => typeof x.code === 'string' && typeof x.label === 'string'))
})

test('spec: the latest version with its graph; a process you do not manage is refused; a file with no spec is view-only', async (t) => {
  const { call } = await harness(t, { deployed: { 'de-nghi-cong-ty': { version: 3, xml: xmlOf(company()) }, 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) },
    tai: { version: 1, xml: xmlOf(company()).replace(/<extensionElements><dxos:spec>[\s\S]*?<\/dxos:spec><\/extensionElements>/, '') } } })
  const res = await call('/api/admin/builder/spec/de-nghi-cong-ty', undefined, 'GET')
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.spec, normalizeSpec(company()))
  assert.equal(body.viewOnlyReason, null)
  assert.equal(body.version, 3)
  assert.equal(body.running, 2)
  assert.equal(body.graph.start, 'start')
  assert.ok(body.graph.nodes.some((n) => n.id === 'buoc1Review' && n.review) && body.graph.edges.some((e) => e.from === 'start'))
  assert.equal((await call('/api/admin/builder/spec/duyet-de-cuong', undefined, 'GET')).statusCode, 403)
  assert.equal((await call('/api/admin/builder/spec/khong-co', undefined, 'GET')).statusCode, 404)
  const plain = (await call('/api/admin/builder/spec/tai', undefined, 'GET')).json()
  assert.equal(plain.spec, null)
  assert.match(plain.viewOnlyReason, /không có bản thiết kế/)
  assert.equal(plain.graph.start, 'start')
})

test('preview: normalized spec, no graph while an error remains, no write, keyStatus new, yours or other', async (t) => {
  const { call, calls } = await harness(t, { deployed: { 'de-nghi-trong-cong-ty': { version: 1, xml: xmlOf({ ...company(), key: 'de-nghi-trong-cong-ty' }) }, 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) } } })
  const { key, ...rest } = company()
  const free = (await call('/api/admin/builder/preview', { spec: { ...rest, name: 'Tên chưa dùng' } })).json()
  assert.deepEqual(free.errors, [])
  assert.equal(free.keyStatus, 'new')
  assert.equal(free.spec.key, 'ten-chua-dung')
  assert.ok(free.graph.nodes.length > 5)
  const bad = (await call('/api/admin/builder/preview', { spec: { ...rest, name: '' } })).json()
  assert.ok(bad.errors.some((e) => e.step === 1 && e.field === 'name'))
  assert.equal(bad.graph, null)
  // Two names that differ only in their marks are one key.
  assert.equal((await call('/api/admin/builder/preview', { spec: { ...rest, name: 'Đê nghị trông công tý' } })).json().keyStatus, 'yours')
  assert.equal((await call('/api/admin/builder/preview', { spec: syllabus() })).json().keyStatus, 'other')
  assert.equal(calls.some((c) => c.method !== 'GET'), false)
  assert.ok((await call('/api/admin/builder/preview', {})).json().errors.length > 0, 'an empty form answers errors, not a failure')
  const foreign = (await call('/api/admin/builder/preview', { spec: { ...rest, name: 'Khác nữa', managers: ['phong-khac'] } })).json()
  assert.deepEqual(foreign.errors.map((e) => [e.step, e.field]), [[1, 'managers']], 'a new key needs one of your groups')
})
