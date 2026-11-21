// SPDX-License-Identifier: Apache-2.0
// The readiness checklist: the status chip counts what is left to do, and each row names its block.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc } from '../../../../dev/mount-sfc.mjs'

const STATUS = 'features/canvas/components/StatusBar.vue'
const LIST = 'features/canvas/components/FindingList.vue'
const err = (m) => ({ severity: 'error', code: 'e', message: m })
const warn = { severity: 'warning', code: 'not-found-unhandled', node: 'a', var: 'v', message: 'Cảnh báo' }

test('StatusBar: only errors are jobs left; warnings do not make it contradict itself', async () => {
  const page = await mountSfc(STATUS, { findings: [err('A'), err('B'), warn], answered: true })
  assert.equal(page.need('c-todo').text.trim(), 'Còn 2 việc trước khi triển khai')
  assert.ok(!/Sẵn sàng triển khai/.test(page.text))
})

test('StatusBar: warnings alone are ready, with a separate "N lưu ý" button that opens the list', async () => {
  const opened = []
  const page = await mountSfc(STATUS, { findings: [warn], answered: true, onOpen: () => opened.push(1) })
  assert.match(page.text, /Sẵn sàng triển khai/)
  assert.doesNotMatch(page.text, /Còn \d+ việc/)
  assert.equal(page.need('c-todo').text.trim(), '1 lưu ý')
  await page.click('c-todo')
  assert.equal(opened.length, 1)
})

test('StatusBar: no findings is ready and shows no chip', async () => {
  const page = await mountSfc(STATUS, { findings: [], answered: true })
  assert.ok(!page.el('c-todo'))
  assert.match(page.text, /Sẵn sàng triển khai/)
})

test('FindingList: rows name their block, lead there, and offer the fix by its real action name', async () => {
  const fixed = { severity: 'error', code: 'e', node: 'a', message: 'Thiếu nhóm duyệt', fix: { id: 'f', label: 'Gợi ý', ops: [{ op: 'removeEdge', id: 'f1' }] } }
  const graph = { nodes: [{ id: 'a', name: 'Duyệt hồ sơ' }] }
  const ev = []
  const page = await mountSfc(LIST, { findings: [warn, fixed], graph, onPick: (f) => ev.push(f.message), onFix: (o) => ev.push(o) })
  assert.match(page.text, /Duyệt hồ sơ/)
  assert.match(page.text, /Đi tới/)
  assert.match(page.text, /Gợi ý/)
  assert.doesNotMatch(page.text, /Sửa giúp tôi/)
  assert.equal(page.need('c-finding-0').props['aria-label'], 'Đi tới: Duyệt hồ sơ')
  assert.equal(page.need('c-finding-0-fix').props['aria-label'], 'Gợi ý')
  await page.click('c-finding-0')
  await page.click('c-finding-0-fix')
  assert.deepEqual(ev, ['Thiếu nhóm duyệt', [{ op: 'removeEdge', id: 'f1' }]])
})

test('FindingList: Esc and a click outside close it, a click on the status bar button does not', async () => {
  const listeners = {}
  // mountSfc assigns its own document: a setter that ignores it keeps this recorder.
  const recorder = { addEventListener: (n, f) => { listeners[n] = f }, removeEventListener: (n) => { delete listeners[n] } }
  Object.defineProperty(globalThis, 'document', { configurable: true, get: () => recorder, set() {} })
  try {
    const closed = []
    await mountSfc('features/canvas/components/FindingList.vue', { spec: null, findings: [], onClose: () => closed.push(1) })
    listeners.keydown({ key: 'Enter' })
    assert.equal(closed.length, 0)
    listeners.keydown({ key: 'Escape', defaultPrevented: true })
    assert.equal(closed.length, 0, 'a dialog above already took this Esc')
    recorder.querySelector = () => ({})
    listeners.keydown({ key: 'Escape' })
    assert.equal(closed.length, 0, 'a modal dialog is open')
    delete recorder.querySelector
    listeners.keydown({ key: 'Escape' })
    assert.equal(closed.length, 1)
    listeners.pointerdown({ target: { closest: () => ({}) } })
    assert.equal(closed.length, 1, 'the status bar button toggles it itself')
    listeners.pointerdown({ target: { closest: () => null } })
    assert.equal(closed.length, 2)
  } finally { delete globalThis.document }
})

test('FindingList: expands first required item with draft-derived lookup suggestions or missing-data guidance, collapses rest, and toggles technical details', async () => {
  const catalog = {
    roles: [{ ma: 'hanh-chinh', ten: 'Hành chính' }],
    sources: [
      { view: 'can_bo', nhan: 'Hồ sơ nhân viên', ca_nhan: true, cot: { ma_cb: { nhan: 'Mã nhân viên', kieu: 'text', thu_tu: 1 }, don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 2 } } },
      { view: 'dinh_muc_con_lai', nhan: 'Định mức ngân sách còn lại', ca_nhan: false, cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, con_lai: { nhan: 'Còn lại', kieu: 'number', thu_tu: 2 } } },
      { view: 'ekg_ngan_sach', nhan: 'Chỉ số ngân sách từ đồ thị', ca_nhan: false, cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 } } },
    ],
  }
  const f1 = { severity: 'error', code: 'lookup-key-match', var: 'dm', message: 'Nguồn "Định mức ngân sách còn lại" dò theo cột "Đơn vị" nhưng giá trị "Số tiền" khác loại nên không bao giờ tìm thấy' }
  const f2 = { severity: 'error', code: 'lookup-key-match', var: 'cs', message: 'Nguồn "Chỉ số ngân sách từ đồ thị" dò theo cột "Đơn vị" nhưng giá trị "Số tiền" khác loại nên không bao giờ tìm thấy' }
  const withUnit = {
    nodes: [{ id: 'start', kind: 'start', props: { fields: [{ id: 'title', name: 'Nội dung đề nghị', type: 'string', required: true }, { id: 'soTien', name: 'Số tiền', type: 'long', required: true }, { id: 'donVi', name: 'Đơn vị chịu chi', type: 'string', required: true, meaning: 'unit' }] } }, { id: 'lookup', kind: 'lookup', name: 'Tra dữ liệu', props: {} }],
    lookups: [
      { order: 1, name: 'cb', view: 'can_bo', column: 'ma_cb', from: 'initiator' },
      { order: 2, name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'soTien' },
      { order: 3, name: 'cs', view: 'ekg_ngan_sach', column: 'don_vi', from: 'soTien' },
    ],
  }
  const p1 = await mountSfc(LIST, { findings: [f1, f2], graph: withUnit, catalog })
  assert.match(p1.text, /Chọn đơn vị để tra ngân sách/)
  assert.match(p1.text, /Đơn vị chịu chi/)
  assert.doesNotMatch(p1.text, /Nội dung đề nghị/, 'does not suggest request title as a budget unit')
  assert.match(p1.text, /Biểu mẫu người gửi/)
  assert.match(p1.text, /Hồ sơ nhân viên/)
  assert.match(p1.text, /Chi tiết kỹ thuật/)

  // When draft has NO compatible unit field, say clearly what data must be added
  const withoutUnit = {
    nodes: [{ id: 'start', kind: 'start', props: { fields: [{ id: 'soTien', name: 'Số tiền', type: 'long', required: true }] } }, { id: 'lookup', kind: 'lookup', name: 'Tra dữ liệu', props: {} }],
    lookups: [{ order: 1, name: 'dm', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'soTien' }],
  }
  const p2 = await mountSfc(LIST, { findings: [f1], graph: withoutUnit, catalog })
  assert.match(p2.text, /chưa có mục.*tương thích|bổ sung/i)
  assert.doesNotMatch(p2.text, /Mục tương thích đang có trong bản nháp/)
})

test('FindingList: real quick fix action labels and deploy permission consequence notice on starters-empty', async () => {
  const starters = { severity: 'error', code: 'starters-empty', message: 'Hãy chọn nhóm được gửi, hoặc để mọi người cùng gửi' }
  const page = await mountSfc(LIST, { findings: [starters, warn], graph: { nodes: [{ id: 'a', name: 'Luật' }] } })
  const textOf = (n) => (n.text ?? '') + (n.children ?? []).map(textOf).join('')
  assert.match(textOf(page.need('c-finding-0-fix')), /Để mọi người cùng gửi/)
  assert.doesNotMatch(textOf(page.need('c-finding-0-fix')), /Sửa giúp tôi/)
  assert.match(page.text, /Tác động quyền khi triển khai/)
  assert.ok(page.el('c-finding-1-ack'), 'ackable warning keeps Đã hiểu')
  assert.ok(!page.el('c-finding-0-ack'), 'error never gets Đã hiểu')
})
