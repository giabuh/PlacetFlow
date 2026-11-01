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
async function harness(t, { user = ADMIN, deployed = {}, rows = {}, logger = false } = {}) {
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
  const app = await buildApp({ logger, gw, bffToken: async () => 'service', verifyUser: async () => user })
  t.after(() => app.close())
  const call = (url, payload, method = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload }) })
  return { call, calls, deployed }
}

test('every builder route needs the administrator role', async (t) => {
  const { call } = await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } })
  for (const [url, method] of [['/api/admin/builder/catalog', 'GET'], ['/api/admin/builder/spec/x', 'GET'], ['/api/admin/builder/preview', 'POST'], ['/api/admin/builder/try', 'POST']]) {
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

const tryBody = (over = {}) => ({ spec: company(), values: { title: 'x', muc1: 5 }, looked: { cb_found: true, cb_nhom_truong_don_vi: 'tp' }, ...over })

test('try: typed values, no read of any row, reasons and steps answered, drafts deleted', async (t) => {
  const { call, calls } = await harness(t)
  const res = await call('/api/admin/builder/try', tryBody())
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.deepEqual(body.steps.map((s) => s.id), ['buoc1Review', 'issue'])
  assert.equal(body.steps[0].group, 'tp')
  assert.deepEqual(body.reasons, [])
  assert.ok(body.defaults.includes('cb_ho_ten'))
  assert.equal(calls.some((c) => c.path.startsWith('/data/can_bo')), false)
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, 1)
  assert.equal(calls.some((c) => c.path.startsWith('/workflow/repository/deployments')), false, 'never a process deployment')
  const missing = await call('/api/admin/builder/try', tryBody({ values: { title: 'x' } }))
  assert.equal(missing.statusCode, 400)
  assert.deepEqual(missing.json().errors.map((e) => e.field), ['values.muc1'])
})

test('try: a personal source is never read by a typed key, and useOwnRecord reads only the caller', async (t) => {
  const { call, calls } = await harness(t, { rows: { can_bo: { ma_cb: 'quan.tri', ho_ten: 'Q', nhom_truong_don_vi: 'tp-x' } } })
  const typed = await call('/api/admin/builder/try', tryBody({ readKeys: { cb: 'nguoi.khac' } }))
  assert.equal(typed.statusCode, 400, typed.body)
  assert.equal(calls.some((c) => c.path.startsWith('/data/can_bo')), false)
  const own = await call('/api/admin/builder/try', tryBody({ useOwnRecord: true, values: { title: 'x', muc1: 5, initiator: 'nguoi.khac' }, looked: {} }))
  assert.equal(own.statusCode, 200, own.body)
  const read = calls.filter((c) => c.path.startsWith('/data/can_bo'))
  assert.deepEqual(read.map((c) => c.path), ['/data/can_bo?ma_cb=eq.quan.tri&limit=2'])
  assert.equal(own.json().steps[0].group, 'tp-x')
})

test('try: a non-personal source may be read by a typed key, encoded, and a key that cannot match is not found without a query', async (t) => {
  const spec = { ...company(), fields: [{ id: 'title', name: 'T', type: 'string', required: true }, { id: 'maHp', name: 'Mã', type: 'string', required: true }], lookups: [{ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'maHp', missingOk: true }],
    rules: [{ when: [{ var: 'hp_so_clo', op: '==', value: 0 }], reason: 'L' }], approvals: [company().approvals[1]] }
  const { call, calls } = await harness(t, { rows: { hoc_phan: { ma_hp: 'A&B', so_clo: 2 } } })
  const res = await call('/api/admin/builder/try', { spec, values: { title: 'x', maHp: 'A&B' }, looked: {}, readKeys: { hp: 'A&B' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.ok(calls.some((c) => c.path === '/data/hoc_phan?ma_hp=eq.A%26B&limit=2'))
  const huge = await call('/api/admin/builder/try', { spec, values: { title: 'x', maHp: 'y' }, looked: {}, readKeys: { hp: 'y'.repeat(300) } })
  assert.equal(huge.statusCode, 200, huge.body)
  assert.equal(calls.filter((c) => c.path.startsWith('/data/hoc_phan')).length, 1)
})

test('try: no rules and no routing deploy nothing; another group\'s key is refused', async (t) => {
  const { call, calls } = await harness(t, { deployed: { 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) } } })
  const minimal = load('../examples/specs/minimal.json')
  const res = await call('/api/admin/builder/try', { spec: minimal, values: { title: 'x' }, looked: {} })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json().steps.map((s) => s.id), ['buoc1Review', 'issue'])
  assert.equal(calls.some((c) => c.path.includes('dmn-repository')), false)
  assert.equal((await call('/api/admin/builder/try', { spec: syllabus(), values: {}, looked: {} })).statusCode, 403)
})

test('try: the routed level decides the steps, and a spec without routing has none', async (t) => {
  const { call } = await harness(t)
  const looked = { cb_found: true, cb_nhom_truong_don_vi: 'tp', dm_found: true }
  const routed = await call('/api/admin/builder/try', { spec: load('../processes/specs/duyet-to-trinh.json'), values: { title: 'x', hangMuc: 'thiet-bi', soTien: 5 }, looked })
  assert.equal(routed.statusCode, 200, routed.body)
  assert.equal(routed.json().capDuyet, 'truong-phong')
  assert.deepEqual(routed.json().steps.map((s) => s.id), ['tpReview', 'issue'])
  assert.equal((await call('/api/admin/builder/try', tryBody())).json().capDuyet, null)
})

test('try: an invalid spec answers its errors, before any read', async (t) => {
  const { call, calls } = await harness(t)
  const res = await call('/api/admin/builder/try', { ...tryBody(), spec: { ...company(), lookups: [{ name: 'cb', view: 'khong_co', column: 'ma_cb', from: 'initiator' }] }, useOwnRecord: true })
  assert.equal(res.statusCode, 400, res.body)
  assert.ok(res.json().errors.some((e) => e.field === 'lookups.0.view'))
  assert.equal(calls.some((c) => c.path.startsWith('/data/khong_co')), false)
})

test('try: a lookup named like an Object member is not given a key nobody sent', async (t) => {
  const { call, calls } = await harness(t, { rows: { hoc_phan: { ma_hp: 'A' } } })
  const spec = { ...company(), fields: [{ id: 'title', name: 'T', type: 'string', required: true }, { id: 'maHp', name: 'Mã', type: 'string', required: true }], lookups: [{ name: 'constructor', view: 'hoc_phan', column: 'ma_hp', from: 'maHp', missingOk: true }], rules: [], approvals: [company().approvals[1]] }
  const res = await call('/api/admin/builder/try', { spec, values: { title: 'x', maHp: 'A' }, looked: { constructor_found: false }, readKeys: {} })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(calls.some((c) => c.path.startsWith('/data/hoc_phan')), false)
})

test('try: who read which view is logged, also when the answer is a refusal', async (t) => {
  const lines = []
  const { call } = await harness(t, { rows: { hoc_phan: { ma_hp: 'A' } }, logger: { level: 'info', stream: { write: (s) => lines.push(JSON.parse(s)) } } })
  const spec = { ...company(), fields: [{ id: 'title', name: 'T', type: 'string', required: true }, { id: 'maHp', name: 'Mã', type: 'string', required: true }], lookups: [{ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'maHp', missingOk: true }, { name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator', missingOk: true }], rules: [], approvals: [company().approvals[1]] }
  const res = await call('/api/admin/builder/try', { spec, values: { title: 'x', maHp: 'A' }, looked: {}, readKeys: { hp: 'A', cb: 'nguoi.khac' } })
  assert.equal(res.statusCode, 400, res.body)
  const logged = lines.filter((l) => l.msg === 'designer try')
  assert.deepEqual(logged.map((l) => [l.by, l.key, l.views]), [['quan.tri', company().key, ['hoc_phan']]])
})

test('try: ten calls a minute', async (t) => {
  const { call } = await harness(t)
  const codes = []
  for (let i = 0; i < 11; i++) codes.push((await call('/api/admin/builder/try', { spec: load('../examples/specs/minimal.json'), values: { title: 'x' }, looked: {} })).statusCode)
  assert.deepEqual([codes.slice(0, 10).every((c) => c === 200), codes[10]], [true, 429])
})
