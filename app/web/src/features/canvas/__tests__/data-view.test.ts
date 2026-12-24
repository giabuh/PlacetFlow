// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dataMapOf } from '../../../../../server/canvas/flow.ts'
import { applyConfig } from '../../../core/terms.ts'
import { blockData, isSystem, labelOf, reviewerSees, variablesOf } from '../model/data-view.ts'
import type { CanvasGraph } from '../model/types.ts'

const graph: CanvasGraph = JSON.parse(readFileSync(new URL('../../../../../server/canvas/__tests__/fixtures/minimal.json', import.meta.url), 'utf8'))
const col = (thu_tu: number) => ({ kieu: 'text', thu_tu })
const sources = { can_bo: { cot: { ma_cb: col(1), ho_ten: col(2), don_vi: col(3), nhom_truong_don_vi: col(4) }, ca_nhan: true, cot_nhom_duyet: ['nhom_truong_don_vi'] },
  don_vi: { cot: { ma: col(1), ten: col(2) }, ca_nhan: false, cot_nhom_duyet: [] } }
const map = dataMapOf(graph, { sources, templates: [], roles: null, callerGroups: [], isNewKey: false })
const catalog = { sources: [{ view: 'can_bo', nhan: 'Cán bộ', cot: { ho_ten: { nhan: 'Họ tên', thu_tu: 2 } } }] }

test('variablesOf is sorted by name and carries personal', () => {
  const v = variablesOf(map)
  assert.deepEqual(v.map((x) => x.name), Object.keys(map).sort())
  assert.equal(v.find((x) => x.name === 'cb_ho_ten')!.personal, true)
})

test('blockData lists what a block produces and uses', () => {
  const d = blockData(map, 'lookup1')
  assert.ok(d.produces.includes('cb_ho_ten'))
  assert.ok(d.uses.includes('initiator'))
})

test('reviewerSees: variables written before the block, without the internal ones', () => {
  const target = graph.nodes.find((n) => n.kind === 'issue' || n.kind === 'end')!.id
  const seen = reviewerSees(graph, map, target)
  assert.ok(seen.includes('cb_ho_ten'))
  assert.ok(!seen.includes('initiator') && !seen.includes('cb_found'))
  assert.deepEqual(reviewerSees(graph, map, 'start'), [])
  const known = { sources: [{ view: 'can_bo', nhan: 'Cán bộ', cot: {}, cot_nhom_duyet: ['nhom_truong_don_vi'] }] }
  const shown = reviewerSees(graph, map, target, known as unknown as Parameters<typeof reviewerSees>[3])
  assert.ok(shown.includes('cb_ho_ten') && !shown.includes('cb_nhom_truong_don_vi') && !shown.includes('cb_ma_cb'), shown.join())
})

test('labelOf: field name, source · column, never the raw name', () => {
  assert.equal(labelOf(graph, catalog, 'soTien'), 'Số tiền')
  const bare = { sources: [{ view: 'can_bo', nhan: 'Cán bộ', cot: { ho_ten: { thu_tu: 2 } } }] }
  assert.equal(labelOf(graph, bare, 'cb_ho_ten'), 'Cán bộ · Cột chưa đặt tên')
  assert.equal(labelOf(graph, { sources: [] }, 'cb_ho_ten'), 'Nguồn không còn trong hệ thống')
  assert.equal(labelOf(graph, catalog, 'cb_ho_ten'), 'Cán bộ · Họ tên')
  assert.equal(labelOf(graph, catalog, 'totally_unknown'), 'Dữ liệu cũ (không còn dùng được)')
})

test('labelOf: system variables read as plain Vietnamese', () => {
  assert.equal(labelOf(graph, catalog, 'decision'), 'Kết quả duyệt')
  assert.equal(labelOf(graph, catalog, 'initiator'), 'Người gửi')
  assert.equal(labelOf(graph, catalog, 'ruleOk'), 'Đạt quy tắc')
  assert.equal(labelOf(graph, catalog, 'screeningCriteria'), 'Cách nhận xét: tiêu chí')
})

test('labelOf: <node>_by, <lookup>_found and lookup_N_<name> patterns', () => {
  const node = graph.nodes.find((n) => n.kind === 'approval' || n.kind === 'approvalTask')!
  assert.equal(labelOf(graph, catalog, `${node.id}_by`), `Người xử lý: ${node.name || node.id}`)
  assert.equal(labelOf(graph, catalog, 'ghost_by'), 'Người xử lý')
  const l = graph.lookups[0]
  assert.equal(labelOf(graph, catalog, `${l.name}_found`), `${catalog.sources.find((s) => s.view === l.view)?.nhan ?? l.name}: có dữ liệu`)
  assert.equal(labelOf(graph, catalog, `lookup_1_${l.name}`), `Cấu hình tra cứu: ${catalog.sources.find((s) => s.view === l.view)?.nhan ?? l.name}`)
  const g2 = { ...graph, tables: [{ outputs: [{ name: 'mucPhi', label: 'Mức phí' }] }] } as unknown as CanvasGraph
  assert.equal(labelOf(g2, catalog, 'mucPhi'), 'Mức phí')
})

test('isSystem: engine-filled variables only', () => {
  const l = graph.lookups[0]
  for (const n of ['decision', 'initiator', 'x_by', `${l.name}_found`, `lookup_1_${l.name}`]) assert.equal(isSystem(graph, n), true, n)
  for (const n of ['soTien', 'cb_ho_ten', 'unknown']) assert.equal(isSystem(graph, n), false, n)
  assert.equal(isSystem({ ...graph, tables: [{ outputs: [{ name: 'decision' }] }] } as unknown as CanvasGraph, 'decision'), false)
})

test('labelOf follows the current org words (a school)', () => {
  applyConfig({ terms: { nguoiGui: 'phụ huynh', vanBan: 'quyết định', phongBan: 'tổ bộ môn' } })
  try {
    assert.equal(labelOf(graph, catalog, 'initiator'), 'Phụ huynh')
    assert.equal(labelOf(graph, catalog, 'documentTemplate'), 'Mẫu quyết định')
    assert.equal(labelOf(graph, catalog, 'phongBan'), 'Tổ bộ môn phụ trách')
  } finally {
    applyConfig({})
  }
  assert.equal(labelOf(graph, catalog, 'initiator'), 'Người gửi')
})
