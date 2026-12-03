// SPDX-License-Identifier: Apache-2.0
// The write block (Liên thông, luồng ghi) round-trips through BPMN, and the canvas refuses it anywhere but after the last approval
// on the way to "Được duyệt", or before it names a source, a key and its columns.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { graphToPackage } from '../write.ts'
import { packageToGraph } from '../read.ts'
import { checkGraph } from '../check.ts'
import { remapGraph } from '../import.ts'
import { availableTemplates } from '../../workflow/templates.ts'
import { SOURCES as BASE } from '../../../test/support/test-sources.ts'
import type { CanvasEdge, CanvasGraph, CanvasWriteProps, StartNode, WriteNode } from '../types.ts'

const NCC = { view: 'ngoai_nha_cung_cap', nhan: 'Nhà cung cấp (phần mềm Mua hàng)', phong_ban: 'Phòng Mua hàng', ca_nhan: false, cot_nhom_duyet: [],
  cot: { ma_so_thue: { nhan: 'Mã số thuế', kieu: 'text', thu_tu: 1 }, ten_nha_cung_cap: { nhan: 'Tên', kieu: 'text', thu_tu: 2 }, ngan_hang: { nhan: 'Ngân hàng', kieu: 'text', thu_tu: 3 } } }
const SOURCES = { ...BASE, ngoai_nha_cung_cap: NCC }
const ctx = { sources: SOURCES, templates: availableTemplates(), roles: null, callerGroups: [], isNewKey: false }
const WRITE: CanvasWriteProps = { view: 'ngoai_nha_cung_cap', op: 'them', key: { column: 'ma_so_thue', from: 'maSoThue' },
  fields: [{ column: 'ten_nha_cung_cap', from: 'title', value: null }, { column: 'ngan_hang', from: null, value: 'Vietcombank' }] }
const minimal = (): CanvasGraph => JSON.parse(readFileSync(new URL('./fixtures/minimal.json', import.meta.url), 'utf8'))
const edge = (id: string, source: string, port: string, target: string): CanvasEdge => ({ id, source, port, target, label: '' })

// minimal.json: start → lookup1 → rule1 → screen1 → approval1 (duyet → issue1 → end-approved; tu-choi → end-rejected).
// where: the edge the write block is put on.
function withWrite(where: 'afterApproval' | 'beforeApproval' | 'onRefusal', props: CanvasWriteProps = WRITE): CanvasGraph {
  const g = minimal();
  (g.nodes[0] as StartNode).props.fields.push({ id: 'maSoThue', name: 'Mã số thuế', type: 'string', required: true })
  g.nodes.push({ id: 'write1', kind: 'write', name: 'Ghi vào dữ liệu phòng ban', position: { x: 0, y: 200 }, size: { w: 240, h: 96 }, doc: '', props, parts: {}, timer: null })
  const e = g.edges.find((x) => x.id === { afterApproval: 'f8', beforeApproval: 'f1', onRefusal: 'f7' }[where])!
  g.edges.push(edge('fw', 'write1', 'out', e.target))
  e.target = 'write1'
  return g
}
const codes = (g: CanvasGraph, code: string) => checkGraph(g, ctx).findings.filter((f) => f.code === code)

test('a write block becomes a ghi-du-lieu worker with its declaration, and reads back the same', () => {
  const g = withWrite('afterApproval')
  assert.deepEqual(checkGraph(g, ctx).findings.filter((f) => f.severity === 'error'), [])
  const pkg = graphToPackage(g, { sources: SOURCES })
  assert.match(pkg.bpmn, /<serviceTask id="write1" name="Ghi vào dữ liệu phòng ban" flowable:type="external-worker" flowable:topic="ghi-du-lieu"\/>/)
  assert.match(pkg.bpmn, /<dataObject id="ghi_write1" name="ghi_write1"/)
  const back = packageToGraph({ bpmn: pkg.bpmn, dmns: Object.entries(pkg.dmns).map(([name, xml]) => ({ name, xml })) }, ctx).graph
  assert.equal(back.viewOnly, null)
  assert.deepEqual(back.nodes.find((n) => n.id === 'write1')!.props, WRITE)
})

test('a write block reachable without an approval, or before a refusal, is an error', () => {
  assert.deepEqual(codes(withWrite('beforeApproval'), 'write-path').map((f) => f.node), ['write1'])
  assert.deepEqual(codes(withWrite('onRefusal'), 'write-path').map((f) => f.node), ['write1'])
  assert.deepEqual(codes(withWrite('afterApproval'), 'write-path'), [])
})

test('a write block names its source, key and columns; a source or column the catalog lacks is an error; its fields must exist', () => {
  assert.equal(codes(withWrite('afterApproval', { view: '', op: 'them', key: { column: '', from: '' }, fields: [] }), 'write-setup').length, 1)
  assert.equal(codes(withWrite('afterApproval', { ...WRITE, view: 'khong_co' }), 'write-setup').length, 1)
  assert.equal(codes(withWrite('afterApproval', { ...WRITE, fields: [{ column: 'khong_co', from: 'title', value: null }] }), 'write-setup').length, 1)
  assert.equal(codes(withWrite('afterApproval', { ...WRITE, fields: [{ column: 'ma_so_thue', from: 'title', value: null }] }), 'write-setup').length, 1, 'the key column twice')
  const unknownField = checkGraph(withWrite('afterApproval', { ...WRITE, key: { column: 'ma_so_thue', from: 'khongCo' } }), ctx).findings
  assert.ok(unknownField.some((f) => f.severity === 'error' && f.node === 'write1'), JSON.stringify(unknownField.map((f) => f.code)))
})

test('an optional field may leave a new row empty there, but not an edited one', () => {
  const optional = (op: 'them' | 'sua') => {
    const g = withWrite('afterApproval', { ...WRITE, op, fields: [{ column: 'ngan_hang', from: 'nganHang', value: null }] });
    (g.nodes[0] as StartNode).props.fields.push({ id: 'nganHang', name: 'Ngân hàng', type: 'string', required: false })
    return codes(g, 'undefined-var').map((f) => [f.node, f.var])
  }
  assert.deepEqual(optional('them'), [])
  assert.deepEqual(optional('sua'), [['write1', 'nganHang']])
})

test('an imported write block naming a source this install lacks is mapped like a lookup\'s source', () => {
  const pkg = graphToPackage(withWrite('afterApproval'), { sources: SOURCES })
  const { graph } = packageToGraph({ bpmn: pkg.bpmn, dmns: Object.entries(pkg.dmns).map(([name, xml]) => ({ name, xml })) }, { ...ctx, sources: BASE })
  assert.equal(graph.viewOnly, null)
  const u = graph.imports!.unresolved.find((x) => x.kind === 'source' && x.value === 'ngoai_nha_cung_cap')!
  assert.deepEqual(u.uses, [{ node: 'write1', path: 'props.view' }])
  const mapped = remapGraph(graph, { [u.id]: 'mh_ncc' })
  assert.equal((mapped.nodes.find((n) => n.id === 'write1') as WriteNode).props.view, 'mh_ncc')
})
