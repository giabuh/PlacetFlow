// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { PALETTE, newBlockOps, newGraph, titleOf } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { portsOf } from '../model/contract.ts'
import { summaryOf } from '../model/summary.ts'
import { describeFinding } from '../model/finding-guide.ts'
import { manifestOf, pluginChoices } from '../forms/plugin-options.ts'
import { emptyTry, tryBody, tryInputs } from '../model/try-state.ts'
import { words } from '../../../core/terms.ts'
import { checkGraphShape } from '../../../../../server/canvas/shape.ts'
import type { CatalogPlugin, PluginNode, StartNode } from '../model/types.ts'

const mst: CatalogPlugin = {
  id: 'mst-check', version: '1.2.0', title: 'Kiểm tra mã số thuế', description: 'Tra mã số thuế của nhà cung cấp',
  config: [{ id: 'mode', label: 'Chế độ', type: 'enum', required: true, options: [{ value: 'strict', label: 'Chặt' }] }],
  reads: [{ id: 'mst', label: 'Mã số thuế', type: 'string' }, { id: 'amount', label: 'Số tiền', type: 'long' }],
  writes: [], ports: [{ id: 'ok', label: 'Hợp lệ' }, { id: 'bad', label: 'Không hợp lệ' }], tryResult: { port: 'ok', writes: {} }, egress: ['tracuu.gdt.gov.vn'],
}
const catalog = { sources: [], roles: [], templates: [], plugins: [mst] }
const dropped = () => {
  const g = newGraph({ managers: [] })
  const { id, ops } = newBlockOps(g, 'plugin:mst-check', { x: 0, y: 0 }, { catalog })
  return { id, graph: applyOps(g, ops) }
}

test('palette: Plugin group only with plugins', () => {
  assert.equal(PALETTE(words, []).some((g) => g.group === 'Tiện ích mở rộng'), false)
  const last = PALETTE(words, [mst]).at(-1)
  assert.equal(PALETTE(words, [mst]).findIndex((g) => g.group === 'Tiện ích mở rộng'), PALETTE(words, [mst]).findIndex((g) => g.group === 'Hệ thống') + 1)
  assert.ok(last)
  const g = PALETTE(words, [mst]).find((x) => x.group === 'Tiện ích mở rộng')!
  assert.deepEqual(g.blocks, [{ kind: 'plugin', plugin: 'mst-check', title: mst.title, desc: mst.description, tag: 'mst-check@1.2.0' }])
})

test('a dropped plugin block passes the shape gate and carries the manifest ports', () => {
  const { id, graph } = dropped()
  assert.deepEqual(checkGraphShape(graph).findings, [])
  const n = graph.nodes.find((x) => x.id === id) as PluginNode
  assert.deepEqual([n.props.plugin, n.props.major, n.name], ['mst-check', 1, mst.title])
  assert.deepEqual(portsOf(n), ['ok', 'bad'])
  assert.equal(titleOf('plugin'), 'Tiện ích mở rộng')
})

test('explicit extra builds the same block', () => {
  const g = newGraph({ managers: [] })
  const { ops } = newBlockOps(g, 'plugin', { x: 0, y: 0 }, { plugin: 'mst-check', major: 1, ports: ['ok'], title: 'X' })
  assert.deepEqual(checkGraphShape(applyOps(g, ops)).findings, [])
})

test('manifestOf matches id and major', () => {
  const { id, graph } = dropped()
  const n = graph.nodes.find((x) => x.id === id) as PluginNode
  assert.equal(manifestOf(catalog, n), mst)
  assert.equal(manifestOf({ plugins: [] }, n), null)
  assert.equal(manifestOf({}, n), null)
  assert.equal(manifestOf(catalog, { props: { plugin: 'mst-check', major: 2 } } as PluginNode), null)
})

test('pluginChoices keeps matching start fields only', () => {
  const g = newGraph({ managers: [] })
  ;(g.nodes[0] as StartNode).props.fields = [
    { id: 'title', name: 'Tiêu đề', type: 'string', required: true }, { id: 'doc', name: 'Tệp', type: 'file', required: false },
    { id: 'sum', name: 'Tiền', type: 'long', required: false },
  ]
  assert.deepEqual(pluginChoices(g, mst.reads[0]), [{ value: 'title', label: 'Tiêu đề' }])
  assert.deepEqual(pluginChoices(g, mst.reads[1]), [{ value: 'sum', label: 'Tiền' }])
})

test('summary: title, then a prompt per unbound read', () => {
  const { id, graph } = dropped()
  const n = graph.nodes.find((x) => x.id === id) as PluginNode
  const lines = summaryOf(n, graph, catalog).lines.map((l) => l.text)
  assert.deepEqual(lines, [mst.title, 'Chưa chọn mục cho Mã số thuế', 'Chưa chọn mục cho Số tiền'])
  n.props.inputs = { mst: 'title' }
  assert.deepEqual(summaryOf(n, graph, catalog).lines.map((l) => l.text), [mst.title, 'Chưa chọn mục cho Số tiền'])
})

test('summary without the manifest still renders, with a Vietnamese prompt', () => {
  const { id, graph } = dropped()
  const n = graph.nodes.find((x) => x.id === id) as PluginNode
  const lines = summaryOf(n, graph, { ...catalog, plugins: [] }).lines
  assert.deepEqual(lines.map((l) => l.text), ['mst-check@1', 'Tiện ích chưa cài hoặc đang tắt'])
})

test('every plugin-* code has a Vietnamese guide', () => {
  const { id, graph } = dropped()
  for (const code of ['plugin-missing', 'plugin-major', 'plugin-input', 'plugin-config']) {
    const guide = describeFinding({ code, node: id, message: 'm', severity: 'error' }, graph, catalog)
    assert.match(guide.title, /[ạăâêôơưđáàảãéèíìóòúùýỳ]/i, code)
    assert.ok(guide.actionLabel, code)
  }
})

test('try: a port choice per plugin step, sent only when chosen', () => {
  const { id, graph } = dropped()
  const inputs = tryInputs(graph, catalog)
  assert.deepEqual(inputs.plugins, [{ id, name: mst.title, sample: mst.tryResult, ports: [{ value: 'ok', label: 'Hợp lệ' }, { value: 'bad', label: 'Không hợp lệ' }] }])
  assert.equal('pluginPorts' in tryBody(graph, 1, inputs, emptyTry()), false)
  const state = { ...emptyTry(), pluginPorts: { [id]: 'bad', ghost: 'x' } }
  assert.deepEqual(tryBody(graph, 1, inputs, state).pluginPorts, { [id]: 'bad' })
  assert.equal(tryInputs(graph, { ...catalog, plugins: [] }).plugins.length, 0)
})

test('two actions from one plugin have distinct tokens, settings and output ports', async () => {
  const { catalogOperations } = await import('../../../../../server/plugins/operations.ts')
  const { readFileSync } = await import('node:fs')
  const manifest = JSON.parse(readFileSync(new URL('../../../../../server/plugins/__tests__/fixtures/training-tools.json', import.meta.url), 'utf8'))
  const plugins = catalogOperations(manifest)
  const items = PALETTE(words, plugins).find((g) => g.group === 'Tiện ích mở rộng')!.blocks
  assert.deepEqual(items.map((item) => item.plugin), ['training-tools:estimate', 'training-tools:checkCode'])
  let graph = newGraph({ managers: [] })
  for (const [index, item] of items.entries()) {
    const { id, ops } = newBlockOps(graph, 'plugin:' + item.plugin, { x: 0, y: 0 }, { catalog: { plugins } })
    graph = applyOps(graph, ops)
    const node = graph.nodes.find((n) => n.id === id) as PluginNode
    assert.equal(node.props.version, '1.0.0')
    assert.equal(node.props.operation, plugins[index].operation)
    assert.deepEqual(node.parts.ports, plugins[index].ports.map((p) => p.id))
    assert.deepEqual(manifestOf({ plugins }, node)?.config, plugins[index].config)
    assert.equal(manifestOf({ plugins }, { ...node, props: { ...node.props, version: '2.0.0' } }), null)
  }
  assert.equal(checkGraphShape(graph).ok, true)
})
