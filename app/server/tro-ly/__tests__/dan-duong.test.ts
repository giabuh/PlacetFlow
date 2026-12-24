// SPDX-License-Identifier: Apache-2.0
// Layer 1 of the assistant's actions: a reviewer's sentence and the page it is said on → one of the fixed actions, by code.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { nhanViec } from '../dan-duong.ts'
import type { PageRef } from '../types.ts'

const H: PageRef = { loai: 'hop-viec' }
const S: PageRef = { loai: 'ho-so', id: '00000000-0000-0000-0000-000000000000' }
const Q: PageRef = { loai: 'tong-quan', ky: 30 }
// Only the keys the row names are compared, so a slot the row does not care about never fails it.
const pick = (got: Record<string, unknown>, want: Record<string, unknown>) => Object.fromEntries(Object.keys(want).map((k) => [k, got[k]]))

const rows: Array<[string, PageRef | { loai: string } | null, Record<string, unknown>]> = [
  // quick approval
  ['duyệt giúp mấy hồ sơ hợp lệ dưới 5tr', H, { viec: 'duyet-nhanh', tien: { duoi: 5e6 } }],
  ['duyệt hết các đề nghị tạm ứng hợp lệ', H, { viec: 'duyet-nhanh', tien: {} }],
  ['duyệt nhanh giúp tôi', H, { viec: 'duyet-nhanh', tien: {} }],
  ['duyệt các hồ sơ từ 2tr đến 5tr', H, { viec: 'duyet-nhanh', tien: { tren: 2e6, duoi: 5e6 } }],
  ['duyệt giúp mấy hồ sơ hợp lệ được không', H, { viec: 'duyet-nhanh' }],
  ['duyệt giúp các hồ sơ hợp lệ dưới 5 triệu được không?', H, { viec: 'duyet-nhanh', tien: { duoi: 5e6 } }],
  // capability and condition questions must never hijack into duyet-nhanh
  ['Hiện tại bạn có thể giúp tôi duyệt đề nghị và tạo đề nghị được không?', H, { viec: 'hoi-dap' }],
  ['Khi nào hồ sơ được duyệt nhanh?', H, { viec: 'hoi-dap' }],
  ['Chỉ soạn đề nghị, không duyệt', H, { viec: 'hoi-dap' }],
  ['Mua 4 hộp mực cho Kho, dự kiến 1,5 triệu', H, { viec: 'hoi-dap' }],
  ['duyet giup ho so hop le duoi 5 trieu', H, { viec: 'duyet-nhanh', tien: { duoi: 5e6 } }],
  ['Duyệt tất cả hồ sơ hợp lệ không quá 3 triệu', H, { viec: 'duyet-nhanh', tien: { duoi: 3e6 } }],
  ['duyệt loạt các hồ sơ mua sắm', Q, { viec: 'duyet-nhanh' }],
  ['duyệt hồ sơ này', S, { viec: 'khong-ro' }],
  ['duyệt hết các hồ sơ hợp lệ giống hồ sơ này', S, { viec: 'duyet-nhanh' }],
  // questions stay with Hỏi đáp
  ['hồ sơ nào đã được duyệt?', H, { viec: 'hoi-dap' }],
  ['năm nay đã duyệt bao nhiêu đề nghị?', H, { viec: 'hoi-dap' }],
  ['đã duyệt chưa?', S, { viec: 'hoi-dap' }],
  ['vì sao hồ sơ này hay bị trả lại?', S, { viec: 'hoi-dap' }],
  ['hồ sơ này thiếu gì?', S, { viec: 'hoi-dap' }],
  ['ngân sách phòng mình còn bao nhiêu?', H, { viec: 'hoi-dap' }],
  ['mua máy in 45tr được không', H, { viec: 'hoi-dap' }],
  ['hồ sơ này có vượt ngân sách không?', S, { viec: 'hoi-dap' }],
  ['Phòng nào sắp hết ngân sách?', Q, { viec: 'hoi-dap' }],
  // return / refuse on an open task
  ['trả lại, thiếu báo giá', S, { viec: 'soan-y-kien', quyetDinh: 'bo-sung', lyDo: 'thiếu báo giá' }],
  ['yêu cầu bổ sung hợp đồng', S, { viec: 'soan-y-kien', quyetDinh: 'bo-sung', lyDo: 'hợp đồng' }],
  ['từ chối vì vượt ngân sách', S, { viec: 'soan-y-kien', quyetDinh: 'tu-choi', lyDo: 'vượt ngân sách' }],
  ['không duyệt vì thiếu chữ ký', S, { viec: 'soan-y-kien', quyetDinh: 'tu-choi', lyDo: 'thiếu chữ ký' }],
  ['trả lại hồ sơ này giúp tôi', S, { viec: 'soan-y-kien', quyetDinh: 'bo-sung', lyDo: '' }],
  ['Trả lại hồ sơ này vì thiếu hóa đơn đỏ nhé', S, { viec: 'soan-y-kien', quyetDinh: 'bo-sung', lyDo: 'thiếu hóa đơn đỏ' }],
  ['thiếu báo giá, trả lại đi', S, { viec: 'soan-y-kien', quyetDinh: 'bo-sung', lyDo: 'thiếu báo giá' }],
  ['trả lại thiếu báo giá', H, { viec: 'khong-ro' }],
  ['không duyệt', H, { viec: 'khong-ro' }],
  // order of the inbox
  ['hôm nay tôi nên duyệt gì trước?', H, { viec: 'xep-viec' }],
  ['việc nào nên làm trước', H, { viec: 'xep-viec' }],
  ['xếp thứ tự giúp tôi', H, { viec: 'xep-viec' }],
  ['ưu tiên hồ sơ nào', Q, { viec: 'xep-viec' }],
  // reminders and hand-overs
  ['nhắc người duyệt các hồ sơ kẹt', Q, { viec: 'nhac' }],
  ['nhắc giúp trưởng phòng', H, { viec: 'nhac' }],
  ['Nhắc những hồ sơ mua sắm đang kẹt', Q, { viec: 'nhac' }],
  ['giao tạm hồ sơ mua sắm kẹt cho Hà vì trưởng phòng đi công tác', Q, { viec: 'giao-tam', nguoi: 'Hà', lyDo: 'trưởng phòng đi công tác' }],
  ['giao tạm cho Hoàng Thu Hà', Q, { viec: 'giao-tam', nguoi: 'Hoàng Thu Hà', lyDo: '' }],
  ['giao tam ho so ket cho Long, do nghi phep', H, { viec: 'giao-tam', nguoi: 'Long', lyDo: 'nghi phep' }],
  // no page, or a page without actions: Hỏi đáp
  ['duyệt giúp', null, { viec: 'hoi-dap' }],
  ['nhắc người duyệt', { loai: 'khac' }, { viec: 'hoi-dap' }],
  ['tôi muốn mua máy in khoảng 45tr được không và làm sao', H, { viec: 'hoi-dap' }],
  ['nhắc ngày kiểm tra bình chữa cháy', H, { viec: 'hoi-dap' }],
  ['tôi muốn mua máy in khoảng 45tr', H, { viec: 'hoi-dap' }],
  ['ngân sách phòng mình', Q, { viec: 'hoi-dap' }],
  ['xin chào', H, { viec: 'hoi-dap' }],
  // an action word the rules cannot settle, or words they do not know: the model reads them
  ['cho qua mấy cái hợp lệ', H, { viec: 'khong-ro' }],
  ['réo mấy người đang ngâm hồ sơ', Q, { viec: 'khong-ro' }],
  ['duyệt', H, { viec: 'khong-ro' }],
  ['giao việc này', H, { viec: 'khong-ro' }],
]

for (const [text, trang, want] of rows) {
  test(`${text} @ ${trang?.loai ?? 'không trang'}`, () => assert.deepEqual(pick(nhanViec(text, trang), want), want))
}

test('slots are bounded', () => {
  const long = `từ chối vì ${'rất '.repeat(200)}dài`
  assert.ok((nhanViec(long, S) as { lyDo: string }).lyDo.length <= 300)
  assert.ok((nhanViec(`giao tạm cho ${'A'.repeat(200)}`, Q) as { nguoi: string }).nguoi.length <= 60)
})
