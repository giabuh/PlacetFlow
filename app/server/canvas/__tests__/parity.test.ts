// SPDX-License-Identifier: Apache-2.0
// Spec §9 parity: server behaviours of the old six-step form, proven on the canvas. Each mutates a bundled graph and asks the
// real check route, so removing the behaviour makes the test fail.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { AuthUser } from '../../infra/platform.ts'
import { canonGraph, packageToGraph } from '../codec.ts'
import { build, packageFiles } from '../../builder/build.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { CanvasFinding, CanvasGraph, StartNode } from '../types.ts'

const ctx = { sources: SOURCES, templates: availableTemplates() }
const ADMIN = { username: 'quan.tri', name: 'Quản Trị Viên', roles: ['quan-tri-quy-trinh', 'ctsv'], token: 'user' } as AuthUser
const graphOf = (key: string): CanvasGraph => {
  const spec = normalizeSpec(JSON.parse(readFileSync(new URL(`../../../processes/specs/${key}.json`, import.meta.url), 'utf8')))
  const built = build(spec, SOURCES)
  const dmns = packageFiles(key, built).filter((f) => f.name.endsWith('.dmn'))
  return canonGraph(packageToGraph({ bpmn: built.bpmn, dmns }, ctx).graph, { sources: SOURCES })
}

async function harness(t: TestContext) {
  const gw = async (_token: string, path: string) => {
    if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
    if (path.startsWith('/data/vai_tro')) return ['ctsv', 'phong-dao-tao', 'sinh-vien', 'giang-vien'].map((ma) => ({ ma, ten: `Nhóm ${ma}`, phong_ban: '' }))
    if (path.startsWith('/data/ns_don_vi')) return [{ ma_dv: 'dv1', ten: 'Đơn vị 1', nhom_truong: 'ctsv' }]
    if (path.startsWith('/data/ns_can_bo')) return [{ ma_cb: 'alice', don_vi: 'dv1' }]
    if (path.startsWith('/workflow/repository/process-definitions?')) return { total: 0, data: [] }
    throw new Error(`Unexpected gateway request: ${path}`)
  }
  const app = await buildApp({ logger: false, gw, idp: async () => ({ status: 200, body: [] }), bffToken: async () => 'service', verifyUser: async () => ADMIN } as unknown as AppDeps)
  t.after(() => app.close())
  type CheckFn = ((graph: CanvasGraph) => Promise<Awaited<ReturnType<typeof app.inject>>>) & { app?: typeof app }
  const check: CheckFn = (graph) => app.inject({ method: 'POST', url: '/api/admin/canvas/check', headers: { authorization: 'Bearer t' }, payload: { graph, baseVersion: null } })
  check.app = app
  return check as CheckFn & { app: typeof app }
}

// The mutation must raise an error that the untouched graph does not have.
const raises = async (t: TestContext, mutate: (g: CanvasGraph) => void) => {
  const check = await harness(t)
  const errs = (a: { findings?: CanvasFinding[] }) => (a.findings ?? []).filter((f) => f.severity === 'error').map((f) => f.code)
  const before = errs((await check(graphOf('xac-nhan-sinh-vien'))).json())
  const g = graphOf('xac-nhan-sinh-vien')
  mutate(g)
  const res = await check(g)
  return { before, after: errs(res.json()), status: res.statusCode }
}
const fields = (g: CanvasGraph) => (g.nodes.find((n) => n.kind === 'start') as StartNode).props.fields

test('an untouched bundled graph has no error (baseline for the field and name rules)', async (t) => {
  assert.deepEqual((await raises(t, () => {})).before, [])
})

// Spec §9 "author errors": a blank name with keySource 'name' is a finding on the name pill, not a codec 500.
test('author errors: a blank process name is a finding, not a 500', async (t) => {
  const { after, status } = await raises(t, (g) => { g.process.name = ''; g.process.keySource = 'name'; g.process.key = '' })
  assert.equal(status, 200)
  assert.ok(after.includes('process-name'))
  const { app } = await harness(t)
  const g = graphOf('xac-nhan-sinh-vien')
  Object.assign(g.process, { name: '', keySource: 'name', key: '' })
  const res = await app.inject({ method: 'POST', url: '/api/admin/canvas/deploy', headers: { authorization: 'Bearer t' }, payload: { graph: g, baseVersion: null } })
  assert.ok(res.statusCode >= 400 && res.statusCode < 500, `deploy answered ${res.statusCode}`)
})

// Spec §9 "title / attachment rules", as spec.ts:159-160 enforced them for the form.
test('field rule: the title field must stay text and required', async (t) => {
  const { after, status } = await raises(t, (g) => { fields(g).find((f) => f.id === 'title')!.required = false })
  assert.equal(status, 200)
  assert.ok(after.includes('title-field'))
})

test('field rule: a file field must be the attachment', async (t) => {
  const { after, status } = await raises(t, (g) => { fields(g).push({ id: 'tep', name: 'Tệp', type: 'file', required: false }) })
  assert.equal(status, 200)
  assert.ok(after.includes('file-field-id'))
})

test('field rule: a choice field needs values, and no value twice', async (t) => {
  const none = await raises(t, (g) => { fields(g).push({ id: 'loai', name: 'Loại', type: 'enum', required: true, values: [] }) })
  assert.equal(none.status, 400)
  assert.ok(none.after.includes('shape'), 'empty values')
  const dup = await raises(t, (g) => { fields(g).push({ id: 'loai', name: 'Loại', type: 'enum', required: true, values: [{ id: 'a', name: 'A' }, { id: 'a', name: 'B' }] }) })
  assert.equal(dup.status, 400)
  assert.ok(dup.after.includes('shape'), 'duplicate value')
})
