// SPDX-License-Identifier: Apache-2.0
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { toneOf, ruleVerdict, requestStatus, handledNow, standsAt, stepTone, TONES, verdictLabel, DOCUMENT_LABEL, IMPACT_LABEL } from '../status.ts'

test('request tone: a person is waited on in blue, the requester supplementing in amber, an automated step in grey', () => {
  assert.equal(toneOf('request', { done: true, status: 'Đã duyệt' }), 'good')
  assert.equal(toneOf('request', { done: true, status: 'Từ chối' }), 'bad')
  assert.equal(toneOf('request', { done: true, status: 'Đã hủy' }), 'neutral', 'nobody refused it')
  assert.equal(toneOf('request', { done: false, status: 'Phòng CTSV duyệt' }), 'current')
  assert.equal(toneOf('request', { done: false, status: 'Bổ sung hồ sơ', taskId: 'task-1' }), 'wait')
  assert.equal(toneOf('request', { done: false, running: true, status: 'Hồ sơ đang được xử lý' }), 'system')
})

test('the six tones of Giao diện V2', () => {
  assert.deepEqual(TONES, ['current', 'system', 'good', 'wait', 'bad', 'neutral'])
})

test('step tone: from the timeline step and, when known, its graph node', () => {
  const issue = { id: 'cap', issue: true }
  assert.equal(stepTone({ state: 'done' }), 'good')
  assert.equal(stepTone({ state: 'done', decision: 'duyet' }), 'good')
  assert.equal(stepTone({ state: 'done', decision: 'tu-choi' }), 'bad')
  assert.equal(stepTone({ state: 'done', decision: 'bo-sung' }), 'wait')
  assert.equal(stepTone({ state: 'current' }), 'current')
  assert.equal(stepTone({ state: 'current' }, issue), 'system')
  assert.equal(stepTone({ state: 'next' }), 'neutral')
  assert.equal(stepTone({ state: 'next' }, issue), 'system')
  assert.equal(stepTone({ state: 'maybe' }), 'wait')
})

test('request status line', () => {
  assert.equal(requestStatus({ done: false, status: 'Phòng CTSV duyệt', guidance: { holder: { name: 'Phòng CTSV' } } }), 'Phòng CTSV đang xem')
  assert.equal(requestStatus({ done: false, status: 'Bổ sung hồ sơ', taskId: 'task-1' }), 'Cần bạn bổ sung')
  assert.equal(requestStatus({ done: false, running: true, status: 'Hồ sơ đang được xử lý' }), 'Đang xử lý tự động')
  assert.equal(requestStatus({ done: false, running: true, status: 'Hồ sơ đang được xử lý', taskId: 'task-1' }), 'Đang xử lý tự động')
  assert.equal(requestStatus({ done: true, status: 'Đã duyệt' }), 'Đã duyệt')
  assert.equal(requestStatus({ done: true, status: 'Từ chối', taskId: null }), 'Từ chối')
})

test('who holds a step is what the server says, never read out of its name', () => {
  assert.equal(standsAt('Phòng CTSV duyệt'), 'Đang ở bước “Phòng CTSV duyệt”')
  assert.equal(standsAt('Duyệt', { name: 'Trưởng phòng' }, ' từ 22/11/2026'), 'Trưởng phòng đang xem từ 22/11/2026')
  assert.equal(standsAt('Duyệt', { name: 'Ban Giám đốc', instead: 'Trưởng phòng' }, ' từ 22/11/2026'), 'Ban Giám đốc đang xem từ 22/11/2026, thay Trưởng phòng')
  assert.equal(standsAt('Kiểm đếm', { name: 'Tổ Kho', work: true }), 'Tổ Kho đang xử lý')
  assert.equal(handledNow({ waitingFor: 'Duyệt', holder: { name: 'Lê Thu Hà', instead: 'Trưởng phòng' } }), 'Lê Thu Hà đang xem, thay Trưởng phòng')
})

test('verdict and document tone', () => {
  assert.deepEqual(['hop-le', 'can-luu-y', 'khong-du-dieu-kien', 'khong-kha-dung', undefined].map((v) => toneOf('verdict', v)),
    ['good', 'wait', 'bad', 'neutral', 'neutral'])
  assert.deepEqual(['hop-le', 'het-han', 'da-thu-hoi', 'khong-xac-minh', 'khong-ton-tai', 'la'].map((v) => toneOf('document', v)),
    ['good', 'wait', 'bad', 'bad', 'bad', 'neutral'])
})

test('handled, preflight, lookup, deploy, service and account tones', () => {
  assert.equal(toneOf('handled', { waitingFor: 'Ban Giám đốc duyệt' }), 'current')
  assert.equal(toneOf('handled', { waitingFor: 'Đang xử lý tự động' }), 'system')
  assert.equal(toneOf('preflight', { missing: [{ id: 'a' }], verdict: 'hop-le' }), 'wait')
  assert.equal(toneOf('preflight', { missing: [], verdict: 'hop-le' }), 'good')
  assert.deepEqual([true, false].map((v) => toneOf('lookup', v)), ['good', 'wait'])
  assert.deepEqual([{ replaces: { version: 2 } }, { replaces: null }].map((v) => toneOf('deploy', v)), ['wait', 'good'])
  assert.deepEqual([true, false].map((v) => toneOf('service', v)), ['good', 'bad'])
  assert.deepEqual([true, false].map((v) => toneOf('account', v)), ['good', 'bad'])
})

test('labels', () => {
  assert.deepEqual([verdictLabel('hop-le', 'luat'), verdictLabel('hop-le', 'ai'), verdictLabel('khong-kha-dung')], ['Đạt quy tắc', 'Không thấy vấn đề', 'Chưa có nhận xét'])
  assert.equal(DOCUMENT_LABEL['da-thu-hoi'], 'Đã thu hồi')
})

test('rule verdict', () => {
  assert.equal(ruleVerdict(null), null)
  assert.equal(ruleVerdict(undefined), null)
  assert.deepEqual(ruleVerdict({ ok: true, reasons: [] }), { tone: 'good', label: 'Đạt', reasons: [] })
  assert.deepEqual(ruleVerdict({ ok: false, reasons: ['Vượt định mức'] }), { tone: 'bad', label: 'Không đạt', reasons: ['Vượt định mức'] })
  // A failed check without a reason is not a verdict yet.
  assert.deepEqual(ruleVerdict({ ok: false, reasons: [] }), { tone: 'neutral', label: 'Chưa có kết quả', reasons: [] })
  assert.deepEqual(ruleVerdict({ ok: false }), { tone: 'neutral', label: 'Chưa có kết quả', reasons: [] })
})

test('impact levels: Thấp is good, Trung bình waits, Cao and Nghiêm trọng are bad', () => {
  assert.deepEqual(['thap', 'trung-binh', 'cao', 'nghiem-trong', 'x'].map((l) => toneOf('impact', l)), ['good', 'wait', 'bad', 'bad', 'neutral'])
  assert.deepEqual(Object.values(IMPACT_LABEL), ['Thấp', 'Trung bình', 'Cao', 'Nghiêm trọng'])
})

test('a handled case that went back to its sender says so in amber', () => {
  const back = { waitingFor: 'Bổ sung đề nghị', ending: null, withSender: true }
  assert.deepEqual([handledNow(back), toneOf('handled', back)], ['Chờ người gửi bổ sung', 'wait'])
})
