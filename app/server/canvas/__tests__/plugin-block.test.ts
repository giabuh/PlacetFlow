// SPDX-License-Identifier: Apache-2.0
// The plugin block: it round-trips through BPMN even when the plugin is not installed, and the checks, data flow and try know it.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { canonGraph } from '../codec.ts'
import { checkGraph, checkGraphShape } from '../check.ts'
import { genOf, usesOf, flowFindings } from '../flow.ts'
import { walkGraph } from '../try.ts'
import { validatePackage } from '../../workflow/validate.ts'
import { portsOf } from '../model.ts'
import { packageFiles } from '../../builder/build.ts'
import { topicOf } from '../../plugins/manifest.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES } from '../../../test/support/test-sources.ts'
import type { PluginManifest } from '../../plugins/types.ts'
import type { ApprovalNode, CanvasCheckCtx, CanvasEdge, CanvasGraph, CanvasPackage, CanvasPluginProps, CanvasTypedVar, StartNode } from '../types.ts'

const M1: Extract<PluginManifest, { schema: 1 }> = JSON.parse(readFileSync(new URL('../../plugins/__tests__/fixtures/mst-check.json', import.meta.url), 'utf8'))
const M2: PluginManifest = { ...M1, version: '2.0.0' }
const base = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [], isNewKey: false }
const withManifest = (m: PluginManifest = M1) => ({ ...base, plugins: new Map([[topicOf(m), m]]) })
const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const edge = (id: string, source: string, port: string, target: string): CanvasEdge => ({ id, source, port, target, label: '' })
const errors = (g: CanvasGraph, ctx: CanvasCheckCtx) => checkGraph(g, ctx).findings.filter((f) => f.severity === 'error')
const codes = (g: CanvasGraph, ctx: CanvasCheckCtx, code: string) => checkGraph(g, ctx).findings.filter((f) => f.code === code)

// minimal.json with plugin1 between screen1 and approval1: valid -> approval1, invalid -> end-rejected.
function withPlugin(props: Record<string, unknown> = {}): CanvasGraph {
  const g = minimal();
  (g.nodes[0] as StartNode).props.fields.push({ id: 'mst', name: 'Mã số thuế', type: 'string', required: true })
  g.nodes.push({ id: 'plugin1', kind: 'plugin', name: 'Kiểm tra mã số thuế', position: { x: 0, y: 200 }, size: { w: 240, h: 96 }, doc: '',
    props: { plugin: 'mst-check', major: 1, config: { allowBranch: 'yes' }, inputs: { taxCode: 'mst' }, ...props } as CanvasPluginProps,
    parts: { gateway: 'plugin1Gw', toFlow: 'plugin1Done', ports: ['valid', 'invalid'] }, timer: null })
  g.edges.find((e) => e.id === 'f5')!.target = 'plugin1'
  g.edges.push(edge('fp1', 'plugin1', 'valid', 'approval1'), edge('fp2', 'plugin1', 'invalid', 'end-rejected'))
  return g
}
const write = (g: CanvasGraph) => graphToPackage(g, { sources: SOURCES })
const read = (pkg: CanvasPackage, ctx: { sources: typeof SOURCES; templates: string[]; plugins?: Map<string, PluginManifest> } = base) => packageToGraph({ bpmn: pkg.bpmn, dmns: packageFiles(pkg.key, pkg).filter((f) => f.name.endsWith('.dmn')) }, ctx).graph

test('the plugin block is a worker on its topic, a data object, and a gateway with one condition per port', () => {
  const { bpmn } = write(withPlugin())
  assert.match(bpmn, /flowable:topic="plugin\.mst-check\.v1"/)
  assert.match(bpmn, /<dataObject id="plugin_plugin1" name="plugin_plugin1"/)
  assert.ok(bpmn.includes('${pl_plugin1_port == &apos;valid&apos;}') || bpmn.includes("${pl_plugin1_port == 'valid'}"))
  assert.ok(bpmn.includes("${pl_plugin1_port == 'invalid'}"))
  const pkg = write(withPlugin())
  assert.doesNotThrow(() => validatePackage({ bpmn: pkg.bpmn, dmns: Object.values(pkg.dmns) }, SOURCES, undefined, new Map([[topicOf(M1), M1]])))
})

test('graph to BPMN to graph is lossless for a plugin block, ports included, with or without the plugin installed', () => {
  const g = withPlugin()
  for (const ctx of [base, withManifest()]) {
    const back = read(write(g), ctx)
    assert.equal(back.viewOnly, null)
    assert.deepEqual(back, canonGraph(g, ctx))
    const n = back.nodes.find((x) => x.id === 'plugin1')!
    assert.deepEqual(n.props, { plugin: 'mst-check', major: 1, config: { allowBranch: 'yes' }, inputs: { taxCode: 'mst' } })
    assert.deepEqual(portsOf(n), ['valid', 'invalid'])
    assert.deepEqual(back.edges.filter((e) => e.source === 'plugin1').map((e) => [e.port, e.target]), [['valid', 'approval1'], ['invalid', 'end-rejected']])
  }
  assert.deepEqual(write(read(write(g))), write(g))
})

test('a same-major manifest that dropped a port still reads a deployed process, the old port kept', () => {
  const g = withPlugin()
  const narrower = { ...M1, version: '1.1.0', ports: M1.ports.filter((p) => p.id === 'valid'), tryResult: { ...M1.tryResult, port: 'valid' } }
  const ctx = withManifest(narrower)
  const back = read(write(g), ctx)
  assert.equal(back.viewOnly, null)
  assert.deepEqual(portsOf(back.nodes.find((x) => x.id === 'plugin1')!), ['valid', 'invalid'])
  assert.deepEqual(back, canonGraph(g, ctx))
  assert.doesNotThrow(() => checkGraphShape(back))
})

test('a plugin declaration with an extra key, bad JSON or none makes the process view-only', () => {
  const pkg = write(withPlugin())
  const swap = (from: string, to: string) => ({ ...pkg, bpmn: pkg.bpmn.replace(from, to) })
  const decl = /<flowable:value>(\{&quot;plugin&quot;[^<]*\})<\/flowable:value>/.exec(pkg.bpmn)![1]
  for (const bad of [`${decl.slice(0, -1)},&quot;x&quot;:1}`, '{nope']) assert.ok(read(swap(decl, bad)).viewOnly, bad)
  assert.ok(read(swap('id="plugin_plugin1" name="plugin_plugin1"', 'id="plugin_other" name="plugin_other"')).viewOnly)
})

test('the shape gate refuses an unknown prop, a bad plugin id, a bad major and bad values', () => {
  assert.equal(checkGraphShape(withPlugin()).ok, true)
  for (const props of [{ extra: 1 }, { plugin: 'Bad Id' }, { major: 0 }, { major: 1.5 }, { config: { a: { b: 1 } } }, { inputs: [] }]) {
    assert.equal(checkGraphShape(withPlugin(props)).ok, false, JSON.stringify(props))
  }
  const g = withPlugin()
  g.nodes.find((n) => n.id === 'plugin1')!.parts.ports = ['bad id']
  assert.equal(checkGraphShape(g).ok, false)
})

test('a good plugin block has no error; a missing, disabled or other-major plugin is flagged', () => {
  assert.deepEqual(errors(withPlugin(), withManifest()), [])
  assert.deepEqual(codes(withPlugin(), base, 'plugin-missing').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin(), { ...base, plugins: new Map() }, 'plugin-missing').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin(), withManifest(M1), 'plugin-major'), [])
  assert.deepEqual(codes(withPlugin(), withManifest(M2), 'plugin-major').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin(), withManifest(M2), 'plugin-missing'), [])
  assert.match(codes(withPlugin(), base, 'plugin-missing')[0].message, /mst-check/)
})

test('a read that is unbound, bound to a missing field or of the wrong type is plugin-input', () => {
  const ctx = withManifest()
  assert.deepEqual(codes(withPlugin({ inputs: {} }), ctx, 'plugin-input').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin({ inputs: { taxCode: 'khongCo' } }), ctx, 'plugin-input').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin({ inputs: { taxCode: 'soTien' } }), ctx, 'plugin-input').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin({ inputs: { taxCode: 'mst', unknown: 'mst' } }), ctx, 'plugin-input').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin(), ctx, 'plugin-input'), [])
})

test('a required config left unset or of the wrong type is plugin-config', () => {
  const ctx = withManifest()
  assert.deepEqual(codes(withPlugin({ config: {} }), ctx, 'plugin-config').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin({ config: { allowBranch: 'maybe' } }), ctx, 'plugin-config').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin({ config: { allowBranch: 'yes', nope: 'x' } }), ctx, 'plugin-config').map((f) => f.node), ['plugin1'])
  assert.deepEqual(codes(withPlugin(), ctx, 'plugin-config'), [])
})

test('data flow: a plugin makes pl_<id>_port and pl_<id>_<write>, and uses its bound fields', () => {
  const g = withPlugin()
  const n = g.nodes.find((x) => x.id === 'plugin1')!
  const ctx = withManifest()
  assert.deepEqual([...genOf(g, n, 'valid', ctx)].sort(), ['pl_plugin1_normalized', 'pl_plugin1_port'])
  assert.deepEqual([...genOf(g, n, 'valid', base)], ['pl_plugin1_port'])
  assert.deepEqual(usesOf(g, n, ctx), [{ var: 'mst', optionalOk: false }])
  // a rule-free check: an approval after the plugin may read the write
  const gg = withPlugin()
  gg.edges = gg.edges.filter((e) => e.id !== 'f4')
  gg.nodes.find((x) => x.id === 'screen1')!.timer = null;
  (gg.nodes.find((x) => x.id === 'approval1') as ApprovalNode).props.groupFrom = 'pl_plugin1_normalized';
  (gg.nodes.find((x) => x.id === 'approval1') as ApprovalNode).props.groups = null
  assert.deepEqual(flowFindings(gg, ctx).filter((f) => f.code === 'undefined-var' && f.var === 'pl_plugin1_normalized'), [])
})

test('try: the plugin step leaves by the manifest tryResult port, or by the chosen one, and sets its writes', async () => {
  const g = withPlugin()
  const run = { plugins: new Map([[topicOf(M1), M1]]) }
  const vars: CanvasTypedVar[] = [{ name: 'mst', type: 'string', value: '0101234567' }]
  const table = async () => []
  const a = await walkGraph(g, { ...run, variables: vars }, table)
  assert.equal(a.stoppedAt, null)
  assert.ok(a.path.some((p) => p.node === 'approval1'))
  const step = a.path.find((p) => p.node === 'plugin1')!
  assert.equal(step.port, 'valid')
  const b = await walkGraph(g, { ...run, pluginPorts: { plugin1: 'invalid' }, variables: vars }, table)
  assert.equal(b.path.find((p) => p.node === 'plugin1')!.port, 'invalid')
  assert.equal(b.outcome, 'rejected')
})

test('a plugin node id with "-" or "." is a shape finding, not a 500', () => {
  const g = withPlugin()
  g.nodes.find((n) => n.id === 'plugin1')!.id = 'plugin-1'
  assert.equal(checkGraphShape(g).ok, false)
})

test('schema 2 preserves the selected operation and exact version across Canvas, publication and simulation', async () => {
  const training: PluginManifest = JSON.parse(readFileSync(new URL('../../plugins/__tests__/fixtures/training-tools.json', import.meta.url), 'utf8'))
  const ctx = withManifest(training)
  const props = { plugin: training.id, version: training.version, operation: 'checkCode', config: { format: 'digits' }, inputs: { code: 'mst' } }
  const g = withPlugin(props)
  assert.deepEqual(errors(g, ctx), [])
  const pkg = write(g)
  const roundTrip = read(pkg, ctx)
  assert.deepEqual(roundTrip.nodes.find((n) => n.id === 'plugin1')?.props, { major: 1, ...props })
  const publish = (graph: CanvasGraph) => {
    const { bpmn, dmns } = write(graph)
    validatePackage({ bpmn, dmns: Object.values(dmns) }, SOURCES, undefined, ctx.plugins)
  }
  assert.doesNotThrow(() => publish(g))
  for (const mismatch of [{ operation: 'unknown' }, { version: '1.0.1' }, { operation: 'estimate' }, { config: { format: 'bad' } }]) {
    const bad = withPlugin({ ...props, ...mismatch })
    assert.ok(errors(bad, ctx).length)
    assert.throws(() => publish(bad), /thao tác|thiết lập|chưa chọn dữ liệu/)
  }
  assert.equal(checkGraphShape(withPlugin({ ...props, version: null })).ok, false)
  const run = await walkGraph(g, { plugins: ctx.plugins, variables: [{ name: 'mst', type: 'string', value: '001' }] }, async () => [])
  assert.equal(run.path.find((p) => p.node === 'plugin1')?.port, 'valid')
})
