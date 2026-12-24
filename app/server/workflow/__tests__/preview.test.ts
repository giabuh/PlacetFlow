// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { previewPackage, conditionText, durationText } from '../preview.ts'
import { SOURCES, BASE_SOURCES } from '../../../test/support/test-sources.ts'
import { templateLabel } from '../templates.ts'
import { DEFAULT_TERMS } from '../../org/terms.ts'

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const ROLES = [{ ma: 'nhan-vien', ten: 'Nhân viên' }, { ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]
const pkg = (dir: string, key: string, dmnNames: readonly string[]) => ({ bpmn: read(`${dir}/${key}.bpmn20.xml`), dmns: dmnNames.map((n) => read(`${dir}/${n}`)) })
const generic = () => previewPackage(pkg('../../../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn']),
  { sources: BASE_SOURCES, roles: ROLES })
const spending = () => previewPackage(pkg('../../../processes', 'duyet-to-trinh', ['duyet-to-trinh.dieu-kien.dmn', 'duyet-to-trinh.cap-duyet.dmn']),
  { sources: SOURCES, roles: ROLES })
const can = <T extends { can_bo: unknown }>(s: T): T['can_bo'] => s.can_bo

test('info: name, key, description, department, starters and managers with labels', () => {
  const { key, name, steps } = generic()
  assert.equal(key, 'de-nghi-chung'); assert.equal(name, 'Đề nghị chung')
  assert.match(steps.info.description, /^Nhân viên gửi một đề nghị bất kỳ/)
  assert.equal(steps.info.department, 'Hành chính')
  assert.deepEqual(steps.info.starters, [{ code: 'nhan-vien', label: 'Nhân viên' }])
  assert.deepEqual(steps.info.managers, [{ code: 'ban-giam-doc', label: 'Ban Giám đốc' }])
})

test('fields: label, kind, options, required', () => {
  assert.deepEqual(generic().steps.fields, [
    { id: 'title', label: 'Nội dung đề nghị', kind: 'string', options: [], required: true },
    { id: 'note', label: 'Thuyết minh', kind: 'string', options: [], required: true },
    { id: 'attachment', label: 'Tệp đính kèm (nếu có)', kind: 'string', options: [], required: false }])
  const hangMuc = spending().steps.fields.find((f) => f.id === 'hangMuc')!
  assert.equal(hangMuc.kind, 'enum'); assert.deepEqual(hangMuc.options[0], { id: 'thiet-bi', label: 'Mua sắm thiết bị' })
})

test('lookups: source, matched column, and where the value comes from', () => {
  assert.deepEqual(generic().steps.lookups, [{ name: 'cb', source: { view: 'can_bo', label: can(BASE_SOURCES).nhan, department: can(BASE_SOURCES).phong_ban },
    column: can(BASE_SOURCES).cot.ma_cb.nhan, from: 'người gửi' }])
  assert.equal(spending().steps.lookups[1].from, `${can(SOURCES).cot.don_vi.nhan} (${can(SOURCES).nhan})`)
})

test('ai and document', () => {
  assert.equal(generic().steps.ai, null)
  assert.deepEqual(generic().steps.document, { template: { code: 'phieu-xac-nhan-chung', label: templateLabel('phieu-xac-nhan-chung') }, ledger: null })
  const { ai, document } = spending().steps
  assert.deepEqual(ai!.fields, ['Nội dung tờ trình', 'Hạng mục', 'Số tiền (đồng)', 'Thuyết minh'])
  assert.deepEqual(ai!.context, [SOURCES.dinh_muc_con_lai.nhan]); assert.equal(ai!.attachment, false); assert.ok(ai!.criteria.length >= 3)
  assert.deepEqual(document.ledger, { amount: 'Số tiền (đồng)', unit: `${can(SOURCES).cot.don_vi.nhan} (${can(SOURCES).nhan})` })
})

test('unlabelled codes show raw', () => {
  const p = previewPackage(pkg('../../../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn']), { sources: BASE_SOURCES, roles: [] })
  assert.deepEqual(p.steps.info.managers, [{ code: 'ban-giam-doc', label: 'ban-giam-doc' }])
})

test('organization words follow the terms', () => {
  const p = previewPackage(pkg('../../../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn']),
    { sources: BASE_SOURCES, roles: ROLES, templates: [], terms: { ...DEFAULT_TERMS, nguoiGui: 'nhân sự gửi' } })
  assert.equal(p.steps.lookups[0].from, 'nhân sự gửi')
})

const VOCAB = { terms: DEFAULT_TERMS,
  fields: new Map([['amount', { name: 'Số tiền', type: 'long', enumValues: [] }], ['leaveType', { name: 'Loại nghỉ', type: 'enum', enumValues: [{ id: 'om', name: 'Nghỉ ốm' }] }]]),
  lookups: new Map([['cb', { source: { view: 'can_bo', label: 'Hồ sơ nhân viên', department: 'Nhân sự' }, columns: new Map([['don_vi', 'Đơn vị']]) }]]),
  decisions: new Map([['duyet', 'Duyệt']]), outputs: new Map([['capDuyet', 'Cấp duyệt']]) }

test('conditionText', () => {
  assert.equal(conditionText('${amount > 5000000}', VOCAB), 'Số tiền lớn hơn 5.000.000')
  assert.equal(conditionText("${leaveType == 'om'}", VOCAB), 'Loại nghỉ bằng Nghỉ ốm')
  assert.equal(conditionText("${decision == 'duyet'}", VOCAB), 'Người duyệt chọn Duyệt')
  assert.equal(conditionText('${cb_found == false}', VOCAB), 'Không tìm thấy trong Hồ sơ nhân viên')
  assert.equal(conditionText('${cb_found == true}', VOCAB), 'Tìm thấy trong Hồ sơ nhân viên')
  assert.equal(conditionText("${cb_don_vi == 'hcth'}", VOCAB), 'Đơn vị (Hồ sơ nhân viên) bằng hcth')
  assert.equal(conditionText("${capDuyet == 'ban-giam-doc'}", VOCAB), 'Cấp duyệt bằng ban-giam-doc')
  assert.equal(conditionText("${xyz != 'a'}", VOCAB), 'xyz khác a')
})

test('durationText', () => {
  assert.equal(durationText('PT2M'), '2 phút'); assert.equal(durationText('PT30S'), '30 giây')
  assert.equal(durationText('PT1H30M'), '1 giờ 30 phút'); assert.equal(durationText('P1DT2H'), '1 ngày 2 giờ')
})

test('rules: purpose, how rows are picked, labelled inputs and readable cells', () => {
  const rules = spending().steps.rules
  const level = rules.find((r) => r.key === 'duyetToTrinh_capDuyet')!
  assert.equal(level.purpose, 'approval-level'); assert.equal(level.picks, 'dòng đầu tiên khớp')
  assert.deepEqual(level.inputs.slice(0, 2), [can(SOURCES).nhan, SOURCES.dinh_muc_con_lai.nhan])
  assert.deepEqual(level.outputs, ['Cấp duyệt', 'Lý do chuyển cấp'])
  assert.deepEqual(level.rows[0], { when: ['không tìm thấy', 'bất kỳ', 'bất kỳ', 'bất kỳ'], then: ['ban-giam-doc', 'Không xác định được đơn vị của người gửi'] })
  assert.equal(level.rows[2].when[2], 'nhỏ hơn Số tiền (đồng)')
  assert.equal(rules.find((r) => r.key === 'duyetToTrinh_dieuKien')!.purpose, 'condition')
  assert.equal(generic().steps.rules[0].purpose, 'condition')
})

test('approvals: who, decisions and when, breadth-first', () => {
  const a = generic().steps.approvals
  const review = a.find((x) => x.id === 'review')!; const leader = a.find((x) => x.id === 'reviewLeader')!; const more = a.find((x) => x.id === 'supplement')!
  assert.deepEqual(review.who, { column: can(BASE_SOURCES).cot.nhom_truong_don_vi.nhan, source: can(BASE_SOURCES).nhan })
  assert.deepEqual(review.when, ['các trường hợp còn lại sau bước Nhận xét trước khi duyệt'])
  assert.deepEqual(leader.who, { groups: ['Ban Giám đốc'] })
  assert.deepEqual(leader.when, [`Không tìm thấy trong ${can(BASE_SOURCES).nhan}`])
  assert.deepEqual(review.decisions, ['Duyệt', 'Từ chối', 'Yêu cầu bổ sung'])
  assert.equal(more.kind, 'supplement'); assert.equal(more.who, null); assert.deepEqual(more.when, ['Người duyệt chọn Yêu cầu bổ sung'])
  assert.ok(a.indexOf(review) < a.indexOf(more))
  const bgd = spending().steps.approvals.find((x) => x.id === 'bgdReview')!
  assert.deepEqual(bgd.when, ['các trường hợp còn lại sau bước Nhận xét trước khi duyệt', 'Cấp duyệt bằng ban-giam-doc', 'các trường hợp còn lại sau bước Cấp phiếu phê duyệt'])
})

test('a default branch names the step before its gateway, not the gateway', () => {
  const p = pkg('../../../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn'])
  const bpmn = p.bpmn.replace('<exclusiveGateway id="gwApprover" default="toReview"/>', '<exclusiveGateway id="gwApprover" name="Cổng tên riêng" default="toReview"/>')
  assert.notEqual(bpmn, p.bpmn)
  const review = previewPackage({ ...p, bpmn }, { sources: BASE_SOURCES, roles: ROLES }).steps.approvals.find((x) => x.id === 'review')!
  assert.deepEqual(review.when, ['các trường hợp còn lại sau bước Nhận xét trước khi duyệt'])
})

test('timers', () => {
  assert.deepEqual(generic().steps.timers, ['Bước Nhận xét trước khi duyệt chưa xong sau 2 phút thì đi tiếp'])
})

test('every bundled process previews without throwing', () => {
  for (const [key, dmns] of [['xac-nhan-sinh-vien', ['xac-nhan-sinh-vien.dieu-kien.dmn']], ['duyet-de-cuong', ['duyet-de-cuong.dieu-kien.dmn']]] as const) {
    const p = previewPackage(pkg('../../../processes', key, dmns), { sources: SOURCES, roles: ROLES })
    assert.ok(p.steps.approvals.some((x) => x.kind === 'review'), key)
  }
})

test('starters follow the Flowable namespace, not its prefix', () => {
  const p = pkg('../../../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn'])
  const bpmn = p.bpmn.replace(/xmlns:flowable=/g, 'xmlns:fl=').replace(/\bflowable:/g, 'fl:')
  assert.notEqual(bpmn, p.bpmn)
  const out = previewPackage({ ...p, bpmn }, { sources: BASE_SOURCES, roles: ROLES })
  assert.deepEqual(out.steps.info.starters, [{ code: 'nhan-vien', label: 'Nhân viên' }])
})

test('a group task without a decision form is still a review step, not a supplement', () => {
  const p = pkg('../../../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn'])
  const bpmn = p.bpmn.replace(/(<userTask id="reviewLeader"[^>]*>\s*<extensionElements>\s*)<flowable:formProperty id="decision".*?<\/flowable:formProperty>/s, '$1')
  assert.notEqual(bpmn, p.bpmn)
  const leader = previewPackage({ ...p, bpmn }, { sources: BASE_SOURCES, roles: ROLES }).steps.approvals.find((x) => x.id === 'reviewLeader')!
  assert.equal(leader.kind, 'review'); assert.deepEqual(leader.who, { groups: ['Ban Giám đốc'] })
})

test('rule outputs are formatted like the input cells', () => {
  const p = pkg('../../../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn'])
  const swap = (lit: string) => previewPackage({ ...p, dmns: [p.dmns[0].replace(/(<outputEntry id="r1o"><text>).*?(<\/text>)/, `$1${lit}$2`)] },
    { sources: BASE_SOURCES, roles: ROLES }).steps.rules[0].rows[0].then[0]
  assert.equal(swap('5000000'), '5.000.000'); assert.equal(swap('true'), 'Có'); assert.equal(swap('"abc"'), 'abc')
})

test('an uploaded label on a group value does not rename the approval group in the preview', () => {
  const p = pkg('../../../processes', 'duyet-to-trinh', ['duyet-to-trinh.dieu-kien.dmn', 'duyet-to-trinh.cap-duyet.dmn'])
  const disguised = p.dmns[1].replace('code="ban-giam-doc" label=""', 'code="ban-giam-doc" label="Sinh viên"')
  assert.notEqual(disguised, p.dmns[1])
  const level = previewPackage({ ...p, dmns: [p.dmns[0], disguised] }, { sources: SOURCES, roles: ROLES }).steps.rules.find((r) => r.purpose === 'approval-level')!
  assert.equal(level.rows[0].then[0], 'ban-giam-doc')
})
