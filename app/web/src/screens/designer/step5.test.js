// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mjs'
import { emptySpec, setMarkedColumn, setDoneIsEnough } from './form-state.js'
import { CATALOG } from './test-catalog.js'

const LOOKUPS = [{ name: 'hs', view: 'ho_so', column: 'ma', from: 'initiator' }]
const D = ['duyet', 'tu-choi', 'bo-sung']
const render = (over) => renderSfc('screens/designer/Step5Approvals.vue', { spec: { ...emptySpec(), lookups: LOOKUPS, ...over }, catalog: CATALOG, errors: over.errors ?? [] })
const staff = () => ({ ...emptySpec(), lookups: LOOKUPS, approvals: [{ id: 'buoc1Review', name: 'Trưởng đơn vị', group: [], decisions: D }, { id: 'buoc2Review', name: 'Ban Giám đốc', group: ['ban-giam-doc'], decisions: D }] })

test('each step has its name, groups, a marked column choice and "Yêu cầu bổ sung"', async () => {
  const html = await render({ approvals: staff().approvals })
  for (const label of ['Tên cấp duyệt', 'Nhóm cố định', 'Theo cột được đánh dấu', 'Cho phép Yêu cầu bổ sung', 'Thêm cấp duyệt']) assert.ok(html.includes(label), label)
  const [first, second] = html.split('id="d-step-1-name"')
  assert.doesNotMatch(tagWith(first, 'value="ban-giam-doc"'), /checked/)
  assert.match(tagWith(second, 'value="ban-giam-doc"'), /checked/)
})

test('the marked pattern shows its guard read-only, with the switch on and the next step labelled', async () => {
  const html = await render(setMarkedColumn(staff(), 0, 'hs_nhom_truong'))
  assert.match(html, /Chỉ chạy khi tìm thấy dữ liệu/)
  assert.match(html, /Duyệt xong là đủ/)
  assert.match(tagWith(html, 'id="d-step-0-done"'), /checked/)
  assert.match(html, /Khi không tìm thấy/)
  assert.doesNotMatch(html.split('id="d-step-1-')[0], /id="d-step-0-only"/, 'the pattern writes its own condition')
})

test('with the switch off the next step is not the fallback', async () => {
  const html = await render(setDoneIsEnough(setMarkedColumn(staff(), 0, 'hs_nhom_truong'), 0, false))
  assert.doesNotMatch(tagWith(html, 'id="d-step-0-done"'), /checked/)
  assert.doesNotMatch(html, /Khi không tìm thấy/)
})

test('no marked column to choose: the choice says where one comes from', async () => {
  const html = await render({ lookups: [], approvals: staff().approvals })
  assert.match(html, /Chọn một nguồn có cột nhóm duyệt ở bước 3/)
})

test('escalateIf and ledger written by hand show read-only in words, with no switch and no id', async () => {
  const html = await render({
    fields: [{ id: 'tien', name: 'Số tiền', type: 'long', required: true }],
    routing: { cases: [{ when: [{ var: 'hs_found', op: '==', value: false }], value: 'cao', reason: 'Lý do' }], default: 'thuong' },
    approvals: [{ id: 'aReview', name: 'A', groupFrom: 'hs_nhom_truong', decisions: D, onlyIf: { var: 'capDuyet', value: 'thuong' }, escalateIf: { var: 'capDuyet', value: 'cao' } }, { id: 'bReview', name: 'B', group: ['ban-giam-doc'], decisions: D }],
    document: { template: 'phieu-phe-duyet', ledger: { amount: 'tien', unit: 'hs_ten' } },
  })
  assert.match(html, /Sau khi duyệt, chỉ chuyển sang cấp sau khi nhánh là cao/)
  assert.match(html, /Cấp này chỉ chạy khi nhánh là thuong/)
  assert.match(html, /Sổ định mức: số tiền lấy từ Số tiền, đơn vị lấy từ Hồ sơ nhân viên: Họ tên/)
  assert.doesNotMatch(html, /id="d-step-0-done"/)
  assert.doesNotMatch(html, /escalateIf|ledger|capDuyet/)
})

test('routing cards are in order, with a default and the same conditions', async () => {
  const html = await render({ approvals: staff().approvals, routing: { cases: [{ when: [{ var: 'hs_found', op: '==', value: false }], value: 'cao', reason: 'Không rõ' }], default: 'thuong' } })
  for (const label of ['Chọn cấp duyệt theo điều kiện', 'thì đi nhánh', 'Vì', 'Còn lại đi nhánh', 'Thêm nhánh']) assert.ok(html.includes(label), label)
})

test('the last step never offers a condition unless it has one to remove', async () => {
  const plain = await render({ approvals: staff().approvals })
  assert.match(plain, /id="d-step-0-only"/)
  assert.doesNotMatch(plain, /id="d-step-1-only"/)
  const bad = await render({ approvals: [{ id: 'aReview', name: 'A', group: ['x'], decisions: D, onlyIf: { var: 'hs_found', value: true } }] })
  assert.match(bad, /Bỏ điều kiện này/)
})

test('errors of the pattern sit on the step that must change', async () => {
  const html = await render({ approvals: staff().approvals, errors: [{ step: 5, field: 'approvals.1.name', message: 'Cấp "Khi không tìm thấy" phải là cấp cuối cùng' }] })
  assert.match(html, /<input[^>]*aria-describedby="d-step-1-name-error"/)
})

// A counted error always has words on the screen, whichever branch of the card is showing.
const shows = async (over, field) => {
  const html = await render({ ...over, errors: [{ step: 5, field, message: 'LOI-O-DAY' }] })
  assert.equal(html.split('LOI-O-DAY').length - 1, 1, `${field}: exactly one message`)
}
const custom = () => ({ approvals: [{ id: 'aReview', name: 'A', groupFrom: 'hs_nhom_truong', decisions: D, onlyIf: { var: 'capDuyet', value: 'cao' } }, { id: 'bReview', name: 'B', group: ['ban-giam-doc'], decisions: D }], routing: { cases: [], default: 'cao' } })

test('on a marked step, the group and the guard have no control, and their errors still show', async () => {
  for (const field of ['approvals.0.group', 'approvals.0.onlyIf', 'approvals.0.onlyIf.var', 'approvals.0', 'approvals.0.groupFrom', 'approvals.0.name', 'approvals.0.decisions']) {
    await shows(setMarkedColumn(staff(), 0, 'hs_nhom_truong'), field)
    await shows(custom(), field)
  }
})

test('on a fixed step every error has a place, the removable condition of a last step included', async () => {
  const lastWithGuard = { approvals: [{ id: 'aReview', name: 'A', group: ['x'], decisions: D, onlyIf: { var: 'hs_found', value: true } }] }
  for (const field of ['approvals.0.onlyIf', 'approvals.0.onlyIf.var', 'approvals.0.group', 'approvals.0.group.0', 'approvals.0.groupFrom', 'approvals.0', 'approvals.0.decisions.1']) await shows(lastWithGuard, field)
  for (const field of ['approvals.0.onlyIf', 'approvals.0.onlyIf.value']) await shows({ approvals: staff().approvals }, field)
})

test('errors of the list and of routing all show, also for what is no longer there', async () => {
  const routing = { cases: [{ when: [{ var: 'hs_found', op: '==', value: false }], value: 'cao', reason: 'Không rõ' }], default: 'thuong' }
  const on = { approvals: staff().approvals, routing }
  for (const field of ['approvals', 'routing', 'routing.default', 'routing.cases', 'routing.cases.0', 'routing.cases.0.value', 'routing.cases.0.reason', 'routing.cases.0.when', 'routing.cases.0.when.0.var', 'approvals.5.name', 'routing.cases.4.value']) await shows(on, field)
  for (const field of ['routing', 'routing.default', 'routing.cases.0.value']) await shows({ approvals: staff().approvals }, field)
})

test('a column no longer on offer stays selected and shows no id', async () => {
  const html = await render({ lookups: [], approvals: [{ id: 'aReview', name: 'A', groupFrom: 'hs_nhom_truong', decisions: D }, staff().approvals[1]] })
  assert.match(html, /<option value="hs_nhom_truong"[^>]*>\(không còn dùng được\)</)
  assert.doesNotMatch(tagWith(html, 'id="d-step-0-who-marked"'), /disabled/, 'a step holding a column can still be on this side')
  assert.doesNotMatch(html, /Chọn một nguồn có cột nhóm duyệt ở bước 3[^]*Chọn một nguồn có cột nhóm duyệt ở bước 3/, 'only the second step cannot choose')
})

test('a group outside the list stays visible, so nobody approves unseen', async () => {
  const html = await render({ approvals: [{ id: 'aReview', name: 'A', group: ['nhom-cu'], decisions: D }] })
  assert.match(tagWith(html, 'value="nhom-cu"'), /checked/)
  assert.match(html, /\(không còn dùng được\)/)
  assert.doesNotMatch(html.replace(/value="nhom-cu"/, ''), /nhom-cu/)
})

test('a condition offers its values by kind, and a value outside the list stays selected', async () => {
  const withValue = (onlyIf) => ({ approvals: [{ ...staff().approvals[0], onlyIf }, staff().approvals[1]], routing: { cases: [], default: 'thuong' } })
  const found = await render(withValue({ var: 'hs_found', value: false }))
  assert.match(found, /id="d-step-0-only-value"[^]*>có<[^]*>không</)
  const branch = await render(withValue({ var: 'capDuyet', value: 'thuong' }))
  assert.match(branch, /<option value="thuong"/)
  const free = await render(withValue({ var: 'hs_ten', value: 'A' }))
  assert.match(tagWith(free, 'id="d-step-0-only-value"'), /^<input/)
  const lost = await render(withValue({ var: 'capDuyet', value: 'da-doi-ten' }))
  assert.match(lost, /<option value="da-doi-ten"[^>]*>\(không còn dùng được\)</)
})
