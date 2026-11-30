// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { docPreviewOf } from '../model/doc-preview.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import type { CanvasGraph } from '../model/types.ts'

const catalog = { templates: [{ code: 'phieu-phe-duyet', label: 'Phiếu phê duyệt', title: 'PHIẾU PHÊ DUYỆT' }] }
const add = (g: CanvasGraph, kind: string, from: string): CanvasGraph => {
  const { id, ops } = newBlockOps(g, kind, { x: 300, y: 0 })
  return applyOps(g, [...ops, { op: 'addEdge', edge: { id: `e-${id}`, source: from, port: 'out', target: id, label: '' } }])
}

test('docPreviewOf: title, process, start fields and the approvals in flow order, all as placeholders', () => {
  let g = applyOps(newGraph({ managers: [] }), [
    { op: 'setProcess', path: 'process.name', value: 'Mua sắm' },
    { op: 'setProcess', path: 'document', value: { template: 'phieu-phe-duyet', ledger: null } },
    { op: 'setProps', id: 'start', path: 'props.fields', value: [{ id: 'muc1', name: 'Số tiền', type: 'long', required: true }] }])
  g = add(g, 'approval', 'start')
  const a1 = g.nodes.at(-1)!
  g = add(g, 'approval', a1.id)
  const p = docPreviewOf(g, catalog)
  assert.equal(p.title, 'PHIẾU PHÊ DUYỆT')
  assert.equal(p.process, 'Mua sắm')
  assert.deepEqual(p.fields, [{ label: 'Số tiền', value: '«Số tiền»' }])
  assert.deepEqual(p.trail.map((x) => x.label), [a1.name, g.nodes.at(-1)!.name])
  assert.equal(p.trail[0].value, 'Duyệt · «người duyệt»')
})

test('docPreviewOf: no template chosen gives a null title; an old catalog without title falls back to the label', () => {
  assert.equal(docPreviewOf(newGraph({ managers: [] }), catalog).title, null)
  const g = applyOps(newGraph({ managers: [] }), [{ op: 'setProcess', path: 'document', value: { template: 'x', ledger: null } }])
  assert.equal(docPreviewOf(g, { templates: [{ code: 'x', label: 'Nhãn' }] }).title, 'Nhãn')
})

test('docPreviewOf: an orphan approval stays out of the trail and an unnamed field out of the content', () => {
  let g = applyOps(newGraph({ managers: [] }), [{ op: 'setProps', id: 'start', path: 'props.fields', value: [{ id: 'a', name: '', type: 'string', required: true }, { id: 'b', name: 'Lý do', type: 'string', required: true }] }])
  g = add(g, 'approval', 'start')
  const linked = g.nodes.at(-1)!
  g = applyOps(g, newBlockOps(g, 'approval', { x: 600, y: 200 }).ops)
  const p = docPreviewOf(g, catalog)
  assert.deepEqual(p.trail.map((x) => x.label), [linked.name])
  assert.deepEqual(p.fields.map((x) => x.label), ['Lý do'])
})
