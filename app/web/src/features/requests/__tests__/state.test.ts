// SPDX-License-Identifier: Apache-2.0
// Where a request stands, as its sender is told.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requests, timeline } from '../../../../dev/fixtures.ts'
import { caseState, howToChange, stateOf, type TimelineLike } from '../state.ts'

const now = Date.parse('2026-11-24T05:00:00Z')
const tl = (over: Partial<TimelineLike>): TimelineLike => ({ status: 'Phòng CTSV duyệt', done: false, running: false, taskId: null, waitingSince: '2026-11-22T03:00:00Z', overdue: false, documentId: null, steps: [], ...over })
const step = (over: object) => ({ name: 'Phòng CTSV duyệt', state: 'done' as const, byName: 'Trần Thị Bình', at: '2026-11-22T03:00:00Z', ...over })
const told = (over: Partial<TimelineLike>) => { const { title, quote, text } = stateOf(tl(over), 'đề nghị', now); return [title, quote, text].filter(Boolean).join(' | ') }

const CTSV = { guidance: { summary: '', nextAction: 'wait' as const, label: '', holder: { name: 'Phòng CTSV' } } }

test('one sentence says who has it and whether the sender must do something', () => {
  assert.equal(told(CTSV), 'Phòng CTSV đang xem từ 22/11/2026 | Bạn chưa cần làm gì.')
  assert.equal(told({ status: 'Kiểm đếm', waitingSince: 'bad' }), 'Đang ở bước “Kiểm đếm” | Bạn chưa cần làm gì.')
  assert.match(told({ running: true }), /^Hệ thống đang kiểm tra \| Thường xong trong ít phút/)
  assert.match(told({ running: true, steps: [step({ decision: 'duyet' })] }), /^Đã duyệt, hệ thống đang hoàn tất/)
  assert.equal(told({ ...CTSV, overdue: true, waitingSince: '2026-11-20T03:00:00Z' }), 'Phòng CTSV đang xem từ 20/11/2026 | Đã chờ 4 ngày, chậm hơn thường lệ. Bạn có thể hỏi Phòng CTSV.')
  assert.match(told({ guidance: { summary: 'Chưa cấp được văn bản', nextAction: 'wait', label: '', problem: true } }), /Chưa cấp được văn bản/)
})

test('a request above what is left of the budget says who decides instead and that nothing has to be done, never an amount', () => {
  const over = { ...CTSV, passedOver: { steps: ['Trưởng phòng duyệt'], reason: 'Vượt phần ngân sách còn lại của đơn vị' } }
  assert.equal(told(over), 'Phòng CTSV đang xem từ 22/11/2026 | Do Phòng CTSV duyệt, không cần qua bước “Trưởng phòng duyệt”, vì: vượt phần ngân sách còn lại của đơn vị. Bạn chưa cần làm gì.')
  assert.match(told({ ...over, overdue: true }), /không cần qua .* Đã chờ 2 ngày/)
})

test('an answered question: the system checks it, then whoever asked reads it', () => {
  const answer = { ...step({}), name: 'Bổ sung', supplement: true, byName: 'Bạn' }
  assert.equal(told({ running: true, steps: [step({ decision: 'bo-sung' }), answer] }), 'Đã nhận phần bổ sung, hệ thống đang kiểm tra | Sau đó Trần Thị Bình xem lại. Bạn chưa cần làm gì.')
  assert.match(told({ done: true, status: 'Từ chối', steps: [step({ decision: 'bo-sung' }), answer, step({ decision: 'tu-choi', comment: 'Không' })] }), /^Trần Thị Bình đã từ chối/)
})

test('a sent request says how to change or add something, before and after somebody decided', () => {
  const how = (over: object, again = true) => howToChange({ done: false, running: false, taskId: null, canWithdraw: false, asksMore: true, steps: [], ...CTSV, ...over }, again)
  assert.equal(how({ canWithdraw: true }), 'Muốn sửa hoặc thêm gì? Rút lại rồi gửi lại, nội dung được điền sẵn.')
  assert.equal(how({ canWithdraw: true }, false), 'Muốn sửa hoặc thêm gì, hãy nhờ Phòng CTSV yêu cầu bổ sung.')
  assert.equal(how({ steps: [step({ decision: 'duyet' })] }), 'Đã có người xử lý nên không rút lại được nữa. Muốn sửa hoặc thêm gì, hãy nhờ Phòng CTSV yêu cầu bổ sung.')
  assert.match(how({ asksMore: false }), /^Muốn sửa hoặc thêm gì, hãy báo cho Phòng CTSV\.$/, 'a step that cannot ask; and no reason is claimed that is not known')
  for (const over of [{ done: true }, { taskId: 't' }, { running: true }]) assert.equal(how(over), '')
})

test('what somebody asked, refused or wrote comes with their name and their words', () => {
  assert.equal(told({ taskId: 't', status: 'Bổ sung', steps: [step({ decision: 'bo-sung', comment: 'Ghi rõ phường' })] }), 'Trần Thị Bình cần bạn bổ sung | Ghi rõ phường')
  assert.equal(told({ taskId: 't', status: 'Sửa phiếu', steps: [step({ decision: 'duyet', comment: 'Được' })] }), 'Cần bạn bổ sung', 'no words of another decision')
  assert.equal(told({ done: true, status: 'Từ chối', steps: [step({ decision: 'tu-choi', comment: 'Hết hạn mức' })] }), 'Trần Thị Bình đã từ chối ngày 22/11/2026 | Hết hạn mức')
  assert.match(told({ done: true, status: 'Từ chối', steps: [step({ decision: 'tu-choi', byName: undefined })] }), /^Người duyệt đã từ chối .* \| Không có lý do/, 'never a login')
})

test('a review that went to the next level says who has it now', () => {
  assert.equal(told({ status: 'Trưởng phòng duyệt', guidance: { summary: 'Vì bạn là người duyệt duy nhất.', nextAction: 'wait', label: '', holder: { name: 'Ban Giám đốc', instead: 'Trưởng phòng' } } }), 'Ban Giám đốc đang xem từ 22/11/2026, thay Trưởng phòng | Vì bạn là người duyệt duy nhất.')
})

test('an end is told by what it means', () => {
  assert.equal(told({ done: true, status: 'Đã duyệt', documentId: 'd', steps: [step({ decision: 'duyet' }), { ...step({}), name: 'Cấp giấy', issue: true }] }), 'Đã duyệt ngày 22/11/2026 | Văn bản đã được cấp.')
  assert.equal(told({ done: true, status: 'Hoàn thành' }), 'Hoàn thành')
  assert.equal(told({ done: true, status: 'Đã hủy' }), 'Đã hủy, không có quyết định nào')
  assert.equal(told({ done: true, status: 'Đã thu hồi', documentId: 'd', steps: [step({ decision: 'duyet' })], guidance: { summary: 'Sai lớp.', nextAction: 'contact', label: '', problem: true } }), 'Văn bản đã bị thu hồi | Sai lớp.')
  assert.match(told({ done: true, status: 'Đã rút lại' }), /^Bạn đã rút lại đề nghị này/)
})

test('every request of the sample has a sentence', () => {
  for (const r of requests()) assert.ok(stateOf(timeline(r.process_instance_id)! as TimelineLike, 'đề nghị').title, r.title)
})

test('whoever handles or manages a case reads where it stands, and that it waits for them', () => {
  const row = { outcome: 'open' as const, step: { id: 'a', name: 'Kiểm đếm' }, since: '2026-11-22T03:00:00Z', endedAt: null, ending: null, taskId: null, holder: null }
  const said = (over: object, automatic = false) => { const { title, text } = caseState({ ...row, ...over }, automatic); return [title, text].filter(Boolean).join(' | ') }
  assert.equal(said({ taskId: 't' }), 'Đang chờ bạn: Kiểm đếm | Chờ từ 22/11/2026 10:00.')
  assert.equal(said({}), 'Đang ở bước “Kiểm đếm” từ 22/11/2026 10:00')
  assert.equal(said({ holder: { name: 'Tổ Kho', work: true } }), 'Tổ Kho đang xử lý từ 22/11/2026 10:00')
  assert.match(said({}, true), /^Hệ thống đang xử lý/)
  const ended = { step: null, since: null, endedAt: '2026-11-23T03:00:00Z' }
  assert.equal(said({ ...ended, outcome: 'rejected', ending: 'Từ chối' }), 'Từ chối ngày 23/11/2026')
  assert.equal(said({ ...ended, outcome: 'withdrawn', ending: 'Đã rút lại' }), 'Người gửi đã rút lại ngày 23/11/2026')
})

test('whoever ended a case reads that it was them, with their words; one that waits for its sender says so', () => {
  const ended = { step: null, since: null, endedAt: '2026-11-23T03:00:00Z', taskId: null, holder: null }
  const mine = { state: 'done', byName: 'Bạn', decision: 'tu-choi', comment: 'Chưa cần' }, other = { state: 'done', decision: 'tu-choi' }
  const refused = { ...ended, outcome: 'rejected' as const, ending: 'Từ chối' }, approved = { ...ended, outcome: 'approved' as const, ending: 'Đã duyệt' }
  assert.deepEqual(caseState(refused, false, [mine]), { tone: 'bad', title: 'Bạn đã từ chối ngày 23/11/2026', quote: 'Chưa cần' })
  assert.deepEqual(caseState(approved, false, [{ ...mine, decision: 'duyet', comment: undefined }, { state: 'done', issue: true }]), { tone: 'good', title: 'Bạn đã duyệt ngày 23/11/2026', quote: undefined })
  assert.equal(caseState(refused, false, [{ ...mine, decision: 'duyet' }, other]).title, 'Từ chối ngày 23/11/2026', 'somebody else decided last')
  const open = { ...ended, outcome: 'open' as const, endedAt: null, ending: null, step: { id: 'more', name: 'Bổ sung đề nghị' }, since: '2026-11-22T03:00:00Z' }
  assert.deepEqual(caseState(open, false, [mine, { state: 'current', supplement: true }]), { tone: 'wait', title: 'Chờ người gửi bổ sung từ 22/11/2026 10:00' })
  assert.match(caseState({ ...open, taskId: 't' }, false, [{ state: 'current', supplement: true }]).title, /^Đang chờ bạn/)
})
