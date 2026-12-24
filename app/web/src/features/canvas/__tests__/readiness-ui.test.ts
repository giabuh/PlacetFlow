// SPDX-License-Identifier: Apache-2.0
// The readiness checklist: the status chip counts what is left to do, and each row names its block.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mountSfc, type MountedElement } from '../../../../dev/mount-sfc.mts'
import type { CanvasGraph } from '../model/types.ts'

const STATUS = 'features/canvas/components/StatusBar.vue'
const LIST = 'features/canvas/components/FindingList.vue'
const err = (m: string) => ({ severity: 'error', code: 'e', message: m })
const warn = { severity: 'warning', code: 'not-found-unhandled', node: 'a', var: 'v', message: 'Cảnh báo' }

test('StatusBar: only errors are jobs left; warnings do not make it contradict itself', async () => {
  const page = await mountSfc(STATUS, { findings: [err('A'), err('B'), warn], answered: true })
  assert.equal(page.need('c-todo').text.trim(), 'Còn 2 việc trước khi đưa vào sử dụng')
  assert.ok(!/Sẵn sàng đưa vào sử dụng/.test(page.text))
})

test('StatusBar: warnings alone are ready, with a separate "N lưu ý" button that opens the list', async () => {
  const opened = []
  const page = await mountSfc(STATUS, { findings: [warn], answered: true, onOpen: () => opened.push(1) })
  assert.match(page.text, /Sẵn sàng đưa vào sử dụng/)
  assert.doesNotMatch(page.text, /Còn \d+ việc/)
  assert.equal(page.need('c-todo').text.trim(), '1 lưu ý')
  await page.click('c-todo')
  assert.equal(opened.length, 1)
})

test('StatusBar: no findings is ready and shows no chip', async () => {
  const page = await mountSfc(STATUS, { findings: [], answered: true })
  assert.ok(!page.el('c-todo'))
  assert.match(page.text, /Sẵn sàng đưa vào sử dụng/)
})

test('FindingList: rows name their block, lead there, and offer the fix by its real action name', async () => {
  const fixed = { severity: 'error', code: 'e', node: 'a', message: 'Thiếu nhóm duyệt', fix: { id: 'f', label: 'Gợi ý', ops: [{ op: 'removeEdge', id: 'f1' }] } }
  const graph = { nodes: [{ id: 'a', name: 'Duyệt hồ sơ' }] }
  const ev: unknown[] = []
  const page = await mountSfc(LIST, { findings: [warn, fixed], graph, onPick: (f: { message: string }) => ev.push(f.message), onFix: (o: unknown) => ev.push(o) })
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
  const listeners: Record<string, (e: unknown) => void> = {}
  // mountSfc assigns its own document: a setter that ignores it keeps this recorder.
  const recorder: { addEventListener: (n: string, f: (e: unknown) => void) => void; removeEventListener: (n: string) => void; querySelector?: () => unknown } = { addEventListener: (n, f) => { listeners[n] = f }, removeEventListener: (n) => { delete listeners[n] } }
  Object.defineProperty(globalThis, 'document', { configurable: true, get: () => recorder, set() {} })
  try {
    const closed: number[] = []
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
  } finally { delete (globalThis as { document?: unknown }).document }
})

test('FindingList: expands first required item with draft-derived lookup suggestions or missing-data guidance, collapses rest, and toggles technical details', async () => {
  const catalog = {
    roles: [{ ma: 'hanh-chinh', ten: 'Hành chính' }],
    sources: [
      { view: 'can_bo', nhan: 'Hồ sơ nhân viên', ca_nhan: true, cot: { ma_cb: { nhan: 'Mã nhân viên', kieu: 'text', thu_tu: 1 }, don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 2 } } },
      { view: 'dinh_muc_con_lai', nhan: 'Định mức ngân sách còn lại', ca_nhan: false, cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, con_lai: { nhan: 'Còn lại', kieu: 'number', thu_tu: 2 } } },
      { view: 'ekg_ngan_sach', nhan: 'Chỉ số ngân sách trong năm', ca_nhan: false, cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 } } },
    ],
  }
  const f1 = { severity: 'error', code: 'lookup-key-match', var: 'dm', message: 'Nguồn "Định mức ngân sách còn lại" dò theo cột "Đơn vị" nhưng giá trị "Số tiền" khác loại nên không bao giờ tìm thấy' }
  const f2 = { severity: 'error', code: 'lookup-key-match', var: 'cs', message: 'Nguồn "Chỉ số ngân sách trong năm" dò theo cột "Đơn vị" nhưng giá trị "Số tiền" khác loại nên không bao giờ tìm thấy' }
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

test('FindingList: real quick fix action labels, true collapse hiding actions/impact until expanded, and exact undo sentence', async () => {
  const approval = { severity: 'error', code: 'approval-group-missing', node: 'a', message: 'Bước "Trưởng phòng" chưa chọn nhóm' }
  const starters = { severity: 'error', code: 'starters-empty', message: 'Hãy chọn nhóm được gửi, hoặc để mọi người cùng gửi' }
  const page = await mountSfc(LIST, { findings: [approval, starters, warn], graph: { nodes: [{ id: 'a', kind: 'approval', name: 'Trưởng phòng', props: {} }] } })
  const textOf = (n: MountedElement): string => (n.text ?? '') + (n.children ?? []).map(textOf).join('')
  // While collapsed, starters-empty (row 1) and warn (row 2) keep ONLY title + open button: no quick-fix button, no yellow impact banner, no Đã hiểu
  assert.ok(page.el('c-finding-1'), 'collapsed starters card keeps its open button')
  assert.ok(!page.el('c-finding-1-fix'), 'collapsed starters card hides Để mọi người cùng gửi')
  assert.ok(!page.el('c-finding-1-impact'), 'collapsed starters card hides permission impact warning')
  assert.ok(!page.el('c-finding-2-ack'), 'collapsed warning card hides Đã hiểu')
  assert.ok(!page.el('c-finding-0-ack'), 'error never gets Đã hiểu')
  // Expanding row 1 shows quick-fix action and deploy consequence side-by-side with exact final sentence
  await page.click('c-finding-1-toggle')
  assert.match(textOf(page.need('c-finding-1-fix')), /Để mọi người cùng gửi/)
  assert.doesNotMatch(textOf(page.need('c-finding-1-fix')), /Sửa giúp tôi/)
  const impactText = textOf(page.need('c-finding-1-impact'))
  assert.match(impactText, /Tác động quyền khi đưa vào sử dụng/)
  assert.match(impactText, /Bạn có thể hoàn tác thay đổi này trong bản nháp\./)
  // Expanding row 2 (ackable warning) reveals Đã hiểu
  await page.click('c-finding-2-toggle')
  assert.ok(page.el('c-finding-2-ack'), 'expanded ackable warning shows Đã hiểu')
})

test('compatibleLookupFields: excludes transitive candidates from a broken lookup chain A -> B -> C', async () => {
  const { compatibleLookupFields } = await import('../model/finding-guide.ts')
  const catalog = {
    roles: [],
    sources: [
      { view: 'can_bo', nhan: 'Hồ sơ nhân viên', ca_nhan: true, cot: { ma_cb: { nhan: 'Mã nhân viên', kieu: 'text', thu_tu: 1 }, don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 2 } } },
      { view: 'dinh_muc_con_lai', nhan: 'Định mức ngân sách còn lại', ca_nhan: false, cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, con_lai: { nhan: 'Còn lại', kieu: 'number', thu_tu: 2 } } },
      { view: 'ekg_ngan_sach', nhan: 'Chỉ số ngân sách trong năm', ca_nhan: false, cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, ti_le: { nhan: 'Tỉ lệ', kieu: 'number', thu_tu: 2 } } },
      { view: 'ngan_sach_phong', nhan: 'Ngân sách phòng', ca_nhan: false, cot: { don_vi: { nhan: 'Đơn vị', kieu: 'text', thu_tu: 1 }, han_muc: { nhan: 'Hạn mức', kieu: 'number', thu_tu: 2 } } },
    ],
  }
  // Broken A (dinh_muc_con_lai from number soTien) -> B (ekg_ngan_sach from a_don_vi) -> C (ngan_sach_phong from soTien)
  const brokenChain = {
    nodes: [{ id: 'start', kind: 'start', props: { fields: [{ id: 'soTien', name: 'Số tiền', type: 'long', required: true }] } }, { id: 'lookup', kind: 'lookup', name: 'Tra dữ liệu', props: {} }],
    lookups: [
      { order: 1, name: 'a', view: 'dinh_muc_con_lai', column: 'don_vi', from: 'soTien' },
      { order: 2, name: 'b', view: 'ekg_ngan_sach', column: 'don_vi', from: 'a_don_vi' },
      { order: 3, name: 'c', view: 'ngan_sach_phong', column: 'don_vi', from: 'soTien' },
    ],
  }
  const brokenRes = compatibleLookupFields(brokenChain as unknown as CanvasGraph, catalog, 'c')
  assert.deepEqual(brokenRes.fields.map((f) => f.value), [], 'must not suggest b_don_vi when upstream A is broken')

  // Privacy-broken A (personal source keyed from form field instead of initiator) -> B -> C
  const privacyBroken = {
    nodes: [{ id: 'start', kind: 'start', props: { fields: [{ id: 'ma', name: 'Mã', type: 'string', required: true }, { id: 'soTien', name: 'Số tiền', type: 'long', required: true }] } }],
    lookups: [
      { order: 1, name: 'a', view: 'can_bo', column: 'ma_cb', from: 'ma' },
      { order: 2, name: 'b', view: 'ekg_ngan_sach', column: 'don_vi', from: 'a_don_vi' },
      { order: 3, name: 'c', view: 'ngan_sach_phong', column: 'don_vi', from: 'soTien' },
    ],
  }
  const privValues = compatibleLookupFields(privacyBroken as unknown as CanvasGraph, catalog, 'c').fields.map((f) => f.value)
  assert.ok(!privValues.includes('a_don_vi') && !privValues.includes('b_don_vi'), 'privacy-broken upstream chain must not suggest b_don_vi')

  // Healthy chain A (can_bo from initiator) -> B (ekg_ngan_sach from a_don_vi) -> C still suggests a_don_vi and b_don_vi
  const healthyChain = {
    nodes: [{ id: 'start', kind: 'start', props: { fields: [{ id: 'soTien', name: 'Số tiền', type: 'long', required: true }] } }],
    lookups: [
      { order: 1, name: 'a', view: 'can_bo', column: 'ma_cb', from: 'initiator' },
      { order: 2, name: 'b', view: 'ekg_ngan_sach', column: 'don_vi', from: 'a_don_vi' },
      { order: 3, name: 'c', view: 'ngan_sach_phong', column: 'don_vi', from: 'soTien' },
    ],
  }
  const healthyValues = compatibleLookupFields(healthyChain as unknown as CanvasGraph, catalog, 'c').fields.map((f) => f.value)
  assert.ok(healthyValues.includes('a_don_vi') && healthyValues.includes('b_don_vi'), 'healthy A -> B chain still suggests compatible outputs')
})

test('FindingList: legacy rule-table findings without table or row fields still render cleanly', async () => {
  const legacyChoice = { severity: 'error', code: 'choice-gone', row: 'r1', var: 'loai', message: 'Quy tắc 1 của bảng "Bảng cũ" so với một lựa chọn đã bị xoá khỏi "Loại".' }
  const legacyCell = { severity: 'error', code: 'table-cell', message: 'Ô "abc" ở quy tắc 1 của bảng "Bảng cũ" viết chưa đúng: hãy chọn lại' }
  const page = await mountSfc(LIST, { findings: [legacyChoice, legacyCell], graph: { nodes: [], tables: [] } })
  assert.match(page.text, /Bảng cũ/)
  assert.ok(page.el('c-finding-0'))
  assert.ok(page.el('c-finding-1'))
})

test('FindingList: renders plain-language guidance for form fields, edges/ports, issue/write/import/system codes, and keeps raw message for unknown codes', async () => {
  const graph = {
    nodes: [
      { id: 'start', kind: 'start', name: 'Người gửi nộp hồ sơ', props: { fields: [{ id: 'soTien', name: 'Số tiền chi', type: 'long', required: false, meaning: 'amount' }] } },
      { id: 'approval1', kind: 'approval', name: 'Trưởng phòng duyệt', props: { decisions: ['duyet', 'tu-choi'] } },
      { id: 'issue1', kind: 'issue', name: 'Cấp phiếu', props: {} },
    ],
    edges: [{ id: 'e1', source: 'approval1', port: 'duyet', target: 'start', label: '' }],
    tables: [],
    lookups: [],
    imports: { unresolved: [{ id: 'u1', kind: 'group', value: 'phong-cu', lookup: null, uses: [], mappedTo: null }] },
  }
  const fField = { severity: 'error', code: 'field-meaning-amount', node: 'start', field: 'soTien', message: 'Số tiền phải là một mục kiểu số và bắt buộc' }
  const fPort = { severity: 'error', code: 'port-open', node: 'approval1', port: 'tu-choi', message: 'Đường "Từ chối" của bước "Trưởng phòng duyệt" chưa nối tiếp nên hồ sơ sẽ dừng ở đây: hãy nối tới một bước' }
  const fUnres = { severity: 'error', code: 'unresolved', entryId: 'u1', message: 'Nhóm duyệt "phong-cu" của gói đã nạp chưa có trong đơn vị này: hãy chọn nhóm thay thế' }
  const fUnknown = { severity: 'error', code: 'brand-new-unknown-code', message: 'Thông báo gốc của mã chưa biết' }

  const p1 = await mountSfc(LIST, { findings: [fField, fPort, fUnres], graph })
  assert.match(p1.text, /Số tiền chi/, 'names the exact form field')
  assert.match(p1.text, /Mở mục biểu mẫu|Sửa mục/)
  assert.match(p1.text, /Trưởng phòng duyệt/)
  assert.match(p1.text, /Chọn nhóm thay thế|Ghép mục nhập/)

  const p2 = await mountSfc(LIST, { findings: [fUnknown], graph })
  assert.match(p2.text, /Thông báo gốc của mã chưa biết/, 'unknown code preserves raw message verbatim')
})
