// SPDX-License-Identifier: Apache-2.0
// Tests of the Lookup, Screening and Issue inspector forms: the ops they emit and the offers they make.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedPage } from '../../../../dev/mount-sfc.mts'
import { checkGraphShape } from '../../../../../server/canvas/check.ts'
import { CATALOG } from './test-catalog.ts'
import { newBlockOps, newGraph } from '../model/blocks.ts'
import { applyOps } from '../model/ops.ts'
import { pick, labels, shown } from './pick.ts'
import type { CanvasGraph, CanvasLookup, CanvasNode, CanvasScreening, GraphOp, NodeKind } from '../model/types.ts'

const F = 'features/canvas/forms/'
function withBlock(kind: NodeKind, ops: GraphOp[] = []) {
  let g = applyOps(newGraph({ managers: [] }), ops)
  const { id, ops: add } = newBlockOps(g, kind, { x: 300, y: 0 })
  g = applyOps(g, add)
  return { g, node: g.nodes.find((n) => n.id === id)! }
}
async function emitted(file: string, { g, node }: { g: CanvasGraph; node: CanvasNode }, act: (page: MountedPage) => Promise<unknown>) {
  const lists: GraphOp[][] = []
  const page = await mountSfc(file, { spec: null, graph: g, node, catalog: CATALOG, onOps: (o: GraphOp[]) => lists.push(o) })
  await act(page)
  for (const ops of lists) assert.deepEqual(checkGraphShape(applyOps(g, ops)).findings, [], JSON.stringify(ops))
  return lists
}
const LK = { order: 1, name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }
const startFields = [{ id: 'muc1', name: 'Số tiền', type: 'long', required: true }, { id: 'muc2', name: 'Ghi chú', type: 'string', required: false }]
const setStart: GraphOp = { op: 'setProps', id: 'start', path: 'props.fields', value: startFields }
// Text fields a unit-keyed (don_vi) source can and cannot be keyed by.
const unitField = { id: 'dv', name: 'Đơn vị chịu chi', type: 'string', required: true, meaning: 'unit' }
const plainText = { id: 'tx', name: 'Mã đơn vị', type: 'enum', required: true, values: [] }
const moneyText = { id: 'mt', name: 'Tiền bằng chữ', type: 'string', required: true, meaning: 'amount' }

test('LookupForm: add names the lookup from initials, orders it last and keeps the sender as key', async () => {
  const dm = { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }
  const [a] = await emitted(`${F}LookupForm.vue`, withBlock('lookup', [{ op: 'setProcess', path: 'lookups', value: [LK] }]), async (p) => { await pick(p, 'i-lk-add', 'Định mức') })
  const [b] = await emitted(`${F}LookupForm.vue`, withBlock('lookup', [{ op: 'setProcess', path: 'lookups', value: [LK, dm] }]), async (p) => { await pick(p, 'i-lk-add', 'Định mức') })
  assert.deepEqual((a[0] as { value: CanvasLookup[] }).value[1], { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' })
  assert.equal((b[0] as { value: CanvasLookup[] }).value[2].name, 'dmx')
  assert.equal((b[0] as { value: CanvasLookup[] }).value[2].from, 'title') // the sender already keys dm
})

test('LookupForm: a personal source offers the sender and sender-keyed columns; a shared one also offers required start fields', async () => {
  const dm = { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }
  const fields = { ...setStart, value: [...startFields, unitField, plainText, moneyText] }
  const g = withBlock('lookup', [fields, { op: 'setProcess', path: 'lookups', value: [LK, dm] }])
  const page = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: g.g, node: g.node, catalog: CATALOG })
  assert.equal(page.need('i-lk0-col').props.value, 'Mã')
  assert.deepEqual(await labels(page, 'i-lk0-from'), ['Người gửi'])
  // Only values that can match the don_vi key: the number field, the amount-marked field and the employee's other columns are left out.
  assert.deepEqual(await labels(page, 'i-lk1-from'), ['Người gửi', 'Đơn vị chịu chi', 'Mã đơn vị'])
  // The shared column is not offered to a personal source; the one it already holds stays as a stale last option.
  const flipped = applyOps(g.g, [{ op: 'setProcess', path: 'lookups', value: [{ ...dm, order: 1, name: 'dm', from: 'muc1' }, { ...LK, order: 2, from: 'dm_don_vi' }] }])
  const p2 = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: flipped, node: g.node, catalog: CATALOG })
  assert.deepEqual(await labels(p2, 'i-lk1-from'), ['Người gửi', 'Định mức · Đơn vị (không còn dùng được)'])
})

test('LookupForm: an earlier lookup column is offered only to the source keyed by that same column', async () => {
  const dm = { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }
  const hs2 = { ...LK, order: 3, name: 'hs2' }
  const g = withBlock('lookup', [{ op: 'setProcess', path: 'lookups', value: [LK, dm, hs2] }])
  const page = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: g.g, node: g.node, catalog: CATALOG })
  // The unit-keyed ledger gets no employee column (Mã is not Đơn vị).
  // hs2 is the same source as hs: its own key read back from hs is an identity lookup, so it is not offered.
  // Its stored sender key repeats hs's, so it stays selectable but is marked as a duplicate.
  assert.deepEqual(await labels(page, 'i-lk2-from'), ['Người gửi (trùng với lần tra ở trên)'])
  assert.deepEqual(await labels(page, 'i-lk1-from'), ['Người gửi', 'Tiêu đề'])
  // Likewise the same shared source's own unit column is not offered back to it; a stored one stays as a stale option.
  const dm2 = { ...dm, order: 3, name: 'dm2', from: 'dm_don_vi' }
  const g2 = withBlock('lookup', [{ op: 'setProcess', path: 'lookups', value: [LK, dm, dm2] }])
  const p2 = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: g2.g, node: g2.node, catalog: CATALOG })
  assert.deepEqual(await labels(p2, 'i-lk2-from'), ['Tiêu đề', 'Định mức · Đơn vị (không còn dùng được)'])
})

test('LookupForm: a source already traced by a value does not offer it again; Thêm nguồn hides an exhausted source; the default avoids the used value', async () => {
  const { defaultFrom, fromOptions, newFromOptions } = await import('../forms/lookup-options.ts')
  const dm = { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }
  const unit = { ...unitField }
  const fields = { ...setStart, value: [...startFields, unit] }
  // Personal source traced once by the sender: nothing is left for a second one.
  const one = withBlock('lookup', [{ op: 'setProcess', path: 'lookups', value: [LK] }])
  assert.deepEqual(newFromOptions(one.g, CATALOG, 'ho_so'), [])
  const page = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: one.g, node: one.node, catalog: CATALOG })
  assert.deepEqual(await labels(page, 'i-lk-add'), ['Định mức'])
  // The existing lookup keeps its own source in its Nguồn select.
  assert.ok((await labels(page, 'i-lk0-view')).includes('Hồ sơ nhân viên'))
  // A shared source traced by the sender can still be keyed by the unit start field or an earlier unit column.
  const two = withBlock('lookup', [fields, { op: 'setProcess', path: 'lookups', value: [LK, dm] }])
  assert.deepEqual(fromOptions(two.g, CATALOG, 1).map((o) => o.value), ['initiator', 'dv'])
  assert.deepEqual(newFromOptions(two.g, CATALOG, 'dinh_muc').map((o) => o.value), ['dv'])
  assert.equal(defaultFrom(two.g, CATALOG, 'dinh_muc'), 'dv')
  assert.deepEqual(await labels(await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: two.g, node: two.node, catalog: CATALOG }), 'i-lk-add'), ['Định mức'])
  // The default is the first unused option when the preferred one is taken (the unit field already keys a dm).
  const used = withBlock('lookup', [fields, { op: 'setProcess', path: 'lookups', value: [LK, { ...dm, from: 'dv' }] }])
  assert.equal(defaultFrom(used.g, CATALOG, 'dinh_muc'), 'initiator')
})

test('LookupForm: each lookup lists what the step adds, by human names', async () => {
  const g = withBlock('lookup', [{ op: 'setProcess', path: 'lookups', value: [LK, { ...LK, order: 2, name: 'zz', view: 'khong_co' }] }])
  const page = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: g.g, node: g.node, catalog: CATALOG })
  const adds = page.need('i-lk-0-adds')
  assert.match(adds.text, /Sau bước này có thêm:/)
  for (const w of ['Mã', 'Họ tên', 'Nhóm duyệt', 'Hồ sơ nhân viên: có dữ liệu']) assert.ok(adds.text.includes(w), w)
  assert.throws(() => page.need('i-lk-1-adds'))
})

test('LookupForm: change source and key, remove with its screening context', async () => {
  const dm = { order: 2, name: 'dm', view: 'dinh_muc', column: 'don_vi', from: 'initiator' }
  const base = withBlock('screening', [{ ...setStart, value: [...startFields, unitField] }, { op: 'setProcess', path: 'lookups', value: [LK, dm] }])
  const g = applyOps(base.g, [{ op: 'setProcess', path: 'screening.context', value: ['hs_ten', 'dm_con_lai'] }])
  const [a, b, c] = await emitted(`${F}LookupForm.vue`, { g, node: base.node }, async (p) => {
    await pick(p, 'i-lk1-view', 'Hồ sơ nhân viên')
    await pick(p, 'i-lk1-from', 'Đơn vị chịu chi')
    assert.equal(p.need('i-lk0-del').props['aria-label'], 'Bỏ nguồn Hồ sơ nhân viên')
    await p.click('i-lk1-del')
  })
  assert.deepEqual((a[0] as { value: CanvasLookup[] }).value[1], { order: 2, name: 'dm', view: 'ho_so', column: 'ma', from: 'initiator' })
  assert.equal((b[0] as { value: CanvasLookup[] }).value[1].from, 'dv')
  assert.deepEqual((c[0] as { value: CanvasLookup[] }).value, [LK])
  assert.deepEqual(c[1], { op: 'setProcess', path: 'screening.context', value: ['hs_ten'] })
})

test('ScreeningForm: lines, field and context checkboxes, the attachment switch', async () => {
  const made = withBlock('screening', [setStart, { op: 'setProcess', path: 'lookups', value: [LK] }])
  const lk = newBlockOps(made.g, 'lookup', { x: 100, y: 0 })
  const linked = applyOps(made.g, [...lk.ops, { op: 'addEdge', edge: { id: 'e-a', source: 'start', port: 'out', target: lk.id, label: '' } }, { op: 'addEdge', edge: { id: 'e-b', source: lk.id, port: 'out', target: made.node.id, label: '' } }])
  const base = { g: linked, node: linked.nodes.find((n) => n.id === made.node.id)! }
  const lists = await emitted(`${F}ScreeningForm.vue`, base, async (p) => {
    assert.match(p.text, /Hồ sơ nhân viên · Họ tên/)
    await p.change('i-sc-criteria', ' một \n\nhai ')
    await p.change('i-sc-normal', 'bình thường')
    await p.check('i-sc-f-muc2')
    await p.check('i-sc-c-hs_ten')
    assert.equal(p.need('i-sc-att').props.disabled, true)
  })
  assert.deepEqual((lists[0][0] as { value: CanvasScreening }).value.criteria, ['một', 'hai'])
  assert.deepEqual((lists[1][0] as { value: CanvasScreening }).value.normal, ['bình thường'])
  assert.deepEqual((lists[2][0] as { value: CanvasScreening }).value.fields, ['muc2'])
  assert.deepEqual((lists[3][0] as { value: CanvasScreening }).value.context, ['hs_ten'])
  // a stored entry that no longer reaches this block stays listed and checked
  const stale = applyOps(linked, [{ op: 'setProcess', path: 'screening.context', value: ['old_col'] }])
  const sp = await mountSfc(`${F}ScreeningForm.vue`, { spec: null, graph: stale, node: stale.nodes.find((n) => n.id === made.node.id), catalog: CATALOG })
  assert.equal(sp.need('i-sc-c-old_col').props.checked, true)
  assert.match(sp.text, /Dữ liệu cũ \(không còn dùng được\)/)
  const withFile = withBlock('screening', [{ op: 'setProps', id: 'start', path: 'props.fields', value: [{ id: 'muc1', name: 'Tệp', type: 'file', required: true }] }])
  const [att] = await emitted(`${F}ScreeningForm.vue`, withFile, (p) => p.check('i-sc-att'))
  assert.equal((att[0] as { value: CanvasScreening }).value.attachment, true)
})

test('IssueForm: the template is chosen from the catalog and the ledger is only shown', async () => {
  const base = withBlock('issue')
  const [a] = await emitted(`${F}IssueForm.vue`, base, (p) => pick(p, 'i-doc-template', 'Phiếu phê duyệt'))
  assert.deepEqual(a[0], { op: 'setProcess', path: 'document', value: { template: 'phieu-phe-duyet', ledger: null } })
  const none = await mountSfc(`${F}IssueForm.vue`, { spec: null, graph: base.g, node: base.node, catalog: CATALOG })
  assert.match(none.text, /Không dùng sổ định mức/)
  const g = applyOps(base.g, [
    { op: 'setProps', id: 'start', path: 'props.fields', value: [{ id: 'muc1', name: 'Số tiền', type: 'long', required: true }, { id: 'muc2', name: 'Đơn vị tính', type: 'string', required: true }] },
    { op: 'setProcess', path: 'document', value: { template: null, ledger: { amount: 'muc1', unit: 'muc2' } } },
  ])
  const led = await mountSfc(`${F}IssueForm.vue`, { spec: null, graph: g, node: base.node, catalog: CATALOG })
  assert.match(led.text, /Sổ định mức: Số tiền theo Đơn vị tính/)
})

test('IssueForm: the preview button opens the page only once a template is chosen', async () => {
  const base = withBlock('issue')
  const none = await mountSfc(`${F}IssueForm.vue`, { spec: null, graph: base.g, node: base.node, catalog: CATALOG })
  assert.match(none.text, /Chưa chọn mẫu văn bản/)
  assert.equal(none.find((n) => (n.props as { id?: string })?.id === 'i-doc-preview'), null)
  const g = applyOps(base.g, [{ op: 'setProcess', path: 'document', value: { template: 'phieu-phe-duyet', ledger: null } }])
  const page = await mountSfc(`${F}IssueForm.vue`, { spec: null, graph: g, node: base.node, catalog: CATALOG })
  assert.equal(page.find((n) => (n.props as { id?: string })?.id === 'dp-page'), null)
  await page.click('i-doc-preview')
  assert.ok(page.need('dp-page'))
  assert.match(page.need('dp-title').text + page.need('dp-process').text, /PHIẾU PHÊ DUYỆT«Tên quy trình»/)
  assert.match(page.text, /CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM/)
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
  const lists: GraphOp[][] = []
  const page = await mountSfc(`${F}LookupForm.vue`, { spec: null, graph: g, node: base.node, catalog: cat, onOps: (o: GraphOp[]) => lists.push(o) })
  assert.equal(page.need('i-lk0-del').props['aria-label'], 'Bỏ nguồn Hồ sơ nhân viên')
  assert.equal(page.need('i-lk1-del').props['aria-label'], 'Bỏ nguồn Hồ sơ nhân viên')
  await pick(page, 'i-lk-add', 'La')
  assert.equal(shown(page, 'i-lk-add'), 'Chọn nguồn…')
  assert.equal((lists[0][0] as { value: CanvasLookup[] }).value[2].column, 'x')
  await pick(page, 'i-lk0-view', 'Định mức')
  assert.deepEqual(lists[1][1], { op: 'setProcess', path: 'screening.context', value: ['b_ten'] })
})

test('LookupForm: a shared source keyed by unit defaults "Tra theo" to the start field meaning unit', async () => {
  const unit = { id: 'dv', name: 'Đơn vị chịu chi', type: 'string', required: true, meaning: 'unit' }
  const [a] = await emitted(`${F}LookupForm.vue`, withBlock('lookup', [{ op: 'setProps', id: 'start', path: 'props.fields', value: [...startFields, unit] }]), async (p) => { await pick(p, 'i-lk-add', 'Định mức') })
  assert.equal((a[0] as { value: CanvasLookup[] }).value[0].from, 'dv')
  const [b] = await emitted(`${F}LookupForm.vue`, withBlock('lookup'), async (p) => { await pick(p, 'i-lk-add', 'Định mức') })
  assert.equal((b[0] as { value: CanvasLookup[] }).value[0].from, 'initiator')
})

test('LookupForm: every bundled shared source keyed by a unit-like column is covered by KEY_MEANING', async () => {
  const { SOURCES, BASE_SOURCES } = await import('../../../../../test/support/test-sources.ts')
  const { readFileSync } = await import('node:fs')
  const covered = [...readFileSync(new URL('../model/lookup-key.ts', import.meta.url), 'utf8').match(/KEY_MEANING = \{([^}]*)\}/)![1].matchAll(/(\w+):/g)].map((m) => m[1])
  for (const s of [...Object.values(SOURCES), ...Object.values(BASE_SOURCES)].filter((x) => x.ca_nhan === false)) {
    const key = Object.entries(s.cot).sort((a, b) => a[1]!.thu_tu! - b[1]!.thu_tu!)[0][0]
    if (/don_vi|unit/.test(key)) assert.ok(covered.includes(key), `${s.view} is keyed by ${key}, which KEY_MEANING does not know`)
  }
})

test('IssueForm: an unknown template code is named, not reported as unchosen, and has no preview button', async () => {
  const { g, node } = withBlock('issue', [{ op: 'setProcess', path: 'document', value: { template: 'cu', ledger: null } }])
  const page = await mountSfc(`${F}IssueForm.vue`, { spec: null, graph: g, node, catalog: CATALOG })
  assert.match(page.need('i-doc-nopreview').text, /^Mẫu không còn trong hệ thống, hãy chọn mẫu khác$/)
  assert.equal(page.el('i-doc-preview'), null)
})
