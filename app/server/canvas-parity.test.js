// SPDX-License-Identifier: Apache-2.0
// Spec §9 parity: server behaviours of the old six-step form that no other canvas test proves. Each mutates a bundled graph and
// asks the real check route, so removing the behaviour makes the test fail.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from './index.js'
import { canonGraph, packageToGraph } from './canvas-codec.js'
import { build, packageFiles } from './builder.js'
import { normalizeSpec } from './spec-normalize.js'
import { availableTemplates } from './templates.js'
import { SOURCES } from './test-sources.js'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const ADMIN = { username: 'quan.tri', name: 'Quản Trị Viên', roles: ['quan-tri-quy-trinh', 'ctsv'], token: 'user' }
const graphOf = (key) => {
  const spec = normalizeSpec(JSON.parse(readFileSync(new URL(`../processes/specs/${key}.json`, import.meta.url), 'utf8')))
  const built = build(spec, SOURCES)
  const dmns = packageFiles(key, built).filter((f) => f.name.endsWith('.dmn'))
  return canonGraph(packageToGraph({ bpmn: built.bpmn, dmns }, ctx).graph, { sources: SOURCES })
}

async function harness(t) {
  const gw = async (_token, path) => {
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return ['ctsv', 'phong-dao-tao', 'sinh-vien', 'giang-vien'].map((ma) => ({ ma, ten: `Nhóm ${ma}`, phong_ban: '' }))
    if (path.startsWith('/data/ns_don_vi')) return [{ ma_dv: 'dv1', ten: 'Đơn vị 1', nhom_truong: 'ctsv' }]
    if (path.startsWith('/data/ns_can_bo')) return [{ ma_cb: 'alice', don_vi: 'dv1' }]
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 0, data: [] }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, idp: async () => ({ status: 200, body: [] }), bffToken: async () => 'service', verifyUser: async () => ADMIN })
  t.after(() => app.close())
  const check = async (graph) => (await app.inject({ method: 'POST', url: '/api/admin/canvas/check', headers: { authorization: 'Bearer t' }, payload: { graph, baseVersion: null } })).json()
  check.app = app
  return check
}

// The mutation must raise an error that the untouched graph does not have.
const raises = async (t, mutate) => {
  const check = await harness(t)
  const errs = (a) => (a.findings ?? []).filter((f) => f.severity === 'error').map((f) => f.code)
  const before = errs(await check(graphOf('xac-nhan-sinh-vien')))
  const g = graphOf('xac-nhan-sinh-vien')
  mutate(g)
  const body = await check(g)
  // Only a 400 refusal counts as raised: a 500 BUILDER_BUG has no findings and no statusCode, so it leaves this empty.
  const after = body.statusCode === 400 ? ['400'] : errs(body)
  return { before, after, body }
}
const fields = (g) => g.nodes.find((n) => n.kind === 'start').props.fields

test('an untouched bundled graph has no error (baseline for the field and name rules)', async (t) => {
  assert.deepEqual((await raises(t, () => {})).before, [])
})

// RED (spec §9 "author errors"): a blank name with keySource 'name' passes every check, then graphToPackage fails and the route
// answers 500 "Hãy báo quản trị hệ thống" (canvas-routes.js codecBug) instead of a finding on the name pill.
test('author errors: a blank process name is a finding, not a 500', async (t) => {
  const { after } = await raises(t, (g) => { g.process.name = ''; g.process.keySource = 'name'; g.process.key = '' })
  assert.ok(after.includes('process-name') && !after.includes('500'))
  const { app } = await harness(t)
  const g = graphOf('xac-nhan-sinh-vien')
  Object.assign(g.process, { name: '', keySource: 'name', key: '' })
  const res = await app.inject({ method: 'POST', url: '/api/admin/canvas/deploy', headers: { authorization: 'Bearer t' }, payload: { graph: g, baseVersion: null } })
  assert.ok(res.statusCode >= 400 && res.statusCode < 500, `deploy answered ${res.statusCode}`)
})

// RED (spec §9 "title / attachment rules"): spec.js:159 refuses a title that is not required text; no canvas check does, and check
// answers no error for the same graph (only 2 not-found and 2 org warnings).
test('field rule: the title field must stay text and required', async (t) => {
  const { after } = await raises(t, (g) => { fields(g).find((f) => f.id === 'title').required = false })
  assert.ok(after.includes('title-field'))
})

// RED: spec.js:160 requires a file field to have id attachment; the canvas check raises no error for id tep of type file.
test('field rule: a file field must be the attachment', async (t) => {
  const { after } = await raises(t, (g) => { fields(g).push({ id: 'tep', name: 'Tệp', type: 'file', required: false }) })
  assert.ok(after.includes('file-field-id'))
})

test('field rule: a choice field needs values, and no value twice', async (t) => {
  const none = await raises(t, (g) => { fields(g).push({ id: 'loai', name: 'Loại', type: 'enum', required: true, values: [] }) })
  assert.ok(none.after.includes('shape'), 'empty values')
  const dup = await raises(t, (g) => { fields(g).push({ id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }] }) })
  assert.ok(dup.after.includes('shape'), 'duplicate value')
})
