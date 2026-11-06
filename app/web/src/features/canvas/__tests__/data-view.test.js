// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dataMapOf } from '../../../../../server/canvas/flow.js'
import { blockData, labelOf, reviewerSees, variablesOf } from '../model/data-view.js'

const graph = JSON.parse(readFileSync(new URL('../../../../../server/canvas/__tests__/fixtures/minimal.json', import.meta.url), 'utf8'))
const col = (thu_tu) => ({ kieu: 'text', thu_tu })
const sources = { can_bo: { cot: { ma_cb: col(1), ho_ten: col(2), don_vi: col(3), nhom_truong_don_vi: col(4) }, ca_nhan: true, cot_nhom_duyet: ['nhom_truong_don_vi'] },
  don_vi: { cot: { ma: col(1), ten: col(2) }, ca_nhan: false, cot_nhom_duyet: [] } }
const map = dataMapOf(graph, { sources, templates: [], roles: null, callerGroups: [], isNewKey: false })
const catalog = { sources: [{ view: 'can_bo', nhan: 'Cán bộ', cot: { ho_ten: { nhan: 'Họ tên', thu_tu: 2 } } }] }

test('variablesOf is sorted by name and carries personal', () => {
  const v = variablesOf(map)
  assert.deepEqual(v.map((x) => x.name), Object.keys(map).sort())
  assert.equal(v.find((x) => x.name === 'cb_ho_ten').personal, true)
})

test('blockData lists what a block produces and uses', () => {
  const d = blockData(map, 'lookup1')
  assert.ok(d.produces.includes('cb_ho_ten'))
  assert.ok(d.uses.includes('initiator'))
})

test('reviewerSees: variables written before the block, without the internal ones', () => {
  const target = graph.nodes.find((n) => n.kind === 'issue' || n.kind === 'end').id
  const seen = reviewerSees(graph, map, target)
  assert.ok(seen.includes('cb_ho_ten'))
  assert.ok(!seen.includes('initiator') && !seen.includes('cb_found'))
  assert.deepEqual(reviewerSees(graph, map, 'start'), [])
})

test('labelOf: field name, source · column, else the name itself', () => {
  assert.equal(labelOf(graph, catalog, 'soTien'), 'Số tiền')
  const bare = { sources: [{ view: 'can_bo', nhan: 'Cán bộ', cot: { ho_ten: { thu_tu: 2 } } }] }
  assert.equal(labelOf(graph, bare, 'cb_ho_ten'), 'Cán bộ · ho_ten')
  assert.equal(labelOf(graph, catalog, 'cb_ho_ten'), 'Cán bộ · Họ tên')
  assert.equal(labelOf(graph, catalog, 'decision'), 'decision')
})
