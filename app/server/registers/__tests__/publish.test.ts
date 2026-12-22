// SPDX-License-Identifier: Apache-2.0
// The ordinary deployment paths (canvas and uploaded BPMN) ask the register's owner exactly as the Studio does.
import { test } from 'node:test'
import type { TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { buildApp } from '../../index.ts'
import type { AppDeps } from '../../index.ts'
import type { GwOptions } from '../../infra/platform.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import { build, packageFiles } from '../../builder/build.ts'
import { normalizeSpec } from '../../builder/spec-normalize.ts'
import { canonGraph, graphToPackage, packageToGraph } from '../../canvas/codec.ts'
import type { StartNode } from '../../canvas/types.ts'
import { defaultWorkspace } from '../../studio/workspace.ts'
import { availableTemplates } from '../../workflow/templates.ts'

type Json = any // any: JSON bodies that the assertions read field by field
const BOOK = '11111111-1111-4111-8111-111111111111', KEY = 'xac-nhan-sinh-vien'
function linkedGraph(columns: Record<string, string>) {
  const built = build(normalizeSpec(JSON.parse(readFileSync(new URL('../../../processes/specs/' + KEY + '.json', import.meta.url), 'utf8'))), SOURCES)
  const dmns = packageFiles(KEY, built).filter((f) => f.name.endsWith('.dmn'))
  const graph = canonGraph(packageToGraph({ bpmn: built.bpmn, dmns }, { sources: SOURCES, templates: availableTemplates() }).graph, { sources: SOURCES })
  const start = graph.nodes.find((n) => n.kind === 'start') as StartNode
  start.props.fields.push({ ...start.props.fields.find((f) => f.type === 'string')!, id: 'maSo', name: 'Mã số', required: true })
  graph.process.workspace = { ...defaultWorkspace(), registers: [BOOK], record: { register: BOOK, code: 'maSo', columns } }
  return graph
}

async function fixture(t: TestContext, user: string) {
  const state = { owner: 'chu', grants: [] as { owner: string; columns: number[] }[], allowed: [] as unknown[], order: [] as string[] }
  const app = await buildApp({ logger: false, bffToken: async () => 'service',
    verifyUser: async () => ({ id: user, username: user, name: user, roles: ['quan-tri-quy-trinh', 'ctsv'], token: 'user' }),
    ekgSync: { run: async () => ({}), touch() {}, start() {} },
    gw: async (_t: string, path: string, opts: GwOptions = {}) => {
      if (path === '/data/nguon_du_lieu') return Object.values(SOURCES)
      if (path.startsWith('/data/vai_tro')) return ['ctsv', 'phong-dao-tao', 'sinh-vien'].map((ma) => ({ ma, ten: ma, phong_ban: '' }))
      if (path.startsWith('/data/register_book')) return [{ id: BOOK, name: 'Sổ A', owner: state.owner, reader: null, editor: null, parent: null, revision: 1,
        fields: [{ name: 'Tên', type: 'text', required: true }, { name: 'Số', type: 'number', required: false }] }]
      if (path.startsWith('/data/register_workflow')) return state.grants
      if (path === '/data/rpc/register_allow') { state.allowed.push(opts.body); state.order.push('allow'); return state.owner === user || state.grants.length > 0 }
      if (path.startsWith('/workflow/repository/deployments')) { if (opts.method === 'POST') state.order.push('deploy'); return { id: 'dep1', total: 0, data: [] } }
      if (path.startsWith('/workflow/') || path.startsWith('/workflow-dmn/')) return { id: 'x', total: 0, data: [] }
      if (path.startsWith('/data/')) return []
      throw new Error('unexpected ' + path)
    } } as unknown as AppDeps)
  t.after(() => app.close())
  const post = async (url: string, payload: Record<string, unknown>) => {
    const r = await app.inject({ method: 'POST', url, headers: { authorization: 'Bearer x' }, payload })
    return { status: r.statusCode, body: r.json() as Json }
  }
  const canvas = (what: string, graph = linkedGraph({ 0: 'maSo' })) => post('/api/admin/canvas/' + what, { graph, baseVersion: null })
  const upload = (what = '', graph = linkedGraph({ 0: 'maSo' })) => post('/api/admin/processes' + what, { files: packageFiles(KEY, graphToPackage(graph, { sources: SOURCES })).map((f) => ({ name: f.name, content: f.xml })) })
  const linkCodes = (body: Json) => body.findings.map((f: Json) => f.code).filter((c: string) => c.startsWith('record-'))
  return { state, canvas, upload, linkCodes }
}
const grant = { p_book: BOOK, p_actor: 'chu', p_process: KEY, p_columns: [0] }

test('canvas: the owner deploys and the register opens to the process first', async (t) => {
  const { state, canvas, linkCodes } = await fixture(t, 'chu')
  assert.deepEqual(linkCodes((await canvas('check')).body), [])
  assert.deepEqual(state.allowed, [], 'checking opens nothing')
  const r = await canvas('deploy')
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.deepEqual(state.allowed, [grant])
  assert.equal(state.order[0], 'allow')
  assert.ok(state.order.includes('deploy'))
})
test('canvas: a link that cannot work is a finding on the start step and stops the deployment', async (t) => {
  const { state, canvas, linkCodes } = await fixture(t, 'chu')
  const wrong = linkedGraph({ 0: 'maSo', 1: 'maSo' })
  const checked = await canvas('check', wrong)
  assert.deepEqual(linkCodes(checked.body), ['record-type-mismatch'])
  const found = checked.body.findings.find((f: Json) => f.code === 'record-type-mismatch')
  assert.equal(found.severity, 'error')
  assert.equal(found.field, 'maSo')
  assert.equal(found.node, wrong.nodes.find((n) => n.kind === 'start')!.id)
  const r = await canvas('deploy', wrong)
  assert.equal(r.status, 400)
  assert.deepEqual(linkCodes(r.body), ['record-type-mismatch'])
  assert.deepEqual(state.order, [])
})
test('canvas: a page that lost its step or field blocks on the server, once for each cause', async (t) => {
  const { state, canvas } = await fixture(t, 'chu')
  const graph = linkedGraph({ 0: 'maSo' })
  graph.process.workspace!.pages = [{ id: 'cu', kind: 'step', step: 'buocCu', title: 'Bước cũ', audience: [], nav: false, blocks: [] }]
  const found = (body: Json) => body.findings.filter((f: Json) => /^(app|record)-/.test(f.code)).map((f: Json) => [f.code, f.severity, f.jsonPath ?? null])
  assert.deepEqual(found((await canvas('check', graph)).body), [['app-step-missing', 'error', 'pages.cu']])
  const r = await canvas('deploy', graph)
  assert.equal(r.status, 400)
  assert.deepEqual(found(r.body), [['app-step-missing', 'error', 'pages.cu']])
  const gone = linkedGraph({ 0: 'khongCon' })
  assert.deepEqual(found((await canvas('check', gone)).body), [['app-field-missing', 'error', 'pages.create']], 'the link does not repeat it')
  assert.equal((await canvas('deploy', gone)).status, 400)
  assert.deepEqual(state.order, [])
})
test('another administrator deploys only with the owner\'s live permission', async (t) => {
  const { state, canvas, upload, linkCodes } = await fixture(t, 'khac')
  for (const grants of [[], [{ owner: 'chu', columns: [1] }], [{ owner: 'chu-cu', columns: [0] }]]) {
    state.grants = grants
    assert.deepEqual(linkCodes((await canvas('check')).body), ['record-register-missing'])
    assert.equal((await canvas('deploy')).status, 400)
    assert.equal((await upload()).status, 400)
    assert.deepEqual(state.order, [])
  }
  state.grants = [{ owner: 'chu', columns: [0, 1] }]
  assert.equal((await canvas('deploy')).status, 200)
})
test('an uploaded file follows the same rule, and its preview says so without opening the register', async (t) => {
  const { state, upload } = await fixture(t, 'chu')
  const preview = await upload('/preview', linkedGraph({ 0: 'maSo', 1: 'maSo' }))
  assert.equal(preview.body.ok, false)
  assert.match(preview.body.problems.join(), /kiểu dữ liệu/)
  assert.equal((await upload('', linkedGraph({ 0: 'maSo', 1: 'maSo' }))).status, 400)
  assert.equal((await upload('/preview')).body.ok, true)
  assert.deepEqual(state.order, [])
  const r = await upload()
  assert.equal(r.status, 200, JSON.stringify(r.body))
  assert.deepEqual(state.allowed, [grant])
  assert.equal(state.order[0], 'allow')
})
