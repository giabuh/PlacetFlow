// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { renderSfc, tagWith } from '../../../dev/render-sfc.mjs'
import { mountSfc } from '../../../dev/mount-sfc.mjs'
import { addApproval, approverSummary, emptySpec, formErrors, setMarkedColumn, setDoneIsEnough, unplacedErrors } from './form-state.js'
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
  // The level summary names a code it cannot label; the check is on the group list itself.
  assert.doesNotMatch(html.replace(/value="nhom-cu"/, '').replace(/Người duyệt: nhom-cu/, ''), /nhom-cu/)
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

const threeSteps = () => ({ ...staff(), approvals: [...staff().approvals, { id: 'buoc3Review', name: 'C', group: ['hanh-chinh'], decisions: D }] })

test('the switch is offered only right before the last step: elsewhere the card says what is true', async () => {
  const built = await render(setMarkedColumn(threeSteps(), 0, 'hs_nhom_truong'))
  assert.doesNotMatch(built, /id="d-step-0-done"/)
  assert.match(built, /Các cấp sau vẫn chạy cho mọi người sau cấp này/)
  assert.match(built, /Muốn duyệt xong là đủ, chuyển cấp này tới ngay trước cấp cuối/)
  assert.doesNotMatch(built, /id="d-step-0-escalate-remove"/, 'nothing to take off')
  const outOfPlace = await render(addApproval(setMarkedColumn(staff(), 0, 'hs_nhom_truong')))
  assert.doesNotMatch(outOfPlace, /id="d-step-0-done"/)
  assert.match(outOfPlace, /Điều này chỉ đúng khi cấp sau là cấp cuối/)
  assert.match(outOfPlace, /id="d-step-0-escalate-remove"/)
  const last = await render({ approvals: [staff().approvals[1], { id: 'aReview', name: 'A', groupFrom: 'hs_nhom_truong', decisions: D, onlyIf: { var: 'hs_found', value: true } }] })
  assert.doesNotMatch(last, /id="d-step-1-done"/, 'the last step neither')
  assert.doesNotMatch(last, /Các cấp sau vẫn chạy/, 'it has no step after it')
})

test('the administrator role is not offered as an approver', async () => {
  assert.doesNotMatch(await render({ approvals: staff().approvals }), /value="quan-tri-quy-trinh"/)
})

test('a value error is tied to the value control, not to the first select', async () => {
  const html = await render({ approvals: [{ ...staff().approvals[0], onlyIf: { var: 'hs_ten', value: 'A B' } }, staff().approvals[1]], errors: [{ step: 5, field: 'approvals.0.onlyIf.value', message: 'LOI-O-DAY' }] })
  assert.match(tagWith(html, 'id="d-step-0-only-value"'), /aria-describedby="d-step-0-only-value-error"/)
  assert.doesNotMatch(tagWith(html, 'id="d-step-0-only"'), /aria-invalid/)
  assert.equal(html.split('LOI-O-DAY').length - 1, 1)
})

test('a hand-written escalateIf: its error is on the card, and only when stuck is there a way to take it off', async () => {
  const hand = { var: 'capDuyet', value: 'da-doi-ten' }
  const steps = (escalateIf) => [{ id: 'aReview', name: 'A', group: ['hanh-chinh'], decisions: D, escalateIf }, staff().approvals[1]]
  const routing = { cases: [], default: 'thuong' }
  for (const field of ['approvals.0.escalateIf', 'approvals.0.escalateIf.value', 'approvals.0.escalateIf.var']) await shows({ approvals: steps(hand), routing }, field)
  assert.deepEqual(unplacedErrors([{ step: 5, field: 'approvals.0.escalateIf.value', message: 'M' }], 5), [], 'not also in the alert, which names no step')
  const healthy = await render({ approvals: steps({ var: 'capDuyet', value: 'thuong' }), routing })
  assert.doesNotMatch(healthy, /id="d-step-0-escalate-remove"/, 'one that is fine stays read-only')
  const refused = await render({ approvals: steps(hand), routing, errors: [{ step: 5, field: 'approvals.0.escalateIf.value', message: 'M' }] })
  assert.match(refused, /id="d-step-0-escalate-remove"/)
  const last = await render({ approvals: [staff().approvals[0], { ...staff().approvals[1], escalateIf: { var: 'hs_found', value: false } }] })
  assert.match(last, /id="d-step-1-escalate-remove"/, 'a last step may not hold one at all')
})

// Real handlers, through a stand-in parent. The radio's decision has its unit tests in form-state.test.js.
const mounted = (spec, errors = []) => mountSfc('screens/designer/Step5Approvals.vue', { spec, catalog: CATALOG, errors })
const COLUMN = 'hs_nhom_truong'
const twoFixed = (first = []) => ({ ...staff(), approvals: [{ ...staff().approvals[0], group: first }, staff().approvals[1]] })

test('click: the marked radio writes nothing while a column is to be chosen, and fixed then wipes nothing', async () => {
  const start = twoFixed(['hanh-chinh', 'nhan-vien'])
  const page = await mounted(start)
  await page.check('d-step-0-who-marked')
  assert.deepEqual(page.spec, start, 'passing over the radio changes nothing')
  assert.equal(page.el('d-step-0-who-marked').checked, true)
  assert.equal(page.el('d-step-0-column').value, '', 'no column is preselected')
  await page.check('d-step-0-who-fixed')
  assert.deepEqual(page.spec, start, 'the groups are still there')
  assert.ok(page.el('d-step-0-group-0'), 'and their boxes')
})

test('click: a remembered column does not take groups away; with none to lose the round trip restores it and its switch', async () => {
  const page = await mounted(setDoneIsEnough(setMarkedColumn(staff(), 0, COLUMN), 0, false))
  await page.check('d-step-0-who-fixed')
  assert.deepEqual(page.spec.approvals[0].group, [])
  await page.check('d-step-0-who-marked')
  assert.equal(page.spec.approvals[0].groupFrom, COLUMN)
  assert.equal(page.spec.approvals[0].escalateIf, undefined, 'the switch stays off')
  await page.check('d-step-0-who-fixed')
  await page.check('d-step-0-group-2')
  const held = page.spec
  await page.check('d-step-0-who-marked')
  assert.deepEqual(page.spec, held, 'groups chosen since: the radio alone keeps them')
  assert.equal(page.el('d-step-0-column').value, '')
})

test('click: choosing a column writes it, and the column error while choosing shows once', async () => {
  const page = await mounted(twoFixed(['hanh-chinh']), [{ step: 5, field: 'approvals.0.groupFrom', message: 'LOI-O-DAY' }])
  await page.check('d-step-0-who-marked')
  assert.equal(page.text.split('LOI-O-DAY').length - 1, 1)
  await page.change('d-step-0-column', COLUMN)
  assert.deepEqual([page.spec.approvals[0].groupFrom, page.spec.approvals[0].group], [COLUMN, undefined])
})

test('click: the switch writes', async () => {
  const page = await mounted(setMarkedColumn(staff(), 0, COLUMN))
  await page.check('d-step-0-done', false)
  assert.equal(page.spec.approvals[0].escalateIf, undefined)
  await page.check('d-step-0-done', true)
  assert.deepEqual(page.spec.approvals[0].escalateIf, { var: 'hs_found', value: false })
})

test('click: memory moves with its step, and focus stays on the card', async () => {
  const page = await mounted(setMarkedColumn(staff(), 0, COLUMN))
  await page.check('d-step-0-who-fixed')
  await page.click('d-step-0-down')
  assert.equal(page.spec.approvals[1].name, 'Trưởng đơn vị')
  assert.equal(page.focused, 'd-step-1-up', 'at the end, the other arrow')
  assert.equal(page.previews, 1, 'errors name a position, so it asks again')
  await page.check('d-step-1-who-marked')
  assert.equal(page.spec.approvals[1].groupFrom, COLUMN, 'the moved step has its column')
  assert.equal(page.spec.approvals[0].groupFrom, undefined)
})

test('click: memory leaves with a deleted step, and focus goes to what follows', async () => {
  const page = await mounted(setMarkedColumn({ ...staff(), approvals: [staff().approvals[0], { ...staff().approvals[1], group: [] }] }, 0, COLUMN))
  await page.check('d-step-0-who-fixed')
  await page.click('d-step-0-remove')
  assert.equal(page.focused, 'd-step-0-name')
  assert.equal(page.previews, 1)
  await page.check('d-step-0-who-marked')
  assert.equal(page.spec.approvals[0].groupFrom, undefined, 'the step left has no column of its own to come back to')
  await page.click('d-step-0-remove')
  assert.equal(page.focused, 'd-step-add', 'nothing left: the button that adds one')
})

test('click: deleting the last card goes to the one before', async () => {
  const page = await mounted(staff())
  await page.click('d-step-1-remove')
  assert.equal(page.focused, 'd-step-0-name')
})

test('click: "Bỏ điều kiện này" takes it off, asks again and keeps focus on the card', async () => {
  const page = await mounted({ ...staff(), approvals: [{ ...staff().approvals[1], onlyIf: { var: 'hs_found', value: true } }] })
  await page.click('d-step-0-only-remove')
  assert.equal('onlyIf' in page.spec.approvals[0], false)
  assert.equal(page.previews, 1)
  assert.equal(page.focused, 'd-step-0-more')
})

test('click: the way out of a refused escalateIf takes off that and nothing else', async () => {
  const start = { ...staff(), approvals: [staff().approvals[0], { ...staff().approvals[1], onlyIf: { var: 'hs_found', value: true }, escalateIf: { var: 'hs_found', value: false } }] }
  const page = await mounted(start)
  await page.click('d-step-1-escalate-remove')
  assert.equal('escalateIf' in page.spec.approvals[1], false)
  assert.deepEqual(page.spec.approvals[1].onlyIf, { var: 'hs_found', value: true })
  assert.equal(page.previews, 1)
  assert.equal(page.focused, 'd-step-1-more')
})

test('click: a step added after the switch leaves the error, and the way out clears it', async () => {
  const page = await mounted(addApproval(setMarkedColumn(staff(), 0, COLUMN)))
  assert.equal(formErrors(page.spec).length, 1)
  await page.click('d-step-0-escalate-remove')
  assert.equal('escalateIf' in page.spec.approvals[0], false)
  assert.deepEqual(page.spec.approvals[0].onlyIf, { var: 'hs_found', value: true }, 'the guard stays')
  assert.deepEqual(formErrors(page.spec), [])
  assert.equal(page.previews, 1)
  assert.equal(page.focused, 'd-step-0-more')
})

test('click: routing off and on keeps the cases', async () => {
  const routing = { cases: [{ when: [{ var: 'hs_found', op: '==', value: false }], value: 'cao', reason: 'Không rõ' }], default: 'thuong' }
  const page = await mounted({ ...staff(), routing })
  await page.check('d-routing', false)
  assert.equal(page.spec.routing, undefined)
  await page.check('d-routing', true)
  assert.deepEqual(page.spec.routing, routing)
})

test('click: a branch typed as words is stored and shown as a code, also when the code does not change', async () => {
  const page = await mounted({ ...staff(), routing: { cases: [{ when: [{ var: 'hs_found', op: '==', value: false }], value: 'cao', reason: 'R' }], default: 'thuong' } })
  await page.change('d-case-0-value', 'Cấp Đặc biệt')
  assert.equal(page.spec.routing.cases[0].value, 'cap-dac-biet')
  await page.change('d-case-0-value', 'CẤP đặc biệt')
  assert.equal(page.el('d-case-0-value').value, 'cap-dac-biet')
  await page.change('d-routing-default', 'Thường')
  assert.equal(page.spec.routing.default, 'thuong')
})

test('click: moving and removing a case ask again and keep focus', async () => {
  const when = [{ var: 'hs_found', op: '==', value: false }]
  const page = await mounted({ ...staff(), routing: { cases: [{ when, value: 'a', reason: 'R' }, { when, value: 'b', reason: 'R' }], default: 'c' } })
  await page.click('d-case-0-down')
  assert.deepEqual(page.spec.routing.cases.map((c) => c.value), ['b', 'a'])
  assert.equal(page.focused, 'd-case-1-up')
  await page.click('d-case-1-remove')
  assert.equal(page.focused, 'd-case-0-value')
  await page.click('d-case-0-remove')
  assert.equal(page.focused, 'd-case-add')
  assert.equal(page.previews, 3)
})

test('approverSummary names the fixed groups, the marked column, or nothing chosen', () => {
  const spec = { ...emptySpec(), lookups: LOOKUPS }
  assert.equal(approverSummary({ group: ['hanh-chinh', 'la-la'] }, spec, CATALOG), 'Người duyệt: Hành chính, la-la')
  assert.equal(approverSummary({ group: ['hanh-chinh'], groupFrom: 'hs_nhom_truong' }, spec, CATALOG), 'Người duyệt: theo cột Hồ sơ nhân viên: Nhóm duyệt')
  assert.equal(approverSummary({ group: [] }, spec, CATALOG), 'Chưa chọn người duyệt')
})

test('each approval level starts with Cấp N and its summary, and an arrow joins the levels', async () => {
  const html = await render({ approvals: staff().approvals })
  for (const s of ['Cấp 1', 'Cấp 2', 'Chưa chọn người duyệt', 'Người duyệt: Ban Giám đốc']) assert.ok(html.includes(s), s)
  assert.equal(html.match(/aria-hidden="true"[^>]*>\s*↓/g)?.length, 1)
})
