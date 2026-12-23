// SPDX-License-Identifier: Apache-2.0
// Where a request stands, as its sender is told.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { requests, timeline } from '../../../../dev/fixtures.ts'
import { stateOf, type TimelineLike } from '../state.ts'

const now = Date.parse('2026-11-24T05:00:00Z')
const tl = (over: Partial<TimelineLike>): TimelineLike => ({ status: 'Phòng CTSV duyệt', done: false, running: false, taskId: null, waitingSince: '2026-11-22T03:00:00Z', overdue: false, documentId: null, steps: [], ...over })
const step = (over: object) => ({ name: 'Phòng CTSV duyệt', state: 'done' as const, byName: 'Trần Thị Bình', at: '2026-11-22T03:00:00Z', ...over })
const told = (over: Partial<TimelineLike>) => { const { title, quote, text } = stateOf(tl(over), 'đề nghị', now); return [title, quote, text].filter(Boolean).join(' | ') }

test('one sentence says who has it and whether the sender must do something', () => {
  assert.equal(told({}), 'Phòng CTSV đang xem từ 22/11/2026 | Bạn chưa cần làm gì.')
  assert.equal(told({ status: 'Kiểm đếm', waitingSince: 'bad' }), 'Đang ở bước “Kiểm đếm” | Bạn chưa cần làm gì.')
  assert.match(told({ running: true }), /^Hệ thống đang kiểm tra \| Thường xong trong ít phút/)
  assert.match(told({ running: true, steps: [step({ decision: 'duyet' })] }), /^Đã duyệt, hệ thống đang hoàn tất/)
  assert.equal(told({ overdue: true, waitingSince: '2026-11-20T03:00:00Z' }), 'Phòng CTSV đang xem từ 20/11/2026 | Đã chờ 4 ngày, chậm hơn thường lệ. Bạn có thể hỏi Phòng CTSV.')
  assert.match(told({ guidance: { summary: 'Chưa cấp được văn bản', nextAction: 'wait', label: '', problem: true } }), /Chưa cấp được văn bản/)
})

test('what somebody asked, refused or wrote comes with their name and their words', () => {
  assert.equal(told({ taskId: 't', status: 'Bổ sung', steps: [step({ decision: 'bo-sung', comment: 'Ghi rõ phường' })] }), 'Trần Thị Bình cần bạn bổ sung | Ghi rõ phường')
  assert.equal(told({ taskId: 't', status: 'Sửa phiếu', steps: [step({ decision: 'duyet', comment: 'Được' })] }), 'Cần bạn bổ sung', 'no words of another decision')
  assert.equal(told({ done: true, status: 'Từ chối', steps: [step({ decision: 'tu-choi', comment: 'Hết hạn mức' })] }), 'Trần Thị Bình đã từ chối ngày 22/11/2026 | Hết hạn mức')
  assert.match(told({ done: true, status: 'Từ chối', steps: [step({ decision: 'tu-choi', byName: undefined })] }), /^Phòng CTSV đã từ chối .* \| Không có lý do/, 'never a login')
})

test('an end is told by what it means', () => {
  assert.equal(told({ done: true, status: 'Đã duyệt', documentId: 'd', steps: [step({ decision: 'duyet' }), { ...step({}), name: 'Cấp giấy', issue: true }] }), 'Đã duyệt ngày 22/11/2026 | Văn bản đã được cấp.')
  assert.equal(told({ done: true, status: 'Hoàn thành' }), 'Hoàn thành')
  assert.equal(told({ done: true, status: 'Đã hủy' }), 'Đã hủy, không có quyết định nào')
  assert.match(told({ done: true, status: 'Đã rút lại' }), /^Bạn đã rút lại đề nghị này/)
})

test('every request of the sample has a sentence', () => {
  for (const r of requests()) assert.ok(stateOf(timeline(r.process_instance_id)! as TimelineLike, 'đề nghị').title, r.title)
})
