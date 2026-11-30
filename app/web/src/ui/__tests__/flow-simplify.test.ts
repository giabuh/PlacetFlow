// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { parseXml } from '../../../../server/workflow/bpmn.ts'
import { flowGraph, graphJson } from '../../../../server/workflow/progress.ts'
import { simplifyGraph, timerText, type FlowEdge, type FlowGraph, type FlowNode } from '../flow-simplify.ts'

const FILES = ['processes/xac-nhan-sinh-vien.bpmn20.xml', 'processes/duyet-de-cuong.bpmn20.xml', 'processes/duyet-to-trinh.bpmn20.xml', 'examples/de-nghi-chung/de-nghi-chung.bpmn20.xml']
const n = (id: string, kind = 'userTask', extra: Partial<FlowNode> = {}): FlowNode => ({ id, kind, name: id, ...extra })
const g = (nodes: FlowNode[], edges: FlowEdge[]): FlowGraph => ({ start: nodes[0].id, nodes, edges })
const ids = (graph: FlowGraph) => graph.nodes.map((x) => x.id)
const pairs = (graph: FlowGraph) => graph.edges.map((e) => `${e.from}>${e.to}${e.label ? ` ${e.label}` : ''}`)

test('timer folds into its host', () => {
  const { graph } = simplifyGraph(g([n('screen'), n('t', 'boundaryEvent', { name: '', attachedTo: 'screen', duration: 'PT2M' }), n('g')],
    [{ from: 'screen', to: 'g' }, { from: 'screen', to: 't' }, { from: 't', to: 'g' }]))
  assert.deepEqual(ids(graph), ['screen', 'g'])
  assert.equal(graph.nodes[0].timer, 'tối đa 2 phút')
  assert.deepEqual(pairs(graph), ['screen>g'])
})

test('a timer to elsewhere keeps a Hết giờ edge', () => {
  const { graph } = simplifyGraph(g([n('screen'), n('t', 'boundaryEvent', { name: '', attachedTo: 'screen' }), n('g'), n('x')],
    [{ from: 'screen', to: 'g' }, { from: 'screen', to: 't' }, { from: 't', to: 'x' }]))
  assert.deepEqual(pairs(graph), ['screen>g', 'screen>x Hết giờ'])
  assert.equal(graph.nodes[0].timer, undefined)
})

test('unnamed single-input gateway folds into its predecessor; named or two-input stays', () => {
  const gw = n('gw', 'exclusiveGateway', { name: '' })
  const { graph } = simplifyGraph(g([n('r'), gw, n('a'), n('e')], [{ from: 'r', to: 'gw' }, { from: 'gw', to: 'a', label: 'Duyệt' }, { from: 'gw', to: 'e', label: 'Từ chối' }]))
  assert.deepEqual(pairs(graph), ['r>a Duyệt', 'r>e Từ chối'])
  const named = simplifyGraph(g([n('r'), { ...gw, name: 'Ok?' }, n('a')], [{ from: 'r', to: 'gw' }, { from: 'gw', to: 'a' }]))
  assert.ok(ids(named.graph).includes('gw'))
  const two = simplifyGraph(g([n('r'), n('q'), gw, n('a')], [{ from: 'r', to: 'gw' }, { from: 'q', to: 'gw' }, { from: 'gw', to: 'a' }]))
  assert.ok(ids(two.graph).includes('gw'))
})

test('compact groups auto chains', () => {
  const svc = (id: string, extra?: Partial<FlowNode>) => n(id, 'serviceTask', extra)
  const chain = g([n('s', 'startEvent'), svc('l'), svc('d'), n('r')], [{ from: 's', to: 'l' }, { from: 'l', to: 'd' }, { from: 'd', to: 'r' }])
  const { graph } = simplifyGraph(chain)
  assert.deepEqual(graph.nodes[1], { id: 'l', kind: 'group', name: 'Hệ thống kiểm tra', members: ['l', 'd'], memberNames: ['l', 'd'] })
  assert.deepEqual(pairs(graph), ['s>l', 'l>r'])
  assert.deepEqual(ids(simplifyGraph(chain, { detail: true }).graph), ['s', 'l', 'd', 'r'])
  const one = g([n('s', 'startEvent'), svc('l'), n('r')], [{ from: 's', to: 'l' }, { from: 'l', to: 'r' }])
  assert.deepEqual(ids(simplifyGraph(one).graph), ['s', 'l', 'r'])
  const issue = g([n('s', 'startEvent'), svc('l'), svc('d', { issue: true }), n('r')], [{ from: 's', to: 'l' }, { from: 'l', to: 'd' }, { from: 'd', to: 'r' }])
  assert.ok(simplifyGraph(issue).graph.nodes.every((x) => x.kind !== 'group'))
})

test('compact folds the supplement', () => {
  const sup = g([n('r'), n('sup', 'userTask', { supplement: true }), n('l', 'serviceTask')], [{ from: 'r', to: 'sup', label: 'Bổ sung' }, { from: 'sup', to: 'l' }])
  assert.deepEqual(pairs(simplifyGraph(sup).graph), ['r>l Bổ sung → người gửi sửa lại'])
  assert.ok(!ids(simplifyGraph(sup).graph).includes('sup'))
  assert.ok(ids(simplifyGraph(sup, { detail: true }).graph).includes('sup'))
})

test('resolve maps member, boundary, folded gateway, folded supplement, unknown', () => {
  const nodes = [n('s', 'startEvent'), n('l', 'serviceTask'), n('d', 'serviceTask'), n('t', 'boundaryEvent', { attachedTo: 'd' }), n('r'), n('gw', 'exclusiveGateway', { name: '' }), n('a'), n('sup', 'userTask', { supplement: true })]
  const { resolve } = simplifyGraph(g(nodes, [{ from: 's', to: 'l' }, { from: 'l', to: 'd' }, { from: 'd', to: 't' }, { from: 'd', to: 'r' }, { from: 't', to: 'r' },
    { from: 'r', to: 'gw' }, { from: 'gw', to: 'a' }, { from: 'gw', to: 'sup', label: 'Bổ sung' }, { from: 'sup', to: 'l' }]))
  assert.deepEqual(['d', 'l', 't', 'gw', 'sup', 'nope', null].map(resolve), ['l', 'l', 'l', 'r', null, null, null])
})

test('does not mutate and is deterministic', () => {
  const deep = <T extends object>(o: T): T => { Object.values(o).forEach((v) => v && typeof v === 'object' && deep(v)); return Object.freeze(o) }
  const input = deep(g([n('s', 'startEvent'), n('a', 'serviceTask'), n('b', 'serviceTask'), n('t', 'boundaryEvent', { attachedTo: 'b', duration: 'PT1H' }), n('gw', 'exclusiveGateway', { name: '' }), n('e', 'endEvent')],
    [{ from: 's', to: 'a' }, { from: 'a', to: 'b' }, { from: 'b', to: 't' }, { from: 't', to: 'gw' }, { from: 'b', to: 'gw' }, { from: 'gw', to: 'e' }]))
  for (const detail of [false, true]) assert.deepEqual(simplifyGraph(input, { detail }).graph, simplifyGraph(input, { detail }).graph)
})

for (const f of FILES) {
  test(`${f}: real process simplifies and every id resolves`, () => {
    const input = graphJson(flowGraph(parseXml(readFileSync(new URL(`../../../../${f}`, import.meta.url), 'utf8'))))
    const { graph, resolve } = simplifyGraph(input)
    const out = new Set(ids(graph))
    assert.ok(graph.nodes.every((x) => x.kind !== 'boundaryEvent'))
    for (const x of graph.nodes) {
      if (x.kind.endsWith('Gateway') && !x.name) assert.notEqual(graph.edges.filter((e) => e.to === x.id).length, 1, `${x.id} should have folded`)
    }
    for (const x of input.nodes) {
      const r = resolve(x.id)
      assert.ok(r === null ? x.supplement : out.has(r), `${x.id} -> ${r}`)
    }
  })
}

test('never leaves two edges with the same from>to; a label is kept', () => {
  const gw = n('gw', 'exclusiveGateway', { name: '' })
  const { graph } = simplifyGraph(g([n('r'), gw, n('a')], [{ from: 'r', to: 'a' }, { from: 'r', to: 'gw' }, { from: 'gw', to: 'a', label: 'Duyệt' }]))
  assert.deepEqual(pairs(graph), ['r>a Duyệt'])
  const sup = simplifyGraph(g([n('r'), n('sup', 'userTask', { supplement: true }), n('l')], [{ from: 'r', to: 'l', label: 'Đạt' }, { from: 'r', to: 'sup' }, { from: 'sup', to: 'l' }]))
  assert.deepEqual(pairs(sup.graph), ['r>l Đạt'])
})

test('boundary without attachedTo takes its host from the single incoming edge', () => {
  const { graph, resolve } = simplifyGraph(g([n('screen'), n('t', 'boundaryEvent', { name: '', duration: 'PT1H' }), n('g')],
    [{ from: 'screen', to: 'g' }, { from: 'screen', to: 't' }, { from: 't', to: 'g' }]))
  assert.deepEqual(ids(graph), ['screen', 'g'])
  assert.equal(graph.nodes[0].timer, 'tối đa 1 giờ')
  assert.equal(resolve('t'), 'screen')
})

test('a group inherits a member timer', () => {
  const svc = (id: string, extra?: Partial<FlowNode>) => n(id, 'serviceTask', extra)
  const { graph } = simplifyGraph(g([n('s', 'startEvent'), svc('l'), svc('d'), n('t', 'boundaryEvent', { attachedTo: 'd', duration: 'PT2M' }), n('r')],
    [{ from: 's', to: 'l' }, { from: 'l', to: 'd' }, { from: 'd', to: 'r' }, { from: 'd', to: 't' }, { from: 't', to: 'r' }]))
  assert.equal(graph.nodes[1].timer, 'tối đa 2 phút')
  assert.deepEqual(pairs(graph), ['s>l', 'l>r'])
})

test('timerText', () => {
  assert.deepEqual(['PT2M', 'PT1H', 'PT1H30M', 'PT45S', 'P1D', undefined].map(timerText),
    ['tối đa 2 phút', 'tối đa 1 giờ', 'tối đa 1 giờ 30 phút', 'tối đa 45 giây', 'có hẹn giờ', 'có hẹn giờ'])
})
