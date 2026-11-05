// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from './index.js'
import { HttpError } from './forms.js'
import { checkUploadedSpec, deployChecked } from './builder-routes.js'
import { build, packageFiles } from './builder.js'
import { parseXml, byTag, NS } from './definition.js'
import { normalizeSpec } from './spec-normalize.js'
import { validateSpec } from './spec.js'
import { validatePackage } from './validate.js'
import { SOURCES } from './test-sources.js'

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
const company = () => load('../examples/specs/company.json')
const syllabus = () => load('../processes/specs/duyet-de-cuong.json')
const ADMIN = { username: 'quan.tri', name: 'Q', roles: ['quan-tri-quy-trinh', 'ban-giam-doc'], token: 'user' }
const xmlOf = (spec) => build(normalizeSpec(spec), SOURCES).bpmn

// A small Flowable and PostgREST: `deployed` maps a key to { version, xml }.
async function harness(t, { user = ADMIN, roles = ['ban-giam-doc'], deployed = {}, rows = {}, logger = false, canvas = {}, fail = () => {}, down = () => false } = {}) {
  const calls = []
  const gw = async (_token, path, opts = {}) => {
    calls.push({ path, method: opts.method ?? 'GET', body: opts.body })
    fail(path, opts)
    if (down(path, calls)) throw new Error('gateway down')
    const q = new URLSearchParams(path.split('?')[1] ?? '')
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return roles.map((ma) => ({ ma, ten: ma === 'ban-giam-doc' ? 'Ban Giám đốc' : ma, phong_ban: '', ten_mau: 'x' }))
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
  const app = await buildApp({ logger, ...canvas, gw, bffToken: async () => 'service', verifyUser: async () => (typeof user === 'function' ? user() : user) })
  t.after(() => app.close())
  const call = (url, payload, method = 'POST') => app.inject({ method, url, headers: { authorization: 'Bearer t' }, ...(payload === undefined ? {} : { payload }) })
  return { call, calls, deployed }
}

test('every builder route needs the administrator role', async (t) => {
  const { call } = await harness(t, { user: { username: 'nv', roles: ['nhan-vien'], token: 'u' } })
  for (const [url, method] of [['/api/admin/builder/catalog', 'GET'], ['/api/admin/builder/spec/x', 'GET'], ['/api/admin/builder/preview', 'POST'], ['/api/admin/builder/try', 'POST'], ['/api/admin/builder/deploy', 'POST']]) {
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

test('try: a body of the wrong shape answers its errors, not a failure', async (t) => {
  const { call } = await harness(t)
  for (const spec of [5, null, [], 'x', undefined]) {
    const res = await call('/api/admin/builder/try', { spec })
    assert.equal(res.statusCode, 400, `${spec}: ${res.body}`)
    assert.ok(res.json().errors.length > 0)
  }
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
  assert.deepEqual(logged.map((l) => [l.by, l.key, l.outcome, l.views]), [['quan.tri', company().key, 'personal-key', ['hoc_phan']]])
  assert.equal(JSON.stringify(logged).includes('nguoi.khac'), false, 'never the key that was typed')
})

test('try: ten calls a minute', async (t) => {
  const { call } = await harness(t)
  const codes = []
  for (let i = 0; i < 11; i++) codes.push((await call('/api/admin/builder/try', { spec: load('../examples/specs/minimal.json'), values: { title: 'x' }, looked: {} })).statusCode)
  assert.deepEqual([codes.slice(0, 10).every((c) => c === 200), codes[10]], [true, 429])
})

test('try: the limit is per person, so someone else\'s refused calls on the same address do not lock out an administrator', async (t) => {
  let who = { username: 'nv', roles: ['nhan-vien'], token: 'u' }
  const { call } = await harness(t, { user: () => who })
  const codes = []
  for (let i = 0; i < 11; i++) codes.push((await call('/api/admin/builder/try', {})).statusCode)
  assert.deepEqual([codes.slice(0, 10).every((c) => c === 403), codes[10]], [true, 429])
  who = ADMIN
  assert.equal((await call('/api/admin/builder/try', { spec: load('../examples/specs/minimal.json'), values: { title: 'x' }, looked: {} })).statusCode, 200)
})

test('try: a spec that cannot be built reads nothing', async (t) => {
  const { call, calls } = await harness(t, { rows: { can_bo: { ma_cb: 'quan.tri' } } })
  const spec = company()
  // Inside every limit of the schema, so only the size of the generated file refuses it.
  const values = Array.from({ length: 40 }, (_, i) => ({ id: `gia-tri-${i}`, name: `Giá trị ${i} `.padEnd(80, 'x') }))
  spec.fields.push(...Array.from({ length: 60 }, (_, i) => ({ id: `chonThu${i}`, name: `Chọn ${i}`, type: 'enum', required: false, values })))
  assert.deepEqual(validateSpec(normalizeSpec(spec), { sources: SOURCES }), [])
  const res = await call('/api/admin/builder/try', { spec, values: { title: 'x', muc1: 5 }, looked: {}, useOwnRecord: true })
  assert.equal(res.statusCode, 400, res.body)
  assert.match(res.json().errors[0].message, /256 KB/)
  assert.equal(calls.some((c) => c.path.startsWith('/data/can_bo')), false)
})

test('try: a new process for a group you are not in is refused as on preview, before any read', async (t) => {
  const { call, calls } = await harness(t, { rows: { can_bo: { ma_cb: 'quan.tri' } } })
  const res = await call('/api/admin/builder/try', tryBody({ spec: { ...company(), managers: ['phong-khac'] }, useOwnRecord: true, looked: {} }))
  assert.equal(res.statusCode, 400, res.body)
  assert.deepEqual(res.json().errors.map((e) => [e.step, e.field]), [[1, 'managers']])
  assert.equal(calls.some((c) => c.path.startsWith('/data/can_bo')), false)
})

test('try: a refused call is logged with who, the key and the outcome, and no values', async (t) => {
  const lines = []
  let who = ADMIN
  const { call } = await harness(t, { user: () => who, deployed: { 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) } }, logger: { level: 'info', stream: { write: (s) => lines.push(JSON.parse(s)) } } })
  const url = '/api/admin/builder/try'
  const secret = 'gia-tri-bi-mat'
  const asked = [
    [{ spec: { ...company(), name: '' }, values: { title: secret }, looked: {} }, 400],
    [{ spec: syllabus(), values: { title: secret }, looked: {} }, 403],
    [tryBody({ spec: { ...company(), managers: ['phong-khac'] }, values: { title: secret } }), 400],
    [tryBody({ values: { title: secret } }), 400],
    [tryBody(), 200],
  ]
  for (const [body, status] of asked) assert.equal((await call(url, body)).statusCode, status)
  who = { username: 'nv', roles: ['nhan-vien'], token: 'u' }
  assert.equal((await call(url, tryBody())).statusCode, 403)
  const logged = lines.filter((l) => l.msg === 'designer try')
  assert.deepEqual(logged.map((l) => [l.by, l.outcome]), [['quan.tri', 'invalid-spec'], ['quan.tri', 'other-group'], ['quan.tri', 'not-your-group'], ['quan.tri', 'missing-input'], ['quan.tri', 'ok'], ['nv', 'not-admin']])
  assert.equal(logged[1].key, 'duyet-de-cuong')
  assert.equal(JSON.stringify(logged).includes(secret), false)
})

test('try: a key that is not well-formed text is not found without a query, not a failure', async (t) => {
  const { call, calls } = await harness(t, { rows: { hoc_phan: { ma_hp: 'A' } } })
  const spec = { ...company(), fields: [{ id: 'title', name: 'T', type: 'string', required: true }, { id: 'maHp', name: 'Mã', type: 'string', required: true }], lookups: [{ name: 'hp', view: 'hoc_phan', column: 'ma_hp', from: 'maHp', missingOk: true }], rules: [], approvals: [company().approvals[1]] }
  const res = await call('/api/admin/builder/try', { spec, values: { title: 'x', maHp: 'A' }, looked: {}, readKeys: { hp: '\ud800' } })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(calls.some((c) => c.path.startsWith('/data/hoc_phan')), false)
})

test('try: an object or array typed for a column answers 400 on that column', async (t) => {
  const { call } = await harness(t)
  for (const bad of [{ toString: 1 }, ['a'], {}]) {
    const res = await call('/api/admin/builder/try', tryBody({ looked: { cb_found: true, cb_ho_ten: bad } }))
    assert.equal(res.statusCode, 400, res.body)
    assert.deepEqual(res.json().errors.map((e) => e.field), ['looked.cb_ho_ten'])
  }
})

test('try: a personal source keyed by a column of the caller\'s record is never read: its key would be typed or someone else\'s', async (t) => {
  const { call, calls } = await harness(t, { rows: { can_bo: { ma_cb: 'quan.tri', nhom_truong_don_vi: 'tp-x' } } })
  const spec = { ...company(), lookups: [...company().lookups, { name: 'sep', view: 'can_bo', column: 'ma_cb', from: 'cb_chuc_vu', missingOk: true }] }
  assert.deepEqual(validateSpec(normalizeSpec(spec), { sources: SOURCES }), [])
  const reads = () => calls.filter((c) => c.path.startsWith('/data/can_bo')).map((c) => c.path)
  const body = { spec, values: { title: 'x', muc1: 5 } }
  const typed = await call('/api/admin/builder/try', { ...body, useOwnRecord: true, looked: {}, readKeys: { sep: 'nguoi.khac' } })
  assert.equal(typed.statusCode, 400, typed.body)
  assert.deepEqual(reads(), ['/data/can_bo?ma_cb=eq.quan.tri&limit=2'], 'only the caller, before the refusal')
  calls.length = 0
  const own = await call('/api/admin/builder/try', { ...body, useOwnRecord: true, looked: { sep_found: false } })
  assert.equal(own.statusCode, 200, own.body)
  assert.deepEqual(reads(), ['/data/can_bo?ma_cb=eq.quan.tri&limit=2'], 'the chained one takes what was typed in looked')
  calls.length = 0
  const none = await call('/api/admin/builder/try', { ...body, looked: { cb_found: true, sep_found: true, sep_ma_cb: 'nguoi.khac' } })
  assert.equal(none.statusCode, 200, none.body)
  assert.deepEqual(reads(), [])
})

test('try: drafts are deleted after a failed call, and the failure is logged as such', async (t) => {
  const lines = []
  const { call, calls } = await harness(t, { logger: { level: 'info', stream: { write: (s) => lines.push(JSON.parse(s)) } }, fail: (path) => { if (path === '/workflow-dmn/dmn-rule/execute') throw new Error('flowable down') } })
  const res = await call('/api/admin/builder/try', tryBody())
  assert.equal(res.statusCode, 500, res.body)
  const posted = calls.filter((c) => c.method === 'POST' && c.path === '/workflow-dmn/dmn-repository/deployments').length
  assert.equal(posted, 1)
  assert.equal(calls.filter((c) => c.method === 'DELETE').length, posted)
  assert.deepEqual(lines.filter((l) => l.msg === 'designer try').map((l) => l.outcome), ['failed'])
})

test('deploy: builds on the server, through the validator, in the right order; 409 on a stale base version', async (t) => {
  const { call, calls, deployed } = await harness(t)
  const first = await call('/api/admin/builder/deploy', { spec: company(), baseVersion: null })
  assert.equal(first.statusCode, 200, first.body)
  assert.equal(first.json().key, 'de-nghi-cong-ty')
  assert.equal(first.json().version, 1)
  const posts = calls.filter((c) => c.method === 'POST').map((c) => c.path.split('?')[0])
  assert.deepEqual(posts, ['/workflow-dmn/dmn-repository/deployments', '/workflow/repository/deployments'])
  deployed['de-nghi-cong-ty'].xml = xmlOf(company())
  const stale = await call('/api/admin/builder/deploy', { spec: company(), baseVersion: null })
  assert.equal(stale.statusCode, 409)
  assert.equal(stale.json().version, 1)
  deployed['de-nghi-cong-ty'].version = 4
  const older = await call('/api/admin/builder/deploy', { spec: company(), baseVersion: 3 })
  assert.equal(older.statusCode, 409)
  assert.equal(older.json().version, 4)
  assert.equal((await call('/api/admin/builder/deploy', { spec: company(), baseVersion: 4 })).statusCode, 200)
  assert.equal((await call('/api/admin/builder/deploy', { spec: company() })).statusCode, 400, 'baseVersion is required')
})

test('deploy: schema errors and the author rule answer 400 with errors; another group\'s process answers 403; nothing is deployed', async (t) => {
  const { call, calls } = await harness(t, { deployed: { 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) } } })
  const invalid = await call('/api/admin/builder/deploy', { spec: { ...company(), name: '' }, baseVersion: null })
  assert.equal(invalid.statusCode, 400)
  assert.ok(invalid.json().errors.some((e) => e.field === 'name'))
  const author = await call('/api/admin/builder/deploy', { spec: { ...company(), managers: ['phong-khac'] }, baseVersion: null })
  assert.deepEqual(author.json().errors.map((e) => e.field), ['managers'])
  const foreign = await call('/api/admin/builder/deploy', { spec: syllabus(), baseVersion: 1 })
  assert.equal(foreign.statusCode, 403)
  assert.equal(calls.some((c) => c.method === 'POST' && c.path.includes('/deployments')), false)
})

test('deploy: a spec too large for the 256 KB file limit is an error on the form, not a builder bug', async (t) => {
  const { call } = await harness(t)
  const spec = company()
  // Inside every count and length limit of the schema, so only the size of the file can refuse it.
  const values = Array.from({ length: 40 }, (_, i) => ({ id: `gia-tri-${i}`, name: `Giá trị ${i} `.padEnd(80, 'x') }))
  spec.fields.push(...Array.from({ length: 60 }, (_, i) => ({ id: `chonThu${i}`, name: `Chọn ${i}`, type: 'enum', required: false, values })))
  assert.deepEqual(validateSpec(normalizeSpec(spec), { sources: SOURCES }), [])
  const res = await call('/api/admin/builder/deploy', { spec, baseVersion: null })
  assert.equal(res.statusCode, 400, res.body)
  assert.match(res.json().errors[0].message, /256 KB/)
})

const filesOf = (spec) => packageFiles(spec.key, build(normalizeSpec(spec), SOURCES))
const specText = (files) => byTag(parseXml(files[0].xml), NS.spec, 'spec')[0]?.textContent

test('upload check: a file the builder would write keeps its spec, in any order of the DMN files', () => {
  const files = filesOf(load('../processes/specs/duyet-to-trinh.json'))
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
  ['a spec that is not JSON', (f) => { f[0].xml = f[0].xml.replace(/<dxos:spec>[\s\S]*<\/dxos:spec>/, '<dxos:spec>{</dxos:spec>') }, /không đọc được/],
  ['a spec the schema refuses', (f) => { f[0].xml = f[0].xml.replace(/<dxos:spec>[\s\S]*<\/dxos:spec>/, '<dxos:spec>{"specVersion":1}</dxos:spec>') }, /không hợp lệ/],
  ['a spec of another version', (f) => { f[0].xml = f[0].xml.replace(/<dxos:spec>[\s\S]*<\/dxos:spec>/, '<dxos:spec>{"specVersion":9}</dxos:spec>') }, /không hợp lệ/],
]) {
  test(`upload check: ${name} deploys without the spec and says why`, () => {
    const files = filesOf(company())
    change(files)
    const out = checkUploadedSpec(files, SOURCES)
    assert.match(out.specStripped, reason)
    assert.equal(specText(out.files), undefined)
    assert.equal(byTag(parseXml(out.files[0].xml), NS.bpmn, 'process')[0].getAttribute('id'), 'de-nghi-cong-ty', 'the process itself is still there')
  })
}

// Removing a misplaced spec, and the parent it empties, would deploy a process that differs from the file.
test('upload check: a spec outside the process extensions is left for the validator to refuse, and nothing around it is removed', () => {
  const files = filesOf(company())
  const spec = /<dxos:spec>[\s\S]*<\/dxos:spec>/.exec(files[0].xml)[0]
  files[0].xml = files[0].xml.replace(`<extensionElements>${spec}</extensionElements>`, '').replace(/<sequenceFlow ([^>]*)\/>/, (_, attrs) => `<sequenceFlow ${attrs}>${spec}</sequenceFlow>`)
  const out = checkUploadedSpec(files, SOURCES)
  assert.equal(out.specStripped, null)
  assert.equal(out.files[0].xml, files[0].xml)
  assert.throws(() => validatePackage({ bpmn: out.files[0].xml, dmns: [out.files[1].xml] }, SOURCES), /Phần tử không được phép: <spec>/)
})

test('upload check: a spec as the root of the file is the validator\'s, not a failure', () => {
  const xml = '<dxos:spec xmlns:dxos="https://dxos.local/spec">{</dxos:spec>'
  assert.deepEqual(checkUploadedSpec([{ name: 'x.bpmn20.xml', xml }], SOURCES), { files: [{ name: 'x.bpmn20.xml', xml }], specStripped: null })
})

test('upload route: a mismatched spec deploys without it and answers specStripped; a clean file answers null', async (t) => {
  const payload = (list) => ({ files: list.map((f) => ({ name: f.name, content: f.xml })) })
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

const deploysOf = (calls) => calls.filter((c) => c.method === 'POST' && c.path.includes('/deployments'))
const OTHER_ADMIN = { username: 'pk', name: 'P', roles: ['quan-tri-quy-trinh', 'phong-khac'], token: 'user' }
const payloadOf = (list) => ({ files: list.map((f) => ({ name: f.name, content: f.xml })) })
// The generated spec moved after the real quanLyNhom, with `inner` as its content: the data objects are read last wins.
const managersFaked = (inner) => {
  const files = filesOf(company())
  const process = files[0].xml.replace(/<extensionElements><dxos:spec>[\s\S]*?<\/dxos:spec><\/extensionElements>/, '')
  files[0].xml = process.replace(/(<dataObject id="quanLyNhom"[\s\S]*?<\/dataObject>)/, (real) => `${real}<extensionElements><dxos:spec>${inner}</dxos:spec></extensionElements>`)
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
  ['an attribute', '<dxos:spec evil="1">', '{', /không nhận thuộc tính/],
  ['a child element', '<dxos:spec>', '<a/>{', /không nhận phần tử con/],
]) {
  test(`upload check: a spec with ${name} is left for the validator to refuse`, () => {
    const files = filesOf(company())
    files[0].xml = files[0].xml.replace(/<dxos:spec>[\s\S]*<\/dxos:spec>/, () => `${open}${inner}</dxos:spec>`)
    const out = checkUploadedSpec(files, SOURCES)
    assert.equal(out.specStripped, null)
    assert.equal(out.files[0].xml, files[0].xml)
    assert.throws(() => validatePackage({ bpmn: out.files[0].xml, dmns: [out.files[1].xml] }, SOURCES), why)
  })
}

test('upload check: a namespace declared on the spec element is not an attribute to refuse', () => {
  const files = filesOf(company())
  files[0].xml = files[0].xml.replace(/<dxos:spec>[\s\S]*<\/dxos:spec>/, '<dxos:spec xmlns:dxos="https://dxos.local/spec">{</dxos:spec>')
  assert.match(checkUploadedSpec(files, SOURCES).specStripped, /không đọc được/)
})

test('deploy: a version read that fails after the deploy still answers success, with no version', async (t) => {
  const down = (path, calls) => path.startsWith('/workflow/repository/process-definitions?') && calls.some((c) => c.path.startsWith('/workflow/repository/deployments?deploymentName='))
  const { call, deployed } = await harness(t, { down })
  const res = await call('/api/admin/builder/deploy', { spec: company(), baseVersion: null })
  assert.equal(res.statusCode, 200, res.body)
  assert.deepEqual(res.json(), { key: 'de-nghi-cong-ty', version: null })
  assert.equal(deployed['de-nghi-cong-ty'].version, 1)
})

test('deploy: the 409 says newer only when the platform really has a newer version', async (t) => {
  const { call, calls } = await harness(t, { deployed: { 'de-nghi-cong-ty': { version: 3, xml: xmlOf(company()) } } })
  for (const base of [2, null]) {
    const res = await call('/api/admin/builder/deploy', { spec: company(), baseVersion: base })
    assert.equal(res.statusCode, 409, res.body)
    assert.deepEqual([res.json().version, /mới hơn/.test(res.json().message)], [3, true], String(base))
  }
  for (const base of [4, 0, -1]) {
    const res = await call('/api/admin/builder/deploy', { spec: company(), baseVersion: base })
    assert.equal(res.statusCode, 409, res.body)
    assert.equal(res.json().version, 3)
    assert.doesNotMatch(res.json().message, /mới hơn/)
    assert.match(res.json().message, new RegExp(`phiên bản ${base}\\b`))
  }
  assert.deepEqual(deploysOf(calls), [])
})

test('deploy: ownership comes before the version check, so another group\'s process answers 403 whatever the base version', async (t) => {
  const { call, calls } = await harness(t, { deployed: { 'duyet-de-cuong': { version: 2, xml: xmlOf(syllabus()) } } })
  for (const baseVersion of [null, 1, 2]) {
    assert.equal((await call('/api/admin/builder/deploy', { spec: syllabus(), baseVersion })).statusCode, 403, String(baseVersion))
  }
  assert.deepEqual(deploysOf(calls), [])
})

test('deploy: naming your own group in the spec does not take another group\'s process', async (t) => {
  const { call, calls } = await harness(t, { deployed: { 'duyet-de-cuong': { version: 1, xml: xmlOf(syllabus()) } } })
  assert.equal(ADMIN.roles.includes('ban-giam-doc') && !syllabus().managers.includes('ban-giam-doc'), true, 'the fixture is a real takeover')
  for (const baseVersion of [null, 1]) {
    const res = await call('/api/admin/builder/deploy', { spec: { ...syllabus(), managers: ['ban-giam-doc'] }, baseVersion })
    assert.equal(res.statusCode, 403, res.body)
  }
  assert.deepEqual(deploysOf(calls), [])
})

test('deploy: a current owner may hand the process over to a group they are not in', async (t) => {
  const { call, deployed } = await harness(t, { deployed: { 'de-nghi-cong-ty': { version: 1, xml: xmlOf(company()) } } })
  const res = await call('/api/admin/builder/deploy', { spec: { ...company(), managers: ['phong-khac'] }, baseVersion: 1 })
  assert.equal(res.statusCode, 200, res.body)
  assert.equal(res.json().version, 2)
  assert.equal(deployed['de-nghi-cong-ty'].version, 2)
})

test('deploy: a spec with no key takes it from the name, and meets the process already there', async (t) => {
  const { key, ...rest } = company()
  const free = 'de-nghi-trong-cong-ty'
  const mine = await harness(t, { deployed: { [free]: { version: 2, xml: xmlOf({ ...company(), key: free }) } } })
  const stale = await mine.call('/api/admin/builder/deploy', { spec: rest, baseVersion: null })
  assert.equal(stale.statusCode, 409, stale.body)
  assert.equal(stale.json().version, 2)
  assert.deepEqual(deploysOf(mine.calls), [])
  const ok = await mine.call('/api/admin/builder/deploy', { spec: rest, baseVersion: 2 })
  assert.equal(ok.statusCode, 200, ok.body)
  assert.deepEqual(ok.json(), { key: free, version: 3 })
  const theirs = await harness(t, { deployed: { [free]: { version: 2, xml: xmlOf({ ...company(), key: free, managers: ['phong-khac'] }) } } })
  assert.equal((await theirs.call('/api/admin/builder/deploy', { spec: rest, baseVersion: 2 })).statusCode, 403)
  assert.deepEqual(deploysOf(theirs.calls), [])
})

const PREVIEW = '/api/admin/processes/preview'
const generic = () => [
  { name: 'de-nghi-chung.bpmn20.xml', content: readFileSync(new URL('../examples/de-nghi-chung/de-nghi-chung.bpmn20.xml', import.meta.url), 'utf8') },
  { name: 'de-nghi-chung.dieu-kien.dmn', content: readFileSync(new URL('../examples/de-nghi-chung/de-nghi-chung.dieu-kien.dmn', import.meta.url), 'utf8') }]
const writes = (calls) => calls.filter((c) => c.method !== 'GET')

test('upload preview: six steps, new or replacing, and nothing written', async (t) => {
  const { call, calls } = await harness(t)
  const res = await call(PREVIEW, { files: generic() })
  assert.equal(res.statusCode, 200, res.body)
  const body = res.json()
  assert.equal(body.ok, true); assert.equal(body.key, 'de-nghi-chung'); assert.equal(body.replaces, null)
  assert.equal(body.opensInDesigner, false); assert.equal(body.specStripped, null)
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
  assert.equal(bad.ok, false); assert.ok(bad.problems.some((p) => p.includes('<scriptTask id="s1">')), bad.problems.join('\n')); assert.ok(bad.graph)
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

test('upload preview: a designer-made package opens in the designer after deploying', async (t) => {
  const files = filesOf(load('../processes/specs/duyet-to-trinh.json')).map((f) => ({ name: f.name, content: f.xml }))
  const body = (await (await harness(t)).call(PREVIEW, { files })).json()
  assert.equal(body.ok, true, JSON.stringify(body.problems)); assert.equal(body.opensInDesigner, true); assert.equal(body.specStripped, null)
})

test('deployChecked: ownership first, then the base version, then the deploy', async () => {
  const calls = []
  const gw = async (_svc, path, opts = {}) => {
    calls.push(`${opts.method ?? 'GET'} ${path}`)
    if (path.startsWith('/workflow/repository/process-definitions?key=')) return { data: [{ id: 'k:3:1', key: 'k', version: 3 }] }
    return { id: 'dep1' }
  }
  const log = { info: (o, m) => calls.push(`log ${m} ${JSON.stringify(o)}`), warn: () => {} }
  const files = [{ name: 'k.bpmn20.xml', xml: '<x/>' }]
  const user = { username: 'qt1', roles: ['quan-tri-quy-trinh'] }
  const current = { id: 'k:2:1', key: 'k', version: 2 }
  const base = { gw, svc: 's', user, key: 'k', files, sources: {}, current, log }

  await assert.rejects(deployChecked({ ...base, baseVersion: 2, ownershipRefusal: async () => 'Quy trình k do nhóm x quản lý' }), (e) => e.status === 403)
  assert.deepEqual(calls, [])

  assert.deepEqual(await deployChecked({ ...base, baseVersion: 1, ownershipRefusal: async () => null }),
    { conflict: { message: 'Quy trình đã có phiên bản 2 mới hơn bản bạn đang sửa', version: 2 } })
  assert.deepEqual(await deployChecked({ ...base, baseVersion: 9, ownershipRefusal: async () => null }),
    { conflict: { message: 'Không có phiên bản 9 của quy trình này; phiên bản mới nhất là 2', version: 2 } })
  assert.deepEqual(await deployChecked({ ...base, current: null, baseVersion: 2, ownershipRefusal: async () => null }),
    { conflict: { message: 'Quy trình đã bị xóa khỏi nền tảng', version: null } })
  assert.deepEqual(calls, [])
})

test('deployChecked: a matching base version deploys and logs the origin', async () => {
  const calls = []
  const gw = async (_svc, path, opts = {}) => {
    calls.push(`${opts.method ?? 'GET'} ${path.split('?')[0]}`)
    if (path.startsWith('/workflow/repository/process-definitions?key=')) return { data: [{ id: 'k:3:1', key: 'de-nghi-cong-ty', version: 3 }] }
    return { id: 'dep1' }
  }
  const lines = []
  const log = { info: (o, m) => lines.push({ ...o, msg: m }), warn: () => {} }
  const user = { username: 'qt1', roles: ['quan-tri-quy-trinh'] }
  const out = await deployChecked({ gw, svc: 's', user, key: 'de-nghi-cong-ty', files: packageFiles('de-nghi-cong-ty', build(normalizeSpec(company()), SOURCES)), sources: SOURCES, current: { version: 2 }, baseVersion: 2, ownershipRefusal: async () => null, log })
  assert.deepEqual(out, { key: 'de-nghi-cong-ty', version: 3 })
  assert.ok(calls.includes('POST /workflow/repository/deployments'))
  assert.deepEqual(lines, [{ key: 'de-nghi-cong-ty', by: 'qt1', version: 3, from: 'designer', msg: 'process deployed' }])
})

test('the helpers the canvas routes reuse are exported', async () => {
  const m = await import('./builder-routes.js')
  for (const k of ['BODY_LIMIT', 'TRY_LIMIT', 'HAS_ERRORS', 'BUILDER_BUG', 'requireAdmin', 'keyStatus']) assert.ok(m[k] !== undefined, k)
  assert.equal(m.BODY_LIMIT, 524288)
  assert.equal(m.TRY_LIMIT.max, 10)
  assert.throws(() => m.requireAdmin({ roles: ['nhan-vien'] }), (e) => e instanceof HttpError && e.status === 403)
})

test('keyStatus: new, yours, other', async () => {
  const { keyStatus } = await import('./builder-routes.js')
  const gw = async (svc, path) => ({ data: path.includes('key=mine') || path.includes('key=theirs') ? [{ id: 'd1' }] : [] })
  const deps = { gw, definitionXml: async () => '', managersOf: () => null }
  const run = (key, managers) => keyStatus({ ...deps, managersOf: () => managers }, 's', ['quan-tri-quy-trinh', 'phong-a'], key)
  assert.equal((await run('none', null)).status, 'new')
  assert.equal((await run('mine', ['phong-a'])).status, 'yours')
  assert.equal((await run('theirs', ['phong-b'])).status, 'other')
})

const bundled = () => ['xac-nhan-sinh-vien.bpmn20.xml', 'xac-nhan-sinh-vien.dieu-kien.dmn']
  .map((name) => ({ name, content: readFileSync(new URL(`../processes/${name}`, import.meta.url), 'utf8') }))
const WARNINGS = [
  'Chưa xử lý trường hợp không tìm thấy dữ liệu "hm" trước bước "Kiểm tra lại điều kiện"',
  'Chưa xử lý trường hợp không tìm thấy dữ liệu "hm" trước bước "Luật điều kiện"',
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
