// SPDX-License-Identifier: Apache-2.0
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { previewPackage, conditionText, durationText } from './preview.js'
import { SOURCES, BASE_SOURCES } from './test-sources.js'
import { availableTemplates, templateLabel } from './templates.js'
import { DEFAULT_TERMS } from './terms.js'

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8')
const ROLES = [{ ma: 'nhan-vien', ten: 'Nhân viên' }, { ma: 'ban-giam-doc', ten: 'Ban Giám đốc' }]
const pkg = (dir, key, dmnNames) => ({ bpmn: read(`${dir}/${key}.bpmn20.xml`), dmns: dmnNames.map((n) => read(`${dir}/${n}`)) })
const generic = () => previewPackage(pkg('../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn']),
  { sources: BASE_SOURCES, roles: ROLES, templates: availableTemplates(false) })
const spending = () => previewPackage(pkg('../processes', 'duyet-to-trinh', ['duyet-to-trinh.dieu-kien.dmn', 'duyet-to-trinh.cap-duyet.dmn']),
  { sources: SOURCES, roles: ROLES, templates: availableTemplates(true) })
const can = (s) => s.can_bo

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
  const hangMuc = spending().steps.fields.find((f) => f.id === 'hangMuc')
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
  assert.deepEqual(ai.fields, ['Nội dung tờ trình', 'Hạng mục', 'Số tiền (đồng)', 'Thuyết minh'])
  assert.deepEqual(ai.context, [SOURCES.dinh_muc_con_lai.nhan]); assert.equal(ai.attachment, false); assert.ok(ai.criteria.length >= 3)
  assert.deepEqual(document.ledger, { amount: 'Số tiền (đồng)', unit: `${can(SOURCES).cot.don_vi.nhan} (${can(SOURCES).nhan})` })
})

test('unlabelled codes show raw', () => {
  const p = previewPackage(pkg('../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn']), { sources: BASE_SOURCES, roles: [], templates: [] })
  assert.deepEqual(p.steps.info.managers, [{ code: 'ban-giam-doc', label: 'ban-giam-doc' }])
})

test('organization words follow the terms', () => {
  const p = previewPackage(pkg('../examples/de-nghi-chung', 'de-nghi-chung', ['de-nghi-chung.dieu-kien.dmn']),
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
