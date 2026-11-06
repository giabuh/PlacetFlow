// SPDX-License-Identifier: Apache-2.0
// Tests of the Lookup, Screening and Issue inspector forms: the ops they emit and the offers they make.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'
import { checkGraphShape } from '../../../../../server/canvas/check.js'
import { CATALOG } from './test-catalog.js'
import { newBlockOps, newGraph } from '../model/blocks.js'
import { applyOps } from '../model/ops.js'

const F = 'features/canvas/forms/'
function withBlock(kind, ops = []) {
  let g = applyOps(newGraph({ managers: [] }), ops)
  const { id, ops: add } = newBlockOps(g, kind, { x: 300, y: 0 })
  g = applyOps(g, add)
  return { g, node: g.nodes.find((n) => n.id === id) }
}
async function emitted(file, { g, node }, act) {
  const lists = []
  const page = await mountSfc(file, { spec: null, graph: g, node, catalog: CATALOG, onOps: (o) => lists.push(o) })
  await act(page)
  for (const ops of lists) assert.deepEqual(checkGraphShape(applyOps(g, ops)).findings, [], JSON.stringify(ops))
  return lists
}
const options = (page, id) => page.need(id).children.filter((o) => o.tag === 'option').map((o) => o.props.value)
const LK = { order: 1, name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }
const startFields = [{ id: 'muc1', name: 'Số tiền', type: 'long', required: true }, { id: 'muc2', name: 'Ghi chú', type: 'string', required: false }]
const setStart = { op: 'setProps', id: 'start', path: 'props.fields', value: startFields }

test('LookupForm: add names the lookup from initials, orders it last and keeps the sender as key', async () => {
  const [a, b] = await emitted(`${F}LookupForm.vue`, withBlock('lookup', [{ op: 'setProcess', path: 'lookups', value: [LK] }]), async (p) => {
    await p.change('i-lk-add', 'dinh_muc')
    await p.change('i-lk-add', 'ho_so')
  })
  assert.deepEqual(a[0].value[1], { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' })
  assert.equal(b[0].value[1].name, 'hsx')
})

test('LookupForm: a personal source offers the sender and sender-keyed columns; a shared one also offers required start fields', async () => {
  const dm = { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }
  const g = withBlock('lookup', [setStart, { op: 'setProcess', path: 'lookups', value: [LK, dm] }])
  const page = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: g.g, node: g.node, catalog: CATALOG })
  assert.equal(page.need('i-lk0-col').props.value, 'Mã')
  assert.deepEqual(options(page, 'i-lk0-from'), ['initiator'])
  assert.deepEqual(options(page, 'i-lk1-from'), ['initiator', 'muc1', 'hs_ma', 'hs_ten', 'hs_nhom_truong'])
  assert.match(page.text, /Mọi nguồn được đọc ở khối Tra dữ liệu đầu tiên\./)
  // The shared column is not offered to a personal source; the one it already holds stays as a stale last option.
  const flipped = applyOps(g.g, [{ op: 'setProcess', path: 'lookups', value: [{ ...dm, order: 1, name: 'dm', from: 'muc1' }, { ...LK, order: 2, from: 'dm_don_vi' }] }])
  const p2 = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: flipped, node: g.node, catalog: CATALOG })
  assert.deepEqual(options(p2, 'i-lk1-from'), ['initiator', 'dm_don_vi'])
  assert.equal(p2.need('i-lk1-from').children.filter((o) => o.tag === 'option').at(-1).props.value, 'dm_don_vi')
})

test('LookupForm: change source and key, remove with its screening context', async () => {
  const dm = { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }
  const base = withBlock('screening', [{ op: 'setProcess', path: 'lookups', value: [LK, dm] }])
  const g = applyOps(base.g, [{ op: 'setProcess', path: 'screening.context', value: ['hs_ten', 'dm_con_lai'] }])
  const [a, b, c] = await emitted(`${F}LookupForm.vue`, { g, node: base.node }, async (p) => {
    await p.change('i-lk1-view', 'ho_so')
    await p.change('i-lk1-from', 'hs_ten')
    assert.equal(p.need('i-lk0-del').props['aria-label'], 'Bỏ nguồn Hồ sơ nhân viên (hs)')
    await p.click('i-lk1-del')
  })
  assert.deepEqual(a[0].value[1], { order: 2, name: 'dm', view: 'ho_so', column: 'ma', from: 'initiator' })
  assert.equal(b[0].value[1].from, 'hs_ten')
  assert.deepEqual(c[0].value, [LK])
  assert.deepEqual(c[1], { op: 'setProcess', path: 'screening.context', value: ['hs_ten'] })
})

test('ScreeningForm: lines, field and context checkboxes, the attachment switch', async () => {
  const base = withBlock('screening', [setStart, { op: 'setProcess', path: 'lookups', value: [LK] }])
  const lists = await emitted(`${F}ScreeningForm.vue`, base, async (p) => {
    await p.change('i-sc-criteria', ' một \n\nhai ')
    await p.change('i-sc-normal', 'bình thường')
    await p.check('i-sc-f-muc2')
    await p.check('i-sc-c-hs_ten')
    assert.equal(p.need('i-sc-att').props.disabled, true)
  })
  assert.deepEqual(lists[0][0].value.criteria, ['một', 'hai'])
  assert.deepEqual(lists[1][0].value.normal, ['bình thường'])
  assert.deepEqual(lists[2][0].value.fields, ['muc2'])
  assert.deepEqual(lists[3][0].value.context, ['hs_ten'])
  const withFile = withBlock('screening', [{ op: 'setProps', id: 'start', path: 'props.fields', value: [{ id: 'muc1', name: 'Tệp', type: 'file', required: true }] }])
  const [att] = await emitted(`${F}ScreeningForm.vue`, withFile, (p) => p.check('i-sc-att'))
  assert.equal(att[0].value.attachment, true)
})

test('IssueForm: the template is chosen from the catalog and the ledger is only shown', async () => {
  const base = withBlock('issue')
  const [a] = await emitted(`${F}IssueForm.vue`, base, (p) => p.change('i-doc-template', 'phieu-phe-duyet'))
  assert.deepEqual(a[0], { op: 'setProcess', path: 'document', value: { template: 'phieu-phe-duyet', ledger: null } })
  const none = await mountSfc(`${F}IssueForm.vue`, { spec: null, graph: base.g, node: base.node, catalog: CATALOG })
  assert.match(none.text, /Không dùng sổ định mức/)
  const g = applyOps(base.g, [{ op: 'setProcess', path: 'document', value: { template: null, ledger: { amount: 'muc1', unit: 'muc2' } } }])
  const led = await mountSfc(`${F}IssueForm.vue`, { spec: null, graph: g, node: base.node, catalog: CATALOG })
  assert.match(led.text, /Sổ định mức: muc1 theo muc2/)
})

test('LookupForm: add is off at the limit, resets after a pick, falls back to the first column, cleans context on a source change', async () => {
  const many = Array.from({ length: 20 }, (_, i) => ({ order: i + 1, name: `l${'x'.repeat(i)}`, view: 'dinh_muc', column: 'don_vi', from: 'initiator' }))
  const full = withBlock('lookup', [{ op: 'setProcess', path: 'lookups', value: many }])
  const p = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: full.g, node: full.node, catalog: CATALOG })
  assert.equal(p.need('i-lk-add').props.disabled, true)
  const two = [{ ...LK, name: 'a' }, { ...LK, order: 2, name: 'b' }]
  const base = withBlock('screening', [{ op: 'setProcess', path: 'lookups', value: two }])
  const g = applyOps(base.g, [{ op: 'setProcess', path: 'screening.context', value: ['a_ten', 'b_ten'] }])
  const cat = { ...CATALOG, sources: [...CATALOG.sources, { view: 'la', nhan: 'La', ca_nhan: false, cot: { x: { nhan: 'X', kieu: 'text' }, y: { nhan: 'Y', kieu: 'text' } } }] }
  const lists = []
  const page = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: g, node: base.node, catalog: cat, onOps: (o) => lists.push(o) })
  assert.equal(page.need('i-lk0-del').props['aria-label'], 'Bỏ nguồn Hồ sơ nhân viên (a)')
  assert.equal(page.need('i-lk1-del').props['aria-label'], 'Bỏ nguồn Hồ sơ nhân viên (b)')
  await page.change('i-lk-add', 'la')
  assert.equal(page.need('i-lk-add').value, '')
  assert.equal(lists[0][0].value[2].column, 'x')
  await page.change('i-lk0-view', 'dinh_muc')
  assert.deepEqual(lists[1][1], { op: 'setProcess', path: 'screening.context', value: ['b_ten'] })
})
